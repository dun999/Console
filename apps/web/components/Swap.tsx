"use client";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { ArrowDownUp, RefreshCw } from "lucide-react";
import {
  amountSchema,
  short,
  sol,
  usdc,
  type Portfolio,
} from "@arunika/shared";
import type { TokenDetail } from "@/lib/explore";
import type { SwapPreview } from "@/lib/server/swap";
import { featuredIcons } from "@/lib/icons";
import { Badge } from "./Badge";
import { Picker } from "./Picker";
import { useMarket } from "./Discovery";
import { useText } from "./Common";
import { useRead, useSession, useTransaction, Status } from "./Session";
import { ReviewScreen } from "./Review";

const bases = {
  SOL: { symbol: "SOL", image: featuredIcons.solana, mint: sol },
  USDC: { symbol: "USDC", image: featuredIcons["usd-coin"], mint: usdc },
};
type Base = keyof typeof bases;
type Token = { symbol: string; image: string | null; mint: string };

function useQuote(body: string | null) {
  const t = useText();
  const [pending, set] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => set(body), 450);
    return () => clearTimeout(timer);
  }, [body]);
  return useSWR<SwapPreview>(
    body && pending === body ? ["swap-preview", body] : null,
    async () => {
      const response = await fetch("/api/public/swap", {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          response.status === 429
            ? t("Please retry shortly.", "Coba lagi sebentar.")
            : data.error,
        );
      return data;
    },
    { refreshInterval: 25000, shouldRetryOnError: false },
  );
}

export function Swap({ id }: { id: string }) {
  const { me } = useSession();
  const t = useText();
  const {
    data: item,
    error,
    mutate,
  } = useMarket<TokenDetail>("coin", { id, currency: me.currency });
  if (!item || error) return <Status error={error} retry={mutate} />;
  if (!item.contract || item.stock)
    return (
      <Status error={t("Pair unavailable.", "Pasangan tidak tersedia.")} />
    );
  const mint = item.contract.address;
  // On devnet the app's USDC is a test mint, not the listed mainnet contract.
  const asset =
    mint === sol
      ? bases.SOL
      : mint === usdc || item.id === "usd-coin"
        ? bases.USDC
        : { mint, symbol: item.symbol, image: item.image };
  return <SwapForm key={mint} asset={asset} />;
}

function SwapForm({ asset }: { asset: Token }) {
  const t = useText();
  const session = useSession();
  const { data: portfolio, mutate: reload } = useRead<Portfolio>(
    "portfolio",
    60000,
  );
  const tx = useTransaction(() => {
    void reload();
  });
  const [against, select] = useState<Base>(
    asset.mint === usdc ? "SOL" : "USDC",
  );
  const [buy, setBuy] = useState(true);
  const [amount, setAmount] = useState("");
  const base = bases[against];
  const [pay, receive] = buy ? [base, asset] : [asset, base];
  const flexible = asset.mint !== sol && asset.mint !== usdc;
  const available = portfolio?.holdings.find(
    (h) => h.mint === pay.mint,
  )?.amount;
  const request = {
    mint: asset.mint,
    against,
    side: buy ? "buy" : "sell",
    amount,
  };
  const valid = amountSchema.safeParse(amount).success;
  const { data, error, mutate, isValidating } = useQuote(
    valid && !tx.review && !tx.receipt ? JSON.stringify(request) : null,
  );
  if (tx.review || tx.receipt) return <ReviewScreen tx={tx} />;
  function token(item: Token) {
    return (
      <span className="swap-token">
        <Badge url={item.image} ticker={item.symbol} />
        {flexible && item === base ? (
          <Picker<Base>
            label={t("Pair with", "Pasangkan dengan")}
            value={against}
            options={[
              { value: "USDC", label: "USDC" },
              { value: "SOL", label: "SOL" },
            ]}
            onChange={(value) => {
              select(value);
              tx.setError("");
            }}
          />
        ) : (
          <b>{item.symbol}</b>
        )}
      </span>
    );
  }
  const payLabel = t("You pay", "Kamu bayar");
  const receiveLabel = t("You receive", "Kamu terima");
  return (
    <form
      className="swap"
      onSubmit={(event) => {
        event.preventDefault();
        if (!session.guest && valid && data && !error && !isValidating)
          tx.run(() => tx.prepare("swap/prepare", request));
      }}
    >
      <div className="spread">
        <h1>{t("Swap", "Tukar")}</h1>
        <span className="swap-network">Solana</span>
      </div>
      <fieldset disabled={tx.busy}>
        <div className="spread">
          <label htmlFor="swap-in">{payLabel}</label>
          {portfolio && (
            <small>
              {t("Balance", "Saldo")} · {available ?? "0"} {pay.symbol}
            </small>
          )}
        </div>
        <div className="spread swap-line">
          {token(pay)}
          <input
            id="swap-in"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            required
            value={amount}
            maxLength={28}
            onChange={(e) => {
              const next = e.target.value.replace(",", ".");
              if (/^\d{0,15}(\.\d{0,12})?$/.test(next))
                setAmount(next.startsWith(".") ? "0" + next : next);
              tx.setError("");
            }}
          />
        </div>
        <button
          type="button"
          className="swap-flip"
          aria-label={t("Reverse pair", "Balik pasangan")}
          onClick={() => {
            setBuy(!buy);
            setAmount(data && !error ? data.output : "");
            tx.setError("");
          }}
        >
          <ArrowDownUp size={21} />
        </button>
        <span>{receiveLabel}</span>
        <div className="spread swap-line">
          {token(receive)}
          <output aria-label={receiveLabel}>
            {!valid || error ? "—" : data ? data.output : "…"}
          </output>
        </div>
      </fieldset>
      {flexible && (
        <details className="swap-mint">
          <summary>
            {asset.symbol} · {short(asset.mint)}
          </summary>
          <p className="address">{asset.mint}</p>
        </details>
      )}
      {error ? (
        <Status error={error} retry={mutate} />
      ) : data ? (
        <>
          <div className="spread rate">
            <b>
              1 {pay.symbol} ≈ {data.rate} {receive.symbol}
            </b>
            <button
              type="button"
              aria-label={t("Refresh quote", "Perbarui harga")}
              disabled={isValidating || tx.busy}
              onClick={() => mutate()}
            >
              <RefreshCw size={18} />
            </button>
          </div>
          <dl className="facts">
            <div>
              <dt>{t("Minimum received", "Minimum diterima")}</dt>
              <dd>
                {data.minimum} {receive.symbol}
              </dd>
            </div>
            <div>
              <dt>{t("Max slippage", "Batas slippage")}</dt>
              <dd>{data.slippageBps / 100}%</dd>
            </div>
            <div>
              <dt>{t("Swap fee", "Biaya tukar")}</dt>
              <dd>{data.feeBps === null ? "—" : data.feeBps / 100 + "%"}</dd>
            </div>
            <div>
              <dt>{t("Route", "Rute")}</dt>
              <dd>{data.venues.join(" · ") || "—"}</dd>
            </div>
          </dl>
          <p className="note">
            {t(
              "Live quote · Final rate and network fee at review.",
              "Harga terkini · Harga akhir dan biaya jaringan saat peninjauan.",
            )}
          </p>
        </>
      ) : (
        <p className="note" role="status">
          {valid
            ? t("Finding a route…", "Mencari rute…")
            : t(
                "Enter an amount for a live quote.",
                "Masukkan jumlah untuk melihat harga terkini.",
              )}
        </p>
      )}
      {tx.error && <Status error={tx.error} />}
      {session.guest ? (
        session.login ? (
          <button className="button" type="button" onClick={session.login}>
            {t("Sign in to swap", "Masuk untuk menukar")}
          </button>
        ) : (
          <p className="guest-note">
            {t(
              "Preview only · Sign in to swap.",
              "Pratinjau · Masuk untuk menukar.",
            )}
          </p>
        )
      ) : (
        <button
          className="button"
          disabled={tx.busy || isValidating || !data || !!error || !valid}
        >
          {tx.busy
            ? t("Checking route…", "Memeriksa rute…")
            : t("Review swap", "Tinjau transaksi")}
        </button>
      )}
    </form>
  );
}
