"use client";

import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { About, ChatMessage, ChatReply } from "@/lib/chat";
import type { DexPool, Token } from "@/lib/explore";
import { guestLimits } from "./AskLimits";
import { useNavigation } from "./Navigation";
import { useSession } from "./Session";
import { useText } from "./Common";
import { useDiscovery } from "./Discovery";

export type Reply = ChatReply & {
  failed?: boolean;
  state?: "confirmed" | "cancelled";
};
type Turn = { id: number; prompt: string; reply?: Reply };
type Chat = {
  turns: Turn[];
  pending: boolean;
  send: (text: string, about?: About) => void;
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

// The agent only sees text, so describe the cards a reply showed.
function remembered(reply: Reply) {
  const notes = [
    ...(reply.coins ?? []).map((c) => "token " + c.symbol + " (" + c.id + ")"),
    ...(reply.pools ?? []).map((p) => "pool " + p.name + " " + p.address),
    ...[reply.table, reply.preview].flatMap((card) =>
      card
        ? [card.title + ": " + card.rows.map((r) => r.join(" ")).join("; ")]
        : [],
    ),
  ];
  const state = reply.state ? " (" + reply.state + ")" : "";
  return (
    reply.text +
    (notes.length ? "\n[Cards shown: " + notes.join(" | ") + state + "]" : "")
  ).slice(0, 2000);
}
// Follow-ups like "its pools" refer to the one token or pool on screen.
function focus(turns: Turn[]): About | undefined {
  for (const turn of [...turns].reverse()) {
    const r = turn.reply;
    if (!r || r.failed) continue;
    if (r.coins?.length === 1) return { coin: r.coins[0].id };
    if (r.pools?.length === 1) return { pool: r.pools[0].address };
    if (r.coins?.length || r.pools?.length) return undefined;
  }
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
  async function ask(messages: ChatMessage[], about?: About) {
    const body = {
      messages,
      lang: t("en", "id"),
      mode,
      currency: session.me.currency,
      ...(about ? { about } : {}),
      ...(session.guest ? { limits: guestLimits() } : {}),
    };
    if (!session.guest) return session.api<ChatReply>("agent/chat", body);
    const response = await fetch("/api/public/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(
        response.status === 429
          ? t(
              "Please wait a moment and try again.",
              "Tunggu sebentar lalu coba lagi.",
            )
          : (data?.error ??
              t(
                "Ask is unavailable. Try again.",
                "Tanya sedang tidak tersedia. Coba lagi.",
              )),
      );
    return data as ChatReply;
  }
  async function send(raw: string, about?: About) {
    const text = raw.trim();
    if (!text || pending) return;
    const id = ++serial.current;
    const history: ChatMessage[] = turns
      .flatMap((turn): ChatMessage[] => [
        { role: "user", text: turn.prompt.slice(0, 2000) },
        ...(turn.reply && !turn.reply.failed
          ? [{ role: "assistant" as const, text: remembered(turn.reply) }]
          : []),
      ])
      .slice(-20);
    const where = about ?? focus(turns);
    setTurns((list) => [...list, { id, prompt: text }]);
    let reply: Reply;
    try {
      reply = await ask([...history, { role: "user", text }], where);
    } catch (error) {
      reply = {
        failed: true,
        text:
          error instanceof Error
            ? error.message
            : t("Please try again.", "Coba lagi."),
      };
    }
    setTurns((list) =>
      list.map((turn) => (turn.id === id ? { ...turn, reply } : turn)),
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
          setTurns((list) =>
            list.map((turn) =>
              turn.id === id && turn.reply
                ? { ...turn, reply: { ...turn.reply, state } }
                : turn,
            ),
          ),
        askToken: (item) => {
          go({ page: "agent" });
          void send(t("Analyze ", "Analisis ") + item.symbol, {
            coin: item.id,
          });
        },
        askPool: (pool) => {
          go({ page: "agent" });
          void send(t("Analyze ", "Analisis ") + pool.name + " · " + pool.dex, {
            pool: pool.address,
          });
        },
      }}
    >
      {children}
    </context.Provider>
  );
}
