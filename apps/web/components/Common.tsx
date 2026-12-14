"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Mark } from "./Pocket";
import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { appName } from "@/lib/brand";
export const language = createContext(false);
export function useText() {
  const id = useContext(language);
  return (en: string, ind: string) => (id ? ind : en);
}
export function useLanguage() {
  const [id, set] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      const selected = localStorage.getItem("lang") === "id";
      set(selected);
      document.documentElement.lang = selected ? "id" : "en";
    });
  }, []);
  return {
    id,
    switchLanguage: () => {
      const next = id ? "en" : "id";
      localStorage.setItem("lang", next);
      document.documentElement.lang = next;
      set(!id);
    },
  };
}
export function Brand() {
  return (
    <Link className="brand" href="/">
      <Mark />
      {appName}
    </Link>
  );
}
export function SwitchLanguage({ onClick }: { onClick: () => void }) {
  const t = useText();
  return (
    <button
      type="button"
      className="lang"
      onClick={onClick}
      aria-label={t("EN, switch to Indonesian", "ID, ganti ke bahasa Inggris")}
    >
      <Globe2 size={18} />
      {t("EN", "ID")}
    </button>
  );
}
export function Attribution({
  at,
  showArrow = true,
}: {
  at?: number;
  showArrow?: boolean;
}) {
  const t = useText();
  return (
    <div className="attribution">
      {!!at && (
        <span>
          {t("Updated", "Diperbarui")}{" "}
          {new Date(at).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Jakarta",
          })}{" "}
          WIB
        </span>
      )}
      <a
        href="https://www.coingecko.com?utm_source=conSOLe&utm_medium=referral"
        target="_blank"
        rel="noreferrer"
      >
        Data provided by CoinGecko {showArrow && <ArrowUpRight size={14} />}
      </a>
    </div>
  );
}
