"use client";
import { useEffect, useState } from "react";
import type { LiveRef } from "@arunika/shared";
import { formatPrice } from "@/lib/explore";
import { useText } from "./Common";
import "./live.css";

type Tick = { id: string; currency: string; price: number; at: number };

// CoinGecko's price stream, relayed by /api/live. Without a paid plan the
// endpoint answers 404 and EventSource stops, so nothing renders.
export function useLivePrice(id: string, currency: string) {
  const [tick, setTick] = useState<Tick>();
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource(
      "/api/live?" + new URLSearchParams({ id, currency }),
    );
    source.onmessage = (event) => {
      try {
        const next = JSON.parse(event.data) as Tick;
        if (next.id === id && next.price > 0) setTick(next);
      } catch {}
    };
    return () => source.close();
  }, [id, currency]);
  return tick;
}

// Guard threshold shown to the user, matching the server's default price guard.
const guard = 2;

export function LivePrice({ live }: { live: LiveRef }) {
  const t = useText();
  const tick = useLivePrice(live.id, live.currency);
  if (!tick) return null;
  const move = (tick.price / live.price - 1) * 100;
  const moved = Math.abs(move) >= guard;
  return (
    <div className="live-price" data-moved={moved}>
      <div className="spread">
        <span className="inline">
          <span className="live-dot" aria-hidden />
          {t("Live", "Langsung")} · {live.symbol}{" "}
          <b>{formatPrice(tick.price, live.currency)}</b>
        </span>
        <small>
          {(move > 0 ? "+" : "") + move.toFixed(2)}%{" "}
          {t("since quote", "sejak kutipan")}
        </small>
      </div>
      {moved && (
        <strong role="alert">
          {t(
            `The price moved more than ${guard}% since your quote. Go back for a new quote.`,
            `Harga bergerak lebih dari ${guard}% sejak kutipan. Kembali untuk kutipan baru.`,
          )}
        </strong>
      )}
      <small className="live-source">
        {t("CoinGecko price stream", "Aliran harga CoinGecko")}
      </small>
    </div>
  );
}
