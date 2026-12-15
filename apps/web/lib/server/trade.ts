import { one, sql } from "./db";
import { SystemProgram } from "@solana/web3.js";
import {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedWithTransferHookInstruction,
} from "@solana/spl-token";
import {
  checkPrice,
  displayUnits,
  transferSchema,
  rupiahSchema,
  tradeSchema,
  units,
  money,
  usdc,
} from "@arunika/shared";
import { z } from "zod";
import { currentPrice } from "./price";
import { balance, rpc, key, unsigned } from "./chain";
import { tradable } from "./assets";
import { valuation } from "./diary";
import { prepare } from "./operations";
import { devnetRouter, order } from "./router";
import { recipient, giftRecipient } from "./contacts";
import { Problem } from "./errors";
import type { Member } from "./auth";

type ManualTrade = z.infer<typeof tradeSchema>;
type PlannedTrade = Omit<ManualTrade, "amount"> & {
  raw: string;
  plan: string;
};

export function swap(m: Member, body: unknown) {
  const trade = tradeSchema.parse(body);
  if (trade.currency === "idr") rupiahSchema.parse(trade.amount);
  return quoteSwap(m, trade);
}

// Only a persisted plan can supply base units. API inputs always go through swap().
export async function quoteSwap(m: Member, trade: ManualTrade | PlannedTrade) {
  const { asset, currency, side } = trade;
  if (asset === "usd-coin")
    throw new Problem("Choose a different asset to swap.");
  if (asset !== "solana" && (await devnetRouter()))
    throw new Problem("Devnet swaps support SOL and USDC only.", 422);
  const buy = side === "buy";
  const [token, price, stable] = await Promise.all([
    tradable(asset, m.eligible),
    currentPrice(asset, currency),
    currentPrice("usd-coin", currency),
  ]);
  const raw =
    "raw" in trade
      ? BigInt(trade.raw)
      : buy
        ? units(trade.amount, stable.value, 6)
        : units(trade.amount, price.value, token.decimals, token.multiplier);
  const mint = token.mint.toBase58();
  const inputMint = buy ? usdc : mint,
    outputMint = buy ? mint : usdc;
  const slippageBps = 100;
  const quote = await order({
    inputMint,
    outputMint,
    amount: raw,
    taker: m.address,
    slippageBps,
  });
  if (!quote.transaction)
    throw new Problem("No executable route. Check funds and try again.", 409);
  const tokens = displayUnits(
    buy ? quote.outAmount : raw,
    token.decimals,
    token.multiplier,
  ).toFixed();
  const cash = displayUnits(buy ? raw : quote.outAmount, 6).toFixed();
  if (
    !checkPrice(
      cash,
      tokens,
      price.usd / stable.usd,
      Number(process.env.PRICE_GUARD_BPS || 200),
    )
  )
    throw new Problem("Prices look off. Try again in a minute.");
  // The least this swap may return, even after the order is rebuilt at signing.
  const floor = (quote.outAmount * BigInt(10000 - slippageBps)) / 10000n;
  const least = buy
    ? displayUnits(floor, token.decimals, token.multiplier).toFixed() +
      " " +
      token.symbol
    : displayUnits(floor, 6).toFixed() + " USDC";
  return prepare(m, quote.transaction, {
    kind: "swap",
    title: buy ? "Review purchase" : "Review sale",
    summary: buy
      ? cash + " USDC → ≈ " + tokens + " " + token.symbol
      : tokens + " " + token.symbol + " → ≈ " + cash + " USDC",
    note:
      money(Number(cash) * stable.value, currency) +
      " · Minimum " +
      least +
      " · " +
      slippageBps / 100 +
      "% slippage limit · " +
      (quote.feeBps ?? 0) / 100 +
      "% swap fee",
    at: price.lastUpdatedAt,
    live: { id: asset, symbol: token.symbol, currency, price: price.value },
    swapId: quote.swapId,
    leg: quote.swapId
      ? {
          inputMint,
          outputMint,
          amount: raw.toString(),
          slippageBps,
          floor: floor.toString(),
        }
      : undefined,
    fill: quote.fill,
    outputMint,
    stock: token.stock,
    ...("plan" in trade ? { plan: trade.plan } : {}),
  });
}
export async function transfer(
  m: Member,
  body: unknown,
  gift = false,
  planned?: { plan: string; raw: string },
) {
  const { query, asset, amount, currency, note, expected, purchase } =
    transferSchema.parse(body);
  if (currency === "idr") rupiahSchema.parse(amount);
  if (!gift && !["solana", "usd-coin"].includes(asset))
    throw new Problem("Choose SOL or USDC.");
  const [dest, token, price] = await Promise.all([
    gift ? giftRecipient(m, query) : recipient(m, query),
    tradable(asset, m.eligible),
    currentPrice(asset, currency),
  ]);
  if (dest.address !== expected)
    throw new Problem("Recipient changed. Review the address again.");
  if (token.fee) throw new Problem("Transfer-fee tokens are not supported.");
  let raw = planned
    ? BigInt(planned.raw)
    : units(amount, price.value, token.decimals, token.multiplier);
  if (gift && purchase) {
    const fill = await one<{ received: string }>(
      sql`select result->>'totalOutputAmount' as received from operations where owner=${m.id} and signature=${purchase} and status='confirmed' and kind='swap' and details->>'outputMint'=${token.mint.toBase58()}`,
    );
    if (!fill) throw new Problem("Purchase not found.", 409);
    if (BigInt(fill.received) < raw) raw = BigInt(fill.received);
  }
  if (raw > (await balance(m.address, token)))
    throw new Problem(
      gift && asset !== "usd-coin"
        ? "Buy the asset before sending this gift."
        : "Insufficient funds.",
      422,
    );
  const from = key(m.address),
    to = key(dest.address);
  const source = getAssociatedTokenAddressSync(
    token.mint,
    from,
    false,
    token.program,
  );
  const target = getAssociatedTokenAddressSync(
    token.mint,
    to,
    false,
    token.program,
  );
  const ix =
    asset === "solana"
      ? [
          SystemProgram.transfer({
            fromPubkey: from,
            toPubkey: to,
            lamports: raw,
          }),
        ]
      : [
          createAssociatedTokenAccountIdempotentInstruction(
            from,
            target,
            to,
            token.mint,
            token.program,
          ),
          await createTransferCheckedWithTransferHookInstruction(
            rpc(),
            source,
            token.mint,
            target,
            from,
            raw,
            token.decimals,
            [],
            "confirmed",
            token.program,
          ),
        ];
  const high =
    currency === "idr"
      ? Number(amount) > 1000000
      : Number(amount) * (await currentPrice("usd-coin")).value > 1000000;
  return prepare(m, await unsigned(m.address, ix), {
    kind: gift ? "gift" : "send",
    cashflow: {
      category: gift ? "gift" : "send",
      ...valuation(
        displayUnits(raw, token.decimals, token.multiplier),
        price,
        currency,
      ),
    },
    plan: planned?.plan,
    title: gift ? "Review gift" : "Review transfer",
    recipient: dest,
    summary:
      displayUnits(raw, token.decimals, token.multiplier).toFixed() +
      " " +
      token.symbol +
      " ≈ " +
      money(
        displayUnits(raw, token.decimals, token.multiplier)
          .mul(price.value)
          .toNumber(),
        currency,
      ),
    at: price.lastUpdatedAt,
    note,
    stock: token.stock,
    warning: dest.isFirstTime
      ? high
        ? "Large first transfer. Verify the full address with the recipient."
        : "First transfer to this wallet. Check the address."
      : undefined,
  });
}
