"use client";
import { createContext, useContext, useState, useRef } from "react";
import useSWR from "swr";
import { approvalGuard } from "@/lib/call-lock";
import { useText } from "./Common";
import type { Me, Review, Completed, Mode } from "@arunika/shared";
export type RequestFn = <T>(
  path: string,
  body?: unknown,
  method?: string,
) => Promise<T>;
export type Connection = {
  api: RequestFn;
  logout: () => Promise<void>;
  address: string;
  sign: (tx: string) => Promise<string>;
};
type MemberSession = Connection & {
  guest?: false;
  me: Me;
  refresh: () => Promise<unknown>;
};
type GuestSession = Omit<Connection, "address"> & {
  guest: true;
  login?: () => void;
  watching: string;
  watch: (address: string) => void;
  savePreview: (handle: string | null, mode: Mode) => void;
  address: null;
  me: Omit<Me, "address"> & { address: null };
  refresh: () => Promise<unknown>;
  setCurrency: (value: string) => void;
};
export type Session = MemberSession | GuestSession;
export const context = createContext<Session | null>(null);
export function useSession() {
  const s = useContext(context);
  if (!s) throw new Error("Wallet required");
  return s;
}
export function useRead<T>(path: string | null, refreshInterval = 0) {
  const { api, address } = useSession();
  return useSWR<T>(
    path && address ? [address, path] : null,
    () => api<T>(path!),
    {
      refreshInterval,
      shouldRetryOnError: false,
      revalidateOnFocus: refreshInterval > 0,
    },
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function run(fn: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}
export function Status({
  error,
  retry,
}: {
  error?: unknown;
  retry?: () => unknown;
}) {
  const t = useText();
  return (
    <p role={error ? "alert" : "status"} className="status">
      {error instanceof Error
        ? error.message
        : error
          ? String(error)
          : t("Loading…", "Memuat…")}{" "}
      {error && retry && !(error as { final?: boolean }).final ? (
        <button onClick={retry} type="button">
          {t("Retry", "Coba lagi")}
        </button>
      ) : null}
    </p>
  );
}
export function useTransaction(onConfirmed?: (receipt: Completed) => void) {
  const session = useSession();
  const t = useText();
  const [review, setReview] = useState<Review>();
  const [receipt, setReceipt] = useState<Completed>();
  const action = useAction();
  async function prepare(path: string, body: unknown) {
    setReview(await session.api<Review>(path, body));
  }
  function sign() {
    if (!review) return;
    action.run(async () => {
      const check = approvalGuard(
        t(
          "Approval interrupted. Review and try again.",
          "Persetujuan terhenti. Periksa dan coba lagi.",
        ),
      );
      // Start the submit window when the wallet prompt opens, not when the review appeared.
      const { transaction } = await session.api<{ transaction: string }>(
        "tx/refresh",
        { id: review.id, transaction: review.transaction },
      );
      // Refresh also updates the server digest. Keep the review retryable
      // if call protection discards the signature.
      setReview({ ...review, transaction });
      check();
      const signed = await session.sign(transaction);
      check();
      const result = await session.api<Completed>("tx/submit", {
        id: review.id,
        signed,
      });
      setReceipt(result);
      setReview(undefined);
      onConfirmed?.(result);
    });
  }
  return {
    ...action,
    prepare,
    review,
    receipt,
    sign,
    back: () => {
      setReview(undefined);
      action.setError("");
    },
    reset: () => {
      setReceipt(undefined);
      action.setError("");
    },
  };
}
