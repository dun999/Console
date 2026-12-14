import Decimal from "decimal.js";
import { z } from "zod";
import { displayUnits, type Intent } from "@arunika/shared";
import { Problem } from "./errors";

export function enforceLimits(intent: Intent, usd: Decimal) {
  const max = z.coerce
    .number()
    .positive()
    .parse(process.env.AGENT_MAX_ORDER_USD || 100);
  const requested =
    intent.currency === "usd" && intent.amount !== null
      ? new Decimal(intent.amount)
      : usd;
  if (!usd.isFinite() || usd.lte(0) || usd.gt(max) || requested.gt(max))
    throw new Problem("This exceeds your per-order limit.");
  const exit = !!(intent.takeProfit || intent.stopLoss);
  const chained = intent.kind === "buy" && exit;
  const trigger = exit || !!(intent.buyDrop || intent.targetUsd);
  if (trigger && requested.lt(chained ? 11 : 10)) {
    throw new Problem(
      chained
        ? "Use at least $11 to leave room for the $10 trigger minimum."
        : "Trigger orders require at least $10.",
    );
  }
  return { trigger, chained };
}

export function entryPrice(
  fill: { totalInputAmount: string; totalOutputAmount: string },
  token: { decimals: number; multiplier: number },
  usdcUsd: number,
) {
  const entry = displayUnits(fill.totalInputAmount, 6)
    .mul(usdcUsd)
    .div(
      displayUnits(fill.totalOutputAmount, token.decimals, token.multiplier),
    );
  if (!entry.isFinite() || entry.lte(0))
    throw new Problem("Purchase price unavailable.");
  return entry.toNumber();
}

export function targets(intent: Intent, entry: number, current: number) {
  const up = new Decimal(entry)
    .mul(100 + (intent.takeProfit || 0))
    .div(100)
    .toNumber();
  const down = new Decimal(entry)
    .mul(100 - (intent.stopLoss || intent.buyDrop || 0))
    .div(100)
    .toNumber();
  // A price move during a multi-step purchase must never reverse a sell condition.
  if (
    (intent.takeProfit && up <= current) ||
    (intent.stopLoss && down >= current)
  )
    throw new Problem("The target was already reached. Review a fresh order.");
  return {
    up,
    down,
    target: intent.targetUsd ?? (intent.takeProfit ? up : down),
  };
}
