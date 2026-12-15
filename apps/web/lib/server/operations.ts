import { createHash, verify, createPublicKey } from "node:crypto";
import { VersionedTransaction } from "@solana/web3.js";
import { z } from "zod";
import bs58 from "bs58";
import { displayUnits, type Completed, type Review } from "@arunika/shared";
import { jupiter } from "./jupiter";
import { order, send, settle, type Fill } from "./router";
import { rpc, inspect } from "./chain";
import { one, db, sql } from "./db";
import type { Member } from "./auth";
import type { Cashflow } from "./diary";
import { reservePlan } from "./spending";
import { NotSent, Problem } from "./errors";
type Details = Omit<Review, "id" | "fee" | "transaction"> & {
  kind: string;
  cashflow?: Cashflow;
  payoutAddress?: string;
  swapId?: string;
  // A Jupiter order is rebuilt when the wallet opens, so keep what it was built from.
  // floor is the smallest output, in base units, the review promised.
  leg?: {
    inputMint: string;
    outputMint: string;
    amount: string;
    slippageBps: number;
    floor: string;
  };
  blockhash?: string;
  fill?: Fill;
  outputMint?: string;
  stock?: boolean;
  plan?: string;
  pool?: string;
  create?: {
    title: string;
    recipient: string;
    invited: string[];
    goal: string;
    deadline: number;
  };
};
export function digest(tx: VersionedTransaction) {
  return createHash("sha256").update(tx.message.serialize()).digest("hex");
}
export async function prepare(
  m: Member,
  transaction: string,
  d: Details,
): Promise<Review> {
  const { debit, fee } = await inspect(m.address, transaction);
  const amount = displayUnits(BigInt(debit), 9).toFixed();
  const hash = digest(
    VersionedTransaction.deserialize(Buffer.from(transaction, "base64")),
  );
  const item = await one<{ id: string }>(
    sql`insert into operations(owner,kind,details,digest) values(${m.id},${d.kind},${JSON.stringify(d)}::jsonb,${hash}) returning id`,
  );
  if (!item) throw new Problem("Unable to prepare transaction.");
  return {
    transaction,
    id: item.id,
    title: d.title,
    summary: d.summary,
    recipient: d.recipient,
    note: d.note,
    at: d.at,
    warning: d.warning,
    live: d.live,
    fee:
      displayUnits(BigInt(fee), 9).toFixed() +
      " SOL network fee" +
      (debit > fee
        ? " · " + amount + " SOL total debit including rent or transfers"
        : ""),
  };
}
const expired =
  "Not sent. The quote expired before your signature arrived, so nothing left your wallet. Confirm again for a fresh quote.";
const failedOnChain =
  "It failed on Solana, so only the network fee was charged. Confirm again to retry.";
type Stored = Operation & { id: string; signature: string | null };
// A submitted transaction has landed, can still land, or never will.
async function landed(op: Stored) {
  if (!op.signature) return "never";
  const [status] = (
    await rpc().getSignatureStatuses([op.signature], {
      searchTransactionHistory: true,
    })
  ).value;
  if (status) return status.err ? "failed" : "landed";
  const hash = op.details.blockhash;
  if (
    hash &&
    (await rpc().isBlockhashValid(hash, { commitment: "processed" })).value
  )
    return "pending";
  return "never";
}
// Undo the claim so the review can be signed again. The plan's spend is released too.
async function release(op: Stored) {
  await db().transaction(async (t) => {
    const [row] = await t.execute(
      sql`update operations set status='prepared',signature=null where id=${op.id} and status='submitted' returning id`,
    );
    if (row && op.details.plan)
      await t.execute(
        sql`update plans set status='review' where id=${op.details.plan} and status='preparing'`,
      );
  });
}
async function reopen(op: Stored) {
  const state = await landed(op);
  if (state === "landed")
    throw new Problem(
      "This transaction already went through. Check your balance.",
      409,
    );
  if (state === "pending")
    throw new Problem("Still sending. Check again in a minute.", 409);
  await release(op);
}
// A blockhash lasts about a minute, and the wallet prompt only returns after its
// success screen is closed. Rebuild a reviewed transaction just before signing so
// time spent on the review screen does not expire it: a fresh blockhash, or for a
// Jupiter swap a fresh order that still meets the reviewed minimum.
export async function refresh(m: Member, body: unknown) {
  const { id, transaction } = z
    .object({ id: z.uuid(), transaction: z.string().max(10000) })
    .parse(body);
  const op = await one<Stored>(
    sql`select * from operations where id=${id} and owner=${m.id}`,
  );
  if (!op) throw new Problem("Transaction not found.", 404);
  if (op.status === "confirmed")
    throw new Problem("Already confirmed. Check your activity.", 409);
  if (op.status === "submitted") await reopen(op);
  const d = op.details;
  let fresh: string;
  if (d.swapId) {
    if (!d.leg)
      throw new Problem("This quote expired. Go back and review again.", 409);
    if (d.stock && !m.eligible) throw new Problem("Asset unavailable.", 403);
    // Half the slippage keeps the new order's own minimum above the reviewed floor.
    const route = await order({
      inputMint: d.leg.inputMint,
      outputMint: d.leg.outputMint,
      amount: BigInt(d.leg.amount),
      taker: m.address,
      slippageBps: Math.floor(d.leg.slippageBps / 2),
    });
    if (!route.transaction || !route.swapId)
      throw new Problem("No executable route. Check funds and try again.", 409);
    if (route.minimum < BigInt(d.leg.floor))
      throw new Problem(
        "The price moved below your minimum. Go back for a new quote.",
        409,
      );
    fresh = route.transaction;
    d.swapId = route.swapId;
  } else {
    const tx = VersionedTransaction.deserialize(
      Buffer.from(transaction, "base64"),
    );
    if (digest(tx) !== op.digest)
      throw new Problem("The transaction changed. Review it again.", 409);
    tx.message.recentBlockhash = (await rpc().getLatestBlockhash()).blockhash;
    fresh = Buffer.from(tx.serialize()).toString("base64");
  }
  await inspect(m.address, fresh);
  const [updated] = await db().execute(
    sql`update operations set details=${JSON.stringify(d)}::jsonb,digest=${digest(VersionedTransaction.deserialize(Buffer.from(fresh, "base64")))},created=now() where id=${id} and owner=${m.id} and status='prepared' returning id`,
  );
  if (!updated) throw new Problem("Already sent. Check your activity.", 409);
  return { transaction: fresh };
}
const execution = z.union([
  z.object({
    signature: z.string(),
    status: z.literal("Success"),
    totalInputAmount: z.string(),
    totalOutputAmount: z.string(),
  }),
  z.object({ status: z.literal("Failed"), error: z.string().nullish() }),
]);
type Receipt = Completed & {
  totalInputAmount?: string;
  totalOutputAmount?: string;
};
async function broadcast(d: Details, signed: string): Promise<Receipt> {
  if (d.swapId) {
    const result = await jupiter("swap/v2/execute", execution, {
      signedTransaction: signed,
      requestId: d.swapId,
    }).catch((e) => {
      // Jupiter refused the request itself, so it never sent the transaction.
      if (e instanceof Problem && (e.status === 409 || e.status === 429))
        throw new NotSent();
      throw e;
    });
    if (result.status === "Failed") throw new NotSent();
    return result;
  }
  if (d.fill) return settle(signed, d.fill);
  const signature = await send(Buffer.from(signed, "base64"));
  const result = await rpc().confirmTransaction(signature, "confirmed");
  if (result.value.err) throw new NotSent(failedOnChain);
  return { signature, pool: d.pool };
}
type Operation = {
  details: Details;
  digest: string;
  status: string;
  result: Receipt | null;
};
export function hasSignature(tx: VersionedTransaction, address: string) {
  const index = tx.message.staticAccountKeys
    .slice(0, tx.message.header.numRequiredSignatures)
    .findIndex((k) => k.toBase58() === address);
  if (index < 0 || !tx.signatures[index]) return false;
  const key = createPublicKey({
    key: Buffer.concat([
      Buffer.from("302a300506032b6570032100", "hex"),
      tx.message.staticAccountKeys[index].toBuffer(),
    ]),
    format: "der",
    type: "spki",
  });
  return verify(null, tx.message.serialize(), key, tx.signatures[index]);
}
export async function submit(m: Member, body: unknown) {
  const { id, signed } = z
    .object({ id: z.uuid(), signed: z.string().max(10000) })
    .parse(body);
  const op = await one<Stored>(
    sql`select * from operations where id=${id} and owner=${m.id}`,
  );
  if (!op) throw new Problem("Transaction not found.", 404);
  if (op.status === "confirmed") return op.result;
  if (op.status !== "prepared")
    throw new Problem("Already sent. Check your activity.", 409);
  const d = op.details;
  if (d.stock && !m.eligible) throw new Problem("Asset unavailable.", 403);
  const tx = VersionedTransaction.deserialize(Buffer.from(signed, "base64"));
  if (digest(tx) !== op.digest)
    throw new Problem("The signed transaction changed.", 409);
  if (!hasSignature(tx, m.address))
    throw new Problem("Missing wallet signature.", 400);
  const signature = bs58.encode(tx.signatures[0]);
  // Solana decides when a signature is too late: once its blockhash expires it
  // can never land. Two and a half minutes caps how stale a reviewed price can be.
  const blockhash = tx.message.recentBlockhash;
  if (
    !(await rpc().isBlockhashValid(blockhash, { commitment: "processed" }))
      .value
  )
    throw new Problem(expired, 409);
  // Claim the operation and reserve the spend together, only after wallet approval.
  await db().transaction(async (tx) => {
    const [claimed] = await tx.execute(
      sql`update operations set status='submitted',signature=${signature},details=details||${JSON.stringify({ blockhash })}::jsonb where id=${id} and status='prepared' and created>now()-interval '150 seconds' returning id`,
    );
    if (!claimed) throw new Problem(expired, 409);
    if (d.plan) await reservePlan(tx, m.id, d.plan);
  });
  let result: Receipt;
  try {
    result = await broadcast(d, signed);
  } catch (e) {
    const claimed = { ...op, signature, details: { ...d, blockhash } };
    // A definite refusal can be retried at once. Anything else waits until
    // the chain shows the signature landed or can no longer land.
    const state = await landed(claimed);
    if (state === "landed")
      throw new Problem(
        "This transaction already went through. Check your balance.",
        409,
      );
    if (state !== "pending" || e instanceof NotSent) {
      await release(claimed);
      throw new Problem(
        state === "failed"
          ? failedOnChain
          : e instanceof NotSent
            ? e.message
            : expired,
        409,
      );
    }
    throw new Problem(
      "Sending status unknown. Check again in a minute before retrying.",
      502,
    );
  }
  await db().transaction(async (t) => {
    const sig = result.signature;
    await t.execute(
      sql`update operations set status='confirmed',signature=${sig},result=${JSON.stringify(result)}::jsonb where id=${id}`,
    );
    // Anyone can release a funded pool. Only its recipient has income.
    const ownFlow =
      d.payoutAddress && d.payoutAddress !== m.address ? undefined : d.cashflow;
    await t.execute(
      sql`insert into activity(owner,signature,kind,description,counterparty,cashflow) values(${m.id},${sig},${d.kind},${d.summary},${d.recipient?.address ?? null},${JSON.stringify(ownFlow) ?? null}::jsonb) on conflict do nothing`,
    );
    if (d.payoutAddress && d.payoutAddress !== m.address) {
      await t.execute(
        sql`insert into activity(owner,signature,kind,description,cashflow) select id,${sig},'payout',${d.summary},${JSON.stringify(d.cashflow) ?? null}::jsonb from members where address=${d.payoutAddress} on conflict do nothing`,
      );
    }
    if (d.recipient && ["gift", "send"].includes(d.kind)) {
      const received = d.cashflow && {
        ...d.cashflow,
        category: d.kind === "gift" ? "giftReceived" : "receive",
      };
      // The recipient reveals a gift from Notifications before seeing what it is.
      const wrapped =
        d.kind === "gift"
          ? JSON.stringify({
              from: m.handle,
              summary: d.summary,
              note: d.note || null,
            })
          : null;
      const description =
        (d.kind === "gift" ? "Gift from @" : "Received from @") +
        m.handle +
        " · " +
        d.summary +
        (d.note ? " · " + d.note : "");
      await t.execute(
        sql`insert into activity(owner,signature,kind,description,counterparty,cashflow,gift) select id,${sig},'receive',${description},${m.address},${JSON.stringify(received) ?? null}::jsonb,${wrapped}::jsonb from members where address=${d.recipient.address} on conflict do nothing`,
      );
    }
    if (d.create) {
      const p = d.create;
      await t.execute(
        sql`insert into pools values(${d.pool},${m.id},${p.title},${p.recipient},ARRAY(select jsonb_array_elements_text(${JSON.stringify(p.invited)}::jsonb)),${p.goal},${p.deadline})`,
      );
    }
    if (d.kind === "contribute")
      await t.execute(
        sql`insert into contributors values(${d.pool},${m.address}) on conflict do nothing`,
      );
    if (d.plan)
      await t.execute(sql`update plans set status='done' where id=${d.plan}`);
  });
  return result;
}
