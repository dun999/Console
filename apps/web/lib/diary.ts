import Decimal from "decimal.js";

export const directions = {
  send: "out",
  gift: "out",
  contribute: "out",
  receive: "in",
  giftReceived: "in",
  refund: "in",
  payout: "in",
} as const;

export type Category = keyof typeof directions;
export type Direction = (typeof directions)[Category];
export type Entry = {
  category: Category;
  amount: string;
  created: string;
  description: string;
  signature?: string;
  // What the same amount of a volatile asset is worth now, in the diary currency.
  today?: string;
  // Valued with CoinGecko's price on that day because no rate was recorded.
  historical?: boolean;
};
export type Diary = {
  entries: Entry[];
  currency: string;
  converted: boolean;
  missing: number;
};

export function breakdown(entries: Entry[], direction: Direction) {
  const groups = new Map<Category, { amount: Decimal; items: Entry[] }>();
  let total = new Decimal(0);
  for (const entry of entries) {
    const { category, amount } = entry;
    if (directions[category] !== direction) continue;
    const group = groups.get(category) ?? { amount: new Decimal(0), items: [] };
    group.items.push(entry);
    group.amount = group.amount.plus(amount);
    groups.set(category, group);
    total = total.plus(amount);
  }
  const categories = Array.from(groups, ([category, group]) => ({
    category,
    ...group,
    share: group.amount.div(total).toNumber(),
  })).sort((a, b) => b.amount.cmp(a.amount));
  return { total, categories };
}

export function diaryMonths(now: Date, locale: string) {
  const formatter = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  const jakarta = new Date(now.getTime() + 7 * 3600000);
  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(
      Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth() - i, 1),
    );
    return {
      value: date.toISOString().slice(0, 7),
      label: formatter.format(date),
    };
  });
}
