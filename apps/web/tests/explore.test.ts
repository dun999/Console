import { depositUrl, swapUrl } from "../lib/venues";
import { iconURL } from "../lib/icons";
import { it, expect } from "vitest";
import { sol, usdc } from "@arunika/shared";
import { ranked, parseContract, tokenContract } from "../lib/server/catalog";
import { allowsPair } from "../lib/server/dex";
import {
  candleSeries,
  completeWeek,
  feeRatio,
  type Candle,
} from "../lib/market-history";
import { grossFees, formatPrice } from "../lib/explore";

it("selects the first eligible Solana ranks and reserves unranked tokens for Degen", () => {
  const coins = [
    null,
    0,
    7,
    3,
    4,
    14,
    ...Array.from({ length: 25 }, (_, n) => n + 30),
  ].map((rank) => ({ rank }));
  expect(ranked(coins, "safe").map((c) => c.rank)).toEqual([3, 4, 7]);
  expect(ranked(coins, "balanced")).toHaveLength(25);
  expect(ranked(coins, "degen")).toEqual(coins);
  expect(
    parseContract("0x0000000000000000000000000000000000000000"),
  ).toBeNull();
  expect(parseContract("A".repeat(32))).toBeNull();
  expect(tokenContract("ethereum", [])).toBeNull();
});
it("only links to known pool venues and passes Solana mints to Jupiter", () => {
  const address = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
  expect(depositUrl({ dexId: "orca", address })).toBe(
    "https://www.orca.so/pools/" + address,
  );
  expect(depositUrl({ dexId: "raydium-clmm", address })).toContain(
    "?pool_id=" + address,
  );
  expect(depositUrl({ dexId: "https://example.org/", address })).toBeNull();
  expect(depositUrl({ dexId: "orca", address: address + "?q=a" })).toBeNull();
  expect(swapUrl(sol)).toBe("https://jup.ag/swap?buy=" + sol + "&sell=" + usdc);
  expect(swapUrl(usdc)).toContain("sell=" + sol);
  expect(swapUrl("ETH")).toBeNull();
});
it("checks pool contracts, liquidity, and the number of assets", () => {
  const allowed = new Set([sol, usdc]);
  const pair = {
    name: "SOL / USDC",
    base: { address: sol },
    quote: { address: usdc },
    liquidity: 100000,
  };
  expect(allowsPair(pair, "balanced", allowed)).toBe(true);
  expect(allowsPair(pair, "safe", allowed)).toBe(false);
  expect(allowsPair({ ...pair, liquidity: 1000000 }, "safe", allowed)).toBe(
    true,
  );
  expect(allowsPair({ ...pair, liquidity: null }, "balanced", allowed)).toBe(
    false,
  );
  expect(
    allowsPair(
      { ...pair, quote: { address: "impostor" } },
      "balanced",
      allowed,
    ),
  ).toBe(false);
  expect(
    allowsPair({ ...pair, name: "SOL / USDC / UNKNOWN" }, "balanced", allowed),
  ).toBe(false);
});
it("does not invent an LP rate or round a low price to zero", () => {
  expect(grossFees({ fee: 0.05, volume: 1000000 })).toBeCloseTo(500);
  expect(grossFees({ fee: null, volume: 10000 })).toBeNull();
  expect(grossFees({ fee: 0, volume: 10000 })).toBe(0);
  expect(formatPrice(1e-11, "usd")).toContain("00000000001");
  expect(formatPrice(null, "idr")).toBe("—");
});
it("separates native coins, wrapped SOL, validated research addresses and icon origins", () => {
  expect(parseContract(sol)).toEqual({ network: "solana", address: sol });
  expect(tokenContract("solana", [])).toEqual(parseContract(sol));
  expect(tokenContract("bitcoin", [])).toBeNull();
  expect(parseContract(sol + "?key=test")).toBeNull();
  expect(
    iconURL("https://coin-images.coingecko.com.evil.example/icon.png"),
  ).toBeNull();
});

it("keeps price closes and volumes aligned when onchain candles overlap", () => {
  const rows: Candle[] = [
    [300, 1, 5, 1, 4, 20],
    [100, 1, 4, 1, 3, 10],
    [300, 1, 5, 1, 5, 21],
  ];
  expect(candleSeries(rows)).toEqual({
    prices: [
      [100000, 3],
      [300000, 5],
    ],
    volumes: [10, 21],
  });
});
it("compares only seven complete UTC days, including zero volume but excluding today", () => {
  const day = 86400;
  const rows = Array.from({ length: 8 }, (_, i): Candle => [
    (1 + i) * day,
    1,
    1,
    1,
    1,
    i,
  ]);
  const created = new Date(day * 1000).toISOString();
  const now = 8.5 * day * 1000;
  const series = candleSeries(rows);
  expect(completeWeek(series, created, now)).toEqual({
    start: day * 1000,
    total: 21,
    average: 3,
    volumes: [0, 1, 2, 3, 4, 5, 6],
  });
  expect(
    completeWeek(candleSeries(rows.filter((_, i) => i !== 2)), created, now),
  ).toBeNull();
  expect(completeWeek(series, null, now)).toBeNull();
  expect(
    completeWeek(series, new Date(day * 1000 + 1).toISOString(), now),
  ).toBeNull();
  expect(completeWeek({ prices: series.prices }, created, now)).toBeNull();
});
it("leaves the daily gross fee ratio unavailable without usable inputs", () => {
  const pool = { fee: 0.3, volume: 500000, liquidity: 1000000 };
  expect(feeRatio(pool)).toBeCloseTo(0.15);
  expect(feeRatio({ ...pool, liquidity: 0 })).toBeNull();
  expect(feeRatio({ ...pool, volume: null })).toBeNull();
  expect(feeRatio({ ...pool, fee: null })).toBeNull();
  expect(feeRatio({ ...pool, volume: 0 })).toBe(0);
});
it("preserves the provider's high resolution logo", () => {
  const url =
    "https://coin-images.coingecko.com/coins/images/4128/large/solana.png?1718769756";
  expect(iconURL(url)).toBe(url);
});
