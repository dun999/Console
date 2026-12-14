"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, type CSSProperties } from "react";
import { Brand, useLanguage, language } from "./Common";
import { ThemeProvider, useAppTheme } from "./Theme";
import { GuestSession } from "./Guest";
import { Status, useSession } from "./Session";
import {
  ArrowLeft,
  Settings,
  WalletMinimal,
  UsersRound,
  ChartNoAxesCombined,
  MessageCircle,
  History,
} from "lucide-react";
import { Wallet, Preferences, Contacts, ActivityFeed, Receive } from "./Wallet";
import { Swap } from "./Swap";
import { Send, Investment } from "./Payments";
import { Pools } from "./Pools";
import { ConversationProvider } from "./Conversation";
import { Ask, Orders } from "./Ask";
import { Explore } from "./Explore";
import { Onboarding } from "./Onboarding";
import { DiscoveryProvider } from "./Discovery";
import { CoinScreen, DexScreen } from "./Research";
import {
  AppNavigation,
  Go,
  screenKey,
  sectionNames,
  sections,
  useNavigation,
  type Destination,
  type Section,
} from "./Navigation";

const Auth = dynamic(() => import("./Auth"), {
  ssr: false,
  loading: () => <Status />,
});
const icons = {
  home: WalletMinimal,
  patungan: UsersRound,
  invest: ChartNoAxesCombined,
  agent: MessageCircle,
};
const currentSection: Record<Destination["page"], Section> = {
  home: "home",
  receive: "home",
  settings: "home",
  mode: "home",
  contacts: "home",
  send: "home",
  gift: "home",
  activity: "home",
  swap: "invest",
  coin: "invest",
  invest: "invest",
  dex: "invest",
  poolBrief: "agent",
  patungan: "patungan",
  agent: "agent",
  orders: "agent",
  analysis: "agent",
};

export function Shell({
  initial,
  guest,
}: {
  initial: Destination;
  guest: boolean;
}) {
  const { id, switchLanguage } = useLanguage();
  const entry = <Entry switchLanguage={switchLanguage} id={id} />;
  return (
    <language.Provider value={id}>
      <AppNavigation initial={initial}>
        {guest || !process.env.NEXT_PUBLIC_PRIVY_APP_ID ? (
          <GuestSession>{entry}</GuestSession>
        ) : (
          <Auth>{entry}</Auth>
        )}
      </AppNavigation>
    </language.Provider>
  );
}
type FrameProps = { id: boolean; switchLanguage: () => void };
function Entry(props: FrameProps) {
  const session = useSession();
  const { view, back } = useNavigation();
  if (!session.me.mode || (!session.guest && !session.me.handle))
    return <Onboarding switchLanguage={props.switchLanguage} />;
  return (
    <ThemeProvider>
      <DiscoveryProvider key={session.me.mode} mode={session.me.mode}>
        <ConversationProvider>
          {view.page === "mode" ? (
            <Onboarding switchLanguage={props.switchLanguage} onClose={back} />
          ) : (
            <AppShell {...props} />
          )}
        </ConversationProvider>
      </DiscoveryProvider>
    </ThemeProvider>
  );
}

function AppShell({ id, switchLanguage }: FrameProps) {
  const { view, scroller, back, returning } = useNavigation();
  const session = useSession();
  const current = currentSection[view.page];
  const names = sectionNames(id);
  const theme = useAppTheme();
  const root = view.page === current && !("id" in view && view.id);
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, window.history.state?.scrollOffset ?? 0);
  }, [view, scroller]);
  return (
    <div className="shell app" data-tone={theme}>
      <div
        className="scroller"
        ref={scroller}
        data-detail={!root}
        data-chat={view.page === "agent"}
      >
        {view.page !== "agent" && (
          <header className="mast">
            {root ? (
              <Brand />
            ) : (
              <button type="button" onClick={back} className="inline">
                <ArrowLeft size={20} />
                {id ? "Kembali" : "Back"}
              </button>
            )}
            <div className="header-actions">
              {session.guest && session.login ? (
                <button onClick={session.login} className="signin">
                  {id ? "Masuk" : "Sign in"}
                </button>
              ) : (
                <Go to="activity" aria-label={id ? "Aktivitas" : "Activity"}>
                  <History size={21} />
                </Go>
              )}
              {view.page !== "settings" && (
                <Go to="settings" aria-label={id ? "Pengaturan" : "Settings"}>
                  <Settings size={21} />
                </Go>
              )}
            </div>
          </header>
        )}
        <main
          key={screenKey(view)}
          className="screen"
          data-depth={returning ? "return" : root ? "tab" : "detail"}
        >
          <Content view={view} switchLanguage={switchLanguage} />
        </main>
      </div>
      <nav
        className="app-nav"
        style={{ "--index": sections.indexOf(current) } as CSSProperties}
        aria-label={id ? "Menu aplikasi" : "App menu"}
      >
        {sections.map((to) => {
          const Icon = icons[to];
          return (
            <Go
              key={to}
              to={to}
              aria-current={current === to ? "page" : undefined}
            >
              <Icon size={21} aria-hidden />
              {names[to]}
            </Go>
          );
        })}
      </nav>
    </div>
  );
}

function Content({
  view,
  switchLanguage,
}: {
  view: Destination;
  switchLanguage: () => void;
}) {
  switch (view.page) {
    case "home":
      return <Wallet />;
    case "settings":
      return <Preferences switchLanguage={switchLanguage} />;
    case "contacts":
      return <Contacts address={view.address} />;
    case "activity":
      return <ActivityFeed />;
    case "receive":
      return <Receive />;
    case "send":
      return <Send address={view.address} />;
    case "gift":
      return <Send gift />;
    case "swap":
      return <Swap id={view.id} />;
    case "invest":
      return view.id ? <Investment id={view.id} /> : <Explore />;
    case "patungan":
      return <Pools id={view.id} />;
    case "agent":
      return <Ask />;
    case "orders":
      return <Orders />;
    case "coin":
    case "analysis":
      return <CoinScreen id={view.id} analysis={view.page === "analysis"} />;
    case "poolBrief":
    case "dex":
      return (
        <DexScreen address={view.id} analysis={view.page === "poolBrief"} />
      );
  }
}
