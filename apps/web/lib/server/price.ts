import { one, sql } from "./db";
import "server-only";
import { z } from "zod";
import { assets, type Price, quotesSchema } from "@arunika/shared";
import { Busy, NeedsKey, Problem, requireEnv } from "./errors";

type Cached = { expires: number; value: unknown };
const cache = new Map<string, Cached>();
let blockedUntil = 0;
const waitSeconds = () =>
  Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000));
const pending = new Map<string, Promise<unknown>>();
const plan = z
  .enum(["public", "demo", "pro"])
  .parse(process.env.COINGECKO_PLAN || "public");
export const keyedPrices = plan !== "public";
// Analyst and above: top holders, top movers, the pool screener and the price stream.
export const paidPlan = plan === "pro";
export const ttl = z.coerce
  .number()
  .int()
  .min(10)
  .max(600)
  .parse(process.env.PRICE_TTL_SECONDS || (plan === "demo" ? 300 : 60));
export async function gecko<T>(
  path: string,
  schema: z.ZodType<T>,
  seconds = ttl,
): Promise<T> {
  const cacheKey = plan + ":" + path;
  const apiKey =
    plan === "public" ? undefined : requireEnv("COINGECKO_API_KEY");
  const saved = cache.get(path);
  if (saved && saved.expires > Date.now()) return schema.parse(saved.value);
  async function load() {
    if (process.env.DATABASE_URL) {
      const record = await one<{ payload: unknown }>(
        sql`select payload from prices where key=${cacheKey} and expires>now()`,
      ).catch(() => undefined);
      if (record) return schema.parse(record.payload);
    }
    const pro = plan === "pro";
    const headers: Record<string, string> = {};
    if (apiKey)
      headers[pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = apiKey;
    const url =
      "https://" + (pro ? "pro-api" : "api") + ".coingecko.com/api/v3/" + path;
    if (Date.now() < blockedUntil) throw new Busy(waitSeconds());
    const response = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(7500),
    });
    if (response.status === 429) {
      const delay = response.headers.get("retry-after");
      const until =
        delay && /^\d+$/.test(delay)
          ? Date.now() + Number(delay) * 1000
          : Date.parse(delay || "");
      blockedUntil = Math.max(
        blockedUntil,
        until > Date.now() ? until : Date.now() + 60000,
      );
      throw new Busy(waitSeconds());
    }
    // The keyless tier refuses most onchain endpoints outright.
    if (!apiKey && (response.status === 401 || response.status === 403))
      throw new NeedsKey();
    if (!response.ok)
      throw new Problem("Prices are unavailable. Please retry shortly.", 503);
    const value = schema.parse(await response.json());
    if (process.env.DATABASE_URL)
      await one(
        sql`insert into prices values(${cacheKey},${JSON.stringify(value)}::jsonb,now()+${seconds}*interval '1 second') on conflict(key) do update set payload=excluded.payload,expires=excluded.expires`,
      ).catch(() => undefined);
    if (cache.size >= 250) cache.delete(cache.keys().next().value!);
    cache.set(path, { expires: Date.now() + seconds * 1000, value });
    return value;
  }
  if (!pending.has(path))
    pending.set(
      path,
      load().finally(() => pending.delete(path)),
    );
  return schema.parse(await pending.get(path));
}
export async function prices(
  ids: string[],
  currency = "idr",
): Promise<Price[]> {
  if (!ids.length) return [];
  const list = Array.from(new Set(ids)).sort().join(",");
  const result = await gecko(
    "simple/price?ids=" +
      encodeURIComponent(list) +
      "&vs_currencies=" +
      Array.from(new Set([currency, "usd"])).join(",") +
      "&include_24hr_change=true&include_last_updated_at=true",
    z.record(z.string(), z.record(z.string(), z.number().nullable())),
  );
  return quotesSchema.parse(
    ids.flatMap((id) => {
      const row = result[id];
      if (!row?.[currency] || !row.usd || !row.last_updated_at) return [];
      return [
        {
          id,
          value: row[currency],
          usd: row.usd,
          change: row[currency + "_24h_change"] ?? null,
          lastUpdatedAt: row.last_updated_at * 1000,
          source: "coingecko",
        },
      ];
    }),
  );
}
export const publicPrices = () => prices(assets.map((a) => a.id));
export async function currentPrice(id: string, currency = "idr") {
  const [price] = await prices([id], currency);
  if (
    !price ||
    Date.now() - price.lastUpdatedAt > Math.max(600, ttl * 2) * 1000
  )
    throw new Problem("Fresh price unavailable. Please try again.", 503);
  return price;
}
