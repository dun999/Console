import { NextRequest } from "next/server";
import { z } from "zod";
import {
  authenticate,
  claimHandle,
  setMarketMode,
  currencies,
  preferences,
  available,
  allowedRegion,
  type Member,
} from "@/lib/server/auth";
import { Problem } from "@/lib/server/errors";
import { limit, rows, sql } from "@/lib/server/db";
import { contacts, recipient } from "@/lib/server/contacts";
import { portfolio, markets, chart } from "@/lib/server/assets";
import { prices } from "@/lib/server/price";
import { submit, refresh } from "@/lib/server/operations";
import { prepareSwap } from "@/lib/server/swap";
import { positions } from "@/lib/server/positions";
import { transfer, swap } from "@/lib/server/trade";
import { pools, detail, create, poolAction } from "@/lib/server/pools";
import {
  plan,
  step,
  cancel,
  dismiss,
  agentConfigured,
} from "@/lib/server/agent";
import { orders, challenge, verify } from "@/lib/server/jupiter";
import { settings, setLimits } from "@/lib/server/spending";
import { rpc } from "@/lib/server/chain";
export const maxDuration = 60;
async function health() {
  const checks = await Promise.allSettled([
    rows(sql`select 1 from members limit 1`),
    Promise.resolve().then(() => rpc().getVersion()),
    prices(["solana"]),
  ]);
  const [database, solana, coingecko] = checks.map(
    (c) => c.status === "fulfilled",
  );
  return {
    database,
    solana,
    coingecko,
    privy: !!(
      process.env.NEXT_PUBLIC_PRIVY_APP_ID && process.env.PRIVY_APP_SECRET
    ),
    jupiterConfigured: !!process.env.JUPITER_API_KEY,
    agentConfigured: agentConfigured(),
  };
}
async function reconcile() {
  const members = await rows<{ owner: string }>(
    sql`select distinct owner from orders where state not in ('filled','cancelled','expired') limit 100`,
  );
  const results = await Promise.allSettled(members.map((m) => orders(m.owner)));
  await rows(
    sql`delete from limits where bucket < ${Math.floor(Date.now() / 60000) - 5}`,
  );
  await rows(sql`delete from prices where expires<now()`);
  return {
    synced: results.filter((r) => r.status === "fulfilled").length,
    errors: results.filter((r) => r.status === "rejected").length,
  };
}
async function run(req: NextRequest, path: string) {
  const method = req.method;
  const route = method + " " + path;
  if (route === "GET health") return health();
  if (route === "GET cron/sync-orders") {
    if (
      !process.env.CRON_SECRET ||
      req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
    )
      throw new Problem("Unauthorized", 401);
    return reconcile();
  }
  const member = await authenticate(req, route === "POST me");
  const region = allowedRegion(req);
  const m: Member = { ...member, eligible: region && member.eligible };
  const query = (key: string) => req.nextUrl.searchParams.get(key) ?? "";
  if (route === "POST me")
    return {
      handle: m.handle,
      mode: m.market_mode ?? null,
      address: m.address,
      currency: m.currency,
      stocks: m.eligible,
      region,
    };
  await limit(
    m.id,
    method === "GET" ? "read" : path.startsWith("agent/") ? "agent" : "write",
    method === "GET" ? 120 : path.startsWith("agent/") ? 10 : 30,
  );
  const body: unknown = method === "GET" ? null : await req.json();
  if (route === "GET handles/available") return available(query("h"));
  if (route === "POST handles") return claimHandle(m, body);
  if (!m.handle) throw new Problem("Choose your handle first.", 403);
  if (route === "PATCH me/mode") return setMarketMode(m, body);
  if (!m.market_mode) throw new Problem("Choose a market mode first.", 403);
  switch (route) {
    case "GET currencies":
      return currencies();
    case "PATCH me":
      return preferences(m, body, region);
    case "GET positions":
      return positions(m.address, true);
    case "GET portfolio":
      return portfolio(m);
    case "GET resolve":
      return recipient(m, query("q"));
    case "GET contacts":
    case "POST contacts":
    case "PATCH contacts":
    case "DELETE contacts":
      return contacts(m, method, body);
    case "GET prices":
      return prices(
        z
          .array(z.string().regex(/^[a-z0-9-]{1,80}$/))
          .max(10)
          .parse(query("ids").split(",")),
        query("currency") === "usd" ? "usd" : "idr",
      );
    case "GET markets/crypto":
      return markets(m.currency, false);
    case "GET markets/stocks":
      if (!m.eligible) throw new Problem("Stocks unavailable.", 403);
      return markets(m.currency, true);
    case "POST gifts":
      return transfer(m, body, true);
    case "POST tx/transfer":
      return transfer(m, body);
    case "POST tx/refresh":
      return refresh(m, body);
    case "POST tx/submit":
      return submit(m, body);
    case "POST swap/prepare":
      return prepareSwap(m, body);
    case "POST swap/quote":
      return swap(m, body);
    case "POST pools":
      return create(m, body);
    case "GET pools":
      return pools(m);
    case "GET agent/limits":
      return settings(m.id);
    case "PATCH agent/limits":
      return setLimits(m.id, body);
    case "POST agent/plan":
      return plan(m, body);
    case "POST agent/dismiss":
      return dismiss(m, z.object({ id: z.uuid() }).parse(body).id);
    case "POST agent/execute-step":
      return step(m, z.object({ id: z.uuid() }).parse(body).id);
    case "POST jupiter/auth/challenge":
      return challenge(m);
    case "POST jupiter/auth/verify":
      return verify(m, body);
    case "GET orders":
      return orders(m.id);
    case "GET activity":
      return rows(
        sql`select signature,kind,description,counterparty,created from activity where owner=${m.id} order by created desc limit 100`,
      );
  }
  const [part, id, action] = path.split("/");
  if (part === "pools" && id)
    return method === "GET"
      ? detail(id)
      : method === "POST"
        ? poolAction(m, id, action, body)
        : undefined;
  if (part === "assets" && action === "chart" && method === "GET")
    return chart(id, query("days"), m.currency);
  if (part === "orders" && action === "cancel" && method === "POST")
    return cancel(m, id);
  throw new Problem("Unknown endpoint.", 404);
}
async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ route: string[] }> },
) {
  try {
    const result = await run(req, (await ctx.params).route.join("/"));
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return Response.json(
        { error: "Check the values or request a new quote." },
        { status: 400 },
      );
    if (
      e instanceof Error &&
      "cause" in e &&
      (e.cause as { code?: string })?.code === "23505"
    )
      return Response.json(
        { error: "This handle or address is already in use." },
        { status: 409 },
      );
    console.error(
      "Request failed",
      req.nextUrl.pathname.split("/")[2],
      e instanceof Error ? e.name : "unknown",
    );
    return Response.json(
      {
        error:
          "Service unavailable. Please check your connection and try again.",
      },
      { status: 503 },
    );
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
