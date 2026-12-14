import "server-only";

// This changes which UI is rendered locally. Private endpoints still require Privy.
export function localGuest(headers: Pick<Headers, "get">) {
  return (
    process.env.LOCAL_GUEST_ACCESS === "1" &&
    !process.env.VERCEL &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(headers.get("host") ?? "")
  );
}
