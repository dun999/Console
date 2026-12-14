import { beforeEach, afterEach, expect, it, vi, describe } from "vitest";
import { assets, usdc } from "@arunika/shared";
import { currencies } from "../lib/server/auth";
import {
  chart,
  markets,
  mintAddress,
  registry,
  unknownPrices,
} from "../lib/server/assets";
import { publicPrices, keyedPrices } from "../lib/server/price";
import { contractDetail } from "../lib/server/dex";

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each(["demo", "pro"])(
  "does not silently fall back when the %s key is missing",
  async (plan) => {
    vi.stubEnv("COINGECKO_PLAN", plan);
    vi.stubEnv("COINGECKO_API_KEY", undefined);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { publicPrices } = await import("../lib/server/price");
    await expect(publicPrices()).rejects.toMatchObject({ status: 503 });
    expect(fetch).not.toHaveBeenCalled();
  },
);
it.each(["demo", "pro"])(
  "coalesces concurrent %s requests and keeps authentication out of the URL",
  async (plan) => {
    vi.stubEnv("COINGECKO_PLAN", plan);
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("COINGECKO_API_KEY", "test-only");
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      expect(new URL(url).host).toBe(
        plan === "pro" ? "pro-api.coingecko.com" : "api.coingecko.com",
      );
      expect(url).not.toContain("test-only");
      expect(init.headers).toEqual({
        ["x-cg-" + plan + "-api-key"]: "test-only",
      });
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetch);
    const { publicPrices } = await import("../lib/server/price");
    await Promise.all([publicPrices(), publicPrices()]);
    await publicPrices();
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);

it("honors rate limits across endpoints and recovers after Retry-After", async () => {
  vi.stubEnv("COINGECKO_PLAN", "public");
  vi.stubEnv("DATABASE_URL", undefined);
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "retry-after": "30" } }),
    )
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal("fetch", fetch);
  const { prices } = await import("../lib/server/price");
  await expect(prices(["solana"])).rejects.toMatchObject({ status: 503 });
  await expect(prices(["usd-coin"])).rejects.toMatchObject({ status: 503 });
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(30001);
  await expect(prices(["usd-coin"])).resolves.toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(2);
});
describe.runIf(process.env.LIVE_COINGECKO === "1")("CoinGecko live", () => {
  // Space out public calls across quota windows. Check the provider directly.
  let first = true;
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    if (!first && (process.env.COINGECKO_PLAN || "public") === "public") {
      await new Promise((resolve) => setTimeout(resolve, 31000));
    }
    first = false;
  }, 35000);
  it("returns timestamped IDR and USD quotes for every public asset", async () => {
    const prices = await publicPrices();
    expect(prices.map((p) => p.id)).toEqual(assets.map((a) => a.id));
    for (const p of prices) expect(p.lastUpdatedAt).toBeGreaterThan(0);
  }, 25000);
  it("includes IDR and a Solana mint registry", async () => {
    expect(await currencies()).toContain("idr");
    expect((await registry()).some((a) => a.platforms?.solana === usdc)).toBe(
      true,
    );
  }, 35000);
  it("loads a historical price series and the crypto list", async () => {
    expect((await chart("solana", "7", "idr")).prices.length).toBeGreaterThan(
      1,
    );
    expect((await markets("idr", false)).length).toBe(assets.length);
  }, 35000);
  it("matches a tokenized stock to a Solana contract", async () => {
    const list = await markets("idr", true);
    const item = list.find((a) => a.id === "apple-xstock");
    expect(item).toBeDefined();
    const address = await mintAddress("apple-xstock");
    expect(address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    if (keyedPrices) {
      const token = await contractDetail({ network: "solana", address });
      expect(token.stock).toBe(true);
    }
  }, 45000);
  it.runIf(keyedPrices)(
    "converts the onchain price by mint to IDR",
    async () => {
      expect((await unknownPrices([usdc], "idr")).get(usdc)).toBeGreaterThan(0);
    },
    35000,
  );
});

describe.runIf(process.env.LIVE_COINGECKO === "1")(
  "CoinGecko live: modes, movers, whales and MCP",
  () => {
    it("lists Safe as ten crypto coins without memes or extra stablecoins", async () => {
      const { marketPage } = await import("../lib/server/catalog");
      const { memeCoins } = await import("../lib/server/categories");
      const [safe, memes] = await Promise.all([
        marketPage("safe", "crypto", "usd", 1, ""),
        memeCoins(),
      ]);
      expect(safe.items).toHaveLength(10);
      const ids = safe.items.map((t) => t.id);
      expect(ids).toEqual(expect.arrayContaining(["solana", "usd-coin"]));
      expect(ids.filter((id) => memes.has(id))).toEqual([]);
      expect(ids).not.toContain("usds");
      console.log("Safe:", safe.items.map((t) => t.symbol).join(" "));
    }, 60000);

    it("finds trending and movers inside each mode", async () => {
      const { moversPage } = await import("../lib/server/catalog");
      for (const mode of ["safe", "degen"] as const)
        for (const view of ["trending", "gainers", "losers"] as const) {
          const page = await moversPage(mode, "usd", view);
          console.log(mode, view, page.items.map((t) => t.symbol).join(" "));
          if (view !== "trending")
            for (const t of page.items)
              expect(view === "gainers" ? t.change! > 0 : t.change! < 0).toBe(
                true,
              );
        }
    }, 60000);

    it.runIf(keyedPrices)(
      "reads top holders, the deepest real SOL pool and its whale trades",
      async () => {
        const { topHolders, deepestPool, largeTrades, poolPage } =
          await import("../lib/server/dex");
        const jup = await topHolders({
          network: "solana",
          address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
        });
        expect(jup?.top10).toBeGreaterThan(0);
        const pool = await deepestPool(
          "So11111111111111111111111111111111111111112",
        );
        expect(pool?.name).toMatch(/SOL/);
        expect(pool?.name).toMatch(/USDC|USDT/);
        const trades = await largeTrades(pool!, 25000, pool!.base.address);
        console.log(pool?.name, pool?.dex, "trades ≥ $25K:", trades.length);
        for (const t of trades) expect(t.usd).toBeGreaterThanOrEqual(25000);
        const screened = await poolPage({
          mode: "degen",
          order: "screened",
          page: 1,
          q: "",
        });
        console.log("Screened:", screened.items.map((p) => p.name).slice(0, 5));
        expect(screened.items.length).toBeGreaterThan(0);
      },
      60000,
    );

    it("runs SDK code through CoinGecko's MCP server", async () => {
      const { callMcp } = await import("../lib/server/mcp");
      const text = await callMcp("execute", {
        code: "async function run(client) { const g = await client.global.get(); return { btc: g.data.market_cap_percentage.btc }; }",
      });
      expect(JSON.parse(text).result.btc).toBeGreaterThan(0);
    }, 60000);
  },
);
