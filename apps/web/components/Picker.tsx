"use client";
import { useId, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useText } from "./Common";

export type Choice<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

// A native modal supplies focus containment, Escape and focus return. Its visual
// controls inherit the active section's palette, including on mobile browsers.
export function Picker<T extends string>({
  label,
  value,
  options,
  onChange,
  name,
  display,
}: {
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  name?: string;
  display?: string;
}) {
  const t = useText(),
    id = useId();
  const sheet = useRef<HTMLDialogElement>(null);
  const [query, filter] = useState("");
  const selected = options.find((o) => o.value === value);
  const matches = options.filter((o) =>
    o.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const close = () => sheet.current?.close();
  return (
    <>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button"
        className="picker-trigger"
        aria-label={label + " · " + (display ?? selected?.label ?? value)}
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => {
          const node = sheet.current;
          if (!node) return;
          node.showModal();
          const current = node.querySelector<HTMLButtonElement>(
            'button[aria-pressed="true"]',
          );
          current?.focus({ preventScroll: true });
          current?.scrollIntoView({ block: "nearest" });
        }}
      >
        <span>{display ?? selected?.label ?? value}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <dialog
        ref={sheet}
        id={id}
        className="picker-sheet"
        aria-labelledby={id + "-title"}
        onClose={() => filter("")}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="sheet-body">
          <div className="spread">
            <h2 id={id + "-title"}>{label}</h2>
            <button
              type="button"
              className="sheet-close"
              onClick={close}
              aria-label={t("Close", "Tutup")}
            >
              <X size={21} />
            </button>
          </div>
          {options.length > 8 && (
            <div className="lookup">
              <Search size={18} />
              <input
                type="search"
                value={query}
                autoComplete="off"
                aria-label={t("Filter choices", "Filter pilihan")}
                placeholder={t("Search", "Cari")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) => filter(e.target.value)}
              />
            </div>
          )}
          <div
            className="sheet-options"
            onKeyDown={(e) => {
              const rows = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>(
                  "button:enabled",
                ),
              );
              const i = rows.indexOf(e.target as HTMLButtonElement);
              if (i < 0) return;
              const next = (
                {
                  ArrowDown: (i + 1) % rows.length,
                  ArrowUp: (i + rows.length - 1) % rows.length,
                  Home: 0,
                  End: rows.length - 1,
                } as Record<string, number>
              )[e.key];
              if (next === undefined) return;
              e.preventDefault();
              rows[next].focus();
            }}
          >
            {matches.map((o) => (
              <button
                type="button"
                className="spread"
                aria-pressed={value === o.value}
                key={o.value}
                disabled={o.disabled}
                onClick={() => {
                  onChange(o.value);
                  close();
                }}
              >
                {o.label}
                {value === o.value && <Check size={19} aria-hidden />}
              </button>
            ))}
            {!matches.length && (
              <p className="note">{t("No matches", "Tidak ada hasil")}</p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
