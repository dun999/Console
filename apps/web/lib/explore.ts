export { modes, type Mode } from "@arunika/shared";
export const limits = { safe: 10, balanced: 25 } as const;
export const tabs = ["crypto", "stocks", "funds", "pools"] as const;
export type Tab = (typeof tabs)[number];

export const poolOrders = ["top", "trending", "new", "screened"] as const;
export const views = ["top", "trending", "gainers", "losers"] as const;
export type View = (typeof views)[number];
export type PoolOrder = (typeof poolOrders)[number];
export type Contract = { network: "solana"; address: string };
export type Token = {
  currency: string;
  id: string;
  name: string;
  symbol: string;
  image: string | null;
  rank: number | null;
  price: number | null;
  change: number | null;
  weekly: number | null;
  monthly: number | null;
  cap: number | null;
  volume: number | null;
  fdv: number | null;
  high: number | null;
  low: number | null;
  supply: number | null;
  maxSupply: number | null;
  ath: number | null;
  at: number | null;
  spark: number[];
};
export type TokenDetail = Token & {
  contract: Contract | null;
  wrapped: boolean;
  stock: boolean;
};
export type Security = {
  score: number | null;
  holders: number | null;
  mint: string | null;
  freeze: string | null;
  honeypot: boolean | null;
  verified: boolean | null;
  // Share of supply in the ten largest wallets, from CoinGecko top holders.
  top10: number | null;
};
export type Holder = {
  address: string;
  label: string | null;
  percent: number | null;
};
type AlertCoin = { symbol: string; id: string | null; mint: string };
export type MarketAlert =
  | (AlertCoin & {
      kind: "trade";
      side: "buy" | "sell";
      usd: number;
      // Trade size as a share of the pool's liquidity, in percent.
      share: number | null;
      at: number;
      tx: string;
      pool: string;
      dex: string;
    })
  | (AlertCoin & { kind: "holders"; top10: number })
  | (AlertCoin & {
      kind: "authority";
      mintAuthority: boolean;
      freezeAuthority: boolean;
    });
export type Trade = {
  kind: "buy" | "sell";
  usd: number;
  at: number;
  tx: string;
  wallet: string | null;
};
export type PoolSide = {
  id: string | null;
  symbol: string;
  address: string;
  image: string | null;
  value: number | null;
  balance: number | null;
};
export type DexPool = Contract & {
  dex: string;
  dexId: string;
  hasLiquidityEvents: boolean;
  name: string;
  created: string | null;
  base: PoolSide;
  quote: PoolSide;
  liquidity: number | null;
  volume: number | null;
  fee: number | null;
  change: number | null;
  netBuy: number | null;
  buys: number | null;
  sells: number | null;
  traders: number | null;
  locked: number | null;
};
// Current holdings valued now and at the same amounts some days ago.
export type Performance = {
  windows: { days: number; then: number; now: number; change: number }[];
  currency: string;
};
export type Insight = { title: string; description: string; posted_at: string };
export type MarketPage = { items: Token[]; more: boolean };
export type PoolPage = { items: DexPool[]; more: boolean; partial: boolean };

export function grossFees({ fee, volume }: Pick<DexPool, "fee" | "volume">) {
  return fee == null || volume == null ? null : (volume * fee) / 100;
}

export function formatPrice(price: number | null, currency: string) {
  if (price === null) return "—";
  return new Intl.NumberFormat(currency === "idr" ? "id-ID" : "en-US", {
    style: "currency",
    currency,
    ...(price > 0 && price < (currency === "idr" ? 1 : 0.01)
      ? { maximumSignificantDigits: 4 }
      : { maximumFractionDigits: currency === "idr" ? 0 : 2 }),
  })
    .format(price)
    .replace(/\s/g, "");
}
