import { useConversation } from "./Conversation";
import { Pocket } from "./Pocket";
import { useState } from "react";
import { Go, useNavigation } from "./Navigation";
import { money, short, type Pool } from "@arunika/shared";
import { Attribution, useText } from "./Common";
import { useRead, useSession, useTransaction, Status } from "./Session";
import { ReviewScreen } from "./Review";
import { Amount } from "./Payments";
function Create() {
  const { guest } = useSession();
  const tx = useTransaction(),
    t = useText();
  const [goal, set] = useState("");
  if (tx.review || tx.receipt) return <ReviewScreen tx={tx} />;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (guest) return;
        const values = new FormData(e.currentTarget);
        tx.run(() =>
          tx.prepare("pools", {
            title: values.get("title"),
            goal,
            recipient: values.get("to"),
            deadline: Math.floor(
              new Date(String(values.get("deadline"))).getTime() / 1000,
            ),
            invites: String(values.get("invites"))
              .split(/[\s,]+/)
              .filter(Boolean),
          }),
        );
      }}
    >
      <h1>{t("New pool", "Buat patungan")}</h1>
      <label>
        {t("What are you saving for?", "Untuk apa?")}
        <input required name="title" maxLength={54} />
      </label>
      <Amount asset="usd-coin" amount={goal} set={set} />
      <p>
        {t(
          "The goal is locked in USDC when you create the pool.",
          "Target dikunci dalam USDC saat patungan dibuat.",
        )}
      </p>
      <label>
        {t("Deadline (within 180 days)", "Batas waktu (maksimal 180 hari)")}
        <input type="datetime-local" name="deadline" required />
      </label>
      <label>
        {t("Release to", "Kirim ke")}
        <input name="to" placeholder={t("My wallet", "Dompet saya")} />
      </label>
      <label>
        {t("Invite friends", "Undang teman")}
        <input name="invites" placeholder="@raka, @dinda" />
      </label>
      {tx.error && <Status error={tx.error} />}
      {guest ? (
        <p className="guest-note">
          {t(
            "Connect a wallet to create this pool.",
            "Hubungkan dompet untuk membuat patungan.",
          )}
        </p>
      ) : (
        <button className="button" disabled={tx.busy}>
          {t("Review pool", "Tinjau patungan")}
        </button>
      )}
    </form>
  );
}
function Detail({ id }: { id: string }) {
  const { address } = useSession(),
    t = useText(),
    tx = useTransaction();
  const { data: p, error, mutate } = useRead<Pool>("pools/" + id, 20000);
  const [amount, set] = useState(""),
    [copied, copy] = useState(false);
  if (tx.review || tx.receipt) return <ReviewScreen tx={tx} />;
  if (!p || error) return <Status error={error} retry={mutate} />;
  const open = p.state === "open",
    mine = address === p.creator;
  const reached = Number(p.raised) >= Number(p.goal);
  const expired = new Date().getTime() >= Number(p.deadline) * 1000;
  const joined = p.members.some((c) => c.address === address && !c.refunded);
  const review = (action: string) =>
    tx.run(() => tx.prepare("pools/" + id + "/" + action, { amount }));
  return (
    <section className="form center">
      <h1>{p.title}</h1>
      <div>
        <strong className="amount">
          {money(Number(p.raised) * p.price.value)}
        </strong>
        <p>
          {t("of", "dari")} {money(Number(p.goal) * p.price.value)} · {p.goal}{" "}
          USDC
        </p>
        <Attribution at={p.price.lastUpdatedAt} />
      </div>
      <progress
        max={Number(p.goal)}
        value={Number(p.raised)}
        aria-label={t("Goal", "Target")}
      />
      <p>
        {open ? new Date(p.deadline * 1000).toLocaleString() : p.state} ·{" "}
        {t("To", "Ke")} {short(p.recipient)}
      </p>
      {open && !expired && !reached && (
        <>
          <Amount asset="usd-coin" amount={amount} set={set} />
          <button
            className="button"
            disabled={tx.busy || !amount}
            onClick={() => review("contribute")}
          >
            {t("Chip in", "Ikut patungan")}
          </button>
        </>
      )}
      {open && reached && (mine || expired) && (
        <button
          className="button"
          disabled={tx.busy}
          onClick={() => review("release")}
        >
          {t("Release funds", "Cairkan dana")}
        </button>
      )}
      {joined && (p.state === "cancelled" || (open && expired && !reached)) && (
        <button
          className="button"
          disabled={tx.busy}
          onClick={() => review("refund")}
        >
          {t("Get my money back", "Ambil kembali")}
        </button>
      )}
      {open && (
        <button
          onClick={() =>
            tx.run(async () => {
              const invite = new URL("/app", location.origin);
              invite.searchParams.set("pool", id);
              await navigator.clipboard.writeText(invite.href);
              copy(true);
            })
          }
        >
          {copied
            ? t("Copied", "Disalin")
            : t("Copy invite link", "Salin tautan")}
        </button>
      )}
      {mine && open && !reached && (
        <button disabled={tx.busy} onClick={() => review("cancel")}>
          {t("Cancel pool", "Batalkan patungan")}
        </button>
      )}
      {tx.error && <Status error={tx.error} />}
      <h2>{t("Contributors", "Peserta")}</h2>
      {p.members.map((c) => (
        <div className="spread" key={c.address}>
          <span>{c.name}</span>
          <span>
            {c.amount} USDC {c.refunded && t("refunded", "dikembalikan")}
          </span>
        </div>
      ))}
    </section>
  );
}
function StartWithAsk() {
  const t = useText();
  const { send, pending } = useConversation();
  const { go } = useNavigation();
  return (
    <button
      type="button"
      className="inline chat-link"
      disabled={pending}
      onClick={() => {
        send(t("Create a Patungan", "Buat patungan"));
        go({ page: "agent" });
      }}
    >
      {t("Create with Ask conSOLe", "Buat lewat Tanya conSOLe")} ↗
    </button>
  );
}
function List() {
  const { guest } = useSession();
  const t = useText();
  const list = useRead<Pool[]>("pools");
  if (guest)
    return (
      <section className="form center pool-intro">
        <Pocket symbol="USDC" />
        <h1>Patungan</h1>
        <p>
          {t(
            "Set a shared goal and invite your friends.",
            "Tentukan target bersama dan undang temanmu.",
          )}
        </p>
        <Go className="button" to={{ page: "patungan", id: "new" }}>
          {t("New pool", "Buat patungan")}
        </Go>
        <StartWithAsk />
      </section>
    );
  return (
    <>
      <div className="spread">
        <h1>Patungan</h1>
        <Go className="button small" to={{ page: "patungan", id: "new" }}>
          {t("New pool", "Buat patungan")}
        </Go>
      </div>
      <StartWithAsk />
      {!list.data ? (
        <Status error={list.error} retry={list.mutate} />
      ) : !list.data.length ? (
        <p className="status">
          {t(
            "Set a shared goal and invite your friends.",
            "Tentukan target bersama dan undang temanmu.",
          )}
        </p>
      ) : (
        list.data.map((p) => (
          <Go
            className="row spread"
            to={{ page: "patungan", id: p.address }}
            key={p.address}
          >
            <strong>{p.title}</strong>
            <span>
              {p.goal} USDC
              <small>{new Date(p.deadline * 1000).toLocaleDateString()}</small>
            </span>
          </Go>
        ))
      )}
    </>
  );
}
export function Pools({ id }: { id?: string }) {
  const { guest } = useSession();
  return id === "new" ? (
    <Create />
  ) : id && !guest ? (
    <Detail id={id} />
  ) : (
    <List />
  );
}
