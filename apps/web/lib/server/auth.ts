import { PrivyClient } from "@privy-io/node";
import { open, validate, type CountryResponse, type Reader } from "maxmind";
import { z } from "zod";
import { handleSchema, modes, type Mode } from "@arunika/shared";
import { one, sql } from "./db";
import { Problem, requireEnv } from "./errors";
import { gecko } from "./price";
export type Member = {
  market_mode?: Mode | null;
  id: string;
  address: string;
  handle: string | null;
  currency: string;
  eligible: boolean;
};
let client: PrivyClient | undefined;
export async function authenticate(request: Request, signup: boolean) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new Problem("Sign in first.", 401);
  const privy = (client ??= new PrivyClient({
    appId: requireEnv("NEXT_PUBLIC_PRIVY_APP_ID"),
    appSecret: requireEnv("PRIVY_APP_SECRET"),
  }));
  const { user_id: id } = await privy
    .utils()
    .auth()
    .verifyAccessToken(token)
    .catch(() => {
      throw new Problem("Please sign in again.", 401);
    });
  let member = await one<Member>(sql`select * from members where id=${id}`);
  if (!member && signup) {
    const profile = await privy.users()._get(id);
    const wallet = profile.linked_accounts.find(
      (w) => w.type === "wallet" && w.chain_type === "solana",
    );
    if (!wallet || wallet.type !== "wallet")
      throw new Problem("Connect your Solana wallet to continue.", 409);
    member = await one<Member>(
      sql`insert into members(id,address) values(${id},${wallet.address}) on conflict(id) do update set id=excluded.id returning *`,
    );
  }
  if (!member) throw new Problem("Finish sign-in to continue.", 401);
  return member;
}
const excluded = new Set(
  "US CA GB AU IR KP SY AF BY CF CD CU ET HT IQ LB LY ML MZ MM NI NG PH RU SO SS SD VE YE ZW UA".split(
    " ",
  ),
);
// Off Vercel, GEOIP_COUNTRY_DB names a country .mmdb file (DB-IP Lite or
// GeoLite2). Use it only behind a proxy that overwrites X-Real-IP with the
// client address; otherwise visitors could pick their own country.
export const geoip = () =>
  !process.env.VERCEL && !!process.env.GEOIP_COUNTRY_DB;
let geo: { opened: number; reader: Promise<Reader<CountryResponse>> } | null =
  null;
async function lookupCountry(ip: string | null) {
  const file = process.env.GEOIP_COUNTRY_DB;
  if (!file || !ip || !validate(ip)) return null;
  // Reopen a few times a day so the monthly database refresh is picked up.
  if (!geo || Date.now() - geo.opened > 6 * 3600_000)
    geo = { opened: Date.now(), reader: open<CountryResponse>(file) };
  try {
    return (await geo.reader).get(ip)?.country?.iso_code ?? null;
  } catch {
    geo = null;
    return null;
  }
}
export async function allowedRegion(request: Request) {
  const country = process.env.VERCEL
    ? request.headers.get("x-vercel-ip-country")
    : process.env.NODE_ENV === "development" && process.env.LOCAL_TEST_COUNTRY
      ? process.env.LOCAL_TEST_COUNTRY
      : geoip() && (await lookupCountry(request.headers.get("x-real-ip")));
  return (
    !!country &&
    /^[a-z]{2}$/i.test(country) &&
    !excluded.has(country.toUpperCase())
  );
}
export async function claimHandle(member: Member, body: unknown) {
  const { handle } = z.object({ handle: handleSchema }).parse(body);
  const updated = await one(
    sql`update members set handle=${handle} where id=${member.id} and handle is null returning handle`,
  );
  if (!updated) throw new Problem("Handle already set.", 409);
  return updated;
}
export async function available(name: string) {
  const result = handleSchema.safeParse(name);
  return {
    available:
      result.success &&
      !(await one(sql`select id from members where handle=${result.data}`)),
  };
}
export async function currencies() {
  const list = await gecko(
    "simple/supported_vs_currencies",
    z.array(z.string()),
    86400,
  );
  return list.filter((v) =>
    Intl.supportedValuesOf("currency").includes(v.toUpperCase()),
  );
}
export async function preferences(m: Member, body: unknown, region: boolean) {
  const { currency, eligible } = z
    .object({ currency: z.string().length(3), eligible: z.boolean() })
    .parse(body);
  if (!(await currencies()).includes(currency))
    throw new Problem("Unsupported currency.");

  await one(
    sql`update members set currency=${currency},eligible=${region && eligible} where id=${m.id} returning id`,
  );
  return { ok: true };
}

export async function setMarketMode(member: Member, body: unknown) {
  const { mode } = z
    .object({ mode: z.enum(modes) })
    .strict()
    .parse(body);
  const updated = await one<{
    mode: Mode;
  }>(sql`update members set market_mode=${mode}
    where id=${member.id} and handle is not null returning market_mode as mode`);
  if (!updated) throw new Problem("Choose your handle first.", 403);
  return updated;
}
