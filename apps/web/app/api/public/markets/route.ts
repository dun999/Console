import { publicPrices, ttl } from "@/lib/server/price";
const limits = new Map<string, { until: number; count: number }>();
export async function GET(request: Request) {
  const ip = request.headers.get("x-real-ip") ?? "local";
  const now = Date.now();
  const last = limits.get(ip);
  if (!last || last.until < now) {
    if (limits.size > 4096) limits.clear();
    limits.set(ip, { until: now + 60000, count: 1 });
  } else if (++last.count > 60)
    return Response.json(
      { error: "Please retry in a minute." },
      { status: 429 },
    );
  try {
    const data = await publicPrices();
    if (data.length)
      return Response.json(data, {
        headers: { "Cache-Control": "public, max-age=5, s-maxage=" + ttl },
      });
  } catch {}
  return Response.json(
    { error: "Prices are temporarily unavailable." },
    { status: 503 },
  );
}
