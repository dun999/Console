import { z } from "zod";
import { rateLimited } from "@/lib/server/public-limit";
import { previewSwap } from "@/lib/server/swap";
import { Problem } from "@/lib/server/errors";

export async function POST(request: Request) {
  const limited = rateLimited(request, "swap", 30);
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  try {
    return Response.json(await previewSwap(body), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof z.ZodError)
      return Response.json(
        { error: "Check the pair and amount or try a new route." },
        { status: 400 },
      );
    return Response.json(
      { error: "Quote unavailable. Please try again." },
      { status: 503 },
    );
  }
}
