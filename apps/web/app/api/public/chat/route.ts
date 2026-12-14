import { z } from "zod";
import { rateLimited } from "@/lib/server/public-limit";
import { chat } from "@/lib/server/chat";
import { Problem } from "@/lib/server/errors";

export const maxDuration = 60;

// Guests chat with the same agent. It has no wallet, and drafts are previews.
export async function POST(request: Request) {
  const limited = rateLimited(request, "chat", 12);
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  try {
    return Response.json(await chat(null, body), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof z.ZodError)
      return Response.json({ error: "Invalid chat request." }, { status: 400 });
    return Response.json(
      { error: "Ask is unavailable. Try again." },
      { status: 503 },
    );
  }
}
