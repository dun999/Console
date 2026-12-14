import type { assets } from "@arunika/shared";

export type PaymentAsset = (typeof assets)[number]["id"];
export type Amount = { amount: string; currency: "usd" | "idr" | "token" };
// A wallet action the Ask agent drafted. The server prices and checks it.
export type WalletIntent =
  | ({ kind: "send" | "gift"; to: string; asset: PaymentAsset } & Amount)
  | ({
      kind: "create";
      title: string;
      deadline: number;
      invites: string[];
      recipient: string;
    } & Amount)
  | ({ kind: "contribute"; pool: string } & Amount)
  | { kind: "release" | "refund" | "cancel"; pool: string }
  | {
      kind: "allocate";
      stable: number;
      budget?: Amount;
      from?: "solana" | "usd-coin";
    };
export type WalletKind = WalletIntent["kind"];

const day = 86400000;
const jakarta = 7 * 3600000;
// A Patungan closes at the end of a given Jakarta date, or after whole Jakarta
// calendar months or days. Returns seconds, NaN for an invalid date, or
// undefined when no closing time was given.
export function deadline(
  when: { closes_on?: string; months?: number; days?: number },
  now: number,
) {
  if (when.closes_on) {
    const date = new Date(when.closes_on + "T23:59:59+07:00");
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== when.closes_on
    )
      return NaN;
    return Math.floor(date.getTime() / 1000);
  }
  if (when.days) return Math.floor((now + when.days * day) / 1000);
  if (!when.months) return undefined;
  // Jan 31 plus one month ends on the last day of February.
  const local = new Date(now + jakarta);
  const date = local.getUTCDate();
  local.setUTCMonth(local.getUTCMonth() + when.months, 1);
  const end = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0),
  );
  local.setUTCDate(Math.min(date, end.getUTCDate()));
  return Math.floor((local.getTime() - jakarta) / 1000);
}
