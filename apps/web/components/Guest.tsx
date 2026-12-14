"use client";
import { useEffect, useState, type ReactNode } from "react";
import useSWR from "swr";
import {
  assets,
  handleSchema,
  modes,
  quotesSchema,
  type Mode,
  type Market,
} from "@arunika/shared";
import { context, useSession } from "./Session";
import { useText } from "./Common";

type Preview = { handle: string | null; mode: Mode };
const previewKey = "conSOLe.guest";
function readPreview(): Preview | null {
  try {
    const saved = JSON.parse(localStorage.getItem(previewKey) ?? "null");
    const mode = modes.find((m) => m === saved?.mode);
    if (!mode) return null;
    const parsed = handleSchema.safeParse(saved.handle);
    return { mode, handle: parsed.success ? parsed.data : null };
  } catch {
    return null;
  }
}
export function GuestSession({
  children,
  login,
}: {
  children: ReactNode;
  login?: () => void;
}) {
  const t = useText();
  const [preview, setPreview] = useState<Preview | null>();
  const [watching, watch] = useState("");
  const [currency, change] = useState("idr");
  useEffect(() => {
    queueMicrotask(() => {
      setPreview(readPreview());
      if (localStorage.getItem("guestCurrency") === "usd") change("usd");
    });
  }, []);
  if (preview === undefined) return null;
  const unavailable = async (): Promise<never> => {
    throw new Error(
      t("This action requires a wallet.", "Tindakan ini memerlukan dompet."),
    );
  };
  return (
    <context.Provider
      value={{
        guest: true,
        watching,
        watch,
        login,
        address: null,
        me: {
          handle: preview?.handle ?? null,
          mode: preview?.mode ?? null,
          address: null,
          region: false,
          stocks: false,
          currency,
        },
        setCurrency(value) {
          const code = value === "usd" ? "usd" : "idr";
          localStorage.setItem("guestCurrency", code);
          change(code);
        },
        api: unavailable,
        sign: unavailable,
        authorize: unavailable,
        refresh: unavailable,
        savePreview(handle, mode) {
          const next = { handle, mode };
          localStorage.setItem(previewKey, JSON.stringify(next));
          setPreview(next);
        },
        async logout() {
          localStorage.removeItem(previewKey);
          localStorage.removeItem("conSOLe.previewLimits");
          watch("");
          setPreview(null);
        },
      }}
    >
      {children}
    </context.Provider>
  );
}

export async function readPublicData(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Market data unavailable.");
  return response.json();
}

export function useGuestQuotes() {
  const { guest, me } = useSession();
  const quotes = useSWR(
    guest ? "/api/public/markets" : null,
    async (url) => quotesSchema.parse(await readPublicData(url)),
    { refreshInterval: 60000, shouldRetryOnError: false },
  );
  const data: Market[] | undefined = quotes.data?.flatMap((q) => {
    const asset = assets.find((a) => a.id === q.id);
    return asset
      ? [
          {
            ...asset,
            price: me.currency === "usd" ? q.usd : q.value,
            change: me.currency === "usd" ? null : q.change,
            at: q.lastUpdatedAt,
          },
        ]
      : [];
  });
  return {
    data,
    prices: quotes.data,
    error: quotes.error,
    mutate: quotes.mutate,
  };
}
