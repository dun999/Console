import { rateLimited } from "@/lib/server/public-limit";
import { z } from "zod";
import { modes, poolOrders, tabs, views } from "@/lib/explore";
import { chart } from "@/lib/server/assets";
import {
  coinId,
  insights,
  marketPage,
  moversPage,
  parseContract,
  tokenDetail,
} from "@/lib/server/catalog";
import {
  contractDetail,
  dexHistory,
  liquidityMoves,
  poolDetail,
  poolPage,
  tokenSecurity,
} from "@/lib/server/dex";
import { Problem } from "@/lib/server/errors";
import { prices } from "@/lib/server/price";

const input = z
  .object({
    topic: z.enum([
      "feed",
      "coin",
      "history",
      "poolHistory",
      "liquidity",
      "security",
      "pools",
      "pool",
      "insights",
      "quotes",
    ]),
    mode: z.enum(modes).default("balanced"),
    tab: z.enum(tabs).exclude(["pools"]).default("crypto"),
    q: z.string().trim().max(80).default(""),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    currency: z
      .string()
      .regex(/^[a-z]{3}$/)
      .refine((c) =>
        Intl.supportedValuesOf("currency").includes(c.toUpperCase()),
      )
      .default("idr"),
    network: z.literal("solana").optional(),
    order: z.enum(poolOrders).default("top"),
    view: z.enum(views).default("top"),
    days: z.enum(["1", "7", "30", "365"]).default("7"),
    id: z.string().max(150).optional(),
    // Learn mode prices practice holdings by coin id.
    ids: z.string().max(1600).optional(),
  })
  .strict();

async function read(params: z.output<typeof input>) {
  const { topic, mode, tab, page, currency, q, id } = params;
  if ((id && /^0x/i.test(id)) || /^0x[0-9a-f]{40}$/i.test(q))
    throw new Problem("Expected a Solana address.");
  if (topic === "quotes") {
    const list = z
      .array(coinId)
      .min(1)
      .max(20)
      .safeParse((params.ids ?? "").split(",").filter(Boolean));
    if (!list.success) throw new Problem("Invalid coins.");
    return prices(list.data, currency);
  }
  if (topic === "feed") {
    const contract =
      mode === "degen" && tab === "crypto" ? parseContract(q) : null;
    if (contract)
      return { items: [await contractDetail(contract)], more: false };
    if (tab === "crypto" && !q && params.view !== "top")
      return moversPage(mode, currency, params.view);
    return marketPage(mode, tab, currency, page, q);
  }
  const contract = id ? parseContract(id) : null;
  if (topic === "pools") {
    if (id && !contract) throw new Problem("Invalid contract.");
    return poolPage({ ...params, token: contract?.address });
  }
  if (topic === "poolHistory" || topic === "liquidity") {
    if (!contract) throw new Problem("Invalid pool address.");
    return topic === "poolHistory"
      ? dexHistory(contract, "pools", params.days)
      : liquidityMoves(contract);
  }
  if (topic === "history" && contract)
    return dexHistory(contract, "tokens", params.days);
  if (topic === "pool" || topic === "security") {
    if (!contract) throw new Problem("Invalid address.");
    return topic === "pool" ? poolDetail(contract) : tokenSecurity(contract);
  }
  if (topic === "coin" && contract) return contractDetail(contract);
  const parsed = coinId.safeParse(id);
  if (!parsed.success) throw new Problem("Invalid coin.");
  const coin = parsed.data;
  if (topic === "history") return chart(coin, params.days, currency);
  if (topic === "insights") return insights(coin);
  return tokenDetail(coin, currency);
}

export async function GET(request: Request) {
  const limited = rateLimited(request, "explore", 90);
  if (limited) return limited;
  const params = input.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!params.success)
    return Response.json({ error: "Invalid market request." }, { status: 400 });
  try {
    const data = await read(params.data);
    return Response.json(data, {
      headers: { "Cache-Control": "public, max-age=30, s-maxage=60" },
    });
  } catch (error) {
    if (error instanceof Problem)
      return Response.json({ error: error.message }, { status: error.status });
    return Response.json(
      { error: "Market data unavailable." },
      { status: 503 },
    );
  }
}
