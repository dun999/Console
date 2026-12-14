"use client";
import { useState } from "react";
import type { PriceSeries } from "@/lib/market-history";
import { formatPrice, type TokenDetail } from "@/lib/explore";
import { useText, Attribution } from "./Common";
import { Status } from "./Session";
import { useMarket } from "./Discovery";
import { compact, Trend } from "./MarketParts";

type Source = "coin" | "contract" | "pool";
type ChartItem = Pick<TokenDetail, "id" | "currency" | "at">;

function Scrubber({
  series,
  currency,
}: {
  series: PriceSeries;
  currency: string;
}) {
  const t = useText();
  const [position, set] = useState<number | null>(null);
  const { prices, volumes } = series;
  const last = prices.length - 1;
  const index = Math.min(position ?? last, last);
  const [time, price] = prices[index];
  const values = prices.map((row) => row[1]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const date =
    new Intl.DateTimeFormat(t("en-GB", "id-ID"), {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(time) + " WIB";
  const text = formatPrice(price, currency);
  const top =
    high === low
      ? 50
      : (100 * (3 + (132 * (high - price)) / (high - low))) / 138;
  return (
    <>
      <div className="chart-reading">
        <span>{date}</span>
        <strong>{text}</strong>
      </div>
      <div className="scrub">
        <Trend values={values} large />
        <span
          className="sample"
          style={{ left: (index / last) * 100 + "%", top: top + "%" }}
        />
        <input
          className="chart-slider"
          type="range"
          min="0"
          max={last}
          step="1"
          value={index}
          aria-label={t("Inspect price history", "Telusuri riwayat harga")}
          aria-valuetext={date + " · " + text}
          onChange={(e) => set(Number(e.target.value))}
        />
      </div>
      {volumes && (
        <div className="chart-reading">
          <span>{t("Interval volume", "Volume interval")}</span>
          <b>{compact(volumes[index], "usd")}</b>
        </div>
      )}
    </>
  );
}
export function PriceChart({
  item,
  source = "coin",
}: {
  item: ChartItem;
  source?: Source;
}) {
  const [days, select] = useState("7");
  const t = useText();
  const onchain = source !== "coin";
  const { data, error, mutate } = useMarket<PriceSeries>(
    source === "pool" ? "poolHistory" : "history",
    {
      id: item.id,
      currency: item.currency,
      days,
    },
  );
  return (
    <section aria-label={t("Chart", "Grafik")}>
      <div className="plot">
        {error || !data || data.prices.length < 2 ? (
          <Status
            error={
              error ||
              (data
                ? t(
                    "Not enough price history for this period.",
                    "Riwayat harga belum cukup untuk periode ini.",
                  )
                : undefined)
            }
            retry={mutate}
          />
        ) : (
          <Scrubber key={days} series={data} currency={item.currency} />
        )}
      </div>
      <div className="periods">
        {(onchain ? ["1", "7", "30"] : ["1", "7", "30", "365"]).map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={n === days}
            onClick={() => select(n)}
          >
            {n === "365" ? "1Y" : n + "D"}
          </button>
        ))}
      </div>
      {onchain && (
        <p className="note">
          {t(
            "USD close by interval. Times mark the start of each interval. The last one may still be open.",
            "Harga penutupan USD. Waktu menunjukkan awal interval. Interval terakhir mungkin masih berjalan.",
          )}
        </p>
      )}
      <Attribution at={item.at ?? undefined} />
    </section>
  );
}
