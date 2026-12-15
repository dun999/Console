import "server-only";
import { z } from "zod";
import Decimal from "decimal.js";
import {
  amountSchema,
  checkPrice,
  displayUnits,
  sol,
  units,
  usdc,
} from "@arunika/shared";
import type { Member } from "./auth";
import { registry } from "./assets";
import { solanaAddress } from "./catalog";
import { balance, mintDetails, readConnection, rpc } from "./chain";
import { contractDetail } from "./dex";
import { Problem } from "./errors";
import { order, supports } from "./router";
import { prepare } from "./operations";
import { currentPrice, gecko } from "./price";

const input = z
  .object({
    mint: solanaAddress,
    against: z.enum(["SOL", "USDC"]),
    side: z.enum(["buy", "sell"]),
    amount: amountSchema,
  })
  .strict();
const slippageBps = 100;
const bases = {
  SOL: { mint: sol, symbol: "SOL", id: "solana", decimals: 9 },
  USDC: { mint: usdc, symbol: "USDC", id: "usd-coin", decimals: 6 },
};
type Asset = { mint: string; symbol: string; decimals: number; id?: string };

async function resolveAsset(mint: string, signing: boolean): Promise<Asset> {
  if (mint === sol) return bases.SOL;
  if (mint === usdc) return bases.USDC;
  const [coins, token] = await Promise.all([
    registry(),
    mintDetails(mint, signing ? rpc() : readConnection()),
  ]);
  const coin = coins.find((c) => c.platforms?.solana === mint);
  const contract = coin
    ? null
    : await contractDetail({ network: "solana", address: mint });
  if (coin?.id.endsWith("-xstock") || contract?.stock)
    throw new Problem("Use the eligible xStocks trading flow.", 403);
  if (token.multiplier !== 1 || token.fee)
    throw new Problem("This token requires a different transfer calculation.");
  const symbol = (coin?.symbol || contract?.symbol || "").toUpperCase();
  if (!symbol || /[\p{C}]/u.test(symbol) || symbol.length > 32)
    throw new Problem("Invalid token symbol.");
  return { mint, id: coin?.id, symbol, decimals: token.decimals };
}

async function reference(asset: Asset) {
  if (asset.id) return currentPrice(asset.id, "usd");
  // Only a recent traded candle may price an unlisted mint. Never fill empty intervals.
  const result = await gecko(
    "onchain/networks/solana/tokens/" +
      asset.mint +
      "/ohlcv/minute?aggregate=1&limit=1&currency=usd&include_empty_intervals=false",
    z.object({
      data: z.object({
        attributes: z.object({ ohlcv_list: z.array(z.array(z.number())) }),
      }),
    }),
    30,
  );
  const candle = result.data.attributes.ohlcv_list[0];
  if (
    !candle ||
    !(candle[4] > 0) ||
    !(Math.abs(Date.now() - candle[0] * 1000) < 600000)
  )
    throw new Problem("No recent trades to check this price.", 409);
  return { usd: candle[4], lastUpdatedAt: candle[0] * 1000 };
}

async function swapQuote(request: unknown, member?: Member) {
  const { mint, against, side, amount } = input.parse(request);
  const base = bases[against];
  if (mint === base.mint) throw new Problem("Choose two different tokens.");
  await supports(mint);
  const asset = await resolveAsset(mint, !!member);
  const [pay, receive] = side === "buy" ? [base, asset] : [asset, base];
  let raw: bigint;
  try {
    raw = units(amount, 1, pay.decimals);
  } catch {
    throw new Problem("Amount outside token precision.");
  }
  if (!displayUnits(raw, pay.decimals).eq(amount))
    throw new Problem("Too many decimal places for " + pay.symbol + ".");
  if (
    member &&
    raw > (await balance(member.address, await mintDetails(pay.mint)))
  )
    throw new Problem("Insufficient " + pay.symbol + " balance.", 422);

  const route = await order({
    inputMint: pay.mint,
    outputMint: receive.mint,
    amount: raw,
    taker: member?.address,
    slippageBps,
  });
  const output = displayUnits(route.outAmount, receive.decimals);
  // The least this swap may return, even after the order is rebuilt at signing.
  const floor = (route.outAmount * BigInt(10000 - slippageBps)) / 10000n;
  const quote = {
    output: output.toFixed(),
    minimum: displayUnits(floor, receive.decimals).toFixed(),
    rate: output.div(new Decimal(amount)).toSignificantDigits(7).toFixed(),
    feeBps: route.feeBps,
    slippageBps,
    venues: route.venues,
  };
  return { route, quote, pay, receive, amount, asset, raw, floor };
}

export async function previewSwap(request: unknown) {
  // Never pass a taker or expose a serialized order through the public endpoint.
  return (await swapQuote(request)).quote;
}
export type SwapPreview = Awaited<ReturnType<typeof previewSwap>>;

export async function prepareSwap(member: Member, request: unknown) {
  const {
    route,
    quote: q,
    pay,
    receive,
    amount,
    asset,
    raw,
    floor,
  } = await swapQuote(request, member);
  if (!route.transaction)
    throw new Problem("No executable route. Check funds and try again.", 409);
  const [a, b] = await Promise.all([reference(pay), reference(receive)]);
  if (
    !checkPrice(
      amount,
      q.output,
      b.usd / a.usd,
      Number(process.env.PRICE_GUARD_BPS || 200),
    )
  )
    throw new Problem(
      "Route differs from the market price. Request a new quote.",
      409,
    );
  const fee =
    q.feeBps == null ? "Fee unavailable" : q.feeBps / 100 + "% swap fee";
  return prepare(member, route.transaction, {
    kind: "swap",
    title: "Review swap",
    summary:
      amount + " " + pay.symbol + " → ≈ " + q.output + " " + receive.symbol,
    note:
      "Minimum " +
      q.minimum +
      " " +
      receive.symbol +
      " · " +
      q.slippageBps / 100 +
      "% slippage · " +
      fee,
    warning:
      asset.mint === sol || asset.mint === usdc
        ? undefined
        : "Verify " + asset.symbol + " mint · " + asset.mint,
    at: Math.min(a.lastUpdatedAt, b.lastUpdatedAt),
    live: asset.id
      ? {
          id: asset.id,
          symbol: asset.symbol,
          currency: "usd",
          price: (asset === pay ? a : b).usd,
        }
      : undefined,
    outputMint: receive.mint,
    swapId: route.swapId,
    leg: route.swapId
      ? {
          inputMint: pay.mint,
          outputMint: receive.mint,
          amount: raw.toString(),
          slippageBps,
          floor: floor.toString(),
        }
      : undefined,
    fill: route.fill,
  });
}
