import "server-only";
import { z } from "zod";
import Decimal from "decimal.js";
import type { SpendLimits } from "@arunika/shared";
import { defaultLimits } from "../wallet-quote";
import { Problem } from "./errors";
import { db, one, sql } from "./db";

type Caps = { ask_single_usd: string | null; ask_daily_usd: string | null };
const maximum = z.coerce.number().finite().positive();
export function limitsFor(row?: Caps) {
  const perAction = maximum.parse(
    process.env.AGENT_MAX_ORDER_USD || defaultLimits.perAction,
  );
  const daily = maximum.parse(
    process.env.AGENT_DAILY_LIMIT_USD || defaultLimits.daily,
  );
  return {
    perAction: Math.min(Number(row?.ask_single_usd ?? perAction), perAction),
    daily: Math.min(Number(row?.ask_daily_usd ?? daily), daily),
  };
}
const totals = (owner: string) =>
  sql`select coalesce(sum(usd),0) as used from plans where owner=${owner} and status!='review' and coalesce(reserved_at,created)>now()-interval '24 hours'`;
export async function settings(owner: string) {
  const [row, sum] = await Promise.all([
    one<Caps>(
      sql`select ask_single_usd,ask_daily_usd from members where id=${owner}`,
    ),
    one<{ used: string }>(totals(owner)),
  ]);
  if (!row || !sum) throw new Problem("Account unavailable.", 403);
  return { limits: limitsFor(row), max: limitsFor(), used: sum.used };
}
export async function setLimits(owner: string, body: unknown) {
  const max = limitsFor();
  const amount = z.number().nonnegative().multipleOf(0.01);
  const { perAction, daily } = z
    .object({
      perAction: amount.max(max.perAction),
      daily: amount.max(max.daily),
    })
    .strict()
    .parse(body);
  if (perAction > daily)
    throw new Problem("The single limit cannot exceed the daily limit.");
  await one(
    sql`update members set ask_single_usd=${perAction},ask_daily_usd=${daily} where id=${owner} returning id`,
  );
  return settings(owner);
}
export function checkSpend(limits: SpendLimits, usd: string, used: string) {
  const n = new Decimal(usd);
  if (!n.isFinite() || n.isNegative() || n.gt(limits.perAction))
    throw new Problem("Above your Ask per-transaction limit.");
  if (n.gt(0) && n.add(used).gt(limits.daily))
    throw new Problem("Above your rolling 24-hour Ask limit.");
}
type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
export async function reservePlan(
  tx: Transaction,
  owner: string,
  id: string,
  second = false,
) {
  const [member] = await tx.execute<Caps>(
    sql`select ask_single_usd,ask_daily_usd from members where id=${owner} for update`,
  );
  const [plan] = await tx.execute<{ usd: string }>(
    sql`update plans set status='preparing', reserved_at=coalesce(reserved_at,now()) where id=${id} and owner=${owner} and status=${second ? "filled" : "review"} and created>now()-interval '10 minutes' returning usd`,
  );
  if (!member || !plan)
    throw new Problem("Plan expired or already processed.", 409);
  const [total] = await tx.execute<{ used: string }>(totals(owner));
  // The first reservation already counts the purchase for a linked sell.
  checkSpend(
    limitsFor(member),
    plan.usd,
    new Decimal(total.used).minus(plan.usd).toFixed(),
  );
}
