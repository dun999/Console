"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import useSWR from "swr";
import {
  ChartPie,
  ChevronRight,
  Coins,
  GraduationCap,
  Layers,
} from "lucide-react";
import { money, type Portfolio } from "@arunika/shared";
import type { Positions } from "@/lib/server/positions";
import type { Performance } from "@/lib/explore";
import { Attribution, useText } from "./Common";
import { Status, useSession } from "./Session";
import { Go } from "./Navigation";
import { Badge } from "./Badge";
import { Contained } from "./Contained";

function usePortfolio<T>(
  owner: string,
  section: "portfolio" | "positions" | "performance",
) {
  const {
    guest,
    api,
    me: { currency },
  } = useSession();
  const t = useText();
  return useSWR<T>(
    owner ? [guest ? "watch" : "account", owner, section, currency] : null,
    async () => {
      if (!guest) return api<T>(section);
      const response = await fetch("/api/public/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: owner, section, currency }),
      });
      if (!response.ok)
        throw new Error(
          response.status === 400
            ? t("Check the Solana address.", "Periksa alamat Solana.")
            : t("Couldn’t load this wallet.", "Gagal memuat dompet."),
        );
      return response.json();
    },
    { refreshInterval: 60000, shouldRetryOnError: false },
  );
}

type WalletTab = "tokens" | "pools";

// Holdings today against the same amounts 7 and 30 days ago. Not a profit and
// loss: buys, sells and transfers in between are not counted.
function Change({ owner }: { owner: string }) {
  const t = useText();
  const { data } = usePortfolio<Performance>(owner, "performance");
  if (!data?.windows?.length) return null;
  return (
    <p
      className="performance"
      title={t(
        "Your current holdings, valued with CoinGecko prices from 7 and 30 days ago. Trades and transfers since then are not counted.",
        "Aset kamu saat ini, dinilai dengan harga CoinGecko 7 dan 30 hari lalu. Transaksi dan transfer sejak itu tidak dihitung.",
      )}
    >
      {data.windows.map((w) => (
        <span key={w.days} data-trend={w.change >= 0 ? "up" : "down"}>
          {w.days}
          {t("d", "h")} {w.change >= 0 ? "+" : "−"}
          {money(Math.abs(w.now - w.then), data.currency)} (
          {Math.abs(w.change).toFixed(1)}%)
        </span>
      ))}
      <small>{t("if held", "jika ditahan")}</small>
    </p>
  );
}

function EmptyPortfolio({
  tab,
  connected,
}: {
  tab: WalletTab;
  connected: boolean;
}) {
  const t = useText();
  const session = useSession();
  const tokens = tab === "tokens";
  const Icon = tokens ? Coins : Layers;
  function hint() {
    if (!connected)
      return session.guest && session.login
        ? t(
            "Sign in or tap ••• to view a public wallet.",
            "Masuk atau ketuk ••• untuk melihat dompet publik.",
          )
        : t(
            "Tap ••• to view a public wallet.",
            "Ketuk ••• untuk melihat dompet publik.",
          );
    if (tokens)
      return t(
        "Tokens received by this wallet will appear here.",
        "Token yang diterima dompet ini akan muncul di sini.",
      );
    return session.guest
      ? t(
          "Open Meteora positions will appear here.",
          "Posisi Meteora yang terbuka akan muncul di sini.",
        )
      : t(
          "Your Meteora positions and Patungan contributions will appear here.",
          "Posisi Meteora dan kontribusi Patungan kamu akan muncul di sini.",
        );
  }
  return (
    <div className="portfolio-empty">
      <Icon size={46} strokeWidth={1.8} aria-hidden />
      <h2>
        {tokens
          ? t("No tokens yet", "Belum ada token")
          : t("No pool positions yet", "Belum ada posisi pool")}
      </h2>
      <p>{hint()}</p>
    </div>
  );
}

function Holdings({ portfolio: p }: { portfolio: Portfolio }) {
  const { me } = useSession();
  const t = useText();
  const main = p.holdings
    .filter(
      (h) => h.value !== null && (me.currency !== "idr" || h.value >= 1000),
    )
    .slice(0, 4);
  const rest = p.holdings.filter((h) => !main.includes(h));
  const line = (h: Portfolio["holdings"][number]) => {
    const content = (
      <>
        <span className="holding">
          <Badge url={h.image} ticker={h.symbol} />
          <span>
            {h.name}
            <small>
              {h.amount} {h.symbol}
            </small>
          </span>
        </span>
        <span>
          {h.value === null
            ? t("Unpriced", "Tanpa harga")
            : money(h.value, me.currency)}
        </span>
      </>
    );
    return h.id ? (
      <Go className="spread row" key={h.mint} to={{ page: "coin", id: h.id }}>
        {content}
      </Go>
    ) : (
      <div className="spread row" key={h.mint}>
        {content}
      </div>
    );
  };
  return (
    <>
      {main.map(line)}
      {rest.length > 0 && (
        <details>
          <summary>
            {t("Other balances", "Saldo lainnya")} ({rest.length})
          </summary>
          {rest.map(line)}
        </details>
      )}
      {!p.holdings.length && <EmptyPortfolio tab="tokens" connected />}
    </>
  );
}

function PoolPositions({ owner }: { owner: string }) {
  const t = useText();
  const { data, error, mutate } = usePortfolio<Positions>(owner, "positions");
  if (!data || error) return <Status error={error} retry={mutate} />;
  return (
    <>
      {data.patungan.map((p) => (
        <Go
          key={p.address}
          className="spread row"
          to={{ page: "patungan", id: p.address }}
        >
          <span>
            {p.title}
            <small>
              Patungan ·{" "}
              {p.refundable
                ? t("Refund available", "Bisa dikembalikan")
                : t("Contributed", "Kontribusi")}
            </small>
          </span>
          <span>{p.amount} USDC</span>
        </Go>
      ))}
      {data.liquidity.map((p) => (
        <Go
          key={p.id}
          className="spread row"
          to={{ page: "dex", id: p.address }}
        >
          <span>
            {p.name}
            <small>
              Meteora {p.venue}
              {p.outOfRange && t(" · Out of range", " · Di luar rentang")}
            </small>
          </span>
          <span>
            {money(p.balance, "usd")}
            <small>
              {money(p.fees, "usd")} {t("unclaimed", "belum diklaim")}
            </small>
          </span>
        </Go>
      ))}
      {!data.missing.length &&
        !data.patungan.length &&
        !data.liquidity.length && <EmptyPortfolio tab="pools" connected />}
      {!!data.missing.length && (
        <p className="note" role="alert">
          {t("Unavailable", "Tidak tersedia")} · {data.missing.join(", ")}{" "}
          <button type="button" onClick={() => mutate()}>
            {t("Retry", "Coba lagi")}
          </button>
        </p>
      )}
      {data.more && (
        <p className="note">
          {t(
            "Only the first 250 results per venue are shown.",
            "Hanya 250 hasil pertama per bursa ditampilkan.",
          )}
        </p>
      )}
    </>
  );
}

export function PortfolioSections({
  owner,
  actions,
  lookup,
}: {
  owner: string;
  actions: ReactNode;
  lookup: ReactNode;
}) {
  const [tab, select] = useState<WalletTab>("tokens");
  const { me, guest } = useSession();
  const t = useText();
  const {
    data: p,
    error,
    mutate,
  } = usePortfolio<Portfolio>(owner, "portfolio");
  const balance =
    p?.total == null
      ? t("Price unavailable", "Harga tidak tersedia")
      : money(p.total, me.currency);
  return (
    <>
      {owner && (
        <section className="hero-balance wallet-card">
          {error || !p ? (
            <Status error={error} retry={mutate} />
          ) : (
            <>
              <Go className="inline" to="settings">
                {p.partial
                  ? t("Priced assets", "Aset dengan harga")
                  : t("Wallet balance", "Saldo dompet")}{" "}
                · {me.currency.toUpperCase()}
                <ChevronRight size={16} />
              </Go>
              <h1 style={{ "--characters": balance.length } as CSSProperties}>
                {balance}
              </h1>
              {p.total !== null && p.holdings.length > 0 && (
                <Contained>
                  <Change owner={owner} />
                </Contained>
              )}
              {p.total !== null && p.holdings.length > 0 && (
                <Attribution at={p.at} />
              )}
            </>
          )}
        </section>
      )}
      {actions}
      <Go to="learn" className="spread diary-link">
        <span className="inline">
          <GraduationCap size={20} />
          {t(
            "Learn mode · practice with pretend money",
            "Mode belajar · latihan dengan uang pura-pura",
          )}
        </span>
        <ChevronRight size={18} />
      </Go>
      {(!guest || !owner) && (
        <Go to="diary" className="spread diary-link">
          <span className="inline">
            <ChartPie size={20} />
            {t("Financial diary", "Catatan keuangan")}
          </span>
          <ChevronRight size={18} />
        </Go>
      )}
      <div className="spread portfolio-header">
        <div role="tablist" aria-label={t("Portfolio", "Portofolio")}>
          {(["tokens", "pools"] as const).map((value) => (
            <button
              type="button"
              role="tab"
              id={"tab-" + value}
              aria-controls={"panel-" + value}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              key={value}
              onClick={() => select(value)}
              onKeyDown={(event) => {
                const other = value === "tokens" ? "pools" : "tokens";
                const shortcuts: Record<string, WalletTab> = {
                  Home: "tokens",
                  End: "pools",
                  ArrowLeft: other,
                  ArrowRight: other,
                };
                const next = shortcuts[event.key];
                if (!next) return;
                event.preventDefault();
                select(next);
                document.getElementById("tab-" + next)?.focus();
              }}
            >
              {value === "tokens" ? t("Tokens", "Token") : t("Pools", "Pool")}
            </button>
          ))}
        </div>
        {lookup}
      </div>
      <section
        className="portfolio-group"
        role="tabpanel"
        id="panel-tokens"
        aria-labelledby="tab-tokens"
        hidden={tab !== "tokens"}
        tabIndex={0}
      >
        {tab === "tokens" &&
          (!owner ? (
            <EmptyPortfolio tab="tokens" connected={false} />
          ) : (
            p && !error && <Holdings portfolio={p} />
          ))}
        {tab === "tokens" &&
          p &&
          !error &&
          !guest &&
          !p.holdings.some(
            (h) => h.id === "solana" && Number(h.amount) >= 0.005,
          ) && (
            <p className="note">
              {t(
                "Keep SOL for network fees.",
                "Sisakan SOL untuk biaya jaringan.",
              )}{" "}
              <Go to={{ page: "swap", id: "solana" }}>
                {t("Get SOL", "Beli SOL")}
              </Go>
            </p>
          )}
      </section>
      <section
        className="portfolio-group"
        role="tabpanel"
        id="panel-pools"
        aria-labelledby="tab-pools"
        hidden={tab !== "pools"}
        tabIndex={0}
      >
        {tab === "pools" &&
          (owner ? (
            <PoolPositions owner={owner} />
          ) : (
            <EmptyPortfolio tab="pools" connected={false} />
          ))}
      </section>
    </>
  );
}
