"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { PoolSort } from "@/lib/market-history";
import useSWR from "swr";
import { type Mode, type Tab, type PoolOrder, type View } from "@/lib/explore";
import { useText } from "./Common";

type Filters = {
  mode: Mode;
  tab: Tab;
  order: PoolOrder;
  view: View;
  venue: string;
  sort: PoolSort;
  page: number;
  q: string;
};
type Discovery = {
  filters: Filters;
  update: (changes: Partial<Omit<Filters, "mode">>) => void;
};
const context = createContext<Discovery | null>(null);
const initial: Filters = {
  mode: "balanced",
  tab: "crypto",
  order: "top",
  view: "top",
  venue: "",
  sort: "listed",
  page: 1,
  q: "",
};
export function DiscoveryProvider({
  children,
  mode,
}: {
  children: ReactNode;
  mode: Mode;
}) {
  const [filters, set] = useState<Filters>({
    ...initial,
    mode,
  });
  function update(changes: Partial<Omit<Filters, "mode">>) {
    set((prev) => {
      if (changes.venue !== undefined || changes.sort !== undefined)
        return { ...prev, ...changes };
      return {
        ...prev,
        venue: "",
        sort: "listed",
        page: 1,
        q: changes.tab || changes.order || changes.view ? "" : prev.q,
        ...changes,
      };
    });
  }
  return (
    <context.Provider value={{ filters, update }}>{children}</context.Provider>
  );
}
export function useDiscovery() {
  const state = useContext(context);
  if (!state) throw new Error("Discovery context required");
  return state;
}

type Topic =
  | "feed"
  | "coin"
  | "security"
  | "history"
  | "pools"
  | "pool"
  | "insights"
  | "poolHistory"
  | "liquidity"
  | "quotes";
// CoinGecko throttling clears on its own, so the screen retries after
// retryAfter seconds. A missing CoinGecko key does not, so it is final.
export class MarketError extends Error {
  constructor(
    message: string,
    public retryAfter?: number,
    public final = false,
  ) {
    super(message);
  }
}
const retries = (error: Error) =>
  error instanceof MarketError && !!error.retryAfter;

export function useMarket<T>(
  topic: Topic,
  params: Record<string, string> | null,
) {
  const t = useText();
  return useSWR<T>(
    params
      ? "/api/public/explore?" + new URLSearchParams({ topic, ...params })
      : null,
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          code?: string;
          retryAfter?: number;
        };
        if (body.code === "needs-key")
          throw new MarketError(
            t(
              "Needs a CoinGecko API key. A free Demo key turns this on.",
              "Butuh kunci API CoinGecko. Kunci Demo gratis bisa mengaktifkannya.",
            ),
            undefined,
            true,
          );
        if (body.retryAfter)
          throw new MarketError(
            t(
              "CoinGecko is busy. Retrying shortly…",
              "CoinGecko sedang sibuk. Mencoba lagi sebentar…",
            ),
            body.retryAfter,
          );
        throw new Error(
          response.status === 429
            ? t("Please try again in a minute.", "Coba lagi dalam satu menit.")
            : t("Data unavailable right now.", "Data belum tersedia."),
        );
      }
      return response.json();
    },
    {
      shouldRetryOnError: retries,
      // Spread the retries so screens waiting on the same block do not all
      // reach CoinGecko in the same second.
      onErrorRetry: (error, _key, _config, revalidate, { retryCount }) => {
        if (!(error instanceof MarketError) || !error.retryAfter) return;
        if (retryCount > 10) return;
        setTimeout(
          () => revalidate({ retryCount }),
          (error.retryAfter + 1 + Math.random() * 4) * 1000,
        );
      },
      dedupingInterval: 30000,
      refreshInterval: [
        "coin",
        "feed",
        "pool",
        "pools",
        "history",
        "poolHistory",
        "liquidity",
        "quotes",
      ].includes(topic)
        ? 120000
        : 0,
    },
  );
}
