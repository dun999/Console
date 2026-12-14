import { Program, BN } from "@anchor-lang/core";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { randomBytes } from "node:crypto";
import {
  poolSchema,
  amountSchema,
  usdc,
  units,
  displayUnits,
  rupiahSchema,
  short,
  type Pool,
  money,
} from "@arunika/shared";
import idl from "../../../../packages/shared/idl/arunika.json";
import type { Arunika } from "../../../../packages/shared/idl/arunika";
import { key, rpc, unsigned } from "./chain";
import type { Member } from "./auth";
import { one, rows, sql } from "./db";
import { Problem, requireEnv } from "./errors";
import { recipient } from "./contacts";
import { currentPrice } from "./price";
import Decimal from "decimal.js";
import { valuation } from "./diary";
import { prepare } from "./operations";
import { z } from "zod";
import { wib } from "../wallet-quote";
const mint = key(usdc);
function program() {
  if (requireEnv("NEXT_PUBLIC_ARUNIKA_PROGRAM_ID") !== idl.address)
    throw new Problem("Escrow program and IDL do not match.", 503);
  return new Program<Arunika>(idl as unknown as Arunika, { connection: rpc() });
}
const pda = (label: string, ...seeds: Buffer[]) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from(label), ...seeds],
    key(idl.address),
  )[0];
type Listing = {
  address: string;
  title: string;
  goal: string;
  deadline: number;
};
export async function pools(m: Member) {
  return rows<Listing>(
    sql`select address,title,goal,deadline from pools where creator=${m.id} or ${m.address}=any(invited) or address in(select pool from contributors where address=${m.address}) order by deadline desc`,
  );
}
export async function detail(address: string): Promise<Pool> {
  const pool = key(address);
  const client = program();
  const [listing, p, contributors, price] = await Promise.all([
    // Only what the invite link shows. Invitee wallets stay private to the creator.
    one<Pick<Listing, "address" | "title">>(
      sql`select address,title from pools where address=${address}`,
    ),
    client.account.pool.fetch(pool),
    rows<{ address: string; handle: string }>(
      sql`select c.address,m.handle from contributors c left join members m on c.address=m.address where pool=${address}`,
    ),
    currentPrice("usd-coin"),
  ]);
  if (!listing) throw new Problem("Pool unavailable.", 404);
  const receipts = await client.account.contribution.fetchMultiple(
    contributors.map((c) =>
      pda("contribution", pool.toBuffer(), key(c.address).toBuffer()),
    ),
  );
  return {
    ...listing,
    price,
    creator: p.creator.toBase58(),
    recipient: p.recipient.toBase58(),
    goal: displayUnits(p.goal.toString(), 6).toFixed(),
    deadline: p.deadline.toNumber(),
    raised: displayUnits(p.raised.toString(), 6).toFixed(),
    state: Object.keys(p.state)[0],
    members: contributors.map((c, i) => ({
      address: c.address,
      name: c.handle ? "@" + c.handle : short(c.address),
      amount: displayUnits(receipts[i]?.amount.toString() ?? "0", 6).toFixed(),
      refunded: !!receipts[i]?.refunded,
    })),
  };
}
export async function create(
  m: Member,
  body: unknown,
  planned?: { plan: string; raw: string; recipient: string; invited: string[] },
) {
  const client = program(),
    creator = key(m.address);
  const {
    title,
    goal,
    deadline,
    recipient: to,
    invites,
  } = (planned ? poolSchema.extend({ goal: amountSchema }) : poolSchema).parse(
    body,
  );
  if (
    deadline * 1000 <= Date.now() ||
    deadline * 1000 > Date.now() + 180 * 86400000
  )
    throw new Problem("Choose a future deadline within 180 days.");
  const dest = to ? await recipient(m, to) : undefined;
  const recipientAddress = dest?.address ?? m.address;
  const invited = await Promise.all(
    invites.map(
      async (q) => (await recipient(m, "@" + q.replace(/^@/, ""))).address,
    ),
  );
  const price = await currentPrice("usd-coin");
  if (
    planned &&
    (planned.recipient !== recipientAddress ||
      JSON.stringify(invited) !== JSON.stringify(planned.invited))
  )
    throw new Problem("A wallet changed. Review the pool again.");
  const raw = planned ? BigInt(planned.raw) : units(goal, price.value, 6);
  const seed = randomBytes(8);
  const pool = pda("pool", creator.toBuffer(), seed),
    vault = pda("vault", pool.toBuffer());
  const ix = await client.methods
    .createPool(
      new BN(seed, "le"),
      new BN(raw.toString()),
      new BN(deadline),
      key(recipientAddress),
    )
    .accountsStrict({
      creator,
      mint,
      pool,
      vault,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
  const fixed = displayUnits(raw, 6).toFixed();
  return prepare(m, await unsigned(m.address, [ix]), {
    title: "Create " + title,
    kind: "create",
    plan: planned?.plan,
    recipient: dest,
    pool: pool.toBase58(),
    summary: "Goal " + fixed + " USDC ≈ " + money(Number(fixed) * price.value),
    at: price.lastUpdatedAt,
    note:
      (invites.length
        ? "Invite " +
          invites.map((n) => "@" + n.replace(/^@/, "")).join(", ") +
          " · "
        : "") +
      "Recipient " +
      recipientAddress +
      " · " +
      wib(deadline * 1000),
    create: {
      title,
      goal: fixed,
      recipient: recipientAddress,
      invited,
      deadline,
    },
  });
}
export async function poolAction(
  m: Member,
  addr: string,
  action: string,
  body: unknown,
  planned?: { plan: string; raw?: string },
) {
  const client = program(),
    user = key(m.address),
    pool = key(addr);
  const p = await detail(addr);
  const base = {
    pool,
    mint,
    tokenProgram: TOKEN_PROGRAM_ID,
    vault: pda("vault", pool.toBuffer()),
  };
  const contribution = pda("contribution", pool.toBuffer(), user.toBuffer());
  const instructions = [];
  let amount = "";
  if (action === "contribute") {
    const raw = planned?.raw
      ? BigInt(planned.raw)
      : units(
          z.object({ amount: rupiahSchema }).parse(body).amount,
          p.price.value,
          6,
        );
    amount = displayUnits(raw, 6).toFixed();
    instructions.push(
      await client.methods
        .contribute(new BN(raw.toString()))
        .accountsStrict({
          ...base,
          contribution,
          contributor: user,
          source: getAssociatedTokenAddressSync(mint, user),
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );
  } else if (action === "cancel")
    instructions.push(
      await client.methods
        .cancel()
        .accountsStrict({ pool, creator: user })
        .instruction(),
    );
  else if (action === "release" || action === "refund") {
    const owner = action === "release" ? key(p.recipient) : user;
    const destination = getAssociatedTokenAddressSync(mint, owner);
    amount =
      action === "release"
        ? p.raised
        : (p.members.find((c) => c.address === m.address)?.amount ?? "");
    instructions.push(
      createAssociatedTokenAccountIdempotentInstruction(
        user,
        destination,
        owner,
        mint,
      ),
    );
    instructions.push(
      action === "release"
        ? await client.methods
            .release()
            .accountsStrict({ ...base, caller: user, destination })
            .instruction()
        : await client.methods
            .refund()
            .accountsStrict({
              ...base,
              contributor: user,
              destination,
              contribution,
            })
            .instruction(),
    );
  } else throw new Problem("Unknown action.");
  return prepare(m, await unsigned(m.address, instructions), {
    kind: action,
    cashflow: amount
      ? {
          category:
            action === "release"
              ? "payout"
              : action === "refund"
                ? "refund"
                : "contribute",
          ...valuation(new Decimal(amount), p.price, "idr"),
        }
      : undefined,
    payoutAddress: action === "release" ? p.recipient : undefined,
    plan: planned?.plan,
    title: action + " · " + p.title,
    summary: amount
      ? amount + " USDC ≈ " + money(Number(amount) * p.price.value)
      : "Enable contributor refunds",
    at: p.price.lastUpdatedAt,
    pool: addr,
    note:
      action === "release"
        ? "To " + p.recipient
        : action === "refund"
          ? "To " + m.address
          : "Pool " + addr,
  });
}

// Read the member's own escrow receipts in batches. An invite or a pool goal
// does not represent money the member has contributed.
export async function contributions(address: string) {
  const listings = await rows<Pick<Listing, "address" | "title">>(
    sql`select p.address,p.title from pools p join contributors c on c.pool=p.address where c.address=${address} order by p.deadline desc`,
  );
  if (!listings.length) return [];
  const client = program();
  const owner = key(address).toBuffer();
  const keys = listings.map((p) => key(p.address));
  const [states, receipts] = await Promise.all([
    client.account.pool.fetchMultiple(keys),
    client.account.contribution.fetchMultiple(
      keys.map((k) => pda("contribution", k.toBuffer(), owner)),
    ),
  ]);
  return listings.flatMap((item, i) => {
    const pool = states[i],
      receipt = receipts[i];
    if (!pool || !receipt)
      throw new Problem("Unable to load pool receipts.", 503);
    if ("released" in pool.state || receipt.refunded || receipt.amount.isZero())
      return [];
    return [
      {
        ...item,
        amount: displayUnits(receipt.amount.toString(), 6).toFixed(),
        refundable:
          "cancelled" in pool.state ||
          (pool.deadline.toNumber() * 1000 <= Date.now() &&
            pool.raised.lt(pool.goal)),
      },
    ];
  });
}
