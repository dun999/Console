import type { DexPool } from "./explore";
import { grossFees } from "./explore";

export type PriceSeries = {
  prices: [time: number, price: number][];
  volumes?: number[];
};
export type LiquidityMove = {
  at: number;
  kind: "add" | "remove";
  usd: number | null;
};
export type Candle = [number, number, number, number, number, number];

// The onchain feeds use descending timestamps in seconds. Coin charts use milliseconds.
export function candleSeries(rows: Candle[]): PriceSeries {
  const byTime = new Map(rows.map((row) => [row[0], row]));
  const candles = Array.from(byTime.values()).sort((a, b) => a[0] - b[0]);
  return {
    prices: candles.map(([time, , , , close]) => [time * 1000, close]),
    volumes: candles.map((c) => c[5]),
  };
}

const day = 86_400_000;
export function completeWeek(
  series: PriceSeries,
  created: string | null,
  now: number,
) {
  const today = Math.floor(now / day) * day;
  const start = today - 7 * day;
  if (!series.volumes || !created || !(Date.parse(created) <= start))
    return null;
  const byDay = new Map(
    series.prices.map(([time], i) => [time, series.volumes?.[i]]),
  );
  const volumes: number[] = [];
  for (let time = start; time < today; time += day) {
    const value = byDay.get(time);
    if (value == null || !Number.isFinite(value) || value < 0) return null;
    volumes.push(value);
  }
  const total = volumes.reduce((sum, n) => sum + n, 0);
  return { total, average: total / 7, volumes, start };
}

export function feeRatio(pool: Pick<DexPool, "volume" | "fee" | "liquidity">) {
  const gross = grossFees(pool);
  return gross === null || pool.liquidity == null || pool.liquidity <= 0
    ? null
    : (gross / pool.liquidity) * 100;
}
export type PoolSort = "listed" | "liquidity" | "volume" | "fees" | "ratio";
export function poolMetric(p: DexPool, by: PoolSort) {
  switch (by) {
    case "listed":
    case "liquidity":
      return p.liquidity;
    case "volume":
      return p.volume;
    case "fees":
      return grossFees(p);
    case "ratio":
      return feeRatio(p);
  }
}
export function sortPools(items: DexPool[], by: PoolSort) {
  if (by === "listed") return items;
  return items
    .flatMap((item) => {
      const value = poolMetric(item, by);
      return value === null ? [] : [{ item, value }];
    })
    .sort((a, b) => b.value - a.value)
    .map(({ item }) => item);
}
