import { assets, currencySchema } from "@arunika/shared";
import { chart } from "@/lib/server/assets";
import { localGuest } from "@/lib/server/guest";

export async function GET(request: Request) {
  if (!localGuest(request.headers)) return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  const asset = assets.find((a) => a.id === params.get("asset"));
  const days = params.get("days") ?? "7";
  const currency = currencySchema.safeParse(params.get("currency"));
  if (!asset || !["1", "7", "30", "365"].includes(days) || !currency.success)
    return Response.json({ error: "Unknown chart." }, { status: 400 });
  try {
    return Response.json(await chart(asset.id, days, currency.data));
  } catch {
    return Response.json({ error: "Chart unavailable." }, { status: 503 });
  }
}
