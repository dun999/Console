"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type RefObject,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";

export const sections = ["home", "patungan", "invest", "agent"] as const;
export type Section = (typeof sections)[number];
export const themes = {
  home: "plum",
  patungan: "sage",
  invest: "cocoa",
  agent: "peach",
} as const;
export function sectionNames(id: boolean) {
  return {
    home: id ? "Dompet" : "Wallet",
    patungan: "Patungan",
    invest: id ? "Investasi" : "Invest",
    agent: id ? "Tanya" : "Ask",
  };
}

export type Destination =
  | {
      page:
        | "home"
        | "settings"
        | "mode"
        | "notifications"
        | "diary"
        | "receive"
        | "gift"
        | "agent";
    }
  | {
      page: "swap" | "coin" | "analysis" | "dex" | "poolBrief" | "unwrap";
      id: string;
    }
  | { page: "invest" | "patungan"; id?: string }
  | { page: "send" | "contacts"; address?: string };

export function screenKey(view: Destination) {
  const detail = "id" in view ? view.id : "address" in view ? view.address : "";
  return view.page + "/" + (detail ?? "");
}

type NavigationState = {
  returning: boolean;
  view: Destination;
  scroller: RefObject<HTMLDivElement | null>;
  go: (view: Destination) => void;
  back: () => void;
  reset: () => void;
};

const Navigation = createContext<NavigationState | null>(null);
const home: Destination = { page: "home" };

export function useNavigation() {
  const value = useContext(Navigation);
  if (!value) throw new Error("App navigation required");
  return value;
}

export function AppNavigation({
  children,
  initial,
}: {
  children: ReactNode;
  initial: Destination;
}) {
  const [view, setView] = useState(initial);
  const [returning, setReturning] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Store the view and its scroll position, never form data or signed requests.
    const stored = window.history.state?.conSOLe;
    // Activity became Notifications. Restore an older saved view to the new page.
    const saved: Destination | undefined =
      stored?.page === "activity" ? { page: "notifications" } : stored;
    if (saved) queueMicrotask(() => setView(saved));
    else
      window.history.replaceState(
        { conSOLe: initial, insideApp: false },
        "",
        "/app",
      );
    function restore(event: PopStateEvent) {
      if (location.pathname !== "/app") return;
      setReturning(true);
      setView(event.state?.conSOLe ?? home);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [initial]);

  function go(next: Destination) {
    if (screenKey(view) === screenKey(next)) {
      scroller.current?.scrollTo({
        top: 0,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      return;
    }
    window.history.replaceState(
      {
        ...window.history.state,
        scrollOffset: scroller.current?.scrollTop ?? 0,
      },
      "",
    );
    window.history.pushState({ conSOLe: next, insideApp: true }, "", "/app");
    setReturning(false);
    setView(next);
  }
  function reset() {
    window.history.replaceState(
      { conSOLe: home, insideApp: false },
      "",
      "/app",
    );
    setView(home);
  }
  function back() {
    if (window.history.state?.insideApp) window.history.back();
    else go(home);
  }
  return (
    <Navigation.Provider value={{ view, go, back, reset, scroller, returning }}>
      {children}
    </Navigation.Provider>
  );
}

type ButtonProps = Omit<
  ComponentPropsWithoutRef<"button">,
  "onClick" | "type"
> & { to: Exclude<Destination, { id: string }>["page"] | Destination };

export function Go({ to, ...props }: ButtonProps) {
  const { go } = useNavigation();
  return (
    <button
      type="button"
      {...props}
      onClick={() => go(typeof to === "string" ? { page: to } : to)}
    />
  );
}
