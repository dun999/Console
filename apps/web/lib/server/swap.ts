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
import { jupiter, transactionSchema } from "./jupiter";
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
const positiveUnits = z
  .string()
  .regex(/^[1-9]\d{0,19}$/)
  .refine((n) => BigInt(n) <= 18446744073709551615n);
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

async function route(request: unknown, member?: Member) {
  const { mint, against, side, amount } = input.parse(request);
  const base = bases[against];
  if (mint === base.mint) throw new Problem("Choose two different tokens.");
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

  const params = new URLSearchParams({
    inputMint: pay.mint,
    outputMint: receive.mint,
    amount: String(raw),
    slippageBps: String(slippageBps),
  });
  if (member) params.set("taker", member.address);
  const order = await jupiter(
    "swap/v2/order?" + params,
    z.object({
      inputMint: z.literal(pay.mint),
      outputMint: z.literal(receive.mint),
      inAmount: z.literal(String(raw)),
      outAmount: positiveUnits,
      swapMode: z.literal("ExactIn"),
      slippageBps: z.number().int().min(0).max(slippageBps),
      otherAmountThreshold: positiveUnits,
      feeBps: z.number().nonnegative().nullish(),
      routePlan: z.array(
        z.object({
          swapInfo: z.object({ label: z.string().max(80).nullish() }),
        }),
      ),
      transaction: z.string().nullish(),
      requestId: z.string().nullish(),
      taker: z.string().nullish(),
    }),
  );
  const minimum = BigInt(order.otherAmountThreshold);
  const out = BigInt(order.outAmount);
  if (
    minimum > out ||
    minimum < (out * BigInt(10000 - order.slippageBps)) / 10000n
  )
    throw new Problem("Route exceeds the slippage limit.", 409);
  const output = displayUnits(out, receive.decimals);
  const quote = {
    output: output.toFixed(),
    minimum: displayUnits(minimum, receive.decimals).toFixed(),
    rate: output.div(new Decimal(amount)).toSignificantDigits(7).toFixed(),
    feeBps: order.feeBps ?? null,
    slippageBps: order.slippageBps,
    venues: [
      ...new Set(order.routePlan.flatMap((r) => r.swapInfo.label || [])),
    ],
  };
  return { order, quote, pay, receive, amount, asset };
}

export async function previewSwap(request: unknown) {
  // Never pass a taker or expose a serialized order through the public endpoint.
  return (await route(request)).quote;
}
export type SwapPreview = Awaited<ReturnType<typeof previewSwap>>;

export async function prepareSwap(member: Member, request: unknown) {
  const { order, quote, pay, receive, amount, asset } = await route(
    request,
    member,
  );
  if (order.taker !== member.address || !order.transaction)
    throw new Problem("No executable route. Check funds and try again.", 409);
  const { transaction, requestId } = transactionSchema.parse(order);
  const [a, b] = await Promise.all([reference(pay), reference(receive)]);
  if (
    !checkPrice(
      amount,
      quote.output,
      b.usd / a.usd,
      Number(process.env.PRICE_GUARD_BPS || 200),
    )
  )
    throw new Problem(
      "Route differs from the market price. Request a new quote.",
      409,
    );
  const fee =
    quote.feeBps == null
      ? "Fee unavailable"
      : quote.feeBps / 100 + "% swap fee";
  return prepare(member, transaction, {
    kind: "swap",
    title: "Review swap",
    summary:
      amount + " " + pay.symbol + " → ≈ " + quote.output + " " + receive.symbol,
    note:
      "Minimum " +
      quote.minimum +
      " " +
      receive.symbol +
      " · " +
      quote.slippageBps / 100 +
      "% slippage · " +
      fee,
    warning:
      asset.mint === sol || asset.mint === usdc
        ? undefined
        : "Verify " + asset.symbol + " mint · " + asset.mint,
    at: Math.min(a.lastUpdatedAt, b.lastUpdatedAt),
    outputMint: receive.mint,
    swapId: requestId,
  });
}
