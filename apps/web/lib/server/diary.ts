import "server-only";
import Decimal from "decimal.js";
import { z } from "zod";
import { assets, type Price } from "@arunika/shared";
import type { Category, Diary } from "../diary";
import { rows, sql } from "./db";
import { currentPrice, gecko, prices } from "./price";

export type Cashflow = {
  category: Category;
  usd?: string;
  idr?: string;
};

export function valuation(quantity: Decimal, price: Price, currency: string) {
  return {
    usd: quantity.mul(price.usd).toFixed(),
    idr: currency === "idr" ? quantity.mul(price.value).toFixed() : undefined,
  };
}

type RecordRow = {
  kind: string;
  signature: string;
  created: string;
  description: string;
  cashflow: Cashflow | null;
};

// Older confirmations only stored the formatted estimate. Match the generated
// payment prefix strictly, never a user-entered gift note or a pool goal.
export function legacyValue(
  kind: string,
  description: string,
): Cashflow | undefined {
  if (!["send", "gift", "receive", "contribute", "refund"].includes(kind))
    return;
  const incoming = /^(Gift|Received) from @\w+ · /.exec(description);
  if ((kind === "receive") !== !!incoming) return;
  const match =
    /^\d+(?:\.\d+)? [^\s]+ ≈ (?:Rp(\d{1,3}(?:\.\d{3})*(?:,\d+)?)|\$(\d{1,3}(?:,\d{3})*\.\d+))(?: · |$)/.exec(
      description.slice(incoming?.[0].length ?? 0),
    );
  if (!match) return;
  const category =
    incoming?.[1] === "Gift" ? "giftReceived" : (kind as Category);
  return match[1]
    ? { category, idr: match[1].replaceAll(".", "").replace(",", ".") }
    : { category, usd: match[2].replaceAll(",", "") };
}

// The asset amount at the start of a generated payment summary, after the
// sender prefix of a received payment: "0.5 SOL ≈ Rp…" or "Received from @a · 0.5 SOL".
export function movedAsset(description: string) {
  const body = description.replace(/^(Gift|Received) from @\w+ · /, "");
  const match = /^(\d+(?:\.\d+)?) ([A-Za-z]+)(?: |$)/.exec(body);
  const asset = assets.find((a) => a.symbol === match?.[2]);
  if (!match || !asset || asset.id === "usd-coin") return null;
  return { id: asset.id, quantity: new Decimal(match[1]) };
}
function categoryOf(kind: string, description: string): Category | null {
  if (kind === "receive")
    return description.startsWith("Gift from @") ? "giftReceived" : "receive";
  return ["send", "gift", "contribute", "refund", "payout"].includes(kind)
    ? (kind as Category)
    : null;
}
// CoinGecko's daily snapshot at 00:00 UTC on the payment's date.
async function priceOn(id: string, created: string, currency: string) {
  const day = new Date(created).toISOString().slice(0, 10);
  const result = await gecko(
    "coins/" + id + "/history?date=" + day + "&localization=false",
    z.object({
      market_data: z.object({
        current_price: z.record(z.string(), z.number()),
      }),
    }),
    86400,
  );
  const price = result.market_data.current_price[currency];
  if (!price) throw new Error("No historical price");
  return new Decimal(price);
}

export async function readDiary(
  owner: string,
  month: string,
  currency: string,
): Promise<Diary> {
  const first =
    z
      .string()
      .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
      .parse(month) + "-01";
  const payments = await rows<RecordRow>(sql`
    select signature,kind,description,created,cashflow from activity
    where owner=${owner}
      and created >= (${first}::date::timestamp at time zone 'Asia/Jakarta')
      and created < ((${first}::date + interval '1 month') at time zone 'Asia/Jakarta')
      and (cashflow is not null or kind in ('send','gift','receive','contribute','refund'))
    order by created desc`);
  const diary: Diary = { currency, entries: [], missing: 0, converted: false };
  // Use a common USDC quote to convert only when the original rate is absent.
  const rates = new Map<string, Promise<Price>>();
  function rate(code: string) {
    if (!rates.has(code)) rates.set(code, currentPrice("usd-coin", code));
    return rates.get(code)!;
  }
  let lookups = 0;
  for (const { cashflow, kind, ...item } of payments) {
    const flow = cashflow ?? legacyValue(kind, item.description);
    if (!flow || !Number(flow.usd ?? flow.idr)) {
      // Value old payments of a listed asset with the price on that day.
      const moved = movedAsset(item.description);
      const category = categoryOf(kind, item.description);
      if (moved && category && lookups++ < 20) {
        const price = await priceOn(moved.id, item.created, currency).catch(
          () => null,
        );
        if (price) {
          diary.entries.push({
            ...item,
            category,
            amount: moved.quantity.mul(price).toFixed(),
            historical: true,
          });
          continue;
        }
      }
      diary.missing++;
      continue;
    }
    let amount =
      currency === "idr" ? flow.idr : currency === "usd" ? flow.usd : undefined;
    if (!amount) {
      let usd = new Decimal(flow.usd ?? 0);
      if (!flow.usd) {
        const idr = await rate("idr");
        usd = new Decimal(flow.idr!).mul(idr.usd).div(idr.value);
      }
      if (currency !== "usd") {
        const target = await rate(currency);
        usd = usd.mul(target.value).div(target.usd);
      }
      amount = usd.toFixed();
      diary.converted = true;
    }
    diary.entries.push({ ...item, category: flow.category, amount });
  }
  // Then and now: the same amount of SOL, BTC or JUP at today's price.
  const held = diary.entries.flatMap((entry) => {
    const moved = movedAsset(entry.description);
    return moved ? [{ entry, ...moved }] : [];
  });
  if (held.length) {
    const quotes = await prices(
      [...new Set(held.map((h) => h.id))],
      currency,
    ).catch(() => []);
    for (const { entry, id, quantity } of held) {
      const quote = quotes.find((q) => q.id === id);
      if (quote) entry.today = quantity.mul(quote.value).toFixed();
    }
  }
  return diary;
}
