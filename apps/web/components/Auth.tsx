"use client";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import {
  toSolanaWalletConnectors,
  useSignTransaction,
  useWallets,
  useSignMessage,
} from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { type ReactNode } from "react";
import bs58 from "bs58";
import useSWR, { SWRConfig } from "swr";
import { context, Status, type RequestFn, type Connection } from "./Session";
import { GuestSession } from "./Guest";
import { useText } from "./Common";
import { type Me } from "@arunika/shared";
const url =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
  "https://api.mainnet-beta.solana.com";
const connectors = toSolanaWalletConnectors();
type AuthProps = { children: ReactNode };
function Connected({ children }: AuthProps) {
  const { ready, login, logout, authenticated, getAccessToken, user } =
    usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { signTransaction } = useSignTransaction(),
    { signMessage } = useSignMessage();
  const t = useText();
  const api: RequestFn = async (path, body, method) => {
    const token = await getAccessToken();
    if (!token)
      throw new Error(t("Please sign in again.", "Silakan masuk lagi."));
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
  async function authorize() {
    if (!wallet) return;
    const { challenge } = await api<{ challenge: string }>(
      "jupiter/auth/challenge",
      {},
    );
    const { signature } = await signMessage({
      wallet,
      message: new TextEncoder().encode(challenge),
    });
    await api("jupiter/auth/verify", { signature: bs58.encode(signature) });
  }
  return (
    <SWRConfig key={me.address} value={{ provider: () => new Map() }}>
      <context.Provider
        value={{
          me,
          api,
          address: wallet.address,
          sign,
          authorize,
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
              rpcSubscriptions: createSolanaRpcSubscriptions(
                url.replace(/^http/, "ws"),
              ),
            },
          },
        },
      }}
    >
      <Connected {...props} />
    </PrivyProvider>
  );
}
