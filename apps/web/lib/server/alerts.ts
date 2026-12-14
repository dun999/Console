import "server-only";
import { sol } from "@arunika/shared";
import type { MarketAlert } from "../explore";
import { portfolio } from "./assets";
import type { Member } from "./auth";
import { deepestPool, largeTrades, tokenSecurity } from "./dex";

// Cash assets do not get whale or rug alerts.
const cash = new Set(["usd-coin", "tether"]);

// Whale trades and rug signals for the largest non-cash tokens in the wallet.
// Each token is checked on its most liquid pool. A failure skips that token.
export async function marketAlerts(m: Member): Promise<MarketAlert[]> {
  const { holdings } = await portfolio(m);
  const watched = holdings
    .filter((h) => h.value !== null && h.value > 0 && !cash.has(h.id ?? ""))
    .slice(0, 5);
  const found = await Promise.all(
    watched.map(async (h): Promise<MarketAlert[]> => {
      const alerts: MarketAlert[] = [];
      const coin = { symbol: h.symbol, id: h.id, mint: h.mint };
      const pool = await deepestPool(h.mint).catch(() => null);
      if (pool) {
        // Relative to the pool, so a large SOL pool needs a larger trade.
        const min = Math.max(10000, (pool.liquidity ?? 0) * 0.005);
        const trades = await largeTrades(pool, min, h.mint).catch(() => []);
        for (const trade of [...trades]
          .sort((a, b) => b.usd - a.usd)
          .slice(0, 2))
          alerts.push({
            kind: "trade",
            ...coin,
            side: trade.kind,
            usd: trade.usd,
            share: pool.liquidity ? (trade.usd / pool.liquidity) * 100 : null,
            at: trade.at,
            tx: trade.tx,
            pool: pool.address,
            dex: pool.dex,
          });
      }
      // Wrapped SOL has no mint or freeze authority to watch.
      if (h.mint !== sol) {
        const s = await tokenSecurity({
          network: "solana",
          address: h.mint,
        }).catch(() => null);
        if (s && s.top10 !== null && s.top10 >= 50)
          alerts.push({ kind: "holders", ...coin, top10: s.top10 });
        // GeckoTerminal reports "no" (formerly "none") or the authority address.
        const active = (v: string | null | undefined) =>
          !!v && !["no", "none"].includes(v);
        const mintAuthority = active(s?.mint);
        const freezeAuthority = active(s?.freeze);
        if (mintAuthority || freezeAuthority)
          alerts.push({
            kind: "authority",
            ...coin,
            mintAuthority,
            freezeAuthority,
          });
      }
      return alerts;
    }),
  );
  const rank = (a: MarketAlert) => (a.kind === "trade" ? a.at : 0);
  return found.flat().sort((a, b) => rank(b) - rank(a));
}
