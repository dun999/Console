import { afterEach, expect, it, vi } from "vitest";
import { localGuest } from "../lib/server/guest";

afterEach(() => vi.unstubAllEnvs());

it("only enables a guest preview when explicitly enabled on loopback", () => {
  vi.stubEnv("VERCEL", undefined);
  const preview = (host: string) => localGuest(new Headers({ host }));
  vi.stubEnv("LOCAL_GUEST_ACCESS", undefined);
  expect(preview("localhost")).toBe(false);
  vi.stubEnv("LOCAL_GUEST_ACCESS", "0");
  expect(preview("127.0.0.1")).toBe(false);
  vi.stubEnv("LOCAL_GUEST_ACCESS", "1");
  for (const host of ["localhost:3124", "127.0.0.1", "[::1]:3000"])
    expect(preview(host)).toBe(true);
  for (const host of ["localhost.example", "example.com", "192.168.1.10", ""])
    expect(preview(host)).toBe(false);
  vi.stubEnv("VERCEL", "1");
  expect(preview("localhost")).toBe(false);
});
