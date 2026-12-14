import { z } from "zod";
import { coinId } from "@/lib/server/catalog";
import { priceStream, type Tick } from "@/lib/server/live";
import { paidPlan } from "@/lib/server/price";
import { rateLimited } from "@/lib/server/public-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const query = z
  .object({
    id: coinId,
    currency: z
      .string()
      .regex(/^[a-z]{3}$/)
      .refine((c) =>
        Intl.supportedValuesOf("currency").includes(c.toUpperCase()),
      ),
  })
  .strict();

// Server-sent events for one coin's CoinGecko stream price. The browser's
// EventSource reconnects after each window closes.
export async function GET(request: Request) {
  if (!paidPlan)
    return Response.json(
      { error: "Live prices need a CoinGecko paid plan." },
      { status: 404 },
    );
  const limited = rateLimited(request, "live", 30);
  if (limited) return limited;
  const params = query.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!params.success)
    return Response.json({ error: "Unknown coin." }, { status: 400 });
  const { id, currency } = params.data;
  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const write = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          close();
        }
      };
      write("retry: 2000\n\n");
      const stop = priceStream.listen(id, currency, (tick: Tick) =>
        write("data: " + JSON.stringify(tick) + "\n\n"),
      );
      const beat = setInterval(() => write(": keepalive\n\n"), 15000);
      const end = setTimeout(() => close(), 50000);
      close = () => {
        close = () => {};
        stop();
        clearInterval(beat);
        clearTimeout(end);
        try {
          controller.close();
        } catch {}
      };
      request.signal.addEventListener("abort", () => close());
    },
    cancel() {
      close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
    },
  });
}
