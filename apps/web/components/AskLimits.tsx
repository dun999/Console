"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { money, type SpendLimits } from "@arunika/shared";
import { defaultLimits } from "@/lib/wallet-quote";
import { useSession, useAction, useRead, Status } from "./Session";
import { useText } from "./Common";

const key = "conSOLe.previewLimits";
type Policy = { limits: SpendLimits; max: SpendLimits; used: string };
export function guestLimits() {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      Number.isFinite(v?.perAction) &&
      Number.isFinite(v?.daily) &&
      v.perAction >= 0 &&
      v.perAction <= v.daily &&
      v.perAction <= defaultLimits.perAction &&
      v.daily <= defaultLimits.daily
    )
      return { perAction: v.perAction, daily: v.daily };
  } catch {}
  return defaultLimits;
}
export function AskLimits({ inline = false }: { inline?: boolean }) {
  const [open, expand] = useState(false);
  const session = useSession();
  const policy = useRead<Policy>(inline && !open ? null : "agent/limits");
  const t = useText();
  const data = session.guest
    ? { limits: guestLimits(), max: defaultLimits, used: "0" }
    : policy.data;
  return (
    <details
      className="ask-limits"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary className="spread">
        {inline
          ? t("Edit limits", "Ubah batas")
          : t("Ask spending limits", "Batas belanja Tanya")}
        <ChevronDown size={17} />
      </summary>
      {(!inline || open) &&
        (data ? (
          <Editor policy={data} saved={(next) => policy.mutate(next, false)} />
        ) : (
          <Status error={policy.error} retry={policy.mutate} />
        ))}
    </details>
  );
}
function Editor({
  policy,
  saved,
}: {
  policy: Policy;
  saved: (data: Policy) => Promise<unknown>;
}) {
  const session = useSession(),
    t = useText(),
    act = useAction();
  const [values, set] = useState({
    perAction: String(policy.limits.perAction),
    daily: String(policy.limits.daily),
  });
  const [done, finish] = useState(false);
  const save = () =>
    act.run(async () => {
      const limits = {
        perAction: Number(values.perAction),
        daily: Number(values.daily),
      };
      if (
        !values.daily ||
        !values.perAction ||
        limits.perAction > limits.daily ||
        Object.entries(limits).some(
          ([k, v]) =>
            !Number.isFinite(v) ||
            v < 0 ||
            v > policy.max[k as keyof SpendLimits] ||
            !/^\d+(\.\d{1,2})?$/.test(values[k as keyof SpendLimits]),
        )
      )
        throw new Error(
          t(
            "Use a valid USD amount within each limit. The daily amount must cover one payment.",
            "Masukkan USD sesuai batas. Batas harian minimal sebesar batas per transaksi.",
          ),
        );
      if (session.guest) localStorage.setItem(key, JSON.stringify(limits));
      else
        await saved(await session.api<Policy>("agent/limits", limits, "PATCH"));
      finish(true);
    });
  return (
    <div className="limits-editor">
      <p className="note">
        {session.guest
          ? t(
              "Preview only. Limits stay on this device.",
              "Pratinjau saja. Batas disimpan di perangkat ini.",
            )
          : money(Number(policy.used), "usd") +
            t(
              " used in the last 24 hours.",
              " digunakan dalam 24 jam terakhir.",
            )}
      </p>
      {(["perAction", "daily"] as const).map((k) => (
        <label key={k} className="spread">
          <span>
            {k === "perAction"
              ? t("Per action", "Per transaksi")
              : t("Rolling 24 hours", "Dalam 24 jam")}
            <small>Max {money(policy.max[k], "usd")}</small>
          </span>
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={values[k]}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
            onChange={(e) => {
              set({ ...values, [k]: e.target.value.replace(",", ".") });
              finish(false);
            }}
          />
        </label>
      ))}
      <p className="note">
        {t(
          "Covers Ask payments, gifts, contributions and trades in USD. Fees and rent are separate. Every transaction needs your signature.",
          "Untuk pembayaran, hadiah, iuran dan transaksi lewat Tanya dalam USD. Biaya dan sewa terpisah. Tanda tangan tetap diperlukan.",
        )}
      </p>
      {act.error && <Status error={act.error} />}
      <button
        className="button small"
        type="button"
        disabled={act.busy}
        onClick={save}
      >
        {done ? t("Saved", "Tersimpan") : t("Save limits", "Simpan batas")}
      </button>
    </div>
  );
}
