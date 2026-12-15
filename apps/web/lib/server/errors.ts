export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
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
