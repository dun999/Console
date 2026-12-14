"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  Gift,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  UsersRound,
} from "lucide-react";
import type { MarketAlert } from "@/lib/explore";
import { compact } from "./MarketParts";
import {
  explorerTx,
  short,
  type Activity,
  type Contact,
} from "@arunika/shared";
import { Attribution, useText } from "./Common";
import { Go, useNavigation } from "./Navigation";
import { Status, useAction, useRead, useSession } from "./Session";
import "./notifications.css";

const when = (iso: string) => new Date(iso).toLocaleString();
const brief = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const labels: Record<string, [string, string]> = {
  send: ["Sent", "Terkirim"],
  gift: ["Gift sent", "Hadiah terkirim"],
  receive: ["Received", "Diterima"],
  swap: ["Swap", "Tukar"],
  create: ["New Patungan", "Patungan baru"],
  contribute: ["Patungan contribution", "Setoran patungan"],
  release: ["Patungan release", "Pencairan patungan"],
  refund: ["Patungan refund", "Pengembalian patungan"],
  cancel: ["Patungan cancelled", "Patungan dibatalkan"],
  payout: ["Patungan payout", "Pembayaran patungan"],
};
function label(a: Activity, t: (en: string, id: string) => string) {
  if (a.gift) return t("Gift received", "Hadiah diterima");
  const pair = labels[a.kind];
  return pair ? t(pair[0], pair[1]) : a.kind;
}
const wrapped = (a: Activity) => !!a.gift && !a.gift.opened;

// The header dot and the Notifications page share one cached request.
export function useActivity() {
  const { guest } = useSession();
  return useRead<Activity[]>(guest ? null : "activity", 30000);
}
export function useWrappedGifts() {
  return useActivity().data?.filter(wrapped).length ?? 0;
}

// CoinGecko data is mainnet data, whatever cluster the wallet uses.
const mainnetTx = (tx: string) => "https://solscan.io/tx/" + tx;

function AlertLine({ alert: a }: { alert: MarketAlert }) {
  const t = useText();
  if (a.kind === "trade") {
    const sold = a.side === "sell";
    const Icon = sold ? TrendingDown : TrendingUp;
    return (
      <div className="market-alert" data-tone={sold ? "warn" : "info"}>
        <Icon size={20} aria-hidden />
        <div>
          <b>
            {sold
              ? t(
                  `Whale sold ${compact(a.usd, "usd")} of ${a.symbol}`,
                  `Whale menjual ${a.symbol} senilai ${compact(a.usd, "usd")}`,
                )
              : t(
                  `Whale bought ${compact(a.usd, "usd")} of ${a.symbol}`,
                  `Whale membeli ${a.symbol} senilai ${compact(a.usd, "usd")}`,
                )}
          </b>
          <small>
            {a.share !== null &&
              t(
                `${a.share.toFixed(1)}% of the ${a.dex} pool · `,
                `${a.share.toFixed(1)}% dari pool ${a.dex} · `,
              )}
            {brief(new Date(a.at).toISOString())} ·{" "}
            <a href={mainnetTx(a.tx)} target="_blank" rel="noreferrer">
              {t("Transaction", "Transaksi")}
            </a>{" "}
            ·{" "}
            <Go to={{ page: "poolBrief", id: a.pool }}>{t("Pool", "Pool")}</Go>
          </small>
        </div>
      </div>
    );
  }
  if (a.kind === "holders")
    return (
      <div className="market-alert" data-tone="warn">
        <UsersRound size={20} aria-hidden />
        <div>
          <b>
            {t(
              `Top 10 wallets hold ${a.top10}% of ${a.symbol}`,
              `10 dompet teratas memegang ${a.top10}% ${a.symbol}`,
            )}
          </b>
          <small>
            {t(
              "Concentrated supply can move the price fast. Some may be exchange or treasury wallets.",
              "Pasokan yang terpusat bisa menggerakkan harga dengan cepat. Sebagian bisa jadi dompet bursa atau treasuri.",
            )}
          </small>
        </div>
      </div>
    );
  return (
    <div className="market-alert" data-tone="warn">
      <ShieldAlert size={20} aria-hidden />
      <div>
        <b>
          {a.mintAuthority && a.freezeAuthority
            ? t(
                `${a.symbol} can still be minted and frozen`,
                `${a.symbol} masih bisa dicetak dan dibekukan`,
              )
            : a.mintAuthority
              ? t(
                  `${a.symbol} can still be minted`,
                  `${a.symbol} masih bisa dicetak`,
                )
              : t(
                  `${a.symbol} accounts can be frozen`,
                  `Akun ${a.symbol} bisa dibekukan`,
                )}
        </b>
        <small>
          {t(
            "The issuer kept this authority on Solana.",
            "Penerbit masih memegang otoritas ini di Solana.",
          )}
        </small>
      </div>
    </div>
  );
}

// Whale trades and rug signals on the tokens this wallet holds.
function MarketAlerts() {
  const t = useText();
  const alerts = useRead<MarketAlert[]>("alerts", 120000);
  return (
    <section
      className="market-alerts"
      aria-label={t("Market alerts", "Peringatan pasar")}
    >
      <h2>{t("Market alerts", "Peringatan pasar")}</h2>
      {alerts.error ? (
        <Status error={alerts.error} retry={alerts.mutate} />
      ) : !alerts.data ? (
        <p className="note" role="status">
          {t(
            "Checking your tokens for whale trades…",
            "Memeriksa token kamu untuk transaksi whale…",
          )}
        </p>
      ) : !alerts.data.length ? (
        <p className="note">
          {t(
            "No whale trades or rug signals on your tokens in the last 24 hours.",
            "Tidak ada transaksi whale atau tanda rug pada token kamu dalam 24 jam terakhir.",
          )}
        </p>
      ) : (
        <>
          {alerts.data.map((a, i) => (
            <AlertLine key={a.kind + a.mint + i} alert={a} />
          ))}
          <Attribution />
        </>
      )}
    </section>
  );
}

export function Notifications() {
  const t = useText();
  const { guest } = useSession();
  const list = useActivity();
  const contacts = useRead<Contact[]>(guest ? null : "contacts");
  const saved = new Set(contacts.data?.map((c) => c.address));
  if (guest)
    return (
      <section className="center form">
        <h1>{t("Notifications", "Notifikasi")}</h1>
        <p>
          {t(
            "Gifts from friends, whale alerts on your tokens and your transfers, gifts and trades will appear here once you connect a wallet.",
            "Hadiah dari teman, peringatan whale pada tokenmu, serta transfer, hadiah, dan transaksimu akan muncul di sini setelah dompet terhubung.",
          )}
        </p>
        <Go className="button" to="invest">
          {t("Browse markets", "Lihat pasar")}
        </Go>
      </section>
    );
  if (!list.data) return <Status error={list.error} retry={list.mutate} />;
  const gifts = list.data.filter(wrapped);
  const history = list.data.filter((a) => !wrapped(a));
  return (
    <>
      <h1>{t("Notifications", "Notifikasi")}</h1>
      {gifts.length > 0 && (
        <section className="gift-inbox" aria-label={t("Gifts", "Hadiah")}>
          {gifts.map((a) => (
            <div className="gift-note" key={a.signature}>
              <span className="gift-badge" aria-hidden>
                <Gift size={22} />
              </span>
              <div>
                <b>
                  {t(
                    `@${a.gift!.from} sent you a gift`,
                    `@${a.gift!.from} mengirim hadiah`,
                  )}
                </b>
                <small>{when(a.created)}</small>
              </div>
              <Go
                className="button gift-claim"
                to={{ page: "unwrap", id: a.signature }}
              >
                {t("Claim", "Klaim")}
              </Go>
            </div>
          ))}
        </section>
      )}
      <MarketAlerts />
      <h2>{t("Activity", "Aktivitas")}</h2>
      {!history.length && (
        <p>{t("No transactions yet.", "Belum ada transaksi.")}</p>
      )}
      {history.map((a) => (
        <details className="activity-item" key={a.signature}>
          <summary>
            <span>
              {a.description}
              <small>{brief(a.created)}</small>
            </span>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <dl className="facts">
            <div>
              <dt>{t("Type", "Jenis")}</dt>
              <dd>{label(a, t)}</dd>
            </div>
            <div>
              <dt>{t("Time", "Waktu")}</dt>
              <dd>{when(a.created)}</dd>
            </div>
            <div>
              <dt>{t("Transaction", "Transaksi")}</dt>
              <dd>
                <a
                  className="inline"
                  href={explorerTx(a.signature)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {short(a.signature)}
                  <ArrowUpRight size={15} />
                </a>
              </dd>
            </div>
          </dl>
          {(a.gift ||
            (a.counterparty &&
              contacts.data &&
              !saved.has(a.counterparty))) && (
            <div className="activity-actions">
              {a.gift && (
                <Go to={{ page: "unwrap", id: a.signature }}>
                  {t("View gift", "Lihat hadiah")}
                </Go>
              )}
              {a.counterparty &&
                contacts.data &&
                !saved.has(a.counterparty) && (
                  <Go to={{ page: "contacts", address: a.counterparty }}>
                    {t("Save contact", "Simpan kontak")}
                  </Go>
                )}
            </div>
          )}
        </details>
      ))}
      {history.length > 0 && <Attribution />}
    </>
  );
}

// Lines that burst from the box as it opens, every 45 degrees.
const burst = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return {
    x1: 100 + Math.cos(a) * 58,
    y1: 86 + Math.sin(a) * 50,
    x2: 100 + Math.cos(a) * 80,
    y2: 86 + Math.sin(a) * 70,
  };
});

function GiftBox() {
  return (
    <svg className="giftbox" viewBox="0 0 200 196" aria-hidden>
      <g className="giftbox-burst">
        {burst.map((l, i) => (
          <line key={i} {...l} />
        ))}
      </g>
      <ellipse className="giftbox-shadow" cx="100" cy="186" rx="72" ry="7" />
      <g className="giftbox-body">
        {/* The far inside wall, hidden by the lid until it opens. */}
        <path className="giftbox-inside" d="M40 100 L54 84 H146 L160 100 Z" />
        <rect className="box" x="34" y="96" width="132" height="86" rx="12" />
        <rect className="ribbon" x="89" y="96" width="22" height="86" />
      </g>
      <g className="giftbox-lid">
        <rect className="lid" x="24" y="68" width="152" height="34" rx="10" />
        <rect className="ribbon" x="89" y="68" width="22" height="34" />
        <path
          className="ribbon"
          d="M100 66 C 84 34, 52 40, 62 58 C 69 69, 88 67, 100 66 Z"
        />
        <path
          className="ribbon"
          d="M100 66 C 116 34, 148 40, 138 58 C 131 69, 112 67, 100 66 Z"
        />
        <circle className="ribbon" cx="100" cy="64" r="9" />
      </g>
    </svg>
  );
}

export function GiftReveal({ id }: { id: string }) {
  const t = useText();
  const { api } = useSession();
  const { back } = useNavigation();
  const item = useRead<Activity>("gifts/" + id);
  const list = useActivity();
  const act = useAction();
  const [opening, setOpening] = useState(false);
  if (!item.data?.gift)
    return <Status error={item.error} retry={item.mutate} />;
  const { gift } = item.data;
  const [amount, value] = (gift.summary ?? "").split(" ≈ ");
  const state = gift.opened ? (opening ? "opening" : "open") : "wrapped";
  return (
    <section className="form center unwrap" data-state={state}>
      <p className="gift-from">
        {gift.opened
          ? t(`From @${gift.from}`, `Dari @${gift.from}`)
          : t(`@${gift.from} sent you a gift`, `@${gift.from} mengirim hadiah`)}
      </p>
      <GiftBox />
      {gift.opened ? (
        <div className="gift-contents" role="status">
          <strong className="amount">{amount}</strong>
          {value && <span className="gift-value">≈ {value}</span>}
          {gift.note && <blockquote>“{gift.note}”</blockquote>}
          <small>
            {when(item.data.created)} ·{" "}
            <a
              href={explorerTx(item.data.signature)}
              target="_blank"
              rel="noreferrer"
            >
              {short(item.data.signature)}
            </a>
          </small>
          <p className="gift-hint">
            {t(
              "It is already in your wallet.",
              "Hadiah ini sudah ada di dompetmu.",
            )}
          </p>
          <button type="button" className="button" onClick={back}>
            {t("Done", "Selesai")}
          </button>
        </div>
      ) : (
        <>
          <h1>{t("You have a gift", "Ada hadiah untukmu")}</h1>
          <button
            type="button"
            className="button"
            disabled={act.busy}
            onClick={() =>
              act.run(async () => {
                const next = await api<Activity>("gifts/" + id + "/reveal", {});
                setOpening(true);
                await item.mutate(next, { revalidate: false });
                await list.mutate();
              })
            }
          >
            <Gift size={20} aria-hidden />
            {t("Reveal gift", "Buka hadiah")}
          </button>
        </>
      )}
      {act.error && <Status error={act.error} />}
    </section>
  );
}
