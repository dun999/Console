import { expect, it, vi, afterEach } from "vitest";
import Decimal from "decimal.js";
import { tradeSchema, type Intent } from "@arunika/shared";
import { entryPrice, enforceLimits, targets } from "../lib/server/order-rules";

const buy: Intent = {
  kind: "buy",
  asset: "Bitcoin",
  amount: 11,
  currency: "usd",
  takeProfit: 10,
  stopLoss: 5,
  buyDrop: null,
  days: null,
  targetUsd: null,
  clarify: null,
};
afterEach(() => vi.unstubAllEnvs());
it("uses the actual fill to set both exits", () => {
  const entry = entryPrice(
    { totalInputAmount: "11000000", totalOutputAmount: "11000" },
    { decimals: 8, multiplier: 2 },
    1,
  );
  expect(entry).toBe(50000);
  expect(targets(buy, entry, 51000)).toEqual({
    up: 55000,
    down: 47500,
    target: 55000,
  });
  expect(() => targets(buy, entry, 56000)).toThrow(/already reached/);
});
it("requires the extra dollar only when a purchase precedes the deposit", () => {
  expect(enforceLimits(buy, new Decimal("10.999999"))).toEqual({
    trigger: true,
    chained: true,
  });
  expect(() => enforceLimits({ ...buy, amount: 10 }, new Decimal(10))).toThrow(
    /11/,
  );
  expect(
    enforceLimits({ ...buy, amount: 10, kind: "sell" }, new Decimal(10)),
  ).toEqual({ trigger: true, chained: false });
  expect(() =>
    enforceLimits({ ...buy, amount: 9, kind: "sell" }, new Decimal(9)),
  ).toThrow(/10/);
});
it.each([100.0000001, 101, 5000, 1e12])(
  "blocks USD %s even before unit rounding",
  (amount) => {
    vi.stubEnv("AGENT_MAX_ORDER_USD", "100");
    expect(() =>
      enforceLimits({ ...buy, amount }, new Decimal(amount).floor()),
    ).toThrow(/per-order/);
  },
);
it("applies the cap after rupiah conversion", () => {
  vi.stubEnv("AGENT_MAX_ORDER_USD", "100");
  expect(() =>
    enforceLimits(
      { ...buy, amount: 2000000, currency: "idr" },
      new Decimal("101"),
    ),
  ).toThrow(/per-order/);
});

it("cannot inject a stored plan or raw amount into a manual swap", () => {
  const order = {
    asset: "solana",
    side: "buy",
    amount: "50000",
    currency: "idr",
  };
  expect(
    tradeSchema.parse({
      ...order,
      raw: "99999999",
      plan: "untrusted",
      follow: true,
    }),
  ).toEqual(order);
  expect(
    tradeSchema.safeParse({ ...order, raw: "1", amount: undefined }).success,
  ).toBe(false);
});
