import "server-only";
import { z } from "zod";
import type { Mode } from "../explore";
import { gecko, keyedPrices } from "./price";
import snapshot from "./category-snapshot.json";

const ids = z.array(z.object({ id: z.string() }));
// Pages of 250 coins read per category. scripts/category-snapshot.mjs saves
// the same pages to category-snapshot.json.
const pages = {
  "meme-token": 4,
  "solana-meme-coins": 2,
  stablecoins: 1,
  "tokenized-products": 1,
} as const;
type Category = keyof typeof pages;
const saved: Record<Category, string[]> = snapshot.categories;

// Members of a CoinGecko category, largest market cap first. Without a key the
// saved lists stand in, so the small keyless allowance goes to prices. With a
// key they are the fallback when CoinGecko fails.
async function members(category: Category) {
  if (!keyedPrices) return new Set(saved[category]);
  const found = new Set<string>();
  try {
    for (let page = 1; page <= pages[category]; page++) {
      const list = await gecko(
        "coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&category=" +
          category +
          "&page=" +
          page,
        ids,
        21600,
      );
      for (const { id } of list) found.add(id);
      if (list.length < 250) break;
    }
  } catch {
    return new Set(saved[category]);
  }
  return found;
}

// Meme coins never appear as suggestions in Safe or Balanced mode.
export async function memeCoins() {
  const [all, solana] = await Promise.all([
    members("meme-token"),
    members("solana-meme-coins"),
  ]);
  return new Set([...all, ...solana]);
}

// Safe and Balanced list crypto, not meme coins, stablecoins or tokenized
// funds. USDC and USDT stay because they are the app's cash assets.
const cash = new Set(["usd-coin", "tether"]);
export async function hiddenIn(mode: Mode): Promise<Set<string>> {
  if (mode === "degen") return new Set();
  const [memes, stable, tokenized] = await Promise.all([
    memeCoins(),
    members("stablecoins"),
    members("tokenized-products"),
  ]);
  return new Set(
    [...memes, ...stable, ...tokenized].filter((id) => !cash.has(id)),
  );
}

// Response keys that are never coin ids, even when a coin shares the name.
const structural = new Set([
  "data",
  "result",
  "item",
  "items",
  "coins",
  "attributes",
  "prices",
  "market_data",
  "included",
]);
// Tool output from the MCP server has no fixed shape. Drop any list entry or
// keyed record that names a hidden coin, and count what was removed.
export function withoutCoins(value: unknown, hidden: Set<string>) {
  let removed = 0;
  const named = (node: unknown): boolean => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return false;
    const o = node as Record<string, unknown>;
    return [o.id, o.coin_id, o.coingecko_coin_id, o.api_symbol].some(
      (v) => typeof v === "string" && hidden.has(v),
    )
      ? true
      : !!o.item && named(o.item);
  };
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node))
      return node.flatMap((child) => {
        if (named(child)) {
          removed++;
          return [];
        }
        return [walk(child)];
      });
    if (!node || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node).flatMap(([key, child]) => {
        const record =
          hidden.has(key) && !structural.has(key) && typeof child === "object";
        if (record || named(child)) {
          removed++;
          return [];
        }
        return [[key, walk(child)]];
      }),
    );
  };
  return { value: walk(value), removed };
}
