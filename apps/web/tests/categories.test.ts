import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import snapshot from "../lib/server/category-snapshot.json";

const cash = new Set(["usd-coin", "tether"]);
const stablecoin = snapshot.categories.stablecoins.find((id) => !cash.has(id))!;
const meme = snapshot.categories["meme-token"][0];

// price.ts reads COINGECKO_PLAN as it loads, so each case loads fresh modules.
async function load(plan: "public" | "demo") {
  vi.resetModules();
  vi.stubEnv("COINGECKO_PLAN", plan);
  vi.stubEnv("COINGECKO_API_KEY", plan === "public" ? "" : "test-key");
  vi.stubEnv("DATABASE_URL", "");
  return {
    categories: await import("../lib/server/categories"),
    price: await import("../lib/server/price"),
    errors: await import("../lib/server/errors"),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Safe and Balanced filters", () => {
  it("use the saved lists without a key and never call CoinGecko", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { categories } = await load("public");
    for (const mode of ["safe", "balanced"] as const) {
      const hidden = await categories.hiddenIn(mode);
      expect(hidden.has(stablecoin)).toBe(true);
      expect(hidden.has(meme)).toBe(true);
      expect(hidden.has("usd-coin")).toBe(false);
      expect(hidden.has("tether")).toBe(false);
      expect(hidden.has("solana")).toBe(false);
    }
    expect(await categories.hiddenIn("degen")).toEqual(new Set());
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fall back to the saved lists when CoinGecko fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 500 })),
    );
    const { categories } = await load("demo");
    const hidden = await categories.hiddenIn("balanced");
    expect(hidden.has(stablecoin)).toBe(true);
    expect(hidden.has(meme)).toBe(true);
  });
});

describe("CoinGecko errors", () => {
  it("say when an endpoint needs a key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    const { price, errors } = await load("public");
    const error = await price
      .gecko("onchain/networks/solana/pools", z.unknown())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(errors.NeedsKey);
    const body = await errors.problemResponse(error as never).json();
    expect(body).toMatchObject({ code: "needs-key" });
  });

  it("pass CoinGecko's wait to the browser and hold calls until then", async () => {
    const fetch = vi.fn(
      async () =>
        new Response("{}", { status: 429, headers: { "retry-after": "30" } }),
    );
    vi.stubGlobal("fetch", fetch);
    const { price, errors } = await load("public");
    const error = await price
      .gecko("simple/price?ids=solana", z.unknown())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(errors.Busy);
    const { retryAfter } = error as InstanceType<typeof errors.Busy>;
    expect(retryAfter).toBeGreaterThan(25);
    expect(retryAfter).toBeLessThanOrEqual(30);
    await expect(
      price.gecko("simple/price?ids=bitcoin", z.unknown()),
    ).rejects.toBeInstanceOf(errors.Busy);
    expect(fetch).toHaveBeenCalledTimes(1);
    const response = errors.problemResponse(error as never);
    expect(response.headers.get("Retry-After")).toBe(String(retryAfter));
    expect(await response.json()).toMatchObject({ retryAfter });
  });
});
