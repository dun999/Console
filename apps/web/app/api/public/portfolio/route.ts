import { z } from "zod";
import { currencySchema } from "@arunika/shared";
import { performance, portfolio } from "@/lib/server/assets";
import { solanaAddress } from "@/lib/server/catalog";
import { readConnection } from "@/lib/server/chain";
import { positions } from "@/lib/server/positions";
import { rateLimited } from "@/lib/server/public-limit";

const query = z
  .object({
    address: solanaAddress,
    currency: currencySchema,
    section: z.enum(["portfolio", "positions", "performance"]),
  })
  .strict();

// Read-only public chain data. Never look up an app account, invitations or private receipts here.
export async function POST(request: Request) {
  const limited = rateLimited(request, "portfolio", 16);
  if (limited) return limited;
  const parsed = query.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Check the Solana address." },
      { status: 400 },
    );
  const { address, currency, section } = parsed.data;
  try {
    const data =
      section === "positions"
        ? await positions(address, false)
        : section === "performance"
          ? await performance({ address, currency }, readConnection())
          : await portfolio({ address, currency }, readConnection());
    return Response.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json(
      { error: "Portfolio unavailable. Try again shortly." },
      { status: 503 },
    );
  }
}
