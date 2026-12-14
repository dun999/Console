export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function requireEnv(key: string) {
  const value = process.env[key];
  if (!value) throw new Problem("This service is not configured yet.", 503);
  return value;
}
