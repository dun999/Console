import "server-only";
import { z } from "zod";
import { Problem } from "./errors";

// Jupiter's Swap API works without a key at a lower rate limit. A project key
// from the Jupiter Developer Platform only raises that limit.
export async function jupiter<T>(
  path: `swap/v2/${string}`,
  schema: z.ZodType<T>,
  body?: unknown,
) {
  const apiKey = process.env.JUPITER_API_KEY;
  const response = await fetch("https://api.jup.ag/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { "x-api-key": apiKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
  });
  if (!response.ok)
    throw new Problem(
      "No swap route for this pair right now. Check the amount and try again.",
      // 5xx means Jupiter may still have acted on the request.
      response.status === 429 ? 429 : response.status >= 500 ? 502 : 409,
    );
  return schema.parse(await response.json());
}
