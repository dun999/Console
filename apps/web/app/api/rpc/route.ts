import { rateLimited } from "@/lib/server/public-limit";

// Browser-side Solana RPC. The public mainnet endpoint answers 403 to any
// request with a website Origin, so the wallet's confirm sheet reads and
// simulates through this route instead. Only read and simulate methods pass,
// so the server's RPC key never reaches the browser and nothing is broadcast
// here (transactions are submitted by the server after its own checks).
const allowed = new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getEpochInfo",
  "getFeeForMessage",
  "getGenesisHash",
  "getHealth",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getRecentPrioritizationFees",
  "getSignatureStatuses",
  "getSlot",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTokenSupply",
  "getVersion",
  "isBlockhashValid",
  "simulateTransaction",
]);
const fail = (code: number, message: string, status: number) =>
  Response.json(
    { jsonrpc: "2.0", error: { code, message }, id: null },
    { status },
  );

export async function POST(request: Request) {
  const limited = rateLimited(request, "rpc", 300);
  if (limited) return limited;
  const upstream = process.env.SOLANA_RPC_URL;
  if (!upstream) return fail(-32000, "RPC unavailable.", 503);
  const text = await request.text();
  if (text.length > 100_000) return fail(-32600, "Request too large.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(-32700, "Parse error.", 400);
  }
  const calls = Array.isArray(body) ? body : [body];
  if (
    !calls.length ||
    calls.length > 20 ||
    !calls.every(
      (c) =>
        typeof c === "object" &&
        c !== null &&
        allowed.has(String((c as { method?: unknown }).method)),
    )
  ) {
    console.warn(
      "rpc proxy refused",
      calls.map((c) => String((c as { method?: unknown })?.method)).join(","),
    );
    return fail(-32601, "Method not allowed.", 403);
  }
  try {
    const res = await fetch(upstream, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: text,
      signal: AbortSignal.timeout(15000),
    });
    return new Response(await res.text(), {
      status: res.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return fail(-32000, "RPC unavailable.", 503);
  }
}
