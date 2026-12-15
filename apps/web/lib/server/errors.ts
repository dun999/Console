export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
// CoinGecko is throttling this server. Browsers retry after retryAfter seconds.
export class Busy extends Problem {
  constructor(public retryAfter: number) {
    super("Price requests are limited. Please retry shortly.", 503);
  }
}
// The CoinGecko endpoint refuses requests without an API key.
export class NeedsKey extends Problem {
  constructor() {
    super("This needs a CoinGecko API key. A free Demo key turns it on.", 503);
  }
}
export function problemResponse(problem: Problem) {
  const retryAfter = problem instanceof Busy ? problem.retryAfter : undefined;
  return Response.json(
    {
      error: problem.message,
      ...(problem instanceof NeedsKey && { code: "needs-key" }),
      ...(retryAfter && { retryAfter }),
    },
    {
      status: problem.status,
      headers: retryAfter ? { "Retry-After": String(retryAfter) } : undefined,
    },
  );
}
// Solana or Jupiter refused the signed transaction, so it can never land as is.
export class NotSent extends Problem {
  constructor(
    message = "It did not go through, and nothing was sent. Confirm again for a fresh quote.",
  ) {
    super(message, 409);
  }
}
export function requireEnv(key: string) {
  const value = process.env[key];
  if (!value) throw new Problem("This service is not configured yet.", 503);
  return value;
}
