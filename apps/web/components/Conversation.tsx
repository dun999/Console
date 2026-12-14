"use client";

import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  money,
  quotesSchema,
  type AgentResult,
  type Activity,
  type Pool,
  type Portfolio,
} from "@arunika/shared";
import { walletKind, interpretWallet } from "@/lib/wallet-intent";
import { walletQuote } from "@/lib/wallet-quote";
import { guestLimits } from "./AskLimits";
import type {
  DexPool,
  MarketPage,
  PoolPage,
  Token,
  TokenDetail,
  Security,
} from "@/lib/explore";
import { useNavigation } from "./Navigation";
import { useSession } from "./Session";
import { useText } from "./Common";
import { readPublicData } from "./Guest";
import { useDiscovery } from "./Discovery";

export type Reply =
  | { kind: "coins"; items: Token[] }
  | { kind: "pools"; items: DexPool[] }
  | { kind: "score"; item: Token; score: number | null; wrapped: boolean }
  | {
      kind: "agent";
      result: AgentResult;
      request: string;
      state?: "confirmed" | "cancelled";
    }
  | { kind: "notice"; text: string };
type Turn = { id: number; prompt: string; reply?: Reply };
type Chat = {
  turns: Turn[];
  pending: boolean;
  send: (text: string, choice?: { id: string; name: string }) => void;
  askToken: (token: Token) => void;
  askPool: (pool: DexPool) => void;
  finishPlan: (id: number, state: "confirmed" | "cancelled") => void;
  clear: () => void;
};
const context = createContext<Chat | null>(null);
export function useConversation() {
  const chat = useContext(context);
  if (!chat) throw new Error("Conversation context required");
  return chat;
}

// Public price and pool questions are resolved from the same feed as Invest.
// Private order instructions are sent only after authentication.
function coinQuery(text: string) {
  return text
    .replace(
      /\b(what|is|the|price|of|how|much|did|move|harga|berapa|sekarang|hari|ini|today|analisis|analyze|tell|me|about|doing|worth|show|pergerakan)\b/gi,
      " ",
    )
    .replace(/[?$!]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}
export function ConversationProvider({ children }: { children: ReactNode }) {
  const t = useText();
  const session = useSession();
  const { go } = useNavigation();
  const {
    filters: { mode },
  } = useDiscovery();
  const [turns, setTurns] = useState<Turn[]>([]);
  const serial = useRef(0);
  const pending = turns.some((turn) => !turn.reply);
  const append = (turn: Turn) => setTurns((history) => [...history, turn]);
  function open(prompt: string, reply: Reply) {
    append({ id: ++serial.current, prompt, reply });
    go({ page: "agent" });
  }
  async function resolve(text: string, choice?: string): Promise<Reply> {
    const notice = (en: string, id: string): Reply => ({
      kind: "notice",
      text: t(en, id),
    });
    const lang = t("en", "id");
    const prev = turns.at(-1)?.reply;
    const follow = prev?.kind === "agent" && prev.result.follow;
    const request =
      follow &&
      !walletKind(text) &&
      !/\b(buy|sell|beli|jual|price|harga|show|how|what|cancel|batal)\b/i.test(
        text,
      )
        ? prev.request + " " + text
        : text;
    if (request.length > 500)
      return notice("Please shorten the request.", "Persingkat permintaan.");
    const agent = (result: AgentResult): Reply => ({
      kind: "agent",
      result,
      request,
    });
    const signedPlan = async () =>
      agent(
        await session.api<AgentResult>("agent/plan", {
          text: request,
          choice,
          lang,
        }),
      );
    const kind = walletKind(request);
    if (
      /\b(limits?|batas|maximum|max payment)\b/i.test(request) &&
      !/\b(limit order|buy|sell|beli|jual)\b/i.test(request)
    ) {
      const limits = session.guest
        ? guestLimits()
        : (
            await session.api<{ limits: ReturnType<typeof guestLimits> }>(
              "agent/limits",
            )
          ).limits;
      return agent({
        message: t(
          "Change spending limits only in Settings. Every transaction needs your signature.",
          "Ubah batas di Pengaturan. Setiap transaksi perlu tanda tangan.",
        ),
        preview: {
          title: t("Ask spending limits", "Batas belanja Tanya"),
          rows: [
            [t("Per action", "Per aksi"), money(limits.perAction, "usd")],
            ["24h", money(limits.daily, "usd")],
          ],
        },
      });
    }
    if (kind) {
      if (!session.guest) return signedPlan();
      const parsed = interpretWallet(request, kind, lang === "id");
      if ("question" in parsed)
        return agent({ message: parsed.question, follow: parsed.follow });
      const prices = quotesSchema.parse(
        await readPublicData("/api/public/markets"),
      );
      return agent({
        preview: walletQuote(
          parsed.action,
          prices,
          guestLimits(),
          lang === "id",
        ).preview,
      });
    }
    if (
      choice ||
      /\b(buy|sell|swap|beli|jual|tukar|stop loss|take profit)\b/i.test(text)
    ) {
      if (session.guest)
        return notice(
          "Sign in to review a trade. You can preview a payment or a Patungan here.",
          "Masuk untuk meninjau transaksi. Coba pembayaran atau patungan di sini.",
        );
      return signedPlan();
    }
    if (
      /\b(balance|saldo|holdings|portfolio|portofolio|my pools|my patungan|patungan saya|activity|aktivitas|history|riwayat)\b/i.test(
        text,
      )
    ) {
      if (session.guest)
        return notice(
          "Sign in to see your wallet data.",
          "Masuk untuk melihat data dompetmu.",
        );
      if (/\b(patungan|my pools)\b/i.test(text)) {
        const list = await session.api<Pool[]>("pools");
        return agent({
          preview: {
            title: "Patungan",
            rows: list.slice(0, 6).map((p) => [p.title, p.goal + " USDC"]),
            message: list.length
              ? undefined
              : t("No pools yet.", "Belum ada patungan."),
          },
        });
      }
      if (/\b(activity|aktivitas|history|riwayat)\b/i.test(text)) {
        const list = await session.api<Activity[]>("activity");
        return agent({
          preview: {
            title: t("Recent activity", "Aktivitas terbaru"),
            rows: list.slice(0, 5).map((a) => [a.kind, a.description]),
            message: list.length
              ? undefined
              : t("No activity yet.", "Belum ada aktivitas."),
          },
        });
      }
      const data = await session.api<Portfolio>("portfolio");
      return agent({
        preview: {
          title: t("Wallet balance", "Saldo dompet"),
          rows: data.holdings.slice(0, 6).map((h) => [h.symbol, h.amount]),
          at: data.at,
          message:
            data.total === null
              ? t(
                  "Some prices are unavailable.",
                  "Sebagian harga tidak tersedia.",
                )
              : (data.partial ? "≈ " : "") +
                money(data.total, session.me.currency),
        },
      });
    }
    if (/^(help|what can you do|bantuan|bisa apa)\??$/i.test(text))
      return notice(
        "Try “Send $2 to @abian”, “Create a $100 Patungan for 3 months, invite @abian”, “Allocate $100 conservatively”, “My balance” or “SOL price”.",
        "Coba “Kirim $2 ke @abian”, “Buat patungan $100 selama 3 bulan, undang @abian”, “Alokasikan $100 konservatif”, “Saldo” atau “Harga SOL”.",
      );
    if (
      /@|[$€£]|\b(kirim|pay|funds|rebalance|patungan|rupiah|idr|usd|uang|dana)\b/i.test(
        text,
      )
    ) {
      if (!session.guest) return signedPlan();
      return notice(
        "Try “Send $2 to @abian” or “Start a $100 Patungan”.",
        "Coba “Kirim $2 ke @abian” atau “Buat patungan $100”.",
      );
    }
    const queryPools = async (
      filter: { id: string } | { q: string },
    ): Promise<Reply> => {
      const params = new URLSearchParams({ topic: "pools", mode, ...filter });
      const { items }: PoolPage = await readPublicData(
        "/api/public/explore?" + params,
      );
      return items.length
        ? { kind: "pools", items: items.slice(0, 3) }
        : notice(
            "No matching pools in this mode.",
            "Tidak ada pool yang cocok di mode ini.",
          );
    };
    const wantsScore = /\b(score|skor)\b/i.test(text);
    const wantsPools = /\bpools?\b/i.test(text);
    const followUp = /\b(its|this token|token ini|nya)\b/i.test(text);
    if (wantsPools && !followUp) {
      const query = coinQuery(
        text.replace(
          /\b(pools?|dex|liquidity|top|solana|on|lihat|likuiditas|di|tampilkan|teratas)\b/gi,
          " ",
        ),
      );
      return queryPools({ q: query });
    }
    const query = coinQuery(
      wantsScore
        ? text.replace(
            /[’']s\b|\b(its|gt|score|skor|for|this token|token ini|nya|dari)\b/gi,
            " ",
          )
        : text,
    );
    const last = turns.at(-1)?.reply;
    let target: Token | undefined;
    if ((!query && wantsScore) || (wantsPools && followUp)) {
      if (last?.kind === "score") target = last.item;
      if (last?.kind === "coins" && last.items.length === 1)
        target = last.items[0];
      if (!target)
        return notice(
          "Which token do you mean? Try SOL or USDC.",
          "Token mana? Coba SOL atau USDC.",
        );
    } else {
      if (!query || query.length > 80 || !/^[-\p{L}\p{N}._ ]+$/u.test(query))
        return notice(
          "Try a token name, ticker or Solana pool.",
          "Coba nama token, simbol atau pool Solana.",
        );
      const params = new URLSearchParams({
        topic: "feed",
        mode,
        currency: session.me.currency,
        q: query,
      });
      const { items }: MarketPage = await readPublicData(
        "/api/public/explore?" + params,
      );
      const exact = items.filter((item) =>
        [item.name, item.symbol, item.id].some(
          (value) => value.toLowerCase() === query.toLowerCase(),
        ),
      );
      if (!items.length)
        return notice(
          "No match in this mode. Try a Solana ticker or change modes in Settings.",
          "Tidak ada hasil. Coba simbol token Solana atau ubah mode di Pengaturan.",
        );
      if (!wantsScore || exact.length !== 1)
        return {
          kind: "coins",
          items: (exact.length ? exact : items).slice(0, 4),
        };
      target = exact[0];
    }
    const coin: TokenDetail = await readPublicData(
      "/api/public/explore?" +
        new URLSearchParams({
          topic: "coin",
          id: target.id,
          currency: target.currency,
        }),
    );
    if (!coin.contract)
      return notice(
        "No Solana mint was found.",
        "Mint Solana tidak ditemukan.",
      );
    if (wantsPools) return queryPools({ id: coin.contract.address });
    const params = new URLSearchParams({
      topic: "security",
      id: coin.contract.address,
    });
    const { score }: Security = await readPublicData(
      "/api/public/explore?" + params,
    );
    return { kind: "score", item: coin, score, wrapped: coin.wrapped };
  }
  async function send(raw: string, choice?: { id: string; name: string }) {
    const text = raw.trim();
    if (!text || pending) return;
    const id = ++serial.current;
    append({ id, prompt: choice ? text + " · " + choice.name : text });
    let reply: Reply;
    try {
      reply = await resolve(text, choice?.id);
    } catch (error) {
      reply = {
        kind: "notice",
        text:
          error instanceof Error
            ? error.message
            : t("Please try again.", "Coba lagi."),
      };
    }
    setTurns((history) =>
      history.map((turn) => (turn.id === id ? { ...turn, reply } : turn)),
    );
  }
  return (
    <context.Provider
      value={{
        turns,
        pending,
        send,
        clear: () => setTurns([]),
        finishPlan: (id, state) =>
          setTurns((history) =>
            history.map((turn) =>
              turn.id === id && turn.reply?.kind === "agent"
                ? { ...turn, reply: { ...turn.reply, state } }
                : turn,
            ),
          ),
        askToken: (item) =>
          open(t("Analyze ", "Analisis ") + item.symbol, {
            kind: "coins",
            items: [item],
          }),
        askPool: (pool) =>
          open(t("Analyze ", "Analisis ") + pool.name + " · " + pool.dex, {
            kind: "pools",
            items: [pool],
          }),
      }}
    >
      {children}
    </context.Provider>
  );
}
