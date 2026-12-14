"use client";

import { useState, type CSSProperties } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Gift,
  Info,
  RotateCcw,
  UsersRound,
  HandCoins,
} from "lucide-react";
import { explorerTx, money } from "@arunika/shared";
import {
  breakdown,
  diaryMonths,
  type Category,
  type Diary,
  type Direction,
} from "@/lib/diary";
import { Attribution, useText } from "./Common";
import { Picker } from "./Picker";
import { Status, useRead, useSession } from "./Session";
import "./diary.css";

const styles = {
  send: { color: "#9a58ae", Icon: ArrowUpRight },
  gift: { color: "#cc6068", Icon: Gift },
  contribute: { color: "#eb861e", Icon: UsersRound },
  receive: { color: "#09866e", Icon: ArrowDownLeft },
  giftReceived: { color: "#cc6068", Icon: Gift },
  payout: { color: "#258ac8", Icon: HandCoins },
  refund: { color: "#9a58ae", Icon: RotateCcw },
};

// Guest examples never enter a member's cache or a public wallet lookup.
function example(month: string, index: number, currency: string): Diary {
  const samples: [Category, number, string][] = [
    ["send", 64, "@bima"],
    ["contribute", 48, "Patungan"],
    ["gift", 32, "@sari"],
    ["send", 16, "@ayu"],
    ["receive", 120, "@dewi"],
    ["giftReceived", 40, "@bima"],
    ["payout", 80, "Patungan"],
    ["refund", 16, "Patungan"],
  ];
  return {
    currency,
    converted: false,
    missing: 0,
    entries:
      index > 2
        ? []
        : samples.map(([category, value, description], i) => ({
            category,
            description,
            created:
              month + "-" + String(8 - i).padStart(2, "0") + "T03:00:00Z",
            amount: String(
              (value + index * (i + 3)) * (currency === "idr" ? 16000 : 1),
            ),
          })),
  };
}

export function DiaryScreen() {
  const t = useText();
  const { guest, me } = useSession();
  const [now] = useState(() => new Date());
  const months = diaryMonths(now, t("en-US", "id-ID"));
  const [month, setMonth] = useState(months[0].value);
  const [direction, change] = useState<Direction>("out");
  const list = useRead<Diary>(
    guest ? null : "diary?month=" + month + "&currency=" + me.currency,
    60000,
  );
  const data = guest
    ? example(
        month,
        months.findIndex((m) => m.value === month),
        me.currency,
      )
    : list.data;
  return (
    <section className="diary">
      <div className="spread">
        <h1>{t("Financial diary", "Catatan keuangan")}</h1>
        {guest && (
          <span className="diary-sample">
            {t("Sample data", "Contoh data")}
          </span>
        )}
      </div>
      <div className="portfolio-header">
        <div role="tablist" aria-label={t("Cash flow", "Arus kas")}>
          {(["out", "in"] as const).map((value) => (
            <button
              type="button"
              role="tab"
              key={value}
              id={"flow-" + value}
              aria-controls="flow-panel"
              aria-selected={direction === value}
              tabIndex={direction === value ? 0 : -1}
              onClick={() => change(value)}
              onKeyDown={(event) => {
                const other = value === "out" ? "in" : "out";
                const keys: Record<string, Direction> = {
                  ArrowLeft: other,
                  ArrowRight: other,
                  Home: "out",
                  End: "in",
                };
                const next = keys[event.key];
                if (!next) return;
                event.preventDefault();
                change(next);
                document.getElementById("flow-" + next)?.focus();
              }}
            >
              {value === "out"
                ? t("Spending", "Pengeluaran")
                : t("Income", "Pemasukan")}
            </button>
          ))}
        </div>
      </div>
      <Picker
        label={t("Month", "Bulan")}
        value={month}
        options={months}
        onChange={setMonth}
      />
      <div
        role="tabpanel"
        id="flow-panel"
        aria-labelledby={"flow-" + direction}
        key={month + direction}
      >
        {data ? (
          <Summary data={data} direction={direction} guest={!!guest} />
        ) : (
          <Status error={list.error} retry={list.mutate} />
        )}
      </div>
    </section>
  );
}

function Summary({
  data,
  direction,
  guest,
}: {
  data: Diary;
  direction: Direction;
  guest: boolean;
}) {
  const t = useText();
  const names: Record<Category, string> = {
    send: t("Transfers", "Transfer"),
    gift: t("Gifts sent", "Hadiah terkirim"),
    contribute: t("Patungan contributions", "Kontribusi Patungan"),
    receive: t("Transfers received", "Transfer masuk"),
    giftReceived: t("Gifts received", "Hadiah diterima"),
    payout: t("Patungan payouts", "Pencairan Patungan"),
    refund: t("Patungan refunds", "Pengembalian Patungan"),
  };
  const { total, categories } = breakdown(data.entries, direction);
  const format = (value: number) => money(value, data.currency);
  const amount = format(total.toNumber());
  const date = new Intl.DateTimeFormat(t("en-GB", "id-ID"), {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  });
  const segments = categories.map(({ category, share }, i) => {
    const start = categories.slice(0, i).reduce((sum, g) => sum + g.share, 0);
    const angle = (start + share / 2) * Math.PI * 2;
    const gap = categories.length === 1 ? 0 : Math.min(0.005, share / 3);
    return { category, share, start, angle, gap, ...styles[category] };
  });
  return (
    <>
      <div className="diary-ring">
        <svg viewBox="0 0 240 240" fill="none" strokeWidth="16" aria-hidden>
          <circle cx="120" cy="120" r="100" stroke="var(--wash)" />
          {segments.map(({ category, color, share, start, gap }) => (
            <circle
              key={category}
              cx="120"
              cy="120"
              r="100"
              pathLength="1"
              transform="rotate(-90 120 120)"
              stroke={color}
              strokeDasharray={`${share - gap} 1`}
              strokeDashoffset={-start - gap / 2}
            />
          ))}
        </svg>
        {segments.map(
          ({ category, Icon, color, angle, share }) =>
            share >= 0.06 && (
              <span
                aria-hidden
                className="diary-icon"
                key={category}
                style={{
                  color,
                  left: 50 + (Math.sin(angle) * 100) / 2.4 + "%",
                  top: 50 - (Math.cos(angle) * 100) / 2.4 + "%",
                }}
              >
                <Icon size={18} />
              </span>
            ),
        )}
        <div className="diary-total">
          <span>
            {direction === "out"
              ? t("Total spending", "Total pengeluaran")
              : t("Total income", "Total pemasukan")}
          </span>
          <strong style={{ "--digits": amount.length } as CSSProperties}>
            {amount}
          </strong>
          <span>{data.currency.toUpperCase()}</span>
        </div>
      </div>
      <details className="diary-info">
        <summary>
          <Info size={18} />
          {t("About cash flow", "Tentang arus kas")}
          <ChevronRight size={17} />
        </summary>
        <p>
          {guest &&
            t(
              "These are examples. Sign in to see your payments. ",
              "Ini contoh data. Masuk untuk melihat transaksi kamu. ",
            )}
          {t(
            "Includes confirmed transfers, gifts and Patungan payments in this app by Jakarta month. Estimates exclude swaps, fees and external deposits.",
            "Mencakup transfer, hadiah, dan pembayaran Patungan terkonfirmasi di aplikasi ini per bulan WIB. Estimasi tidak termasuk swap, biaya, dan setoran dari luar.",
          )}
        </p>
      </details>
      {data.converted && (
        <p className="note">
          {t(
            "Some amounts use current exchange rates.",
            "Sebagian nilai memakai kurs saat ini.",
          )}
        </p>
      )}
      {!!data.missing && (
        <p className="note">
          {data.missing}{" "}
          {t(
            "unpriced payments excluded.",
            "pembayaran tanpa harga dikecualikan.",
          )}
        </p>
      )}
      <h2>{t("Categories", "Kategori")}</h2>
      {!categories.length && (
        <p className="note">
          {t(
            "No matching payments this month.",
            "Tidak ada pembayaran yang sesuai bulan ini.",
          )}
        </p>
      )}
      {categories.map(({ category, share, amount, items }) => {
        const { Icon, color } = styles[category];
        return (
          <details className="diary-category" key={category}>
            <summary>
              <span className="diary-icon" style={{ color }}>
                <Icon size={20} />
              </span>
              <span>
                {names[category]}
                <small>
                  {format(amount.toNumber())}{" "}
                  <b>{share < 0.005 ? "<1" : Math.round(share * 100)}%</b>
                </small>
              </span>
              <ChevronRight size={18} />
            </summary>
            {items.map((item) => (
              <div className="diary-entry" key={item.signature ?? item.created}>
                <span>
                  {date.format(new Date(item.created))}
                  <small>{item.description}</small>
                  {item.historical && (
                    <small className="diary-then">
                      {t(
                        "Valued at CoinGecko's price on that day",
                        "Dinilai dengan harga CoinGecko pada hari itu",
                      )}
                    </small>
                  )}
                  {item.today && Number(item.amount) > 0 && (
                    <small className="diary-today">
                      {t("Worth ", "Senilai ")}
                      {format(Number(item.today))}
                      {t(" today", " hari ini")} (
                      {(Number(item.today) / Number(item.amount) - 1 >= 0
                        ? "+"
                        : "") +
                        (
                          (Number(item.today) / Number(item.amount) - 1) *
                          100
                        ).toFixed(1)}
                      %)
                    </small>
                  )}
                </span>
                {item.signature ? (
                  <a
                    className="inline"
                    href={explorerTx(item.signature)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {format(Number(item.amount))}
                    <ArrowUpRight size={15} />
                  </a>
                ) : (
                  format(Number(item.amount))
                )}
              </div>
            ))}
          </details>
        );
      })}
      {!guest && !!categories.length && <Attribution />}
    </>
  );
}
