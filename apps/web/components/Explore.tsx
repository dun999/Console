"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Search,
  X,
} from "lucide-react";
import {
  tabs,
  views,
  poolOrders,
  formatPrice,
  grossFees,
  type MarketPage,
  type PoolPage,
  type Token,
} from "@/lib/explore";
import { Attribution, useText } from "./Common";
import { useDiscovery, useMarket } from "./Discovery";
import { sortPools, type PoolSort } from "@/lib/market-history";
import { modeInfo } from "./Onboarding";
import { Picker } from "./Picker";
import { Go } from "./Navigation";
import { Status, useSession } from "./Session";
import { Badge } from "./Badge";
import { Trend, PoolRow, percent } from "./MarketParts";

function MarketSearch() {
  const t = useText();
  const {
    filters: { q, mode, tab },
    update,
  } = useDiscovery();
  const [text, set] = useState(q);
  const pending = text.trim() !== q;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => update({ q: text.trim() }), 400);
    return () => clearTimeout(timer);
  }, [text, pending, update]);
  const prompt =
    tab === "pools"
      ? mode === "degen"
        ? t("Pair, token or pool address", "Pasangan, token, atau alamat pool")
        : t("Filter pairs or DEXs", "Cari pasangan atau DEX")
      : tab === "crypto" && mode === "degen"
        ? t("Token or Solana mint", "Token atau mint Solana")
        : t("Name or ticker", "Nama atau simbol");
  return (
    <form
      className="lookup"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        update({ q: text.trim() });
      }}
    >
      <Search size={18} aria-hidden />
      <input
        type="search"
        placeholder={prompt}
        aria-label={t("Search", "Cari")}
        value={text}
        maxLength={80}
        onChange={(e) => set(e.target.value)}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
      />
      {text && (
        <button
          type="button"
          aria-label={t("Clear search", "Hapus pencarian")}
          onClick={() => {
            set("");
            update({ q: "" });
          }}
        >
          <X size={16} />
        </button>
      )}
    </form>
  );
}
function TurnPage({ more }: { more: boolean }) {
  const {
    filters: { page },
    update,
  } = useDiscovery();
  const t = useText();
  if (!more && page === 1) return null;
  const turn = (n: number) => {
    update({ page: n });
    document.querySelector(".explore")?.scrollIntoView({ block: "start" });
  };
  return (
    <div className="spread pagination">
      <button
        type="button"
        className="inline"
        disabled={page === 1}
        onClick={() => turn(page - 1)}
      >
        <ChevronLeft size={17} />
        {t("Previous", "Sebelumnya")}
      </button>
      <span>{page}</span>
      <button
        type="button"
        className="inline"
        disabled={!more}
        onClick={() => turn(page + 1)}
      >
        {t("Next", "Berikutnya")}
        <ChevronRight size={17} />
      </button>
    </div>
  );
}
function TokenLine({ item }: { item: Token }) {
  return (
    <Go className="token-line" to={{ page: "coin", id: item.id }}>
      <Badge url={item.image} ticker={item.symbol} />
      <span className="identity">
        <b>{item.name}</b>
        <small>
          {item.symbol}
          {item.rank && item.id.endsWith("-xstock") ? " · #" + item.rank : ""}
        </small>
      </span>
      <span className="trace">
        <Trend values={item.spark} />
      </span>
      <span className="values">
        {formatPrice(item.price, item.currency)}
        <small>{percent(item.change)}</small>
      </span>
    </Go>
  );
}
function MarketView() {
  const t = useText();
  const {
    filters: { mode, view },
    update,
  } = useDiscovery();
  const names = {
    top: t("Market cap", "Kapitalisasi"),
    trending: t("Trending", "Populer"),
    gainers: t("Top gainers", "Naik tertinggi"),
    losers: t("Top losers", "Turun terdalam"),
  };
  const notes = {
    top: "",
    trending:
      mode === "degen"
        ? t(
            "Most searched on CoinGecko in the last 24 hours, on Solana.",
            "Paling banyak dicari di CoinGecko dalam 24 jam terakhir, di Solana.",
          )
        : t(
            "Coins from your list that are trending on CoinGecko.",
            "Koin dari daftarmu yang sedang populer di CoinGecko.",
          ),
    gainers:
      mode === "degen"
        ? t(
            "CoinGecko top gainers over 24 hours with a Solana mint.",
            "Kenaikan tertinggi 24 jam versi CoinGecko dengan mint Solana.",
          )
        : t(
            "Your list, by 24-hour gain.",
            "Daftarmu, menurut kenaikan 24 jam.",
          ),
    losers:
      mode === "degen"
        ? t(
            "CoinGecko top losers over 24 hours with a Solana mint.",
            "Penurunan terdalam 24 jam versi CoinGecko dengan mint Solana.",
          )
        : t(
            "Your list, by 24-hour loss.",
            "Daftarmu, menurut penurunan 24 jam.",
          ),
  };
  return (
    <>
      <div className="venue-controls">
        <Picker
          label={t("Show", "Tampilkan")}
          value={view}
          options={views.map((value) => ({ value, label: names[value] }))}
          onChange={(view) => update({ view })}
        />
      </div>
      {notes[view] && <p className="note">{notes[view]}</p>}
    </>
  );
}
function TokenFeed() {
  const {
    filters: { mode, tab, q, page, view },
  } = useDiscovery();
  const { me } = useSession();
  const t = useText();
  const moving = tab === "crypto" && !q && view !== "top";
  const { data, error, mutate } = useMarket<MarketPage>("feed", {
    tab,
    mode,
    q,
    page: String(page),
    currency: me.currency,
    ...(moving ? { view } : {}),
  });
  if (error || !data) return <Status error={error} retry={mutate} />;
  const tokens = data.items;
  const dates = tokens.map((v) => v.at).filter((x) => x !== null);
  return (
    <>
      {!data.items.length ? (
        <p className="status">
          {moving
            ? t(
                "Nothing in this mode right now.",
                "Belum ada di mode ini sekarang.",
              )
            : t(
                "No matching assets in this mode.",
                "Tidak ada aset yang cocok di mode ini.",
              )}
        </p>
      ) : (
        <>
          <div className="labels spread">
            <span>{t("Asset", "Aset")}</span>
            <span>{t("7 days", "7 hari")}</span>
            <span>{t("Price · 24h", "Harga · 24j")}</span>
          </div>
          {tokens.map((item) => (
            <TokenLine key={item.id} item={item} />
          ))}
          <Attribution at={dates.length ? Math.min(...dates) : undefined} />
        </>
      )}
      <TurnPage more={data.more} />
    </>
  );
}

function DexFeed() {
  const t = useText();
  const {
    filters: { mode, order, page, q, venue: dex, sort },
    update,
  } = useDiscovery();
  const { data, error, mutate } = useMarket<PoolPage>("pools", {
    mode,
    order,
    page: String(page),
    q,
  });
  const venue = data?.items.filter((p) => !dex || p.dex === dex) ?? [];
  const items = sortPools(venue, sort);
  const metricLabels: Record<PoolSort, string> = {
    listed: t("As listed", "Urutan awal"),
    liquidity: t("Liquidity", "Likuiditas"),
    volume: t("24h volume", "Volume 24j"),
    fees: t("Est. 24h fees", "Est. biaya 24j"),
    ratio: t("Fees / liquidity", "Biaya / likuiditas"),
  };
  const hasFees = venue.some((p) => grossFees(p) != null);
  const orders = {
    top: t("Top pools", "Teratas"),
    trending: t("Trending", "Populer"),
    new: t("New pools", "Pool baru"),
    screened: t("Screened", "Tersaring"),
  };
  const exchanges = Array.from(new Set(data?.items.map((p) => p.dex)));
  return (
    <>
      <div className="venue-controls">
        {mode === "degen" && !q && (
          <Picker
            label={t("Pool order", "Urutan pool")}
            value={order}
            options={poolOrders.map((value) => ({
              value,
              label: orders[value],
            }))}
            onChange={(order) => update({ order })}
          />
        )}
        <Picker
          label={t("Exchange", "Bursa")}
          value={dex}
          options={[
            { value: "", label: t("All DEXs", "Semua DEX") },
            ...exchanges.map((value) => ({ value, label: value })),
          ]}
          onChange={(venue) => update({ venue, sort: "listed" })}
        />
        {data && (
          <Picker
            label={t("Sort this page", "Urutkan halaman")}
            display={sort === "listed" ? t("Sort by", "Urutkan") : undefined}
            value={sort}
            options={(Object.keys(metricLabels) as PoolSort[])
              .filter((v) => hasFees || !(v === "fees" || v === "ratio"))
              .map((value) => ({ value, label: metricLabels[value] }))}
            onChange={(sort) => update({ sort })}
          />
        )}
      </div>
      {mode === "degen" && !q && order === "screened" && (
        <p className="note">
          {t(
            "CoinGecko Megafilter · GT Score 75+, listed on CoinGecko, $50K+ liquidity and $25K+ 24h volume. Still verify both mints.",
            "Megafilter CoinGecko · GT Score 75+, terdaftar di CoinGecko, likuiditas $50 ribu+ dan volume 24 jam $25 ribu+. Tetap periksa kedua mint.",
          )}
        </p>
      )}
      {sort === "ratio" && (
        <p className="note">
          {t(
            "Estimated 24h gross fees divided by current pool liquidity. This is not an LP return.",
            "Estimasi biaya kotor 24 jam dibagi likuiditas saat ini. Angka ini bukan imbal hasil LP.",
          )}
        </p>
      )}
      {error || !data ? (
        <Status error={error} retry={mutate} />
      ) : (
        <>
          {items.length ? (
            <>
              <div className="labels spread">
                <span>{t("Pair · DEX", "Pasangan · DEX")}</span>
                <span>
                  {sort === "listed"
                    ? t("Liquidity · 24h vol", "Likuiditas · Vol 24j")
                    : metricLabels[sort]}
                </span>
              </div>
              {items.map((item) => (
                <PoolRow key={item.address} item={item} sort={sort} />
              ))}
              {data.partial && (
                <p className="note">
                  {t(
                    "Open a pool for its fee details.",
                    "Buka pool untuk detail biaya.",
                  )}
                </p>
              )}
              <Attribution />
            </>
          ) : (
            <p className="status">
              {t(
                "No matching pools on this page.",
                "Tidak ada pool yang cocok di halaman ini.",
              )}
            </p>
          )}
          <TurnPage more={data.more} />
        </>
      )}
    </>
  );
}

export function Explore() {
  const t = useText();
  const {
    filters: { mode, tab, page, q, order, view },
    update,
  } = useDiscovery();
  const names = {
    crypto: t("Crypto", "Kripto"),
    stocks: t("Stocks", "Saham"),
    funds: t("ETFs", "ETF"),
    pools: t("Pools", "Pool"),
  };
  const header = t("Invest", "Investasi");
  return (
    <section className="explore" aria-label={header}>
      <div className="spread market-heading">
        <h1>{header}</h1>
        <span className="inline">
          <Go className="learn-chip inline" to="learn">
            <GraduationCap size={16} aria-hidden />
            {t("Learn", "Belajar")}
          </Go>
          <span className="mode-label">{modeInfo[mode].label}</span>
        </span>
      </div>
      <div
        className="market-tabs"
        role="group"
        aria-label={t("Browse markets", "Jelajahi pasar")}
      >
        {tabs.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === tab}
            onClick={() => update({ tab: value })}
          >
            {names[value]}
          </button>
        ))}
      </div>
      <MarketSearch key={[tab, mode, order, view].join("/")} />
      {tab === "crypto" && !q && <MarketView />}
      {tab === "crypto" && (view === "top" || !!q) && (
        <p className="note">
          {mode === "safe"
            ? t(
                "Solana · Top 10 by market cap · No meme coins or extra stablecoins",
                "Solana · 10 terbesar menurut kapitalisasi · Tanpa koin meme atau stablecoin tambahan",
              )
            : mode === "balanced"
              ? t(
                  "Solana · Top 25 by market cap · No meme coins or extra stablecoins",
                  "Solana · 25 terbesar menurut kapitalisasi · Tanpa koin meme atau stablecoin tambahan",
                )
              : t(
                  "Solana · Verify the mint before trading",
                  "Solana · Periksa mint sebelum transaksi",
                )}
        </p>
      )}
      {(tab === "stocks" || tab === "funds") && (
        <p className="note">
          {t(
            "Solana xStocks · Prices and ranks refer to the tokens.",
            "xStocks Solana · Harga dan peringkat berdasarkan token.",
          )}
        </p>
      )}
      {tab === "pools" && (
        <p className="note">
          {mode === "safe"
            ? t(
                "Solana · Top 10 assets · $1M minimum",
                "Solana · 10 teratas · Min. $1 juta",
              )
            : mode === "balanced"
              ? t(
                  "Solana · Top 25 · $100K minimum liquidity",
                  "Solana · 25 teratas · Likuiditas min. $100 ribu",
                )
              : t("Solana · Verify both mints", "Solana · Periksa kedua mint")}
        </p>
      )}
      {tab === "pools" ? (
        <DexFeed key={[mode, page, q, order].join("/")} />
      ) : (
        <TokenFeed />
      )}
    </section>
  );
}
