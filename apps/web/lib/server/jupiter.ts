import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { Problem, requireEnv } from "./errors";
import type { Member } from "./auth";
import { db, sql, rows } from "./db";
import type { Order } from "@arunika/shared";
const auth = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.string(),
});
export const transactionSchema = z.object({
  requestId: z.string(),
  transaction: z.string().min(1),
});
function encryptionKey() {
  const k = Buffer.from(requireEnv("APP_ENCRYPTION_KEY"), "base64");
  if (k.length !== 32)
    throw new Problem("Configure encryption before using orders.", 503);
  return k;
}
function seal(owner: string, data: z.infer<typeof auth>) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  cipher.setAAD(Buffer.from(owner));
  const bytes = Buffer.concat([
    cipher.update(JSON.stringify(data)),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), bytes]).toString("base64");
}
function open(owner: string, value: string) {
  const bytes = Buffer.from(value, "base64");
  const d = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    bytes.subarray(0, 12),
  );
  d.setAAD(Buffer.from(owner));
  d.setAuthTag(bytes.subarray(12, 28));
  return auth.parse(
    JSON.parse(
      Buffer.concat([d.update(bytes.subarray(28)), d.final()]).toString(),
    ),
  );
}
export async function jupiter<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
  token?: string,
) {
  // Keyless Swap is rate limited. Trigger sessions still require the project key.
  const apiKey = path.startsWith("swap/v2/")
    ? process.env.JUPITER_API_KEY
    : requireEnv("JUPITER_API_KEY");
  const response = await fetch("https://api.jup.ag/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { "x-api-key": apiKey } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
  });
  if (!response.ok)
    throw new Problem(
      response.status === 401
        ? "Reconnect Jupiter to manage orders."
        : "Jupiter could not process this request. Check the amount and try again.",
      response.status,
    );
  return schema.parse(await response.json());
}
export function challenge(m: Member) {
  return jupiter(
    "trigger/v2/auth/challenge",
    z.object({ challenge: z.string() }),
    { walletPubkey: m.address, type: "message" },
  );
}
export async function verify(m: Member, body: unknown) {
  const { signature } = z
    .object({ signature: z.string().max(128) })
    .parse(body);
  const session = await jupiter("trigger/v2/auth/verify", auth, {
    walletPubkey: m.address,
    type: "message",
    signature,
    authMode: "access_refresh",
  });
  await rows(
    sql`insert into jupiter_auth values(${m.id},${seal(m.id, session)}) on conflict(owner) do update set ciphertext=excluded.ciphertext`,
  );
  return { ok: true };
}
export async function session(owner: string) {
  return db().transaction(async (tx) => {
    const [r] = await tx.execute<{ ciphertext: string }>(
      sql`select ciphertext from jupiter_auth where owner=${owner} for update`,
    );
    if (!r) throw new Problem("Connect Jupiter to manage orders.", 401);
    const stored = open(owner, r.ciphertext);
    if (Date.parse(stored.expiresAt) > Date.now() + 30000)
      return stored.accessToken;
    const fresh = await jupiter("trigger/v2/auth/refresh", auth, {
      refreshToken: stored.refreshToken,
    });
    await tx.execute(
      sql`update jupiter_auth set ciphertext=${seal(owner, fresh)} where owner=${owner}`,
    );
    return fresh.accessToken;
  });
}
const history = z.object({
  orders: z.array(
    z.object({
      id: z.string(),
      orderState: z.string(),
      events: z
        .array(
          z.object({
            type: z.string(),
            timestamp: z.number(),
            state: z.string(),
            txSignature: z.string().nullish(),
          }),
        )
        .default([]),
    }),
  ),
});

export async function recordHistory(
  owner: string,
  data: z.infer<typeof history>,
) {
  if (!data.orders.length) return;
  // Apply the whole page atomically. Only orders created by this member
  // can contribute events to their activity feed.
  await rows(sql`
    with feed as (
      select * from jsonb_to_recordset(${JSON.stringify(data.orders)}::jsonb)
        as item(id text, "orderState" text, events jsonb)
    ), synced as (
      update orders o set state = f."orderState" from feed f
      where o.id = f.id and o.owner = ${owner}
      returning o.owner, o.summary, f.events
    )
    insert into activity(owner,signature,kind,description,created)
    select owner, e->>'txSignature', 'fill', 'Order fill · ' || summary,
           to_timestamp((e->>'timestamp')::double precision / 1000)
    from synced cross join lateral jsonb_array_elements(events) as e
    where e->>'type' = 'fill' and e->>'state' = 'success'
      and e->>'txSignature' <> ''
    on conflict(owner, signature) do nothing
  `);
}
export async function orders(owner: string) {
  const token = await session(owner);
  const page = await jupiter(
    "trigger/v2/orders/history?limit=100&offset=0",
    history,
    undefined,
    token,
  );
  await recordHistory(owner, page);
  return rows<Order>(
    sql`select id,summary,state from orders where owner=${owner} order by created desc`,
  );
}
