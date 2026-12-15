"use client";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import {
  toSolanaWalletConnectors,
  useSignTransaction,
  useWallets,
} from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { useEffect, useRef, type ReactNode } from "react";
import useSWR, { SWRConfig } from "swr";
import { context, Status, type RequestFn, type Connection } from "./Session";
import { GuestSession } from "./Guest";
import { approvalGuard } from "@/lib/call-lock";
import { useText } from "./Common";
import { type Me } from "@arunika/shared";
const url =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
  "https://api.mainnet-beta.solana.com";
// An HTTP-only proxy such as /api/rpc has no WebSocket, so allow a separate one.
const ws = process.env.NEXT_PUBLIC_SOLANA_WS_URL || url.replace(/^http/, "ws");
const connectors = toSolanaWalletConnectors();
type AuthProps = { children: ReactNode; signIn: boolean };
function Connected({ children, signIn }: AuthProps) {
  const { ready, login, logout, authenticated, getAccessToken, user } =
    usePrivy();
  // Consume the landing button once. Closing the modal or signing out must
  // leave the normal welcome screen usable without reopening it.
  const requested = useRef(signIn);
  useEffect(() => {
    if (!ready || !requested.current) return;
    requested.current = false;
    if (!authenticated) login();
  }, [authenticated, ready, login]);
  const { wallets, ready: walletsReady } = useWallets();
  const { signTransaction } = useSignTransaction();
  const t = useText();
  const interrupted = t(
    "Approval interrupted. Review and try again.",
    "Persetujuan terhenti. Periksa dan coba lagi.",
  );
  const api: RequestFn = async (path, body, method) => {
    const check = path === "tx/submit" ? approvalGuard(interrupted) : null;
    const token = await getAccessToken();
    if (!token)
      throw new Error(t("Please sign in again.", "Silakan masuk lagi."));
    check?.();
    const res = await fetch("/api/" + path, {
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      method: method ?? (body === undefined ? "GET" : "POST"),
      body: JSON.stringify(body),
    });
    const value = await res.json();
    if (!res.ok) throw new Error(value.error || "Request failed.");
    return value;
  };
  const {
    data: me,
    error,
    mutate,
  } = useSWR(
    authenticated && user && walletsReady && wallets.length
      ? ["me", user.id]
      : null,
    () => api<Me>("me", {}),
    { shouldRetryOnError: false },
  );
  if (!ready) return <Status />;
  if (!authenticated)
    return <GuestSession login={() => login()}>{children}</GuestSession>;
  if (!walletsReady) return <Status />;
  if (error || !wallets.length)
    return (
      <div className="center form">
        <Status
          error={
            error || t("Reconnect your wallet.", "Hubungkan kembali dompet.")
          }
          retry={() => mutate()}
        />
        <button onClick={logout}>{t("Sign out", "Keluar")}</button>
      </div>
    );
  if (!me) return <Status />;

  const wallet = wallets.find((w) => w.address === me.address);
  if (!wallet)
    return (
      <button onClick={logout}>
        {t("Sign out and reconnect", "Keluar lalu hubungkan kembali")}{" "}
        {me.address}
      </button>
    );
  const sign: Connection["sign"] = async (tx) => {
    const { signedTransaction } = await signTransaction({
      transaction: Uint8Array.from(atob(tx), (s) => s.charCodeAt(0)),
      chain: "solana:mainnet",
      wallet,
    });
    return btoa(String.fromCharCode(...signedTransaction));
  };
  return (
    <SWRConfig key={me.address} value={{ provider: () => new Map() }}>
      <context.Provider
        value={{
          me,
          api,
          address: wallet.address,
          sign,
          refresh: mutate,
          logout,
        }}
      >
        {children}
      </context.Provider>
    </SWRConfig>
  );
}
export default function Auth(props: AuthProps) {
  return (
    <PrivyProvider
      appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID!}
      config={{
        appearance: {
          walletChainType: "solana-only",
          walletList: ["phantom", "solflare"],
          theme: "dark",
          accentColor: "#cbbad7",
        },
        loginMethods: ["email", "google", "wallet"],
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" } },
        externalWallets: { solana: { connectors } },
        solana: {
          rpcs: {
            "solana:mainnet": {
              rpc: createSolanaRpc(url),
              rpcSubscriptions: createSolanaRpcSubscriptions(ws),
            },
          },
        },
      }}
    >
      <Connected {...props} />
    </PrivyProvider>
  );
}
