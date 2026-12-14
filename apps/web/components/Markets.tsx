"use client";
import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { assets, money, quotesSchema, type Price } from "@arunika/shared";
import { featuredIcons } from "@/lib/icons";
import { Badge } from "./Badge";
import { Glyph, Pocket } from "./Pocket";
import {
  Brand,
  Attribution,
  SwitchLanguage,
  language,
  useLanguage,
} from "./Common";

export function Markets({ initial }: { initial: Price[] }) {
  const [index, set] = useState(0);
  const { id, switchLanguage } = useLanguage();
  const { data, error, mutate, isValidating } = useSWR(
    "/api/public/markets",
    async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error("Feed unavailable");
      return quotesSchema.parse(await r.json());
    },
    {
      fallbackData: initial,
      refreshInterval: 60000,
      revalidateOnMount: !initial.length,
      errorRetryInterval: 30000,
    },
  );
  const asset = assets[index];
  const price = error ? undefined : data?.find((p) => p.id === asset.id);
  const change = price?.change;
  const t = (en: string, ind: string) => (id ? ind : en);
  return (
    <language.Provider value={id}>
      <div className="market" data-theme={asset.theme}>
        <header className="mast">
          <Brand />
          <SwitchLanguage onClick={switchLanguage} />
        </header>
        <main className="stage">
          <div key={asset.id} className="art">
            <Pocket symbol={asset.symbol} />
          </div>
          <section className="quote" aria-live="polite">
            <h1>{asset.name}</h1>
            {price ? (
              <>
                <div className="price">
                  <strong>{money(price.value)}</strong>
                  {change != null && (
                    <span className="change">
                      {change > 0 && "+"}
                      {change.toFixed(Math.abs(change) < 0.01 ? 4 : 2)}% · 24h
                    </span>
                  )}
                </div>
                <Attribution showArrow={false} at={price.lastUpdatedAt} />
              </>
            ) : (
              <div className="price error">
                {isValidating
                  ? t("Updating prices…", "Memperbarui harga…")
                  : t("Price unavailable.", "Harga tidak tersedia.")}
                {!isValidating && (
                  <button onClick={() => mutate()}>
                    {t("Retry", "Coba lagi")}
                  </button>
                )}
              </div>
            )}
          </section>
          <div
            className="picker"
            role="group"
            aria-label={t("Choose asset", "Pilih aset")}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const next =
                (index + (e.key === "ArrowRight" ? 1 : -1) + assets.length) %
                assets.length;
              set(next);
              e.currentTarget.querySelectorAll("button")[next].focus();
            }}
          >
            {assets.map((a, i) => (
              <button
                type="button"
                key={a.id}
                aria-label={a.name + " " + a.symbol}
                className={"token " + a.theme}
                aria-pressed={i === index}
                onClick={() => set(i)}
              >
                <Badge url={featuredIcons[a.id]} ticker={a.symbol}>
                  <svg viewBox="-70 -70 140 140" fill="currentColor">
                    <Glyph symbol={a.symbol} />
                  </svg>
                </Badge>
                <span>{a.symbol}</span>
              </button>
            ))}
          </div>
        </main>
        <div className="landing-actions">
          {process.env.NEXT_PUBLIC_PRIVY_APP_ID && (
            <Link className="button" href="/app?entry=signin">
              {t("Sign in", "Masuk")}
            </Link>
          )}
          <Link
            className={
              process.env.NEXT_PUBLIC_PRIVY_APP_ID ? "guest-link" : "button"
            }
            href="/app?entry=guest"
          >
            {t("Continue as guest", "Lanjut sebagai tamu")}
          </Link>
        </div>
      </div>
    </language.Provider>
  );
}
