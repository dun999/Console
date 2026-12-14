import { describe, it, expect } from "vitest";
import type { Price } from "@arunika/shared";
import { deadline, type WalletIntent } from "../lib/wallet-intent";
import { defaultLimits, walletQuote } from "../lib/wallet-quote";
import { checkSpend } from "../lib/server/spending";

const now = Date.parse("2026-12-13T15:45:00+07:00");
const prices: Price[] = [
  {
    id: "solana",
    value: 1500000,
    usd: 100,
    change: 0,
    lastUpdatedAt: Date.now(),
    source: "coingecko",
  },
  {
    id: "usd-coin",
    value: 15000,
    usd: 1,
    change: 0,
    lastUpdatedAt: Date.now(),
    source: "coingecko",
  },
];
const send = (
  amount: string,
  currency: "usd" | "idr" | "token",
  asset: "solana" | "usd-coin" = "solana",
): WalletIntent => ({ kind: "send", to: "@abian", asset, amount, currency });
const allocate = (stable: number): WalletIntent => ({
  kind: "allocate",
  stable,
  budget: { amount: "100", currency: "usd" },
});

describe("drafted wallet actions", () => {
  it("prices a Patungan goal without a payment and closes on Jakarta calendar months", () => {
    const closes = deadline({ months: 3 }, now)!;
    expect(closes).toBe(Date.parse("2027-03-13T15:45:00+07:00") / 1000);
    const a: WalletIntent = {
      kind: "create",
      title: "Liburan",
      amount: "100",
      currency: "usd",
      deadline: closes,
      invites: ["abian"],
      recipient: "",
    };
    expect(walletQuote(a, prices, defaultLimits)).toMatchObject({
      usd: "0",
      raw: "100000000",
    });
    expect(
      deadline({ months: 1 }, Date.parse("2027-01-31T02:30:00+07:00")),
    ).toBe(Date.parse("2027-02-28T02:30:00+07:00") / 1000);
  });
  it("closes on the end of a given Jakarta date and rejects impossible dates", () => {
    expect(deadline({ closes_on: "2027-02-14" }, now)).toBe(
      Date.parse("2027-02-14T23:59:59+07:00") / 1000,
    );
    expect(deadline({ closes_on: "2027-02-30" }, now)).toBeNaN();
    expect(deadline({}, now)).toBeUndefined();
    expect(deadline({ days: 10 }, now)).toBe(
      Math.floor((now + 10 * 86400000) / 1000),
    );
  });
  it.each([send("2", "usd"), send("30000", "idr"), send("0.02", "token")])(
    "calculates exact SOL base units for %o",
    (a) => {
      expect(walletQuote(a, prices, defaultLimits)).toMatchObject({
        asset: "solana",
        raw: "20000000",
        usd: "2",
      });
    },
  );
  it("respects an explicit token and never silently swaps", () => {
    expect(
      walletQuote(send("10", "token", "usd-coin"), prices, defaultLimits),
    ).toMatchObject({ asset: "usd-coin", raw: "10000000" });
  });
  it("only swaps the difference, leaves SOL for fees and checks the funded amount", () => {
    const a = allocate(80);
    expect(
      walletQuote(a, prices, defaultLimits, false, { sol: "1.01", usdc: "0" }),
    ).toMatchObject({ raw: "800000000", side: "sell", usd: "80" });
    expect(
      walletQuote(a, prices, defaultLimits, false, {
        sol: "0.01",
        usdc: "100",
      }),
    ).toMatchObject({ raw: "20000000", side: "buy", usd: "20" });
    expect(
      walletQuote(a, prices, defaultLimits, false, { sol: "0.21", usdc: "80" })
        .preview.blocked,
    ).toBeTruthy();
    expect(() =>
      walletQuote(a, prices, defaultLimits, false, { sol: "1", usdc: "0" }),
    ).toThrow("available");
    expect(
      walletQuote(allocate(90), prices, defaultLimits, false, {
        sol: "0.21",
        usdc: "80",
      }),
    ).toMatchObject({ side: "sell", usd: "10" });
  });
  it("rejects stale prices and over-limit amounts before review", () => {
    const a = send("2", "usd");
    expect(() =>
      walletQuote(
        a,
        prices.map((p) => ({ ...p, lastUpdatedAt: 0 })),
        defaultLimits,
      ),
    ).toThrow("Fresh price");
    expect(
      walletQuote(a, prices, { perAction: 1, daily: 3 }).preview.blocked,
    ).toBeTruthy();
    expect(() => checkSpend(defaultLimits, "0.02", "299.99")).toThrow(
      "24-hour",
    );
    expect(() => checkSpend(defaultLimits, "100.00000001", "0")).toThrow(
      "per-transaction",
    );
  });
});
