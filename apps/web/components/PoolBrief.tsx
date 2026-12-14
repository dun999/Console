import { appName } from "@/lib/brand";
import { type DexPool, type PoolSide, type Security } from "@/lib/explore";
import {
  completeWeek,
  feeRatio,
  type LiquidityMove,
  type PriceSeries,
} from "@/lib/market-history";
import { useMarket } from "./Discovery";
import { Status } from "./Session";
import { Attribution, useText } from "./Common";
import { Badge } from "./Badge";
import { compact, percent } from "./MarketParts";
import { Go } from "./Navigation";
import { short } from "@arunika/shared";

function SideScore({ token }: { token: PoolSide }) {
  const t = useText();
  const { data, error, mutate } = useMarket<Security>("security", {
    id: token.address,
  });
  return (
    <div>
      <Go
        className="spread side-score"
        to={{ page: "coin", id: token.address }}
      >
        <span className="inline">
          <Badge ticker={token.symbol} url={token.image} />
          <span>
            {token.symbol}
            <small>{short(token.address)}</small>
          </span>
        </span>
        <span>
          {data?.score != null
            ? data.score.toFixed(1) + " / 100"
            : !data && !error
              ? "…"
              : "—"}
        </span>
      </Go>
      {error && <Status error={error} retry={mutate} />}
      {data?.honeypot && (
        <p role="alert">
          {t(
            "Honeypot warning. Selling may be blocked.",
            "Peringatan honeypot. Penjualan bisa terblokir.",
          )}
        </p>
      )}
    </div>
  );
}

function VolumeContext({ pool }: { pool: DexPool }) {
  const t = useText();
  const { data, error, mutate } = useMarket<PriceSeries & { asOf: number }>(
    "poolHistory",
    { id: pool.address, currency: "usd", days: "30" },
  );
  if (error || !data) return <Status error={error} retry={mutate} />;
  const week = completeWeek(data, pool.created, data.asOf);
  if (!week)
    return (
      <p>
        {t(
          "This pool lacks seven full UTC days of volume data. A weekly comparison is unavailable.",
          "Data volume belum mencakup tujuh hari UTC penuh. Perbandingan mingguan belum tersedia.",
        )}
      </p>
    );
  const change =
    week.average > 0 && pool.volume !== null
      ? (pool.volume / week.average - 1) * 100
      : null;
  const peak = Math.max(...week.volumes);
  const fmt = new Intl.DateTimeFormat(t("en-GB", "id-ID"), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return (
    <>
      <p>
        {t(
          "Average daily volume over the last seven complete UTC days was ",
          "Rata-rata volume harian selama tujuh hari UTC penuh terakhir sebesar ",
        )}
        <b>{compact(week.average, "usd")}</b>.
        {change !== null && (
          <>
            {" "}
            {t("The latest 24 hours are ", "Volume 24 jam terakhir ")}
            <b>{percent(change)}</b>
            {t(" relative to that average.", " dibandingkan rata-rata itu.")}
          </>
        )}
      </p>
      <div
        className="daily-volumes"
        role="list"
        aria-label={t("Daily volume in USD", "Volume harian dalam USD")}
      >
        {week.volumes.map((amount, i) => {
          const date = fmt.format(week.start + i * 86400000);
          return (
            <div
              key={date}
              role="listitem"
              aria-label={date + " · " + compact(amount, "usd")}
            >
              <span
                style={{
                  height: (peak === 0 ? 0 : (amount / peak) * 86) + "px",
                }}
              />
              <small>{date}</small>
            </div>
          );
        })}
      </div>
    </>
  );
}

function LiquidityChanges({ pool }: { pool: DexPool }) {
  const t = useText();
  const { data, error, mutate } = useMarket<LiquidityMove[]>("liquidity", {
    id: pool.address,
  });
  if (error || !data) return <Status error={error} retry={mutate} />;
  if (!data.length)
    return (
      <p>
        {t(
          "No recent liquidity events reported.",
          "Belum ada laporan perubahan likuiditas.",
        )}
      </p>
    );
  const fmt = new Intl.DateTimeFormat(t("en-GB", "id-ID"), {
    timeZone: "Asia/Jakarta",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <section>
      <h2>{t("Liquidity changes", "Perubahan likuiditas")}</h2>
      <p className="note">
        {t(
          "Most recent deposits and withdrawals reported by CoinGecko · WIB",
          "Setoran dan penarikan terakhir menurut CoinGecko · WIB",
        )}
      </p>
      <ol className="moves">
        {data.map(({ at, kind, usd }, i) => (
          <li key={at + "-" + i} className="spread">
            <span>
              {kind === "add" ? t("Added", "Masuk") : t("Removed", "Keluar")}
              <small>{fmt.format(at)}</small>
            </span>
            <b>{compact(usd, "usd")}</b>
          </li>
        ))}
      </ol>
      <Attribution />
    </section>
  );
}

export function PoolBrief({ pool }: { pool: DexPool }) {
  const t = useText();
  const ratio = feeRatio(pool);
  const turnover =
    pool.volume !== null && pool.liquidity !== null && pool.liquidity > 0
      ? pool.volume / pool.liquidity
      : null;
  return (
    <>
      <section className="brief">
        <h2 className="brand-heading">{appName}</h2>
        {turnover !== null && (
          <p>
            {t("In the last 24 hours, ", "Dalam 24 jam terakhir, ")}
            {pool.dex}
            {t(" recorded ", " mencatat ")}
            <b>{compact(pool.volume, "usd")}</b>
            {t(" of volume in this pool, ", " volume di pool ini, ")}
            {turnover.toLocaleString("en-US", { maximumSignificantDigits: 3 })}×
            {t(" its current liquidity.", " likuiditas saat ini.")}
          </p>
        )}
        {pool.netBuy !== null && (
          <p>
            {pool.netBuy === 0 ? (
              t("Buy and sell volume matched.", "Volume beli dan jual sama.")
            ) : (
              <>
                {" "}
                {pool.netBuy > 0
                  ? t(
                      "Buys exceeded sells by ",
                      "Volume beli lebih besar dari jual sebesar ",
                    )
                  : t(
                      "Sells exceeded buys by ",
                      "Volume jual lebih besar dari beli sebesar ",
                    )}
                <b>{compact(Math.abs(pool.netBuy), "usd")}</b>
                {t(" for ", " untuk ")}
                {pool.base.symbol}.
              </>
            )}
          </p>
        )}
        <VolumeContext pool={pool} />
        <Attribution />
      </section>
      <section>
        <h2>{t("Fee context", "Perbandingan biaya")}</h2>
        <p>
          {ratio === null ? (
            t(
              "The reported data is missing a fee tier, volume or usable liquidity, so the fee ratio is unavailable.",
              "Data biaya, volume, atau likuiditas belum lengkap untuk menghitung rasio biaya.",
            )
          ) : (
            <>
              {t(
                "At the current fee tier, estimated gross fees over 24 hours equal ",
                "Berdasarkan tarif saat ini, estimasi biaya kotor 24 jam setara ",
              )}
              <b>
                {ratio.toLocaleString("en-US", { maximumSignificantDigits: 3 })}
                %
              </b>
              {t(
                " of current pool liquidity.",
                " dari likuiditas pool saat ini.",
              )}
            </>
          )}
        </p>
        <p>
          {t(
            "LP earnings depend on the position’s active range, the protocol’s share and price moves. This data cannot tell you your APY.",
            "Pendapatan LP bergantung pada rentang aktif posisi, bagian protokol, dan perubahan harga. Data ini tidak menentukan APY kamu.",
          )}
        </p>
        <Attribution />
      </section>
      <section>
        <h2>GT Score · Solana</h2>
        <p className="note">
          {t(
            "Check both token addresses. Scores reflect activity and available security signals.",
            "Periksa kedua alamat token. Skor mencerminkan aktivitas dan sinyal keamanan yang tersedia.",
          )}
        </p>
        <SideScore token={pool.base} />
        <SideScore token={pool.quote} />
        <Attribution />
      </section>
      {pool.hasLiquidityEvents && <LiquidityChanges pool={pool} />}
    </>
  );
}
