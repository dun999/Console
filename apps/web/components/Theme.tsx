"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useText } from "./Common";

const themes = ["monochrome", "purple", "green", "orange", "blue"] as const;
type Theme = (typeof themes)[number];
const key = "conSOLe.theme";

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(key);
    return themes.find((theme) => theme === saved) ?? "monochrome";
  } catch {
    return "monochrome";
  }
}

const ThemeContext = createContext<{
  theme: Theme;
  select: (value: Theme) => void;
} | null>(null);

// Mounted after client-side session setup. Keep this independent of account
// preferences so changing colors never saves a pending currency or limits edit.
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(readTheme);
  function select(value: Theme) {
    setTheme(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Browsers with storage disabled can still switch themes for this session.
    }
  }
  return (
    <ThemeContext.Provider value={{ theme, select }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext)?.theme;
}

export function ThemePicker() {
  const t = useText();
  const context = useContext(ThemeContext);
  if (!context) return null;
  const labels = {
    monochrome: t("Monochrome", "Monokrom"),
    purple: t("Purple", "Ungu"),
    green: t("Green", "Hijau"),
    orange: t("Orange", "Oranye"),
    blue: t("Blue", "Biru"),
  };
  return (
    <fieldset className="theme-picker">
      <legend>{t("App theme", "Tema aplikasi")}</legend>
      <div className="theme-choices">
        {themes.map((value) => (
          <label key={value} data-tone={value}>
            <input
              type="radio"
              name="theme"
              aria-label={labels[value]}
              value={value}
              checked={context.theme === value}
              onChange={() => context.select(value)}
            />
            <span>
              {context.theme === value && <Check size={21} strokeWidth={3} />}
            </span>
            {value === "monochrome" ? "Mono" : labels[value]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
