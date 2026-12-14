import { iconURL } from "../icons";
import "server-only";
import { candleSeries, type LiquidityMove } from "../market-history";
import { z } from "zod";
import { mainnetUsdc, sol } from "@arunika/shared";
import type {
  Contract,
  DexPool,
  Holder,
  Mode,
  PoolOrder,
  PoolPage,
  PoolSide,
  Security,
  TokenDetail,
  Trade,
} from "../explore";
import { solanaAddress, approvedPairs, coinId } from "./catalog";
import { registry } from "./assets";
import { gecko, paidPlan } from "./price";
import { Problem } from "./errors";

const root = "onchain/networks/solana/";
const include = "include=base_token,quote_token,dex";
const details =
  include + "&include_volume_breakdown=true&include_composition=true";
const numeric = z.union([z.string().trim().min(1), z.number()]).nullish();
function number(v: z.infer<typeof numeric>) {
  if (v == null || !Number.isFinite(Number(v))) return null;
  return Number(v);
}
const daily = z.object({ h24: numeric }).nullish();
const relation = z.object({ data: z.object({ id: z.string() }) });
const pool = z.object({
  attributes: z.object({
    address: z.string(),
    name: z.string(),
    pool_created_at: z.string().nullish(),
    pool_fee_percentage: numeric,
    reserve_in_usd: numeric,
    locked_liquidity_percentage: numeric,
    base_token_balance: numeric,
    quote_token_balance: numeric,
    base_token_liquidity_usd: numeric,
    quote_token_liquidity_usd: numeric,
    price_change_percentage: daily,
    volume_usd: daily,
    net_buy_volume_usd: daily,
    transactions: z
      .object({
        h24: z
          .object({ buys: numeric, sells: numeric, unique_traders: numeric })
          .nullish(),
      })
      .nullish(),
  }),
  relationships: z.object({
    base_token: relation,
    quote_token: relation,
    dex: relation,
  }),
});
const membership = z.array(
  z.object({
    id: z.string(),
    attributes: z.object({
      name: z.string().nullish(),
      symbol: z.string().nullish(),
      address: z.string().nullish(),
      image_url: z.string().nullish(),
      coingecko_coin_id: z.string().nullish(),
    }),
  }),
);
const pools = z.object({ data: z.array(pool), included: membership });

function unpack(feed: z.infer<typeof pools>): DexPool[] {
  const index = new Map(feed.included.map((c) => [c.id, c.attributes]));
  return feed.data.flatMap(({ attributes: a, relationships: r }) => {
    const side = (key: "base_token" | "quote_token"): PoolSide | null => {
      const token = index.get(r[key].data.id);
      if (!token?.address || !solanaAddress.safeParse(token.address).success)
        return null;
      return {
        address: token.address,
        symbol: token.symbol ?? "?",
        image: iconURL(token.image_url),
        id: coinId.safeParse(token.coingecko_coin_id).success
          ? (token.coingecko_coin_id ?? null)
          : null,
        value: number(
          key === "base_token"
            ? a.base_token_liquidity_usd
            : a.quote_token_liquidity_usd,
        ),
        balance: number(
          key === "base_token" ? a.base_token_balance : a.quote_token_balance,
        ),
      };
    };
    const base = side("base_token"),
      quote = side("quote_token");
    if (!base || !quote || !solanaAddress.safeParse(a.address).success)
      return [];
    const daily = a.transactions?.h24;
    return [
      {
        network: "solana",
        dexId: r.dex.data.id,
        address: a.address,
        name: a.name,
        base,
        quote,
        dex: index.get(r.dex.data.id)?.name ?? r.dex.data.id,
        hasLiquidityEvents: ["pumpswap", "meteora-damm-v2"].includes(
          r.dex.data.id,
        ),
        created: a.pool_created_at ?? null,
        liquidity: number(a.reserve_in_usd),
        volume: number(a.volume_usd?.h24),
        change: number(a.price_change_percentage?.h24),
        fee: number(a.pool_fee_percentage),
        netBuy: number(a.net_buy_volume_usd?.h24),
        buys: number(daily?.buys),
        sells: number(daily?.sells),
        traders: number(daily?.unique_traders),
        locked: number(a.locked_liquidity_percentage),
      },
    ];
  });
}

export function allowsPair(
  item: Pick<DexPool, "name" | "liquidity"> & {
    base: { address: string };
    quote: { address: string };
  },
  mode: Exclude<Mode, "degen">,
  allowed: Set<string>,
) {
  return (
    (item.liquidity ?? 0) >= (mode === "safe" ? 1000000 : 100000) &&
    allowed.has(item.base.address) &&
    allowed.has(item.quote.address) &&
    item.name.split("/").length === 2
  );
}

async function expanded(items: DexPool[]) {
  if (!items.length) return items;
  const response = await gecko(
    root +
      "pools/multi/" +
      items.map((p) => p.address).join(",") +
      "?" +
      details,
    pools,
    120,
  );
  const enriched = new Map(unpack(response).map((p) => [p.address, p]));
  return items.map((p) => enriched.get(p.address) ?? p);
}

// Megafilter: trending Solana pools whose base token has a GT Score of 75+,
// a CoinGecko listing, real liquidity and recent volume.
const screener =
  "onchain/pools/megafilter?networks=solana&checks=good_gt_score,on_coingecko" +
  "&reserve_in_usd_min=50000&h24_volume_usd_min=25000&sort=h6_trending&";

export async function poolPage({
  mode,
  order,
  page,
  q,
  token,
}: {
  mode: Mode;
  order: PoolOrder;
  page: number;
  q: string;
  token?: string;
}): Promise<PoolPage> {
  // Start with liquid reference pairs, then verify BOTH addresses against the current ranking.

  const target = token ?? (mode === "degen" ? undefined : sol);
  if (!target && !q && order === "screened" && !paidPlan)
    throw new Problem("The pool screener needs a CoinGecko Analyst key.", 503);
  const path = target
    ? root + "tokens/" + target + "/pools?"
    : q
      ? "onchain/search/pools?network=solana&query=" +
        encodeURIComponent(q) +
        "&"
      : order === "screened"
        ? screener
        : root +
          { top: "pools", new: "new_pools", trending: "trending_pools" }[
            order
          ] +
          "?";
  const [raw, approved] = await Promise.all([
    gecko(path + include + "&page=" + page, pools, 120),
    mode === "degen" ? null : approvedPairs(mode),
  ]);
  const items = unpack(raw).filter((p) => {
    if (mode !== "degen" && approved && !allowsPair(p, mode, approved))
      return false;
    return (
      !q ||
      mode === "degen" ||
      (p.name + " " + p.dex).toLowerCase().includes(q.toLowerCase())
    );
  });
  const more = raw.data.length === 20;
  try {
    const enriched = await expanded(items);
    const checked =
      mode === "degen" || !approved
        ? enriched
        : enriched.filter((p) => allowsPair(p, mode, approved));
    return { items: checked, more, partial: false };
  } catch {
    return { items, more, partial: true };
  }
}

export async function poolDetail({ address }: Contract) {
  const result = await gecko(
    root + "pools/" + address + "?" + details,
    z.object({ data: pool, included: membership }),
    120,
  );
  const [item] = unpack({
    data: [result.data],
    included: result.included,
  });
  if (!item) throw new Problem("Pool unavailable.", 404);
  return item;
}

// Top holders is an Analyst feature and in beta. Missing data stays null.
export async function topHolders({
  address,
}: Contract): Promise<{ top10: number; largest: Holder[] } | null> {
  if (!paidPlan) return null;
  const result = await gecko(
    root + "tokens/" + address + "/top_holders?holders=10",
    z.object({
      data: z.object({
        attributes: z.object({
          holders: z.array(
            z.object({
              address: z.string(),
              label: z.string().nullish(),
              percentage: numeric,
            }),
          ),
        }),
      }),
    }),
    900,
  );
  const holders = result.data.attributes.holders.slice(0, 10);
  if (!holders.length) return null;
  const top10 = holders.reduce(
    (sum, h) => sum + (number(h.percentage) ?? 0),
    0,
  );
  return {
    top10: Math.min(100, Math.round(top10 * 10) / 10),
    largest: holders.slice(0, 3).map((h) => ({
      address: h.address,
      label: h.label?.slice(0, 60) ?? null,
      percent: number(h.percentage),
    })),
  };
}

export async function tokenSecurity(contract: Contract): Promise<Security> {
  const { address } = contract;
  const holders = topHolders(contract).catch(() => null);
  const result = await gecko(
    root + "tokens/" + address + "/info",
    z.object({
      data: z.object({
        attributes: z.object({
          gt_score: numeric,
          gt_verified: z.boolean().nullish(),
          is_honeypot: z.union([z.boolean(), z.literal("unknown")]).nullish(),
          holders: z.object({ count: numeric }).nullish(),
          mint_authority: z.string().nullish(),
          freeze_authority: z.string().nullish(),
        }),
      }),
    }),
    600,
  );
  const a = result.data.attributes;
  const score = number(a.gt_score);
  return {
    score: score !== null && score >= 0 && score <= 100 ? score : null,
    holders: number(a.holders?.count),
    mint: a.mint_authority ?? null,
    freeze: a.freeze_authority ?? null,
    honeypot: typeof a.is_honeypot === "boolean" ? a.is_honeypot : null,
    verified: a.gt_verified ?? null,
    top10: (await holders)?.top10 ?? null,
  };
}

// Pool liquidity can be inflated by a worthless token on one side. Measure a
// pool only by its SOL, USDC or USDT side, which has a real price.
const trusted = new Set([
  sol,
  mainnetUsdc,
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);
export function pairedDepth(pool: DexPool, mint: string) {
  const other =
    pool.base.address === mint
      ? pool.quote
      : pool.quote.address === mint
        ? pool.base
        : null;
  if (!other || !trusted.has(other.address) || other.address === mint)
    return null;
  return other.value;
}
// The deepest real market for a mint, where whale trades are most visible.
export async function deepestPool(mint: string) {
  const { items } = await poolPage({
    mode: "degen",
    order: "top",
    page: 1,
    q: "",
    token: mint,
  });
  return (
    items
      .map((pool) => ({ pool, depth: pairedDepth(pool, mint) }))
      .filter((p) => p.depth !== null && p.depth > 0)
      .sort((a, b) => b.depth! - a.depth!)[0]?.pool ?? null
  );
}

const signature = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
// Trades in the last 24 hours at or above a USD size. Buy and sell are from the
// point of view of `token`, so a SOL holder sees SOL sells in a SOL/USDC pool.
export async function largeTrades(
  { address }: Contract,
  minUsd: number,
  token?: string,
): Promise<Trade[]> {
  const result = await gecko(
    root +
      "pools/" +
      address +
      "/trades?trade_volume_in_usd_greater_than=" +
      Math.max(0, Math.round(minUsd)) +
      (token ? "&token=" + token : ""),
    z.object({
      data: z.array(
        z.object({
          attributes: z.object({
            block_timestamp: z.iso.datetime({ offset: true }),
            kind: z.enum(["buy", "sell"]),
            volume_in_usd: numeric,
            tx_hash: z.string(),
            tx_from_address: z.string().nullish(),
          }),
        }),
      ),
    }),
    60,
  );
  return result.data
    .flatMap(({ attributes: a }) => {
      const usd = number(a.volume_in_usd);
      if (usd === null || !signature.test(a.tx_hash)) return [];
      return [
        {
          kind: a.kind,
          usd,
          at: Date.parse(a.block_timestamp),
          tx: a.tx_hash,
          wallet:
            a.tx_from_address &&
            solanaAddress.safeParse(a.tx_from_address).success
              ? a.tx_from_address
              : null,
        },
      ];
    })
    .sort((a, b) => b.at - a.at);
}

// Unlisted contracts have DEX data in USD, without a global ranking or a CoinGecko coin ID.
export async function contractDetail(contract: Contract): Promise<TokenDetail> {
  const { address } = contract;
  const result = await gecko(
    root + "tokens/" + address,
    z.object({
      data: z.object({
        attributes: z.object({
          name: z.string(),
          symbol: z.string(),
          coingecko_coin_id: z.string().nullish(),
          image_url: z.string().nullish(),
          price_usd: numeric,
          market_cap_usd: numeric,
          fdv_usd: numeric,
          volume_usd: daily,
        }),
      }),
    }),
    120,
  );
  const a = result.data.attributes;
  // Address lookups must retain the same trade restrictions as listed xStocks.
  const id =
    a.coingecko_coin_id ??
    (await registry()).find((token) => token.platforms?.solana === address)?.id;
  return {
    contract,
    stock: id?.endsWith("-xstock") ?? false,
    currency: "usd",
    id: address,
    name: a.name,
    symbol: a.symbol,
    image: iconURL(a.image_url),
    price: number(a.price_usd),
    volume: number(a.volume_usd?.h24),
    cap: number(a.market_cap_usd),
    fdv: number(a.fdv_usd),
    wrapped: false,
    change: null,
    weekly: null,
    monthly: null,
    rank: null,
    spark: [],
    ath: null,
    at: null,
    supply: null,
    maxSupply: null,
    low: null,
    high: null,
  };
}

const timeframes = {
  "1": "minute?aggregate=15&limit=96",
  "7": "hour?aggregate=1&limit=168",
  "30": "day?aggregate=1&limit=30",
} as const;
const candle = z.tuple([
  z.number().int().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
  z.number().nonnegative(),
]);
export async function dexHistory(
  { address }: Contract,
  source: "pools" | "tokens",
  days: string,
) {
  if (days !== "1" && days !== "7" && days !== "30")
    throw new Problem("Invalid chart period.");
  const response = await gecko(
    root +
      source +
      "/" +
      address +
      "/ohlcv/" +
      timeframes[days] +
      "&currency=usd&include_empty_intervals=true",
    z.object({
      data: z.object({ attributes: z.object({ ohlcv_list: z.array(candle) }) }),
    }),
    days === "1" ? 120 : 300,
  );
  return {
    ...candleSeries(response.data.attributes.ohlcv_list),
    asOf: Date.now(),
  };
}

const liquidity = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        block_timestamp: z.iso.datetime({ offset: true }),
        kind: z.enum(["add", "remove"]),
        volume_in_usd: numeric,
      }),
    }),
  ),
});
export async function liquidityMoves(
  contract: Contract,
): Promise<LiquidityMove[]> {
  const pool = await poolDetail(contract);
  if (!pool.hasLiquidityEvents)
    throw new Problem("Liquidity events unavailable for this DEX.", 404);
  const result = await gecko(
    root + "pools/" + contract.address + "/liquidity_events?per_page=20",
    liquidity,
    120,
  );
  return result.data
    .map(({ attributes: a }) => ({
      at: Date.parse(a.block_timestamp),
      kind: a.kind,
      usd: number(a.volume_in_usd),
    }))
    .sort((a, b) => b.at - a.at);
}
