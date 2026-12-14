import { appName } from "@/lib/brand";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
  ListOrdered,
  SquarePen,
} from "lucide-react";
import { compact, PairLogo, percent } from "./MarketParts";
import { formatPrice, type Token, type DexPool } from "@/lib/explore";
import { type Order, money } from "@arunika/shared";
import { useText, Attribution } from "./Common";
import { useTransaction, useSession, Status, useRead } from "./Session";
import { ReviewScreen } from "./Review";
import { ActionPreview } from "./ActionPreview";
import { Mark } from "./Pocket";
import { useConversation, type Reply } from "./Conversation";

function TokenAnswer({ item, detail }: { item: Token; detail: boolean }) {
  const t = useText();
  return (
    <div className="chat-result">
      <Go className="spread" to={{ page: "analysis", id: item.id }}>
        <span className="inline">
          <Badge url={item.image} ticker={item.symbol} />
          {item.symbol} · {formatPrice(item.price, item.currency)}
        </span>
        <ChevronRight size={16} />
      </Go>
      {detail && (
        <>
          {item.change !== null && (
            <p>
              {t("24h change", "Perubahan 24 jam")}{" "}
              <strong>{percent(item.change)}</strong>
              {item.weekly !== null && (
                <>
                  {" "}
                  · 7D <strong>{percent(item.weekly)}</strong>
                </>
              )}
            </p>
          )}
          {item.volume !== null && (
            <p>
              {t(
                "Trading volume over 24h was ",
                "Volume transaksi 24 jam mencapai ",
              )}
              {compact(item.volume, item.currency)}.
            </p>
          )}
          <Go
            className="inline chat-link"
            to={{ page: "analysis", id: item.id }}
          >
            {t("Full analysis", "Analisis lengkap")}
            <ChevronRight size={16} />
          </Go>
        </>
      )}
    </div>
  );
}
function PoolAnswer({ item, detail }: { item: DexPool; detail: boolean }) {
  const t = useText();
  return (
    <div className="chat-result">
      <Go className="spread" to={{ page: "poolBrief", id: item.address }}>
        <span className="inline">
          <PairLogo item={item} />
          <span>
            {item.name}
            <small>{item.dex}</small>
          </span>
        </span>
        <ChevronRight size={16} />
      </Go>
      <p>
        {t("Liquidity", "Likuiditas")}{" "}
        <strong>{compact(item.liquidity, "usd")}</strong> ·{" "}
        {t("24h volume", "Volume 24j")}{" "}
        <strong>{compact(item.volume, "usd")}</strong>
      </p>
      {detail && (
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
function Answer({
  reply,
  prompt,
  active,
  edit,
  actions,
}: {
  reply: Reply;
  prompt: string;
  active: boolean;
  edit: () => void;
  actions: ReactNode;
}) {
  const t = useText();
  const { send } = useConversation();
  const { me } = useSession();
  switch (reply.kind) {
    case "notice":
      return <p>{reply.text}</p>;
    case "score":
      return (
        <>
          <p>
            {reply.wrapped ? t("Wrapped ", "Versi wrapped ") : ""}
            {reply.item.symbol} · GT Score{" "}
            <strong>
              {reply.score === null
                ? t("unavailable", "tidak tersedia")
                : reply.score.toFixed(1) + " / 100"}
            </strong>
          </p>
          <p>
            {t(
              "This score reflects onchain activity and security signals. It can change over time.",
              "Skor ini mencerminkan aktivitas dan sinyal keamanan onchain. Nilainya dapat berubah.",
            )}
          </p>
          <Attribution />
        </>
      );
    case "coins":
      return (
        <>
          {reply.items.map((item) => (
            <TokenAnswer
              key={item.id}
              item={item}
              detail={reply.items.length === 1}
            />
          ))}
          <Attribution at={reply.items[0]?.at ?? undefined} />
          {active && reply.items.length === 1 && (
            <div className="follow-ups">
              <button
                type="button"
                className="inline"
                onClick={() =>
                  send(t("What’s its GT score?", "Berapa skor GT token ini?"))
                }
              >
                {t("GT score", "Skor GT")}
                <ArrowUpRight size={16} />
              </button>
              <button
                type="button"
                className="inline"
                onClick={() =>
                  send(t("Show its pools", "Lihat pool token ini"))
                }
              >
                {t("Find pools", "Cari pool")}
                <ArrowUpRight size={16} />
              </button>
            </div>
          )}
        </>
      );
    case "pools":
      return (
        <>
          {reply.items.map((item) => (
            <PoolAnswer
              key={item.address}
              item={item}
              detail={reply.items.length === 1}
            />
          ))}
          <Attribution />
        </>
      );
    case "agent": {
      const { message, plan, choices, preview, at } = reply.result;
      if (reply.state)
        return (
          <p>
            {preview?.title} ·{" "}
            {reply.state === "confirmed"
              ? t("Confirmed", "Berhasil")
              : t("Cancelled", "Dibatalkan")}
          </p>
        );
      return (
        <>
          {message && <p>{message}</p>}
          {preview && (
            <ActionPreview
              preview={preview}
              request={reply.request}
              active={active}
              actions={actions}
              edit={edit}
              send={send}
            />
          )}
          {reply.result.follow &&
            active &&
            /close|batasnya/i.test(message ?? "") && (
              <button
                type="button"
                className="inline chat-link"
                onClick={() =>
                  send(
                    t("In 3 months, invite @abian", "3 bulan, undang @abian"),
                  )
                }
              >
                {t("3 months · Invite @abian", "3 bulan · Undang @abian")}
                <ArrowUpRight size={16} />
              </button>
            )}
          {active &&
            choices?.map((c) => (
              <button
                className="spread"
                key={c.id}
                type="button"
                onClick={() => send(prompt, { id: c.id, name: c.name })}
              >
                {c.name}
                <span>{money(c.price, me.currency)}</span>
              </button>
            ))}
          {plan && !preview && <strong>{plan.summary}</strong>}

          {!preview && (plan || at || choices) && (
            <Attribution at={plan?.at ?? at} />
          )}
        </>
      );
    }
  }
}

export function Ask() {
  const t = useText();
  const session = useSession();
  const { authorize, guest, api } = session;
  const { turns, send, pending, clear, finishPlan } = useConversation();
  const { back } = useNavigation();
  const [text, set] = useState("");
  const [editing, setEditing] = useState<number>();
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = turns.at(-1);
  const tx = useTransaction((receipt) => {
    if (last && !receipt.more) finishPlan(last.id, "confirmed");
  });
  const plan =
    last?.reply?.kind === "agent" && !last.reply.state && last.id !== editing
      ? last.reply.result.plan
      : undefined;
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
    send(prompt);
    set("");
  }
  function edit() {
    if (last?.reply?.kind !== "agent") return;
    setEditing(last.id);
    set(last.reply.request);
    requestAnimationFrame(() => input.current?.focus());
  }
  async function execute() {
    if (!plan) return;
    if (plan.trigger && !tx.receipt) await authorize();
    await tx.prepare("agent/execute-step", { id: plan.id });
  }

  if (tx.receipt)
    return (
      <ReviewScreen tx={tx}>
        {tx.receipt?.more ? (
          <>
            <p>
              {t(
                "Purchase complete. The sell order needs a separate signature.",
                "Pembelian berhasil. Order jual perlu tanda tangan terpisah.",
              )}
            </p>
            <button
              disabled={tx.busy}
              className="button"
              onClick={() => tx.run(execute)}
            >
              {t("Review sell order", "Tinjau order jual")}
            </button>
          </>
        ) : (
          tx.receipt?.orderId && (
            <Go to="orders">{t("Open orders", "Lihat order")}</Go>
          )
        )}
      </ReviewScreen>
    );

  function cancel() {
    if (!last) return;
    tx.run(async () => {
      if (plan) await api("agent/dismiss", { id: plan.id });
      tx.back();
      finishPlan(last.id, "cancelled");
    });
  }
  const controls =
    last?.reply?.kind === "agent" && last.reply.result.preview?.limits ? (
      <div className="plan-actions">
        {plan?.trigger && (
          <p>
            {t(
              "Jupiter holds the deposit in a custodial vault. Each step requires a signature.",
              "Jupiter menyimpan setoran di vault kustodian. Tiap tahap perlu tanda tangan.",
            )}
          </p>
        )}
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
                : plan.trigger
                  ? t("Connect and review", "Hubungkan dan tinjau")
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
          {!guest && (
            <Go to="orders" aria-label={t("Orders", "Order")}>
              <ListOrdered size={21} />
            </Go>
          )}
          <button
            type="button"
            disabled={!turns.length || pending || tx.busy || !!tx.review}
            aria-label={t("New chat", "Obrolan baru")}
            onClick={() => {
              clear();
              set("");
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
                    prompt={turn.prompt}
                    reply={turn.reply}
                    edit={edit}
                    actions={controls}
                    active={turn === last && editing !== last.id}
                  />
                ) : (
                  <p role="status">{t("Checking…", "Memeriksa…")}</p>
                )}
              </div>
            </div>
          </div>
        ))}
        {!tx.review && tx.error && <Status error={tx.error} />}
      </div>
      {!plan && (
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
export function Orders() {
  const t = useText(),
    tx = useTransaction(),
    { authorize, guest } = useSession();
  const { data, error, mutate } = useRead<Order[]>("orders", 30000);
  if (tx.review || tx.receipt) return <ReviewScreen tx={tx} />;
  return (
    <>
      <h1>{t("Orders", "Order")}</h1>
      {guest ? (
        <p>
          {t(
            "Connect a wallet to see your orders.",
            "Hubungkan dompet untuk melihat order.",
          )}
        </p>
      ) : error ? (
        <button
          className="button"
          onClick={() =>
            tx.run(async () => {
              await authorize();
              await mutate();
            })
          }
        >
          {t("Connect Jupiter", "Hubungkan Jupiter")}
        </button>
      ) : !data ? (
        <Status />
      ) : !data.length ? (
        <p>{t("No orders yet.", "Belum ada order.")}</p>
      ) : (
        data.map((order) => (
          <div className="spread row" key={order.id}>
            <div>
              {order.summary}
              <small>{order.state}</small>
            </div>
            {[
              "pending",
              "open",
              "ready_to_cancel",
              "pending_withdraw",
            ].includes(order.state) && (
              <button
                disabled={tx.busy}
                onClick={() =>
                  tx.run(() => tx.prepare("orders/" + order.id + "/cancel", {}))
                }
              >
                {t("Cancel", "Batalkan")}
              </button>
            )}
          </div>
        ))
      )}
      {data && data.length > 0 && <Attribution />}
      {tx.error && <Status error={tx.error} />}
    </>
  );
}
