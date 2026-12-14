import { z } from "zod";
import Decimal from "decimal.js";
Decimal.set({ precision: 40 });
export const assets = [
  { id: "solana", symbol: "SOL", name: "Solana", theme: "plum" },
  {
    id: "coinbase-wrapped-btc",
    symbol: "cbBTC",
    name: "Bitcoin",
    theme: "cocoa",
  },
  { id: "usd-coin", symbol: "USDC", name: "USD Coin", theme: "sage" },
  {
    id: "jupiter-exchange-solana",
    symbol: "JUP",
    name: "Jupiter",
    theme: "peach",
  },
] as const;
// Devnet builds of the escrow program accept a test mint, set with NEXT_PUBLIC_USDC_MINT.
export const usdc =
  process.env.NEXT_PUBLIC_USDC_MINT ||
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const sol = "So11111111111111111111111111111111111111112";
export type SymbolName = (typeof assets)[number]["symbol"];
export const priceSchema = z.object({
  id: z.string(),
  value: z.number().positive(),
  usd: z.number().positive(),
  change: z.number().nullable(),
  lastUpdatedAt: z.number(),
  source: z.literal("coingecko"),
});
export type Price = z.infer<typeof priceSchema>;
export const quotesSchema = z.array(priceSchema);
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/)
  .refine(
    (v) =>
      ![
        "admin",
        "support",
        "arunika",
        "console",
        "coingecko",
        "solana",
        "kantong",
        "help",
        "system",
        "official",
      ].includes(v),
  );
export const amountSchema = z
  .string()
  .regex(/^\d{1,15}(\.\d{1,12})?$/)
  .refine((v) => /[1-9]/.test(v));
export function units(
  amount: string,
  price: number,
  decimals: number,
  multiplier = 1,
) {
  const raw = new Decimal(amountSchema.parse(amount))
    .div(price)
    .times(new Decimal(10).pow(decimals))
    .div(multiplier)
    .floor();
  if (!raw.isFinite() || raw.lt(1) || raw.gt("18446744073709551615"))
    throw new Error("Amount outside token precision");
  return BigInt(raw.toFixed());
}
export function displayUnits(
  raw: bigint | string,
  decimals: number,
  multiplier = 1,
) {
  return new Decimal(raw.toString())
    .mul(multiplier)
    .div(new Decimal(10).pow(decimals));
}
export function money(value: number, currency = "idr") {
  const idr = currency === "idr";
  const digits = value > 0 && value < (idr ? 1 : 0.01) ? 8 : idr ? 0 : 2;
  return new Intl.NumberFormat(idr ? "id-ID" : "en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    maximumFractionDigits: digits,
    minimumFractionDigits: idr ? 0 : 2,
  })
    .format(value)
    .replace(/\s/g, "");
}
export function short(address: string) {
  return address.slice(0, 5) + "…" + address.slice(-5);
}
export type Market = {
  id: string;
  name: string;
  symbol: string;
  price: number;
  change: number | null;
  at: number;
};
export type Holding = {
  mint: string;
  image: string | null;
  id: string | null;
  symbol: string;
  name: string;
  amount: string;
  value: number | null;
  change: number | null;
};
export type Portfolio = {
  total: number | null;
  partial: boolean;
  holdings: Holding[];
  at?: number;
};
export const modes = ["safe", "balanced", "degen"] as const;
export type Mode = (typeof modes)[number];
export type Me = {
  mode: Mode | null;
  address: string;
  handle: string | null;
  currency: string;
  stocks: boolean;
  region: boolean;
};
export type Contact = {
  label: string;
  address: string;
  source: string;
  sns: string | null;
};
export type Recipient = {
  address: string;
  source: string;
  isFirstTime: boolean;
};
export type Pool = {
  address: string;
  title: string;
  creator: string;
  recipient: string;
  goal: string;
  deadline: number;
  raised: string;
  state: string;
  members: {
    address: string;
    name: string;
    amount: string;
    refunded: boolean;
  }[];
  price: Price;
};
export type Review = {
  id: string;
  transaction: string;
  title: string;
  summary: string;
  fee: string;
  note?: string;
  recipient?: Recipient;
  at?: number;
  warning?: string;
};
export type Completed = {
  signature: string;
  orderId?: string;
  pool?: string;
  more?: boolean;
};
export type Order = { id: string; summary: string; state: string };
export type Activity = {
  signature: string;
  kind: string;
  description: string;
  counterparty?: string;
  created: string;
};
export type IntentPlan = {
  id: string;
  summary: string;
  at: number;
  trigger: boolean;
};
export type SpendLimits = { perAction: number; daily: number };
export type AgentPreview = {
  title: string;
  rows: [string, string][];
  message?: string;
  stable?: number;
  at?: number;
  limits?: SpendLimits;
  blocked?: string;
};
export const currencySchema = z.enum(["idr", "usd"]);
export const requestAmount = z.object({
  amount: amountSchema,
  currency: currencySchema.default("idr"),
});
export const transferSchema = requestAmount.extend({
  query: z.string().max(100),
  asset: z.string().max(100),
  note: z.string().trim().max(100).optional(),
  expected: z.string(),
  purchase: z.string().max(128).optional(),
});
export const tradeSchema = requestAmount.extend({
  asset: z.string(),
  side: z.enum(["buy", "sell"]),
});
export const rupiahSchema = amountSchema.refine(
  (v) => /^\d+$/.test(v),
  "Use whole rupiah",
);

export const poolSchema = z.object({
  title: z.string().trim().min(1).max(54),
  goal: rupiahSchema,
  deadline: z.number().int().positive(),
  recipient: z.string().max(100),
  invites: z.array(z.string().trim().max(21)).max(20),
});
export function checkPrice(
  input: string,
  output: string,
  quote: number,
  guard: number,
) {
  if (
    !Number.isFinite(guard) ||
    guard < 0 ||
    guard > 300 ||
    !Number.isFinite(quote) ||
    quote <= 0
  )
    return false;
  return new Decimal(input)
    .div(output)
    .div(quote)
    .minus(1)
    .abs()
    .mul(10000)
    .lte(guard);
}
export const intentSchema = z.object({
  kind: z.enum([
    "buy",
    "sell",
    "price",
    "send",
    "gift",
    "create",
    "contribute",
    "release",
    "refund",
    "cancel",
    "allocate",
    "unsupported",
  ]),
  asset: z.string(),
  amount: z.number().nullable(),
  currency: z.enum(["idr", "usd", "token", "percent"]).nullable(),
  takeProfit: z.number().nullable(),
  stopLoss: z.number().nullable(),
  buyDrop: z.number().nullable(),
  targetUsd: z.number().nullable(),
  days: z.number().nullable(),
  clarify: z.string().nullable(),
});
export type Intent = z.infer<typeof intentSchema>;
export function validateIntent(i: Intent) {
  if (i.kind !== "buy" && i.kind !== "sell") return false;
  if (!i.currency || !i.amount || i.amount <= 0 || !Number.isFinite(i.amount))
    return false;
  if (i.kind === "buy" && (i.currency === "token" || i.currency === "percent"))
    return false;
  if (i.currency === "percent" && i.amount > 100) return false;
  if (i.takeProfit !== null && (i.takeProfit < 1 || i.takeProfit > 500))
    return false;
  if (i.stopLoss !== null && (i.stopLoss < 1 || i.stopLoss > 95)) return false;
  if (
    i.buyDrop !== null &&
    (i.kind !== "buy" || i.buyDrop <= 0 || i.buyDrop > 80)
  )
    return false;
  if (
    (i.buyDrop !== null || i.targetUsd !== null) &&
    (i.takeProfit !== null || i.stopLoss !== null)
  )
    return false;
  if (i.targetUsd !== null && (i.targetUsd <= 0 || i.buyDrop !== null))
    return false;
  return (
    i.days === null || (Number.isInteger(i.days) && i.days > 0 && i.days <= 90)
  );
}
export type AgentResult = {
  preview?: AgentPreview;
  follow?: boolean;
  message?: string;
  send?: boolean;
  plan?: IntentPlan;
  at?: number;
  choices?: Market[];
};

// Accept the grouped form people paste from Indonesian banking apps.
export function amountText(value: string, currency: string) {
  if (currency === "idr") {
    const text = value.trim().replace(/^Rp\s*/i, "");
    return /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replaceAll(".", "") : text;
  }
  return value.replace(",", ".");
}
