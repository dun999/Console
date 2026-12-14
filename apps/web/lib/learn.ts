import { useEffect, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// Learn mode: a practice book in pretend US dollars, priced with real CoinGecko
// quotes. It lives only in this browser and never touches a wallet.
export const startingCash = 1000;
// A typical DEX swap fee plus slippage, charged on every practice trade.
export const feeRate = 0.003;

export type PracticeCoin = {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
};
export type PracticeHolding = PracticeCoin & {
  quantity: number;
  // Dollars spent on what is still held, including fees.
  cost: number;
};
export type Fill = {
  side: "buy" | "sell";
  id: string;
  symbol: string;
  quantity: number;
  price: number;
  usd: number;
  fee: number;
  at: number;
  // Realized result of a sale against its share of the cost.
  profit?: number;
};
export type Book = {
  cash: number;
  holdings: Record<string, PracticeHolding>;
  fills: Fill[];
  // Highest equity seen and the deepest fall from a peak, in percent.
  peak: number;
  drawdown: number;
  history: [number, number][];
};

export function freshBook(at = Date.now()): Book {
  return {
    cash: startingCash,
    holdings: {},
    fills: [],
    peak: startingCash,
    drawdown: 0,
    history: [[at, startingCash]],
  };
}

export function buy(
  book: Book,
  coin: PracticeCoin,
  usd: number,
  price: number,
  at = Date.now(),
): Book {
  if (!(usd > 0) || !(price > 0)) throw new Error("amount");
  if (usd > book.cash + 1e-9) throw new Error("cash");
  const fee = usd * feeRate;
  const quantity = (usd - fee) / price;
  const held = book.holdings[coin.id];
  return {
    ...book,
    cash: Math.max(0, book.cash - usd),
    holdings: {
      ...book.holdings,
      [coin.id]: {
        ...coin,
        quantity: (held?.quantity ?? 0) + quantity,
        cost: (held?.cost ?? 0) + usd,
      },
    },
    fills: [
      {
        side: "buy" as const,
        id: coin.id,
        symbol: coin.symbol,
        quantity,
        price,
        usd,
        fee,
        at,
      },
      ...book.fills,
    ].slice(0, 50),
  };
}

export function sell(
  book: Book,
  id: string,
  fraction: number,
  price: number,
  at = Date.now(),
): Book {
  const held = book.holdings[id];
  if (!held || !(fraction > 0) || fraction > 1 || !(price > 0))
    throw new Error("amount");
  const all = fraction >= 0.9999;
  const quantity = all ? held.quantity : held.quantity * fraction;
  const gross = quantity * price;
  const fee = gross * feeRate;
  const usd = gross - fee;
  const basis = all ? held.cost : held.cost * fraction;
  const holdings = { ...book.holdings };
  if (all) delete holdings[id];
  else
    holdings[id] = {
      ...held,
      quantity: held.quantity - quantity,
      cost: held.cost - basis,
    };
  return {
    ...book,
    cash: book.cash + usd,
    holdings,
    fills: [
      {
        side: "sell" as const,
        id,
        symbol: held.symbol,
        quantity,
        price,
        usd,
        fee,
        at,
        profit: usd - basis,
      },
      ...book.fills,
    ].slice(0, 50),
  };
}

// Cash plus holdings at USD prices. An unpriced holding counts at cost.
export function equity(book: Book, usd: Record<string, number>) {
  return Object.values(book.holdings).reduce(
    (sum, h) => sum + (usd[h.id] ? h.quantity * usd[h.id] : h.cost),
    book.cash,
  );
}

// Record equity for the chart and track the peak and the deepest drawdown.
export function mark(book: Book, value: number, at = Date.now()): Book {
  const peak = Math.max(book.peak, value);
  const fall = peak > 0 ? ((peak - value) / peak) * 100 : 0;
  const last = book.history.at(-1);
  const history: [number, number][] =
    !last || at - last[0] >= 60000
      ? [...book.history, [at, value] as [number, number]].slice(-300)
      : [...book.history.slice(0, -1), [last[0], value] as [number, number]];
  return { ...book, peak, drawdown: Math.max(book.drawdown, fall), history };
}

type Learn = Book & {
  on: boolean;
  lessons: string[];
  answers: Record<string, number>;
  setOn: (on: boolean) => void;
  apply: (change: (book: Book) => Book) => void;
  finish: (lesson: string) => void;
  answer: (question: string, choice: number) => void;
  reset: () => void;
};

export const useLearn = create<Learn>()(
  persist(
    (set) => ({
      ...freshBook(),
      on: false,
      lessons: [],
      answers: {},
      setOn: (on) => set({ on }),
      apply: (change) => set((state) => change(state)),
      finish: (lesson) =>
        set((state) =>
          state.lessons.includes(lesson)
            ? state
            : { lessons: [...state.lessons, lesson] },
        ),
      answer: (question, choice) =>
        set((state) => ({ answers: { ...state.answers, [question]: choice } })),
      reset: () => set({ ...freshBook() }),
    }),
    {
      name: "console-learn",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Read the browser copy after the first render to match the server HTML.
      skipHydration: true,
      partialize: ({ setOn, apply, finish, answer, reset, ...data }) => {
        void [setOn, apply, finish, answer, reset];
        return data;
      },
    },
  ),
);

let hydrating: Promise<void> | undefined;
export function useLearnReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    hydrating ??= Promise.resolve(useLearn.persist.rehydrate());
    let live = true;
    void hydrating.then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}
