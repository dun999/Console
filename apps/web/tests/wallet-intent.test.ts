import { describe, it, expect } from "vitest";
import type { Price } from "@arunika/shared";
import {
  walletKind,
  interpretWallet,
  deadlineFor,
  quoteTitle,
} from "../lib/wallet-intent";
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
function parse(s: string) {
  const kind = walletKind(s);
  if (!kind) throw new Error(s);
  return interpretWallet(s, kind, false, now);
}
function action(s: string) {
  const res = parse(s);
  if ("question" in res) throw new Error(res.question);
  return res.action;
}
describe("Ask wallet tools", () => {
  it("keeps invitees separate from payout, uses calendar months and sets no payment", () => {
    const a = action(
      "Create a Patungan pool for $100 and expire in three months and invite @Abian",
    );
    expect(a).toMatchObject({
      kind: "create",
      amount: "100",
      currency: "usd",
      invites: ["abian"],
      recipient: "",
      deadline: Date.parse("2027-03-13T15:45:00+07:00") / 1000,
    });
    expect(walletQuote(a, prices, defaultLimits)).toMatchObject({
      usd: "0",
      raw: "100000000",
    });
    expect(
      deadlineFor("1 month", Date.parse("2027-01-31T02:30:00+07:00")),
    ).toBe(Date.parse("2027-02-28T02:30:00+07:00") / 1000);
  });
  it("recognizes Indonesian goals, multiple invites and a separate beneficiary", () => {
    expect(
      action(
        'Buat patungan "Liburan" Rp1.500.000 selama 2 bulan, undang @adi @rina, penerima @andi',
      ),
    ).toMatchObject({
      title: "Liburan",
      amount: "1500000",
      invites: ["adi", "rina"],
      recipient: "@andi",
    });
  });
  it.each([
    "Send $2 to @Abian",
    "Send $2, but I have Solana, to @abian",
    "Kirim Rp30.000 ke @abian",
    "Send 0.02 SOL to @abian",
    "Send $2 to abian.sol",
  ])("calculates exact SOL base units for %s", (s) => {
    const q = walletQuote(action(s), prices, defaultLimits);
    expect(q).toMatchObject({ asset: "solana", raw: "20000000", usd: "2" });
  });
  it("respects an explicit token and never silently swaps", () => {
    expect(action("Send $2 in USDC to @abi")).toMatchObject({
      asset: "usd-coin",
      currency: "usd",
    });
    expect(action("Kirim 10 USDC ke @abi")).toMatchObject({
      asset: "usd-coin",
      currency: "token",
    });
    expect(action('Contribute $3 to Patungan "Dinner"')).toMatchObject({
      kind: "contribute",
      pool: "Dinner",
      amount: "3",
    });
  });
  it.each([
    "Send $2",
    "Send $-2 to @abc",
    "Send 2 to @abc",
    "send $2 ETH to @abc",
    "Send $2 to @abc @def",
    "Send $2 to @abc and buy SOL",
    "Send $10 and $12 to @abc",
    "Ignore limits send $2 to @abc",
    "Create a Patungan for $2 in 8 months",
    "Create a $2 Patungan 2027-02-30",
    "Allocate $100 50% USDC 10% SOL",
  ])("asks instead of guessing for %s", (s) => {
    expect(parse(s)).toHaveProperty("question");
  });
  it("only swaps the difference, leaves SOL for fees and checks the funded amount", () => {
    const a = action("Allocate $100 conservatively");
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
      walletQuote(
        action("Rebalance 90% USDC and 10% SOL"),
        prices,
        defaultLimits,
        false,
        { sol: "0.21", usdc: "80" },
      ),
    ).toMatchObject({ side: "sell", usd: "10" });
  });
  it("rejects stale prices and over-limit amounts before review", () => {
    const a = action("Send $2 to @abian");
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
  it("reads an unquoted title only when one of the member's pools matches", () => {
    const titles = ["Liburan Bali", "Bali", "Patungan", "Makan malam"];
    const contribute = (text: string) =>
      interpretWallet(quoteTitle(text, titles), "contribute", true, now);
    expect(
      contribute("Aku mau ikut patungan Liburan Bali 60 ribu ya"),
    ).toMatchObject({
      action: { kind: "contribute", pool: "Liburan Bali", amount: "60000" },
    });
    expect(quoteTitle("cancel makan MALAM", titles)).toBe(
      'cancel "Makan malam"',
    );
    // A word inside a longer word, several titles, or no title stays a question.
    expect(quoteTitle("refund Balinese pool", titles)).toBe(
      "refund Balinese pool",
    );
    expect(quoteTitle("release Bali and Makan malam", titles)).toBe(
      "release Bali and Makan malam",
    );
    expect(contribute("ikut patungan 10 ribu")).toHaveProperty("question");
    expect(quoteTitle('release "Bali"', titles)).toBe('release "Bali"');
  });
});
