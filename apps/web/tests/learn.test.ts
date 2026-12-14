import { describe, expect, it } from "vitest";
import {
  buy,
  equity,
  feeRate,
  freshBook,
  mark,
  sell,
  startingCash,
} from "../lib/learn";

const sol = { id: "solana", symbol: "SOL", name: "Solana", image: null };

describe("Learn mode practice book", () => {
  it("buys with pretend cash and charges the practice fee", () => {
    const book = buy(freshBook(0), sol, 100, 50, 1);
    expect(book.cash).toBe(startingCash - 100);
    expect(book.holdings.solana.quantity).toBeCloseTo(
      (100 * (1 - feeRate)) / 50,
    );
    expect(book.holdings.solana.cost).toBe(100);
    expect(book.fills[0]).toMatchObject({ side: "buy", usd: 100, fee: 0.3 });
  });

  it("refuses more than the practice cash or a missing price", () => {
    expect(() => buy(freshBook(0), sol, startingCash + 1, 50)).toThrow("cash");
    expect(() => buy(freshBook(0), sol, 10, 0)).toThrow("amount");
    expect(() => sell(freshBook(0), "solana", 1, 50)).toThrow("amount");
  });

  it("realizes profit and loss against the cost of what was sold", () => {
    let book = buy(freshBook(0), sol, 100, 50, 1);
    const quantity = book.holdings.solana.quantity;
    book = sell(book, "solana", 0.5, 60, 2);
    const proceeds = quantity * 0.5 * 60 * (1 - feeRate);
    expect(book.fills[0].profit).toBeCloseTo(proceeds - 50);
    expect(book.holdings.solana.cost).toBeCloseTo(50);
    book = sell(book, "solana", 1, 40, 3);
    expect(book.holdings.solana).toBeUndefined();
    expect(book.fills[0].profit).toBeLessThan(0);
  });

  it("values holdings at market and tracks the deepest drawdown", () => {
    let book = buy(freshBook(0), sol, 500, 50, 1);
    expect(equity(book, { solana: 50 })).toBeCloseTo(startingCash - 1.5);
    // Unpriced holdings count at cost rather than zero.
    expect(equity(book, {})).toBe(startingCash);
    book = mark(book, equity(book, { solana: 60 }), 120000);
    const peak = book.peak;
    book = mark(book, equity(book, { solana: 40 }), 240000);
    expect(book.drawdown).toBeCloseTo(
      ((peak - book.history.at(-1)![1]) / peak) * 100,
    );
    book = mark(book, equity(book, { solana: 70 }), 360000);
    // A recovery does not erase the worst drawdown seen.
    expect(book.drawdown).toBeGreaterThan(15);
    expect(book.history).toHaveLength(4);
  });

  it("updates the latest chart point within a minute instead of adding one", () => {
    const book = mark(mark(freshBook(0), 990, 70000), 980, 90000);
    expect(book.history).toEqual([
      [0, startingCash],
      [70000, 980],
    ]);
  });
});
