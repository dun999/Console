"use client";
import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { assets, money, quotesSchema, type Price } from "@arunika/shared";
import { featuredIcons } from "@/lib/icons";
import { Badge } from "./Badge";
import { Intro } from "./Intro";
import { sectionNames, sections, themes, type Section } from "./Navigation";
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
  const [section, select] = useState<Section | "markets">("markets");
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
  const names = { markets: id ? "Pasar" : "Markets", ...sectionNames(id) };
  const asset = assets[index];
  const price = error ? undefined : data?.find((p) => p.id === asset.id);
  const change = price?.change;
  const move = (n: number) => set((index + n + assets.length) % assets.length);
  const t = (en: string, ind: string) => (id ? ind : en);
  return (
    <language.Provider value={id}>
      <div
        className="market"
        data-theme={section === "markets" ? asset.theme : themes[section]}
      >
        <header className="mast">
          <Brand />
          <nav className="public-nav" aria-label={t("Main menu", "Menu utama")}>
            {(["markets", ...sections] as const).map((item) => (
              <button
                type="button"
                key={item}
                aria-pressed={section === item}
                onClick={() => select(item)}
              >
                {names[item]}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            <SwitchLanguage onClick={switchLanguage} />
            <Link className="button small" href="/app">
              {t("Open app", "Buka aplikasi")}
              <ArrowUpRight size={18} />
            </Link>
          </div>
        </header>
        {section === "markets" ? (
          <>
            <main className="stage">
              <section className="quote" aria-live="polite">
                <div className="eyebrow">
                  <span className="signal" /> {t("Market price", "Harga pasar")}
                  <span className="ticker">{asset.symbol} / IDR</span>
                </div>
                <h1 key={asset.id} className="asset-name">
                  {asset.name}
                </h1>
                {price ? (
                  <div className="price">
                    <strong>{money(price.value)}</strong>
                    {change != null && (
                      <span
                        className="change"
                        aria-label={
                          t("24 hour change", "Perubahan 24 jam") +
                          " " +
                          change.toFixed(3) +
                          "%"
                        }
                      >
                        {change >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                        {Math.abs(change).toFixed(
                          Math.abs(change) < 0.01 ? 4 : 2,
                        )}
                        % <span>24h</span>
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="price error">
                    {isValidating
                      ? t("Updating prices…", "Memperbarui harga…")
                      : t("Price unavailable.", "Harga tidak tersedia.")}
                    {!isValidating && (
                      <button onClick={() => mutate()}>
                        <RefreshCw size={16} />
                        {t("Retry", "Coba lagi")}
                      </button>
                    )}
                  </div>
                )}
                {price && <Attribution at={price.lastUpdatedAt} />}
                <Link className="button cta" href="/app">
                  {t("Open wallet", "Buka dompet")} <ArrowUpRight size={24} />
                </Link>
              </section>
              <div key={asset.symbol} className="art">
                <Pocket symbol={asset.symbol} />
              </div>
            </main>
            <nav
              className="picker"
              aria-label={t("Choose asset", "Pilih aset")}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") move(1);
                if (e.key === "ArrowLeft") move(-1);
              }}
            >
              <button
                className="round"
                aria-label={t("Previous asset", "Aset sebelumnya")}
                onClick={() => move(-1)}
              >
                <ArrowLeft />
              </button>
              {assets.map((a, i) => (
                <button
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
              <button
                className="round"
                aria-label={t("Next asset", "Aset berikutnya")}
                onClick={() => move(1)}
              >
                <ArrowRight />
              </button>
            </nav>
          </>
        ) : (
          <Intro key={section} view={section} />
        )}
      </div>
    </language.Provider>
  );
}
