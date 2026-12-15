import { resolve, getPrimaryDomain } from "@bonfida/spl-name-service";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { handleSchema } from "@arunika/shared";
import { one, rows, sql } from "./db";
import { Problem } from "./errors";
import { rpc } from "./chain";
import type { Member } from "./auth";
function isWallet(address: string) {
  try {
    return PublicKey.isOnCurve(new PublicKey(address));
  } catch {
    return false;
  }
}
export async function recipient(m: Member, query: string) {
  const name = z.string().trim().min(1).max(100).parse(query);
  const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  let address: string | undefined;
  if (addressPattern.test(name)) address = name;
  else if (/\.sns$/i.test(name)) {
    address = await resolve(rpc(), name.replace(/^@/, "").toLowerCase())
      .then((p) => p.toBase58())
      .catch(() => undefined);
  } else if (/\.sol$/i.test(name)) {
    // SNS moved to .sns. Past its cutoff slot the SDK rejects .sol, which may
    // later resolve elsewhere, so never map it to .sns without the user.
    throw new Problem(
      "Solana names now end in .sns. Try " +
        name.replace(/^@/, "").replace(/\.sol$/i, ".sns") +
        " and check the address before sending.",
    );
  } else {
    if (!name.startsWith("@")) {
      const hits = await rows<{ address: string }>(
        sql`select address from contacts where owner=${m.id} and lower(label)=lower(${name})`,
      );
      if (hits.length > 1) throw new Problem("Choose a contact by address.");
      address = hits[0]?.address;
    }
    address ??= (
      await one<{ address: string }>(
        sql`select address from members where handle=${name.replace(/^@/, "").toLowerCase()}`,
      )
    )?.address;
  }
  if (!address || !addressPattern.test(address) || !isWallet(address))
    throw new Problem("No matching wallet found.");
  if (address === m.address) throw new Problem("Choose a different wallet.");
  const used = await one(
    sql`select 1 from activity where owner=${m.id} and counterparty=${address} and kind in ('send','gift')`,
  );
  return { address, source: name, isFirstTime: !used };
}
// Gifts go only to conSOLe members by @handle, so the recipient has a gift to reveal.
export async function giftRecipient(m: Member, query: string) {
  const name = z.string().trim().max(100).parse(query);
  const handle = name.startsWith("@") ? name.slice(1).toLowerCase() : "";
  if (!handleSchema.safeParse(handle).success)
    throw new Problem("Gifts go to a conSOLe @handle.");
  return recipient(m, "@" + handle);
}
export async function contacts(m: Member, method: string, body: unknown) {
  if (method === "GET")
    return rows(
      sql`select c.label,c.address,c.source,c.sns,m.handle from contacts c left join members m on m.address=c.address where c.owner=${m.id} order by lower(c.label)`,
    );
  if (method === "DELETE") {
    const { address } = z.object({ address: z.string() }).parse(body);
    await rows(
      sql`delete from contacts where owner=${m.id} and address=${address}`,
    );
  } else {
    const { label, query } = z
      .object({ label: z.string().trim().min(1).max(40), query: z.string() })
      .parse(body);
    const { address } = await recipient(m, query);
    const sns = await getPrimaryDomain(rpc(), new PublicKey(address))
      .then((r) => (r.stale ? null : r.reverse))
      .catch(() => null);
    await rows(
      sql`insert into contacts values(${m.id},${address},${label},${query},${sns}) on conflict(owner,address) do update set label=excluded.label,sns=excluded.sns`,
    );
  }
  return { ok: true };
}
