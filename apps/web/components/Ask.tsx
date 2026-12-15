import { appName } from "@/lib/brand";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Go, useNavigation } from "./Navigation";
import { Badge } from "./Badge";
import {
  ArrowUp,
  Send,
  UsersRound,
  ChartPie,
  ChartNoAxesCombined,
  Layers,
  ArrowLeft,
  Settings,
  ArrowUpRight,
  ChevronRight,
  SquarePen,
  Sparkles,
} from "lucide-react";
import type { AgentPreview } from "@arunika/shared";
import { compact, PairLogo, percent } from "./MarketParts";
import { formatPrice, type Token, type DexPool } from "@/lib/explore";
import { useText, Attribution } from "./Common";
import { useTransaction, useSession, Status } from "./Session";
import { ReviewScreen } from "./Review";
import { ActionPreview } from "./ActionPreview";
import { Contained } from "./Contained";

// False when the server has no AI model key. Ask then says how to turn it on.
// The rest of the app works without it.
export const AskReady = createContext(true);
import { Mark } from "./Pocket";
import { useConversation, type Reply } from "./Conversation";

function TokenCard({ item, single }: { item: Token; single: boolean }) {
  const t = useText();
  return (
    <div className="chat-result">
      <Go className="spread" to={{ page: "analysis", id: item.id }}>
        <span className="inline">
          <Badge url={item.image} ticker={item.symbol} />
          <span className="chat-name">
            {item.name}
            <small>{item.symbol}</small>
          </span>
        </span>
        <span className="chat-figure">
          {formatPrice(item.price, item.currency)}
          <small>{percent(item.change)} 24h</small>
        </span>
      </Go>
      {single && (
        <Go className="inline chat-link" to={{ page: "analysis", id: item.id }}>
          {t("Full analysis", "Analisis lengkap")}
          <ChevronRight size={16} />
        </Go>
      )}
    </div>
  );
}
function PoolCard({ item, single }: { item: DexPool; single: boolean }) {
  const t = useText();
  return (
    <div className="chat-result">
      <Go className="spread" to={{ page: "poolBrief", id: item.address }}>
        <span className="inline">
          <PairLogo item={item} />
          <span className="chat-name">
            {item.name}
            <small>{item.dex}</small>
          </span>
        </span>
        <span className="chat-figure">
          {compact(item.liquidity, "usd")}
          <small>{t("liquidity", "likuiditas")}</small>
        </span>
      </Go>
      {single && (
        <Go
          className="inline chat-link"
          to={{ page: "poolBrief", id: item.address }}
        >
          {t("Pool analysis", "Analisis pool")}
          <ChevronRight size={16} />
        </Go>
      )}
    </div>
  );
}
function Facts({ table }: { table: AgentPreview }) {
  return (
    <div className="action-preview" data-transaction="false">
      <div className="spread action-title">
        <h3>{table.title}</h3>
      </div>
      <dl>
        {table.rows.map(([key, value], i) => (
          <div className="spread" key={i}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {table.message && <p>{table.message}</p>}
      {table.at && <Attribution at={table.at} />}
    </div>
  );
}
// Marks an answer whose figures came through CoinGecko's MCP server.
function McpMark() {
  const t = useText();
  return (
    <a
      className="mcp-mark"
      href="https://docs.coingecko.com/docs/mcp-server?utm_source=conSOLe&utm_medium=referral"
      target="_blank"
      rel="noreferrer"
      title={t(
        "This answer used live data from CoinGecko's MCP server.",
        "Jawaban ini memakai data langsung dari server MCP CoinGecko.",
      )}
    >
      <Sparkles size={13} aria-hidden />
      {t("Data by CoinGecko MCP", "Data dari CoinGecko MCP")}
    </a>
  );
}
function Answer({
  reply,
  active,
  edit,
  actions,
}: {
  reply: Reply;
  active: boolean;
  edit: () => void;
  actions: ReactNode;
}) {
  const t = useText();
  const { send } = useConversation();
  const coins = reply.coins ?? [];
  const pools = reply.pools ?? [];
  const text = reply.text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <>
      {text.map((p, i) => (
        <p key={i} role={reply.failed && !i ? "alert" : undefined}>
          {p}
        </p>
      ))}
      {coins.map((item) => (
        <Contained key={item.id}>
          <TokenCard item={item} single={coins.length === 1} />
        </Contained>
      ))}
      {pools.map((item) => (
        <Contained key={item.address}>
          <PoolCard item={item} single={pools.length === 1} />
        </Contained>
      ))}
      {(coins.length > 0 || pools.length > 0) && (
        <Attribution at={coins[0]?.at ?? undefined} />
      )}
      {reply.mcp && <McpMark />}
      {reply.table && <Facts table={reply.table} />}
      {reply.preview &&
        (reply.state ? (
          <p className="chat-status">
            {reply.preview.title} ·{" "}
            {reply.state === "confirmed"
              ? t("Confirmed", "Berhasil")
              : t("Cancelled", "Dibatalkan")}
          </p>
        ) : (
          <ActionPreview
            preview={reply.preview}
            active={active}
            actions={actions}
            edit={edit}
            send={send}
          />
        ))}
    </>
  );
}

export function Ask() {
  const t = useText();
  const ready = useContext(AskReady);
  const session = useSession();
  const { guest, api } = session;
  const { turns, send, pending, clear, finishPlan } = useConversation();
  const { back } = useNavigation();
  const [text, set] = useState("");
  const [editing, setEditing] = useState<number>();
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = turns.at(-1);
  const tx = useTransaction(() => {
    if (last) finishPlan(last.id, "confirmed");
  });
  const open = last?.reply && !last.reply.state ? last.reply : undefined;
  const plan = last && last.id !== editing ? open?.plan : undefined;
  useLayoutEffect(() => {
    const node = thread.current;
    if (!node) return;
    const latest = node.querySelector<HTMLElement>(
      ".chat-turn:last-of-type .chat-response",
    );
    node.scrollTop = node.scrollHeight;
    if (latest && latest.offsetHeight > node.clientHeight) {
      node.scrollTop +=
        latest.getBoundingClientRect().top -
        node.getBoundingClientRect().top -
        8;
    }
  }, [turns, tx.review, tx.receipt, editing]);
  useLayoutEffect(() => {
    const field = input.current;
    if (field) {
      field.style.height = "auto";
      field.style.height = field.scrollHeight + "px";
    }
  }, [text, plan]);
  function submit(prompt: string) {
    if (!prompt.trim() || pending || tx.busy) return;
    tx.setError("");
    // A new message replaces a draft that is still waiting for review.
    if (last && open?.preview) {
      if (open.plan && !guest)
        void api("agent/dismiss", { id: open.plan.id }).catch(() => {});
      finishPlan(last.id, "cancelled");
    }
    setEditing(undefined);
    send(prompt);
    set("");
  }
  function edit() {
    if (!last) return;
    setEditing(last.id);
    set(last.prompt);
    requestAnimationFrame(() => input.current?.focus());
  }
  async function execute() {
    if (!plan) return;
    await tx.prepare("agent/execute-step", { id: plan.id });
  }

  if (tx.receipt) return <ReviewScreen tx={tx} />;

  function cancel() {
    if (!last) return;
    tx.run(async () => {
      // A plan that already left review (sent or failed) has nothing to dismiss.
      if (plan) await api("agent/dismiss", { id: plan.id }).catch(() => {});
      tx.back();
      finishPlan(last.id, "cancelled");
    });
  }
  const controls = open?.preview?.limits ? (
    <div className="plan-actions">
      <div className="action-buttons">
        {guest &&
          (session.login ? (
            <button type="button" className="button" onClick={session.login}>
              {t("Sign in to approve", "Masuk untuk menyetujui")}
            </button>
          ) : (
            <button type="button" className="button" onClick={edit}>
              {t("Edit request", "Ubah permintaan")}
            </button>
          ))}
        {plan && (
          <button
            type="button"
            className="button"
            disabled={tx.busy}
            onClick={() => tx.run(execute)}
          >
            {tx.busy
              ? t("Preparing…", "Menyiapkan…")
              : t("Review transaction", "Tinjau transaksi")}
          </button>
        )}
        <button type="button" disabled={tx.busy} onClick={cancel}>
          {t("Cancel", "Batal")}
        </button>
      </div>
    </div>
  ) : null;
  const examples = [
    { Icon: Send, question: t("Send $2 to @abian", "Kirim $2 ke @abian") },
    {
      Icon: UsersRound,
      question: t("Start a $100 Patungan", "Buat patungan $100"),
    },
    {
      Icon: ChartPie,
      question: t(
        "Allocate $100 conservatively",
        "Alokasikan $100 konservatif",
      ),
    },
    {
      Icon: ChartNoAxesCombined,
      question: t("What is the price of SOL?", "Berapa harga SOL?"),
    },
    { Icon: Layers, question: t("Show Solana pools", "Tampilkan pool Solana") },
  ];
  return (
    <section className="chat-room">
      <header className="spread chat-header">
        <div className="inline">
          {turns.length > 0 ? (
            <button
              type="button"
              aria-label={t("Back", "Kembali")}
              onClick={back}
            >
              <ArrowLeft size={21} />
            </button>
          ) : (
            <Mark size={29} />
          )}
          <h1 className="brand-heading">{t("Ask ", "Tanya ") + appName}</h1>
        </div>
        <div className="inline">
          <Go to="settings" aria-label={t("Settings", "Pengaturan")}>
            <Settings size={20} />
          </Go>
          <button
            type="button"
            disabled={!turns.length || pending || tx.busy || !!tx.review}
            aria-label={t("New chat", "Obrolan baru")}
            onClick={() => {
              if (plan)
                void api("agent/dismiss", { id: plan.id }).catch(() => {});
              clear();
              set("");
              setEditing(undefined);
              tx.setError("");
              input.current?.focus();
            }}
          >
            <SquarePen size={20} />
          </button>
        </div>
      </header>
      <div
        className="chat-log"
        ref={thread}
        role="log"
        aria-live="polite"
        aria-label={t("Conversation", "Percakapan")}
      >
        {!turns.length && (
          <div className="chat-intro">
            <h2>{t("What can I do for you?", "Mau dibantu apa?")}</h2>
            <p>
              {t(
                "You review and sign every transaction.",
                "Kamu meninjau dan menandatangani setiap transaksi.",
              )}
            </p>
            {!ready && (
              <p role="note" className="chat-setup">
                {t(
                  "Ask is off on this server. Add an OpenRouter or Anthropic API key to turn it on. Everything else works without it.",
                  "Tanya nonaktif di server ini. Tambahkan kunci API OpenRouter atau Anthropic untuk mengaktifkannya. Fitur lain tetap berjalan tanpanya.",
                )}
              </p>
            )}
            <div className="chat-examples">
              {examples.map(({ Icon, question }) => (
                <button
                  type="button"
                  key={question}
                  className="spread"
                  onClick={() => submit(question)}
                >
                  <Icon size={18} aria-hidden />
                  <span>{question}</span>
                  <ArrowUpRight size={17} aria-hidden />
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn) => (
          <div className="chat-turn" key={turn.id}>
            <p className="chat-user">{turn.prompt}</p>
            <div className="chat-answer">
              <b className="inline">
                <Mark size={21} />
                {appName}
              </b>
              <div className="chat-response">
                {turn === last && tx.review ? (
                  <div className="action-preview" data-transaction="true">
                    <ReviewScreen tx={tx} />
                    <button
                      className="cancel-review"
                      type="button"
                      disabled={tx.busy}
                      onClick={cancel}
                    >
                      {t("Cancel transaction", "Batalkan transaksi")}
                    </button>
                  </div>
                ) : turn.reply ? (
                  <Answer
                    reply={turn.reply}
                    edit={edit}
                    actions={controls}
                    active={turn === last && editing !== last.id}
                  />
                ) : (
                  <p role="status">{t("Thinking…", "Berpikir…")}</p>
                )}
              </div>
            </div>
          </div>
        ))}
        {!tx.review && tx.error && <Status error={tx.error} />}
      </div>
      {!tx.review && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit(text);
          }}
        >
          <textarea
            rows={1}
            ref={input}
            aria-label={t("Message ", "Pesan untuk ") + appName}
            placeholder={t("Message ", "Pesan untuk ") + appName + "…"}
            value={text}
            required
            maxLength={500}
            enterKeyHint="send"
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                submit(text);
              }
            }}
          />
          <button
            type="submit"
            disabled={pending || !text.trim()}
            aria-label={t("Send message", "Kirim pesan")}
          >
            <ArrowUp size={23} />
          </button>
        </form>
      )}
    </section>
  );
}
