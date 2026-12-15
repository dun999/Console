import { describe, expect, it } from "vitest";
import {
  amountText,
  rupiahSchema,
  amountSchema,
  units,
  checkPrice,
  displayUnits,
  money,
  handleSchema,
} from "@arunika/shared";
import {
  Keypair,
  TransactionMessage,
  SystemProgram,
  VersionedTransaction,
} from "@solana/web3.js";
import { digest, hasSignature } from "../lib/server/operations";
import { authenticate, allowedRegion } from "../lib/server/auth";
import { recipient } from "../lib/server/contacts";
import { vi } from "vitest";
vi.mock("maxmind", () => ({
  validate: (ip: string) => /^\d+\.\d+\.\d+\.\d+$/.test(ip),
  open: async () => ({
    get: (ip: string) =>
      ({
        "203.0.113.7": { country: { iso_code: "ID" } },
        "198.51.100.9": { country: { iso_code: "US" } },
      })[ip] ?? null,
  }),
}));
describe("Amounts", () => {
  it("uses Indonesian separators", () =>
    expect(money(1234567)).toBe("Rp1.234.567"));
  it("avoids rounding up on a transfer", () =>
    expect(units("10", 3, 6)).toBe(3333333n));
  it("handles scaled UI amounts", () =>
    expect(displayUnits(units("10", 1, 6, 2), 6, 2).toString()).toBe("10"));
  it("preserves integer precision beyond Number.MAX_SAFE_INTEGER", () =>
    expect(units("9007199.254740993", 1, 9)).toBe(9007199254740993n));
  it("rejects dust and overflow", () => {
    expect(() => units("1", 10000000, 6)).toThrow();
    expect(() => units("99999999999999", 1, 9)).toThrow();
  });
  it.each(["-1", "1.2.3", "1e4", "Infinity", "", "0", "0.00", "100,500"])(
    "rejects malformed input %s",
    (v) => expect(amountSchema.safeParse(v).success).toBe(false),
  );
  it("validates price deviations in both directions", () => {
    expect(checkPrice("102", "1", 100, 200)).toBe(true);
    expect(checkPrice("97.99", "1", 100, 200)).toBe(false);
    expect(checkPrice("102.01", "1", 100, 200)).toBe(false);
    expect(checkPrice("100", "0", 100, 200)).toBe(false);
  });
});
describe("Identity", () => {
  it.each(["xx", "@raka", "alice.sOl", "SUPPORT", "arunika", "a".repeat(21)])(
    "rejects reserved or invalid handle %s",
    (s) => expect(handleSchema.safeParse(s).success).toBe(false),
  );
  it("normalizes case", () =>
    expect(handleSchema.parse("RaKa_1")).toBe("raka_1"));
  it("requires authentication", async () => {
    await expect(
      authenticate(new Request("http://localhost/"), true),
    ).rejects.toMatchObject({ status: 401 });
  });
  it("denies missing regions and excluded regions", async () => {
    vi.stubEnv("VERCEL", "1");
    for (const country of ["US", "CA", "GB", "AU", "IR", "", "invalid"])
      expect(
        await allowedRegion(
          new Request("https://example.org", {
            headers: { "x-vercel-ip-country": country },
          }),
        ),
      ).toBe(false);
    vi.unstubAllEnvs();
  });
  it("ignores the development region setting in a production build", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("LOCAL_TEST_COUNTRY", "ID");
    expect(await allowedRegion(new Request("https://example.org"))).toBe(false);
    vi.unstubAllEnvs();
  });
  it("reads the country from the IP database off Vercel", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("GEOIP_COUNTRY_DB", "/srv/geo/country.mmdb");
    const from = (ip?: string) =>
      allowedRegion(
        new Request("https://example.org", {
          headers: ip ? { "x-real-ip": ip } : {},
        }),
      );
    expect(await from("203.0.113.7")).toBe(true);
    expect(await from("198.51.100.9")).toBe(false);
    expect(await from("192.0.2.1")).toBe(false);
    expect(await from("not-an-ip")).toBe(false);
    expect(await from()).toBe(false);
    vi.unstubAllEnvs();
  });
  it("ignores X-Real-IP without an IP database", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("GEOIP_COUNTRY_DB", undefined);
    expect(
      await allowedRegion(
        new Request("https://example.org", {
          headers: { "x-real-ip": "203.0.113.7" },
        }),
      ),
    ).toBe(false);
    vi.unstubAllEnvs();
  });
  it("rejects an invalid base58 wallet before looking up transactions", async () => {
    const m = {
      id: "member",
      handle: null,
      address: "sender",
      currency: "idr",
      eligible: false,
    };
    await expect(recipient(m, "z".repeat(44))).rejects.toMatchObject({
      status: 400,
    });
  });
  it("points legacy .sol names to .sns instead of guessing an owner", async () => {
    const m = {
      id: "member",
      handle: null,
      address: "sender",
      currency: "idr",
      eligible: false,
    };
    await expect(recipient(m, "@Toly.SOL")).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Try Toly.sns"),
    });
  });
  it("binds signatures to exact transaction messages", () => {
    const owner = Keypair.generate(),
      target = Keypair.generate().publicKey;
    function tx(lamports: number) {
      return new VersionedTransaction(
        new TransactionMessage({
          payerKey: owner.publicKey,
          recentBlockhash: target.toBase58(),
          instructions: [
            SystemProgram.transfer({
              fromPubkey: owner.publicKey,
              toPubkey: target,
              lamports,
            }),
          ],
        }).compileToV0Message(),
      );
    }
    const first = tx(10),
      before = digest(first);
    expect(hasSignature(first, owner.publicKey.toBase58())).toBe(false);
    first.sign([owner]);
    expect(hasSignature(first, owner.publicKey.toBase58())).toBe(true);
    expect(hasSignature(first, target.toBase58())).toBe(false);
    expect(digest(first)).toBe(before);
    expect(digest(tx(11))).not.toBe(before);
  });
});
it("distinguishes Indonesian thousands separators from fractional dollars", () => {
  expect(amountText("Rp50.000", "idr")).toBe("50000");
  expect(amountText("1.200.000", "idr")).toBe("1200000");
  expect(rupiahSchema.safeParse(amountText("1.20", "idr")).success).toBe(false);
  expect(amountText("1,20", "usd")).toBe("1.20");
});
