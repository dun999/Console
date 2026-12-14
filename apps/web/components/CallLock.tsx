"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { PhoneOff } from "lucide-react";
import { lockStatus, lockWallet, observeCalls } from "@/lib/call-lock";
import { useText } from "./Common";
import "./call-lock.css";

export function LockShortcut() {
  const t = useText();
  return (
    <button type="button" className="spread lock-shortcut" onClick={lockWallet}>
      <span className="inline">
        <PhoneOff size={18} />
        {t("Call protection", "Perlindungan panggilan")}
      </span>
      <span>{t("Lock for 20s", "Kunci 20 dtk")}</span>
    </button>
  );
}

export function CallLock() {
  const t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<ReturnType<typeof lockStatus>>();
  useLayoutEffect(() => {
    const node = dialog.current!;
    let timer: number | undefined;
    function update() {
      window.clearTimeout(timer);
      const state = lockStatus();
      if (state.seconds || state.source) {
        if (!node.open) node.showModal();
        setStatus(state);
        if (state.seconds) timer = window.setTimeout(update, 250);
      } else if (node.open) {
        node.close();
        setStatus(undefined);
      }
    }
    const stop = observeCalls(update);
    return () => {
      stop();
      window.clearTimeout(timer);
      node.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="call-lock"
      role="alertdialog"
      aria-labelledby="lock-title"
      aria-describedby="lock-advice"
      onCancel={(event) => event.preventDefault()}
    >
      <span className="lock-mark" aria-hidden>
        !
      </span>
      <h2 id="lock-title">
        {status?.source === "call"
          ? t("Call detected", "Panggilan terdeteksi")
          : status?.source === "audio"
            ? t("Audio interrupted", "Audio terputus")
            : t("Wallet locked", "Dompet terkunci")}
      </h2>
      <p id="lock-advice">
        {t(
          "End any call before continuing. Never share a code or approve a transfer at a caller’s request.",
          "Akhiri panggilan sebelum melanjutkan. Jangan bagikan kode atau setujui transfer atas permintaan penelepon.",
        )}
      </p>
      <div className="lock-time">
        <PhoneOff size={19} aria-hidden />
        {status?.seconds ? (
          <span role="timer">
            {t("Locked for", "Terkunci selama")} {status.seconds}{" "}
            {t("s", "dtk")}
          </span>
        ) : status?.source === "audio" ? (
          t("Waiting for audio to resume", "Menunggu audio kembali")
        ) : (
          t("Waiting for the call to end", "Menunggu panggilan berakhir")
        )}
      </div>
    </dialog>
  );
}
