import { Badge } from "./Badge";
import { ChevronRight } from "lucide-react";
import { type DexPool } from "@/lib/explore";
import { useText } from "./Common";
import { poolMetric, type PoolSort } from "@/lib/market-history";
import { Go } from "./Navigation";

export function compact(n: number | null, currency?: string) {
  if (n === null) return "—";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumSignificantDigits: 3,
    ...(currency
      ? { style: "currency", currency, currencyDisplay: "narrowSymbol" }
      : {}),
  }).format(n);
}
export function percent(n: number | null) {
  if (n === null) return "—";
  return (
    (n > 0 ? "+" : "") +
    n.toLocaleString("en-US", {
      maximumFractionDigits: Math.abs(n) < 0.01 ? 4 : 2,
    }) +
    "%"
  );
}
export function Trend({
  values,
  large = false,
}: {
  values: number[];
  large?: boolean;
}) {
  const t = useText();
  if (values.length < 2) return null;
  const min = Math.min(...values),
    max = Math.max(...values);
  const h = large ? 138 : 34,
    w = large ? 360 : 76;
  return (
    <svg
      className={large ? "series" : "spark"}
      viewBox={"0 0 " + w + " " + h}
      preserveAspectRatio="none"
      aria-hidden={!large}
      role={large ? "img" : undefined}
      aria-label={
        large
          ? t("Price range ", "Rentang harga ") + min + " – " + max
          : undefined
      }
    >
      <polyline
        points={values
          .map((v, i) =>
            [
              (i / (values.length - 1)) * w,
              max === min ? h / 2 : h - 3 - ((v - min) / (max - min)) * (h - 6),
            ].join(","),
          )
          .join(" ")}
        stroke="currentColor"
        strokeWidth={large ? 2.25 : 1.5}
        strokeLinecap="round"
        fill="none"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function PairLogo({ item: { base, quote } }: { item: DexPool }) {
  return (
    <span className="pair">
      <Badge url={base.image} ticker={base.symbol} />
      <Badge url={quote.image} ticker={quote.symbol} />
    </span>
  );
}
export function PoolRow({
  item,
  sort = "listed",
}: {
  item: DexPool;
  sort?: PoolSort;
}) {
  const value = poolMetric(item, sort);
  const t = useText();
  return (
    <Go className="pool-line" to={{ page: "dex", id: item.address }}>
      <PairLogo item={item} />
      <span className="identity">
        <b>{item.name}</b>
        <small>{item.dex.replace(/ \(Solana\)$/i, "")}</small>
      </span>
      <span className="values">
        {sort === "ratio" && value != null
          ? value.toLocaleString("en-US", { maximumSignificantDigits: 3 }) + "%"
          : compact(value, "USD")}
        <small>
          {sort === "volume" || sort === "ratio"
            ? t("Liq. ", "Lik. ") + compact(item.liquidity, "USD")
            : "Vol " + compact(item.volume, "USD")}
        </small>
      </span>
      <ChevronRight size={15} aria-hidden />
    </Go>
  );
}
