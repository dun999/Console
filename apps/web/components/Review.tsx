import type { useTransaction } from "./Session";
import { Status } from "./Session";
import { useText, Attribution } from "./Common";
import { explorerTx, short } from "@arunika/shared";
import { ArrowUpRight } from "lucide-react";
import { Go } from "./Navigation";
import { LivePrice } from "./LivePrice";
export function ReviewScreen({
  tx,
  children,
}: {
  tx: ReturnType<typeof useTransaction>;
  children?: React.ReactNode;
}) {
  const t = useText();
  const d = tx.review;
  if (tx.receipt && !d)
    return (
      <div className="center form">
        <h1>{t("Confirmed", "Berhasil")}</h1>
        <a
          href={explorerTx(tx.receipt.signature)}
          target="_blank"
          rel="noreferrer"
          className="inline"
        >
          {short(tx.receipt.signature)}
          <ArrowUpRight size={18} />
        </a>
        {children}
        {tx.error && <Status error={tx.error} />}
        <Go
          to={
            tx.receipt.pool ? { page: "patungan", id: tx.receipt.pool } : "home"
          }
        >
          {t("Done", "Selesai")}
        </Go>
      </div>
    );
  if (!d) return null;
  return (
    <section className="review">
      <div className="center form">
        <h1>{d.title}</h1>
        <strong className="amount">{d.summary}</strong>
        {d.recipient && (
          <div>
            <b>{d.recipient.source}</b>
            <p className="address">{d.recipient.address}</p>
          </div>
        )}
        {d.warning && <strong>{d.warning}</strong>}
        {d.note && <p>{d.note}</p>}
        <p>{d.fee}</p>
        {d.live && <LivePrice live={d.live} />}
        {d.at && <Attribution at={d.at} />}
        {tx.error && <Status error={tx.error} />}
        <button disabled={tx.busy} className="button" onClick={tx.sign}>
          {tx.busy
            ? t(
                "Approve in the wallet, then press Close to send",
                "Setujui di wallet, lalu tekan Close untuk mengirim",
              )
            : t("Confirm and sign", "Konfirmasi dan tanda tangani")}
        </button>
        <button disabled={tx.busy} onClick={tx.back}>
          {t("Go back", "Kembali")}
        </button>
      </div>
    </section>
  );
}
