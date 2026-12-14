import { useState, type ReactNode } from "react";
import { PencilLine } from "lucide-react";
import { AskLimits } from "./AskLimits";
import { type AgentPreview, displayUnits } from "@arunika/shared";
import { featuredIcons } from "@/lib/icons";
import { Badge } from "./Badge";
import { Go } from "./Navigation";
import { useSession } from "./Session";
import { useText, Attribution } from "./Common";

// Base estimate for a single wallet signature. A prepared message supplies
// its actual RPC fee (including any priority fee) before the signing step.
const baseFee = displayUnits(5000n, 9).toFixed() + " SOL";
export function ActionPreview({
  preview: p,
  request,
  active,
  edit,
  send,
  actions,
}: {
  preview: AgentPreview;
  request: string;
  actions: ReactNode;
  active: boolean;
  edit: () => void;
  send: (text: string) => void;
}) {
  const t = useText(),
    session = useSession();
  const [fees, showFees] = useState(false);
  const allocation = p.stable !== undefined;
  return (
    <div className="action-preview" data-transaction={!!p.limits}>
      <div className="spread action-title">
        <h3>{p.title}</h3>
        {active && p.limits && (
          <button
            type="button"
            aria-label={t("Edit request", "Ubah permintaan")}
            onClick={edit}
          >
            <PencilLine size={19} />
          </button>
        )}
      </div>
      {allocation && (
        <div className="allocation-track" aria-hidden>
          <span style={{ width: p.stable + "%" }} />
        </div>
      )}
      <dl>
        {p.rows.map(([key, value], i) => (
          <div className="spread" key={i}>
            <dt className="inline">
              {allocation && i < 2 && (
                <Badge
                  url={featuredIcons[i ? "solana" : "usd-coin"]}
                  ticker={i ? "SOL" : "USDC"}
                />
              )}
              {key}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
        {p.limits && (
          <div className="spread">
            <dt>{t("Est. base fee", "Estimasi biaya")}</dt>
            <dd>≈ {baseFee}</dd>
          </div>
        )}
      </dl>
      {allocation && active && (
        <div
          className="mix-options"
          role="group"
          aria-label={t("USDC target", "Target USDC")}
        >
          {[70, 80, 90].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={p.stable === n}
              onClick={() => {
                if (p.stable === n) return;
                const base = request
                  .replace(/\d+\s*%\s*(USDC|SOL)\b/gi, " ")
                  .replace(/\b(and|dan)\b\s*$/i, "")
                  .trim();
                send(base + " " + n + "% USDC");
              }}
            >
              {n}% USDC
            </button>
          ))}
        </div>
      )}
      {p.message && <p>{p.message}</p>}
      {p.limits && (
        <div className="fee-info">
          <button
            type="button"
            aria-expanded={fees}
            onClick={() => showFees(!fees)}
          >
            {fees
              ? t("Hide fee details", "Tutup rincian biaya")
              : t("Fee details", "Rincian biaya")}
          </button>
          {active && <AskLimits inline />}
        </div>
      )}
      {fees && (
        <p className="fee-detail">
          {t(
            "One Solana signature per transaction. Priority fees and account rent can add to the total. Check the network estimate before signing.",
            "Satu tanda tangan per transaksi. Biaya prioritas dan sewa akun bisa menambah total. Periksa estimasi jaringan sebelum tanda tangan.",
          )}
        </p>
      )}
      {p.at && <Attribution at={p.at} />}
      {p.blocked && <strong role="status">{p.blocked}</strong>}
      {session.guest && p.limits && (
        <p className="guest-disclaimer">
          {t(
            "Preview only. Sign in to verify and approve.",
            "Pratinjau tamu. Masuk untuk verifikasi dan tanda tangan.",
          )}
        </p>
      )}
      {active && (
        <div className="follow-ups">
          {!p.limits && <Go to="settings">{t("Settings", "Pengaturan")}</Go>}
          {session.guest && allocation && p.rows[0]?.[0] === "USDC" && (
            <button
              type="button"
              onClick={() =>
                send(
                  t(
                    "Allocate $100 conservatively",
                    "Alokasikan $100 konservatif",
                  ),
                )
              }
            >
              {t("Try $100", "Coba $100")}
            </button>
          )}
          {session.guest && session.login && p.limits && (
            <button type="button" onClick={session.login}>
              {t("Sign in", "Masuk")}
            </button>
          )}
        </div>
      )}
      {active && actions}
    </div>
  );
}
