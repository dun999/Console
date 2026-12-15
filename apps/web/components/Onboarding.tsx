"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { handleSchema, modes, type Mode } from "@arunika/shared";
import { Brand, SwitchLanguage, useText } from "./Common";
import { useAppTheme } from "./Theme";
import { Pocket } from "./Pocket";
import { Status, useAction, useSession } from "./Session";
import { Go } from "./Navigation";
import { appName } from "@/lib/brand";

export const modeInfo = {
  safe: { label: "Safe", theme: "sage", symbol: "USDC" },
  balanced: { label: "Balanced", theme: "plum", symbol: "SOL" },
  degen: { label: "Degen", theme: "peach", symbol: "JUP" },
} as const;
export function ModeButton() {
  const { me } = useSession();
  const label = modeInfo[me.mode ?? "balanced"].label;
  const t = useText();
  return (
    <Go
      className="inline mode-button"
      to="mode"
      aria-label={label + " · " + t("Change mode", "Ganti mode")}
    >
      {label}
      <ChevronDown size={16} />
    </Go>
  );
}

function ModeSlider({
  value,
  choose,
}: {
  value: Mode;
  choose: (mode: Mode) => void;
}) {
  const t = useText();
  function track(x: number, el: HTMLElement) {
    const rect = el.getBoundingClientRect();
    const i = Math.max(
      0,
      Math.min(2, Math.floor(((x - rect.left) * 3) / rect.width)),
    );
    choose(modes[i]);
  }
  return (
    <div
      className="mode-rail"
      style={{ "--index": modes.indexOf(value) } as CSSProperties}
      role="radiogroup"
      aria-label={t("Market mode", "Mode pasar")}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        track(e.clientX, e.currentTarget);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          track(e.clientX, e.currentTarget);
      }}
      onKeyDown={(e) => {
        const i = modes.indexOf(value);
        const next =
          e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? (i + 2) % 3
            : e.key === "ArrowRight" || e.key === "ArrowDown"
              ? (i + 1) % 3
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? 2
                  : null;
        if (next === null) return;
        e.preventDefault();
        choose(modes[next]);
        e.currentTarget.querySelectorAll("button")[next].focus();
      }}
    >
      {modes.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          tabIndex={m === value ? 0 : -1}
          onClick={() => choose(m)}
        >
          {modeInfo[m].label}
        </button>
      ))}
    </div>
  );
}

type SetupProps = {
  switchLanguage: () => void;
  onClose?: () => void;
  skipWelcome?: boolean;
};
function Frame({
  children,
  step,
  theme = "plum",
  back,
  switchLanguage,
}: {
  children: ReactNode;
  step: number;
  theme?: string;
  back?: () => void;
  switchLanguage: () => void;
}) {
  const t = useText();
  const session = useSession();
  const appTheme = useAppTheme();
  const steps = session.guest && !session.login ? [2, 3] : [1, 2, 3];
  return (
    <div
      className="shell setup"
      data-theme={appTheme ? undefined : theme}
      data-tone={appTheme}
    >
      <header className="mast">
        {back ? (
          <button type="button" onClick={back} className="inline">
            <ArrowLeft size={19} />
            {t("Back", "Kembali")}
          </button>
        ) : (
          <Brand />
        )}
        {step > 0 && (
          <div
            className="steps"
            role="progressbar"
            aria-label={t("Set up wallet", "Pengaturan awal")}
            aria-valuemin={1}
            aria-valuenow={steps.indexOf(step) + 1}
            aria-valuemax={steps.length}
          >
            {steps.map((n) => (
              <i key={n} data-current={n === step} />
            ))}
          </div>
        )}
        <SwitchLanguage onClick={switchLanguage} />
      </header>
      {children}
    </div>
  );
}

export function Onboarding({
  switchLanguage,
  onClose,
  skipWelcome,
}: SetupProps) {
  const t = useText();
  const session = useSession();
  const { me } = session;
  const login = session.guest ? session.login : undefined;
  const [handle, edit] = useState(me.handle ?? "");
  const [mode, choose] = useState<Mode>(me.mode ?? "balanced");
  const [step, setStep] = useState(
    me.mode || (!session.guest && me.handle)
      ? 3
      : login && !skipWelcome
        ? 1
        : 2,
  );
  const { busy, error, run, setError } = useAction();
  const go = (next: number) => {
    setError("");
    setStep(next);
  };
  const info = modeInfo[mode];
  function claim() {
    run(async () => {
      const result = handleSchema.safeParse(handle);
      if (!result.success)
        throw new Error(
          t(
            "Use 3–20 letters, numbers or underscores. Some names are reserved.",
            "Gunakan 3–20 huruf, angka, atau garis bawah. Beberapa nama dibatasi.",
          ),
        );
      if (!session.guest) {
        const { available } = await session.api<{ available: boolean }>(
          "handles/available?h=" + encodeURIComponent(result.data),
        );
        if (!available)
          throw new Error(
            t(
              "This handle is taken. Try another.",
              "Nama ini sudah dipakai. Coba nama lain.",
            ),
          );
        await session.api("handles", { handle: result.data });
      }
      edit(result.data);
      go(3);
    });
  }
  function save() {
    run(async () => {
      if (session.guest) session.savePreview(handle || null, mode);
      else {
        await session.api("me/mode", { mode }, "PATCH");
        await session.refresh();
      }
      onClose?.();
    });
  }
  if (step === 1 && login)
    return (
      <Frame step={1} switchLanguage={switchLanguage}>
        <main className="setup-stage">
          <div className="setup-story">
            <Pocket symbol="SOL" />
            <h1 className="brand-heading">{appName}</h1>
            <p>
              {t(
                "Follow markets, send money and save together on Solana.",
                "Pantau pasar, kirim uang, dan menabung bersama di Solana.",
              )}
            </p>
          </div>
          <div className="setup-actions">
            <button className="button" onClick={login}>
              {t("Sign in", "Masuk")}
              <ArrowRight size={21} />
            </button>
            <button type="button" onClick={() => go(2)}>
              {t("Continue as guest", "Lanjut sebagai tamu")}
            </button>
          </div>
        </main>
      </Frame>
    );
  if (step === 2)
    return (
      <Frame
        step={2}
        switchLanguage={switchLanguage}
        back={login ? () => go(1) : undefined}
      >
        <form
          aria-label={t("Pick a handle", "Pilih nama")}
          className="setup-stage"
          onSubmit={(e) => {
            e.preventDefault();
            claim();
          }}
        >
          <div className="setup-story">
            <Pocket symbol="SOL" handle />
            <h1>{t("Pick a handle", "Pilih nama")}</h1>
            <p>
              {session.guest
                ? t(
                    "Try a name on this device. It won’t be reserved.",
                    "Coba nama di perangkat ini. Nama ini belum didaftarkan.",
                  )
                : t(
                    "Friends can send money to your @handle.",
                    "Teman bisa kirim uang ke @nama kamu.",
                  )}
            </p>
            <label className="handle-input">
              <span aria-hidden>@</span>
              <input
                aria-label={t("Handle", "Nama pengguna")}
                placeholder={t("yourname", "namakamu")}
                autoCorrect="off"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                value={handle}
                required
                readOnly={busy}
                maxLength={20}
                onChange={(e) => {
                  edit(e.target.value.trim().replace(/^@/, "").toLowerCase());
                  setError("");
                }}
              />
            </label>
            {error && <Status error={error} />}
          </div>
          <div className="setup-actions">
            <button className="button" disabled={busy || !handle}>
              {busy
                ? t("Checking…", "Memeriksa…")
                : session.guest
                  ? t("Continue", "Lanjut")
                  : t("Claim handle", "Simpan nama")}
              <ArrowRight size={21} />
            </button>
            {session.guest ? (
              <button
                type="button"
                onClick={() => {
                  edit("");
                  go(3);
                }}
              >
                {t("Skip for now", "Lewati dulu")}
              </button>
            ) : (
              <button disabled={busy} type="button" onClick={session.logout}>
                {t("Sign out", "Keluar")}
              </button>
            )}
          </div>
        </form>
      </Frame>
    );
  const description = {
    safe: t(
      "Top 10 coins on Solana by market cap without meme coins or extra stablecoins, tokenized stocks and ETFs, and pools with $1M+ in liquidity. All carry risk.",
      "10 koin terbesar di Solana tanpa koin meme atau stablecoin tambahan, token saham dan ETF, serta pool dengan likuiditas minimal $1 juta. Risiko tetap ada.",
    ),
    balanced: t(
      "Top 25 coins on Solana by market cap without meme coins or extra stablecoins, tokenized stocks and ETFs, and pools with $100K+ in liquidity.",
      "25 koin terbesar di Solana tanpa koin meme atau stablecoin tambahan, token saham dan ETF, serta pool dengan likuiditas minimal $100 ribu.",
    ),
    degen: t(
      "Solana tokens, mint lookups and new pools. Check addresses and watch for low liquidity.",
      "Token Solana, mint dan pool baru. Periksa alamat dan perhatikan likuiditas rendah.",
    ),
  };
  return (
    <Frame
      step={onClose ? 0 : 3}
      theme={info.theme}
      switchLanguage={switchLanguage}
      back={onClose ?? (session.guest ? () => go(2) : undefined)}
    >
      <main className="setup-stage">
        <div className="setup-story mode-story">
          <p className="setup-kicker">
            {t("Choose your mode", "Pilih mode kamu")}
          </p>
          <div key={mode} className="mode-illustration">
            <Pocket symbol={info.symbol} />
          </div>
          <div aria-live="polite" className="mode-copy">
            <h1>{info.label}</h1>
            <p>{description[mode]}</p>
          </div>
          <ModeSlider
            value={mode}
            choose={(next) => {
              if (!busy) choose(next);
            }}
          />
          {error && <Status error={error} />}
        </div>
        <div className="setup-actions">
          <button
            type="button"
            disabled={busy}
            className="button"
            onClick={save}
          >
            {busy
              ? t("Saving…", "Menyimpan…")
              : onClose
                ? t("Save mode", "Simpan mode")
                : t("Open wallet", "Buka dompet")}
            <ArrowRight size={21} />
          </button>
          <p>
            {t(
              "You can change this in Settings.",
              "Kamu bisa mengubahnya di Pengaturan.",
            )}
          </p>
        </div>
      </main>
    </Frame>
  );
}
