import {
  assets,
  sol,
  usdc,
  displayUnits,
  short,
  type Portfolio,
  type Holding,
} from "@arunika/shared";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { z } from "zod";
import Decimal from "decimal.js";
import { featuredIcons, iconURL } from "../icons";
import type { Performance } from "../explore";
import { gecko, prices, keyedPrices } from "./price";
import type { Member } from "./auth";
import { rpc, key, mintDetails } from "./chain";
import { Problem } from "./errors";
const market = z.object({
  id: z.string(),
  name: z.string(),
  symbol: z.string(),
  current_price: z.number().nullable(),
  price_change_percentage_24h: z.number().nullable(),
  last_updated: z.string().nullable(),
});
const registrySchema = z.array(
  z.object({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    platforms: z
      .object({
        solana: z.string().nullish(),
      })
      .optional(),
  }),
);
export function coinDirectory() {
  return gecko("coins/list?include_platform=true", registrySchema, 86400);
}
export async function registry() {
  return (await coinDirectory()).filter((i) => i.platforms?.solana);
}
export async function markets(currency: string, stocks: boolean) {
  const filter = stocks
    ? "category=xstocks-ecosystem"
    : "ids=" + assets.map((a) => a.id).join(",");
  const list = await gecko(
    "coins/markets?vs_currency=" + currency + "&" + filter + "&per_page=100",
    z.array(market),
    120,
  );
  const ids = stocks ? new Set((await registry()).map((i) => i.id)) : null;
  return list.flatMap((item) =>
    item.current_price && item.last_updated && (!ids || ids.has(item.id))
      ? [
          {
            id: item.id,
            name: item.name,
            symbol: item.symbol.toUpperCase(),
            price: item.current_price,
            change: item.price_change_percentage_24h,
            at: Date.parse(item.last_updated),
          },
        ]
      : [],
  );
}
export async function tradable(id: string, stocks: boolean) {
  const crypto = assets.find((a) => a.id === id);
  const item =
    crypto ??
    (stocks ? (await markets("usd", true)).find((a) => a.id === id) : null);
  if (!item) throw new Problem("Asset unavailable or restricted.", 403);
  const address = await mintAddress(id);
  return {
    ...(await mintDetails(address)),
    symbol: item.symbol,
    id,
    stock: !crypto,
  };
}
export async function mintAddress(id: string) {
  if (id === "solana") return sol;
  if (id === "usd-coin") return usdc;
  return (
    await gecko(
      "coins/" +
        id +
        "?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false",
      z.object({
        detail_platforms: z.object({
          solana: z.object({ contract_address: z.string() }),
        }),
      }),
      86400,
    )
  ).detail_platforms.solana.contract_address;
}
async function holdingImages(ids: string[]) {
  const icons = new Map<string, string | null>(Object.entries(featuredIcons));
  const missing = ids.filter((id) => !icons.has(id)).sort();
  if (missing.length) {
    const list = await gecko(
      "coins/markets?vs_currency=usd&per_page=250&ids=" +
        encodeURIComponent(missing.join(",")),
      z.array(z.object({ id: z.string(), image: z.string().nullish() })),
      86400,
    ).catch(() => []);
    for (const { id, image } of list) icons.set(id, iconURL(image));
  }
  return icons;
}
export async function portfolio(
  m: Pick<Member, "address" | "currency">,
  connection = rpc(),
): Promise<Portfolio> {
  const address = key(m.address);
  const [native, legacy, extended] = await Promise.all([
    connection.getBalance(address),
    ...[TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) =>
      connection.getParsedTokenAccountsByOwner(address, { programId }),
    ),
  ] as const);
  const held = new Map<string, Decimal>();
  if (native) held.set(sol, displayUnits(BigInt(native), 9));
  for (const row of [...legacy.value, ...extended.value]) {
    const { mint, tokenAmount } = z
      .object({
        mint: z.string(),
        tokenAmount: z.object({ uiAmountString: z.string() }),
      })
      .parse(row.account.data.parsed.info);
    const amount = new Decimal(tokenAmount.uiAmountString);
    if (amount.gt(0)) held.set(mint, amount.add(held.get(mint) ?? 0));
  }
  if (!held.size) return { holdings: [], total: 0, partial: false };
  const byMint = new Map(
    (await registry()).map((a) => [a.platforms?.solana, a]),
  );
  byMint.set(sol, { id: "solana", name: "Solana", symbol: "SOL" });
  byMint.set(usdc, { id: "usd-coin", name: "USD Coin", symbol: "USDC" });
  const list = Array.from(held.entries());
  const ids = list
    .flatMap(([mint]) => byMint.get(mint)?.id ?? [])
    .slice(0, 250);
  const [quotes, icons] = await Promise.all([
    prices(ids, m.currency).catch(() => []),
    holdingImages(ids),
  ]);
  const unknown = list
    .filter(([mint]) => !byMint.has(mint))
    .slice(0, 30)
    .map(([mint]) => mint);
  const extra =
    keyedPrices && unknown.length
      ? await unknownPrices(unknown, m.currency).catch(
          () => new Map<string, number>(),
        )
      : new Map<string, number>();
  let total = new Decimal(0);
  const holdings: Holding[] = list
    .map(([mint, amount]) => {
      const asset = byMint.get(mint),
        price = quotes.find((q) => q.id === asset?.id);
      const value = price?.value ?? extra.get(mint);
      if (value) total = total.add(amount.mul(value));
      return {
        mint,
        id: asset?.id ?? null,
        image: asset ? (icons.get(asset.id) ?? null) : null,
        symbol: asset?.symbol.toUpperCase() ?? short(mint),
        name: asset?.name ?? "Unknown token",
        amount: amount.toFixed(),
        value: value ? amount.mul(value).toNumber() : null,
        change: price?.change ?? null,
      };
    })
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  return {
    total: holdings.some((h) => h.value != null) ? total.toNumber() : null,
    partial: holdings.some((h) => h.value == null),
    holdings,
    at: quotes.length
      ? Math.min(...quotes.map((p) => p.lastUpdatedAt))
      : undefined,
  };
}
const dayMs = 86400000;
// What the wallet's current holdings were worth 7 and 30 days ago, from
// CoinGecko daily closes. Unpriced and unlisted tokens are left out of both sides.
export async function performance(
  m: Pick<Member, "address" | "currency">,
  connection = rpc(),
): Promise<Performance> {
  const { holdings } = await portfolio(m, connection);
  const now = Date.now();
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const listed = holdings
    .filter((h) => h.id && h.value !== null && h.value > 0)
    .slice(0, 10);
  const series = await Promise.all(
    listed.map((h) =>
      gecko(
        "coins/" +
          h.id +
          "/market_chart/range?vs_currency=" +
          m.currency +
          "&from=" +
          day(now - 31 * dayMs) +
          "&to=" +
          day(now) +
          "&interval=daily",
        z.object({ prices: z.array(z.tuple([z.number(), z.number()])) }),
        3600,
      )
        .then((r) => r.prices)
        .catch(() => null),
    ),
  );
  const windows = [7, 30].flatMap((days) => {
    const target = now - days * dayMs;
    let then = new Decimal(0),
      current = new Decimal(0);
    listed.forEach((h, i) => {
      const points = series[i];
      if (!points?.length) return;
      const [at, price] = points.reduce((best, p) =>
        Math.abs(p[0] - target) < Math.abs(best[0] - target) ? p : best,
      );
      if (Math.abs(at - target) > 1.5 * dayMs) return;
      then = then.add(new Decimal(h.amount).mul(price));
      current = current.add(h.value!);
    });
    if (then.lte(0)) return [];
    return [
      {
        days,
        then: then.toNumber(),
        now: current.toNumber(),
        change: current.div(then).minus(1).mul(100).toNumber(),
      },
    ];
  });
  return { windows, currency: m.currency };
}
export async function unknownPrices(addresses: string[], currency: string) {
  const data = await gecko(
    "onchain/simple/networks/solana/token_price/" + addresses.join(","),
    z.object({
      data: z.object({
        attributes: z.object({
          token_prices: z.record(z.string(), z.coerce.number()),
        }),
      }),
    }),
  );
  const { rates } = await gecko(
    "exchange_rates",
    z.object({
      rates: z.record(z.string(), z.object({ value: z.number().positive() })),
    }),
  );
  const factor = rates[currency].value / rates.usd.value;
  return new Map(
    Object.entries(data.data.attributes.token_prices).map(([address, v]) => [
      address,
      v * factor,
    ]),
  );
}
export async function chart(id: string, days: string, currency: string) {
  z.enum(["1", "7", "30", "365"]).parse(days);
  z.string()
    .regex(/^[a-z0-9][a-z0-9._-]{0,149}$/)
    .parse(id);
  return gecko(
    "coins/" + id + "/market_chart?vs_currency=" + currency + "&days=" + days,
    z.object({ prices: z.array(z.tuple([z.number(), z.number()])) }),
    600,
  );
}
