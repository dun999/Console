import { expect, it } from "vitest";
import { tradeSchema } from "@arunika/shared";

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
