import "server-only";
import { iconURL } from "../icons";
import { z } from "zod";
import bs58 from "bs58";
import { sol } from "@arunika/shared";
import {
  limits,
  type Mode,
  type Contract,
  type Tab,
  type Token,
  type TokenDetail,
  type MarketPage,
} from "../explore";
import { coinDirectory } from "./assets";
import { gecko } from "./price";
import { Problem } from "./errors";

export const coinId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,149}$/);
export const solanaAddress = z
  .string()
  .refine(
    (value) =>
      /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) &&
      bs58.decode(value).length === 32,
  );
export function parseContract(value: string): Contract | null {
  return solanaAddress.safeParse(value).success
    ? { network: "solana", address: value }
    : null;
}
const maybe = z
  .number()
  .nullish()
  .transform((n) => n ?? null);
const quote = z.object({
  id: z.string(),
  name: z.string(),
  symbol: z.string(),
  image: z.string().nullish(),
  current_price: maybe,
  market_cap: maybe,
  market_cap_rank: maybe,
  total_volume: maybe,
  high_24h: maybe,
  low_24h: maybe,
  price_change_percentage_24h: maybe,
  price_change_percentage_7d_in_currency: maybe,
  price_change_percentage_30d_in_currency: maybe,
  fully_diluted_valuation: maybe,
  circulating_supply: maybe,
  max_supply: maybe,
  ath: maybe,
  sparkline_in_7d: z
    .object({ price: z.array(z.number().nullable()) })
    .nullish(),
  last_updated: z.string().nullish(),
});
function normalize(item: z.output<typeof quote>, currency: string): Token {
  const points = item.sparkline_in_7d?.price.filter((n) => n != null) ?? [];
  return {
    id: item.id,
    currency,
    symbol: item.symbol.toUpperCase(),
    name: item.name,
    image: iconURL(item.image),
    rank: item.market_cap_rank,
    price: item.current_price,
    cap: item.market_cap,
    volume: item.total_volume,
    change: item.price_change_percentage_24h,
    weekly: item.price_change_percentage_7d_in_currency,
    monthly: item.price_change_percentage_30d_in_currency,
    fdv: item.fully_diluted_valuation,
    high: item.high_24h,
    low: item.low_24h,
    supply: item.circulating_supply,
    maxSupply: item.max_supply,
    ath: item.ath,
    at: item.last_updated ? Date.parse(item.last_updated) : null,
    spark: points.filter((_, i) => i % 4 === 0 || i === points.length - 1),
  };
}

async function quotes(currency: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams({
    vs_currency: currency,
    order: "market_cap_desc",
    per_page: "25",
    ...params,
    price_change_percentage: "7d,30d",
    sparkline: "true",
  });
  return (await gecko("coins/markets?" + query, z.array(quote), 120)).map(
    (item) => normalize(item, currency),
  );
}
export function ranked<T extends Pick<Token, "rank">>(items: T[], mode: Mode) {
  if (mode === "degen") return items;
  // CoinGecko reports global ranks. Take the first N after filtering to Solana.
  return items
    .filter(({ rank }) => rank !== null && rank > 0)
    .sort((a, b) => Number(a.rank) - Number(b.rank))
    .slice(0, limits[mode]);
}

type Directory = Awaited<ReturnType<typeof coinDirectory>>;
export function tokenContract(
  id: string,
  directory: Directory,
): Contract | null {
  if (id === "solana") return { network: "solana", address: sol };
  const mint = directory.find((token) => token.id === id)?.platforms?.solana;
  return mint ? parseContract(mint) : null;
}

async function solanaMarkets(currency: string, mode: Mode, page = 1) {
  const count = mode === "degen" ? 25 : 50;
  const [markets, directory] = await Promise.all([
    quotes(currency, {
      category: "solana-ecosystem",
      per_page: String(count),
      page: String(page),
    }),
    coinDirectory(),
  ]);
  const wanted = new Set(markets.map((item) => item.id));
  const mints = new Map([["solana", sol]]);
  for (const { id, platforms } of directory) {
    if (
      !wanted.has(id) ||
      !platforms?.solana ||
      id === "solana" ||
      id.endsWith("-xstock")
    )
      continue;
    const contract = parseContract(platforms.solana);
    if (contract) mints.set(id, contract.address);
  }
  const items = ranked(
    markets.filter((item) => mints.has(item.id)),
    mode,
  );
  return {
    items,
    mints,
    more: mode === "degen" && markets.length === count,
  };
}

async function securities(
  currency: string,
  mode: Mode,
  tab: "funds" | "stocks",
) {
  const [xstocks, etfs, listed] = await Promise.all([
    quotes(currency, { category: "xstocks-ecosystem", per_page: "250" }),
    gecko(
      "coins/markets?vs_currency=usd&category=tokenized-exchange-traded-funds-etfs&per_page=250",
      z.array(z.object({ id: z.string() })),
      3600,
    ),
    coinDirectory(),
  ]);
  const mints = new Set(
    listed.filter((c) => c.platforms?.solana).map((c) => c.id),
  );
  const funds = new Set(etfs.map((c) => c.id));
  return xstocks.filter(
    (c) =>
      mints.has(c.id) &&
      c.id.endsWith("-xstock") &&
      !c.id.startsWith("wrapped-") &&
      (mode !== "safe" || c.symbol !== "TQQQX") &&
      funds.has(c.id) === (tab === "funds"),
  );
}
export async function marketPage(
  mode: Mode,
  tab: Exclude<Tab, "pools">,
  currency: string,
  page: number,
  q: string,
): Promise<MarketPage> {
  const match = (item: Token) =>
    [item.name, item.symbol, item.id].some((s) =>
      s.toLowerCase().includes(q.toLowerCase()),
    );
  if (tab !== "crypto")
    return {
      items: (await securities(currency, mode, tab)).filter(match),
      more: false,
    };
  if (mode !== "degen" || !q) {
    const { items, more } = await solanaMarkets(currency, mode, page);
    return { items: items.filter(match), more };
  }
  const directory = await coinDirectory();
  const idsOnSolana = new Set(
    directory.filter((c) => c.platforms?.solana).map((c) => c.id),
  );
  idsOnSolana.add("solana");
  const results = await gecko(
    "search?query=" + encodeURIComponent(q.toLowerCase()),
    z.object({ coins: z.array(z.object({ id: z.string() })) }),
    300,
  );
  const ids = results.coins
    .map((c) => c.id)
    .filter(
      (id) =>
        coinId.safeParse(id).success &&
        idsOnSolana.has(id) &&
        !id.endsWith("-xstock"),
    );
  const group = ids.slice((page - 1) * 25, page * 25);
  return {
    items: group.length ? await quotes(currency, { ids: group.join(",") }) : [],
    more: ids.length > page * 25,
  };
}

export async function tokenDetail(
  id: string,
  currency: string,
): Promise<TokenDetail> {
  const [[item], directory] = await Promise.all([
    quotes(currency, { ids: id }),
    coinDirectory(),
  ]);
  const contract = tokenContract(id, directory);
  if (!item || !contract) throw new Problem("Solana token unavailable.", 404);
  return {
    ...item,
    contract,
    wrapped: id === "solana",
    stock: id.endsWith("-xstock"),
    currency,
  };
}
export async function approvedPairs(mode: Exclude<Mode, "degen">) {
  const { items, mints } = await solanaMarkets("usd", mode);
  return new Set(items.flatMap((item) => mints.get(item.id) ?? []));
}
export async function insights(id: string) {
  const result = await gecko(
    "insights?coin_id=" + id + "&per_page=3",
    z.array(
      z.object({
        title: z.string(),
        description: z.string(),
        posted_at: z.string(),
        related_coin_ids: z.array(z.string()),
      }),
    ),
    900,
  );
  return result.filter((i) => i.related_coin_ids.includes(id));
}
