import { z } from "zod";
import Decimal from "decimal.js";
import { displayUnits, money, units, type AgentResult } from "@arunika/shared";
import { type Member } from "./auth";
import { Problem } from "./errors";
import { tradable } from "./assets";
import { currentPrice } from "./price";
import { balance } from "./chain";
import { one, sql } from "./db";
import { quoteSwap } from "./trade";
import { devnetRouter } from "./router";
import { reviewWallet, type WalletPlan } from "./wallet-plan";
import { checkSpend, settings } from "./spending";

// A swap the Ask agent drafted. Base units are fixed here, before review.
type TradePlan = {
  tool: "trade";
  side: "buy" | "sell";
  id: string;
  raw: string;
  summary: string;
  reference: number;
};
type Stored = { details: TradePlan | WalletPlan; usd: string };
export type Trade = {
  side: "buy" | "sell";
  asset: string;
  amount: string;
  unit: "usdc" | "usd" | "idr" | "token" | "percent";
};

export async function planTrade(m: Member, t: Trade): Promise<AgentResult> {
  if (t.asset === "usd-coin")
    throw new Problem("Choose a token other than USDC.");
  const buy = t.side === "buy";
  if (buy && (t.unit === "token" || t.unit === "percent"))
    throw new Problem("Give a purchase in USDC, dollars or rupiah.");
  if (!buy && t.unit === "usdc")
    throw new Problem(
      "Give a sale as a token amount, a percentage or a value.",
    );
  if (t.asset !== "solana" && (await devnetRouter()))
    throw new Problem("Devnet swaps support SOL and USDC only.", 422);
  const amount = new Decimal(t.amount);
  if (
    !amount.isFinite() ||
    amount.lte(0) ||
    (t.unit === "percent" && amount.gt(100))
  )
    throw new Problem("Specify a positive amount.");
  const token = await tradable(t.asset, m.eligible);
  const [price, stable] = await Promise.all([
    currentPrice(t.asset),
    currentPrice("usd-coin"),
  ]);
  const holding = buy ? await tradable("usd-coin", false) : token;
  const available = await balance(m.address, holding);
  const rate = buy ? stable : price;
  const raw =
    t.unit === "percent"
      ? BigInt(
          new Decimal(available.toString())
            .mul(amount)
            .div(100)
            .floor()
            .toFixed(),
        )
      : units(
          amount.toFixed(),
          t.unit === "token" || t.unit === "usdc"
            ? 1
            : t.unit === "usd"
              ? rate.usd
              : rate.value,
          holding.decimals,
          holding.multiplier,
        );
  const quantity = displayUnits(raw, holding.decimals, holding.multiplier);
  const usd = quantity.mul(rate.usd);
  const max = z.coerce
    .number()
    .positive()
    .parse(process.env.AGENT_MAX_ORDER_USD || 100);
  if (!usd.isFinite() || usd.lte(0) || usd.gt(max))
    throw new Problem("This exceeds your per-order limit.");
  const policy = await settings(m.id);
  checkSpend(policy.limits, usd.toFixed(), policy.used);
  if (raw <= 0n || available < raw) throw new Problem("Insufficient balance.");
  const summary = [
    buy
      ? "Swap " + quantity.toFixed() + " USDC to " + token.symbol
      : "Swap " + quantity.toFixed() + " " + token.symbol + " to USDC",
    money(usd.toNumber(), "usd") +
      " ≈ " +
      money(quantity.mul(rate.value).toNumber()),
  ].join(" · ");
  const details: TradePlan = {
    tool: "trade",
    side: t.side,
    id: t.asset,
    raw: String(raw),
    summary,
    reference: price.usd,
  };
  const created = await one<{ id: string }>(
    sql`insert into plans(owner,details,usd) values(${m.id},${JSON.stringify(details)}::jsonb,${usd.toFixed()}) returning id`,
  );
  if (!created) throw new Problem("Could not store this swap.");
  return {
    preview: {
      title: (buy ? "Buy " : "Sell ") + token.symbol,
      rows: [["Swap", summary]],
      at: price.lastUpdatedAt,
      limits: policy.limits,
    },
    plan: { id: created.id, summary, at: price.lastUpdatedAt },
  };
}

export async function dismiss(m: Member, id: string) {
  const removed = await one(
    sql`delete from plans where owner=${m.id} and id=${id} and status='review' returning id`,
  );
  if (!removed)
    throw new Problem("This request has already changed. Check activity.", 409);
  return { ok: true };
}
export async function step(m: Member, id: string) {
  const stored = await one<Stored>(
    sql`select * from plans where id=${id} and owner=${m.id} and status='review' and created>now()-interval '10 minutes'`,
  );
  if (!stored) throw new Problem("Plan unavailable.");
  const p = stored.details;
  if (p.tool === "wallet") return reviewWallet(m, id, p);
  if (p.tool !== "trade") throw new Problem("Plan unavailable.");
  const policy = await settings(m.id);
  checkSpend(policy.limits, stored.usd, policy.used);
  const price = await currentPrice(p.id);
  if (Math.abs(price.usd / p.reference - 1) > 0.02)
    throw new Problem("Price moved. Ask for a fresh swap.");
  return quoteSwap(m, {
    asset: p.id,
    side: p.side,
    currency: "usd",
    raw: p.raw,
    plan: id,
  });
}
