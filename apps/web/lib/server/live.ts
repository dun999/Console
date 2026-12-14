import "server-only";
import { requireEnv } from "./errors";

// One shared connection to CoinGecko's price stream (CGSimplePrice) per server
// process. Browsers never see the key: they listen through /api/live.
export type Tick = {
  id: string;
  currency: string;
  price: number;
  change: number | null;
  at: number;
};
type Listener = (tick: Tick) => void;

const channel = JSON.stringify({ channel: "CGSimplePrice" });
const key = (id: string, currency: string) => id + ":" + currency;

class PriceStream {
  private socket?: WebSocket;
  private ready = false;
  private retry = 0;
  private idle?: ReturnType<typeof setTimeout>;
  private listeners = new Map<string, Set<Listener>>();
  private latest = new Map<string, Tick>();
  private sent = new Set<string>();

  listen(id: string, currency: string, fn: Listener) {
    const k = key(id, currency);
    const set = this.listeners.get(k) ?? new Set();
    set.add(fn);
    this.listeners.set(k, set);
    clearTimeout(this.idle);
    const last = this.latest.get(k);
    if (last) fn(last);
    if (!this.socket) this.connect();
    else this.sync();
    return () => {
      set.delete(fn);
      if (!set.size) this.listeners.delete(k);
      if (this.listeners.size) return this.sync();
      // Keep the socket briefly so a reconnecting browser reuses it.
      this.idle = setTimeout(() => {
        if (this.listeners.size) return;
        this.socket?.close();
        this.socket = undefined;
        this.ready = false;
        this.sent.clear();
        this.latest.clear();
      }, 30000);
    };
  }

  private send(message: object) {
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(message));
  }

  // Subscribe to what listeners want and drop what nobody watches.
  private sync() {
    if (!this.ready) return;
    const wanted = new Set(this.listeners.keys());
    const split = (keys: string[]) => ({
      ids: [...new Set(keys.map((k) => k.split(":")[0]))],
      currencies: [...new Set(keys.map((k) => k.split(":")[1]))],
    });
    const added = [...wanted].filter((k) => !this.sent.has(k));
    const removed = [...this.sent].filter((k) => !wanted.has(k));
    // The docs do not say whether set_tokens adds or replaces, so always send
    // the whole set. Resending a coin is harmless.
    if (added.length) {
      const { ids, currencies } = split([...wanted]);
      this.send({
        command: "message",
        identifier: channel,
        data: JSON.stringify({
          coin_id: ids,
          vs_currencies: currencies,
          action: "set_tokens",
        }),
      });
    }
    const gone = split(removed).ids.filter(
      (id) => ![...wanted].some((k) => k.startsWith(id + ":")),
    );
    if (gone.length)
      this.send({
        command: "message",
        identifier: channel,
        data: JSON.stringify({ coin_id: gone, action: "unset_tokens" }),
      });
    for (const k of removed) {
      this.sent.delete(k);
      this.latest.delete(k);
    }
    for (const k of added) this.sent.add(k);
  }

  private connect() {
    const socket = new WebSocket(
      "wss://stream.coingecko.com/v1?x_cg_pro_api_key=" +
        encodeURIComponent(requireEnv("COINGECKO_API_KEY")),
    );
    this.socket = socket;
    socket.onopen = () =>
      socket.send(
        JSON.stringify({ command: "subscribe", identifier: channel }),
      );
    socket.onmessage = (event) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (m.type === "confirm_subscription") {
        this.ready = true;
        this.retry = 0;
        this.sent.clear();
        return this.sync();
      }
      if (m.c !== "C1" || typeof m.i !== "string" || typeof m.vs !== "string")
        return;
      if (typeof m.p !== "number" || !(m.p > 0)) return;
      const tick: Tick = {
        id: m.i,
        currency: m.vs,
        price: m.p,
        change: typeof m.pp === "number" ? m.pp : null,
        at: typeof m.t === "number" ? m.t * 1000 : Date.now(),
      };
      const k = key(tick.id, tick.currency);
      this.latest.set(k, tick);
      for (const fn of this.listeners.get(k) ?? []) fn(tick);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.ready = false;
      this.sent.clear();
      if (!this.listeners.size) return;
      // CoinGecko restarts its servers; come back with exponential backoff.
      const delay = Math.min(30000, 1000 * 2 ** this.retry++);
      setTimeout(() => {
        if (!this.socket && this.listeners.size) this.connect();
      }, delay);
    };
    socket.onerror = () => socket.close();
  }
}

// Survive hot reloads in development without opening a second socket.
const holder = globalThis as typeof globalThis & {
  cgPriceStream?: PriceStream;
};
export const priceStream = (holder.cgPriceStream ??= new PriceStream());
