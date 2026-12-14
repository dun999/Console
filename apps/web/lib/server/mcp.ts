import "server-only";
import { z } from "zod";
import { Problem } from "./errors";

// CoinGecko's hosted MCP server over Streamable HTTP. The keyless endpoint needs
// no secret: the authenticated one accepts only a browser OAuth token, never the
// REST API key, so the key never leaves this server.
const endpoint = () =>
  process.env.COINGECKO_MCP_URL || "https://mcp.api.coingecko.com/mcp";
const protocol = "2025-06-18";
const unavailable = () =>
  new Problem("CoinGecko MCP is unavailable right now.", 503);

let session: Promise<string> | undefined;
let serial = 1;

async function post(body: object, sid?: string) {
  return fetch(endpoint(), {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(sid
        ? { "mcp-session-id": sid, "mcp-protocol-version": protocol }
        : {}),
    },
    body: JSON.stringify(body),
  });
}

const message = z.object({
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional(),
});
// A reply is plain JSON or server-sent events that carry JSON-RPC messages.
export function rpcReply(text: string, type: string | null) {
  const parts = type?.includes("text/event-stream")
    ? text
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
    : [text];
  for (const part of parts) {
    try {
      const parsed = message.safeParse(JSON.parse(part));
      if (parsed.success && (parsed.data.result || parsed.data.error))
        return parsed.data;
    } catch {}
  }
  return null;
}

async function open() {
  const res = await post({
    jsonrpc: "2.0",
    id: serial++,
    method: "initialize",
    params: {
      protocolVersion: protocol,
      capabilities: {},
      clientInfo: { name: "conSOLe", version: "1.0.0" },
    },
  });
  const sid = res.headers.get("mcp-session-id");
  await res.text();
  if (!res.ok || !sid) throw unavailable();
  await (
    await post({ jsonrpc: "2.0", method: "notifications/initialized" }, sid)
  ).text();
  return sid;
}

const content = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  isError: z.boolean().optional(),
});
export async function callMcp(
  name: "execute" | "search_docs",
  args: Record<string, unknown>,
) {
  // A session can expire on the server. Start a new one once.
  for (let attempt = 0; attempt < 2; attempt++) {
    session ??= open().catch((e) => {
      session = undefined;
      throw e;
    });
    const sid = await session;
    let res: Response;
    try {
      res = await post(
        {
          jsonrpc: "2.0",
          id: serial++,
          method: "tools/call",
          params: { name, arguments: args },
        },
        sid,
      );
    } catch {
      throw unavailable();
    }
    if (res.status === 404 || res.status === 400) {
      await res.text();
      session = undefined;
      continue;
    }
    if (!res.ok) throw unavailable();
    const reply = rpcReply(await res.text(), res.headers.get("content-type"));
    if (!reply) throw unavailable();
    if (reply.error)
      throw new Problem("CoinGecko MCP: " + reply.error.message.slice(0, 300));
    const parsed = content.safeParse(reply.result);
    if (!parsed.success) throw unavailable();
    const text = parsed.data.content.map((c) => c.text ?? "").join("\n");
    // The model reads the failure and fixes its code on the next call.
    if (parsed.data.isError)
      throw new Problem("Your CoinGecko code failed: " + text.slice(0, 500));
    return text;
  }
  throw unavailable();
}
