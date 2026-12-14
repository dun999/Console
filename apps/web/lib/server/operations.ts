import { createHash, verify, createPublicKey } from "node:crypto";
import { VersionedTransaction } from "@solana/web3.js";
import { z } from "zod";
import bs58 from "bs58";
import { displayUnits, type Completed, type Review } from "@arunika/shared";
import { jupiter, session } from "./jupiter";
import { rpc, inspect } from "./chain";
import { one, db, sql } from "./db";
import type { Member } from "./auth";
import { reservePlan } from "./spending";
import { Problem } from "./errors";
type Details = Omit<Review, "id" | "fee" | "transaction"> & {
  kind: string;
  swapId?: string;
  outputMint?: string;
  secondStep?: boolean;
  stock?: boolean;
  order?: Record<string, unknown>;
  cancel?: string;
  requestId?: string;
  plan?: string;
  follow?: boolean;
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
    fee:
      displayUnits(BigInt(fee), 9).toFixed() +
      " SOL network fee" +
      (debit > fee
        ? " · " + amount + " SOL total debit including rent or transfers"
        : ""),
  };
}
// A blockhash lasts about a minute, and the wallet prompt only returns after its
// success screen is closed. Give a reviewed transaction a fresh blockhash just
// before signing so the time spent on the review screen does not expire it.
export async function refresh(m: Member, body: unknown) {
  const { id, transaction } = z
    .object({ id: z.uuid(), transaction: z.string().max(10000) })
    .parse(body);
  const op = await one<Operation>(
    sql`select * from operations where id=${id} and owner=${m.id} and status='prepared'`,
  );
  if (!op)
    throw new Problem(
      "Expired or already submitted. Check activity before retrying.",
      409,
    );
  const d = op.details;
  // Jupiter builds and tracks its own transactions, so they cannot be rebuilt here.
  if (d.swapId || d.order || d.cancel) return { transaction };
  const tx = VersionedTransaction.deserialize(
    Buffer.from(transaction, "base64"),
  );
  if (digest(tx) !== op.digest)
    throw new Problem("The transaction changed. Review it again.", 409);
  tx.message.recentBlockhash = (await rpc().getLatestBlockhash()).blockhash;
  const fresh = Buffer.from(tx.serialize()).toString("base64");
  await inspect(m.address, fresh);
  const [updated] = await db().execute(
    sql`update operations set digest=${digest(tx)},created=now() where id=${id} and owner=${m.id} and status='prepared' returning id`,
  );
  if (!updated)
    throw new Problem(
      "Expired or already submitted. Check activity before retrying.",
      409,
    );
  return { transaction: fresh };
}
const execution = z.object({
  signature: z.string(),
  status: z.literal("Success"),
  totalInputAmount: z.string(),
  totalOutputAmount: z.string(),
});
const confirmed = z.object({
  id: z.string(),
  txSignature: z.string(),
  depositConfirmed: z.boolean().optional(),
});
type Receipt = Completed & {
  totalInputAmount?: string;
  totalOutputAmount?: string;
};
async function broadcast(
  m: Member,
  d: Details,
  signed: string,
): Promise<Receipt> {
  if (d.swapId) {
    return jupiter("swap/v2/execute", execution, {
      signedTransaction: signed,
      requestId: d.swapId,
    });
  }
  if (d.order || d.cancel) {
    const token = await session(m.id);
    const path = d.cancel
      ? "confirm-cancel/" + encodeURIComponent(d.cancel)
      : "";
    const body = d.cancel
      ? { signedTransaction: signed, cancelRequestId: d.requestId }
      : { ...d.order, depositSignedTx: signed };
    const order = await jupiter(
      "trigger/v2/orders/price" + (path ? "/" + path : ""),
      confirmed,
      body,
      token,
    );
    if (order.depositConfirmed === false)
      throw new Problem("Deposit pending. Check Orders before retrying.", 409);
    return { signature: order.txSignature, orderId: order.id };
  }
  const signature = await rpc().sendRawTransaction(
    Buffer.from(signed, "base64"),
    { maxRetries: 2 },
  );
  const result = await rpc().confirmTransaction(signature, "confirmed");
  if (result.value.err)
    throw new Problem("The transaction failed on Solana.", 409);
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
  const op = await one<Operation>(
    sql`select * from operations where id=${id} and owner=${m.id}`,
  );
  if (!op) throw new Problem("Transaction not found.", 404);
  if (op.status === "confirmed") return op.result;
  const d = op.details;
  if (d.stock && !m.eligible) throw new Problem("Asset unavailable.", 403);
  const tx = VersionedTransaction.deserialize(Buffer.from(signed, "base64"));
  if (digest(tx) !== op.digest)
    throw new Problem("The signed transaction changed.", 409);
  if (!hasSignature(tx, m.address))
    throw new Problem("Missing wallet signature.", 400);
  const signature = bs58.encode(tx.signatures[0]);
  // Claim the operation and reserve the spend together, only after wallet approval.
  await db().transaction(async (tx) => {
    const [claimed] = await tx.execute(
      sql`update operations set status='submitted',signature=${signature} where id=${id} and status='prepared' and created>now()-interval '75 seconds' returning id`,
    );
    if (!claimed)
      throw new Problem(
        "Expired or already submitted. Check activity before retrying.",
        409,
      );
    if (d.plan) await reservePlan(tx, m.id, d.plan, d.secondStep);
  });
  const result = await broadcast(m, d, signed);
  result.more = d.follow;
  await db().transaction(async (t) => {
    const sig = result.signature;
    await t.execute(
      sql`update operations set status='confirmed',signature=${sig},result=${JSON.stringify(result)}::jsonb where id=${id}`,
    );
    await t.execute(
      sql`insert into activity(owner,signature,kind,description,counterparty) values(${m.id},${sig},${d.kind},${d.summary},${d.recipient?.address ?? null}) on conflict do nothing`,
    );
    if (d.recipient && ["gift", "send"].includes(d.kind)) {
      const description =
        (d.kind === "gift" ? "Gift from @" : "Received from @") +
        m.handle +
        " · " +
        d.summary +
        (d.note ? " · " + d.note : "");
      await t.execute(
        sql`insert into activity(owner,signature,kind,description,counterparty) select id,${sig},'receive',${description},${m.address} from members where address=${d.recipient.address} on conflict do nothing`,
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
      await t.execute(
        sql`update plans set status=${d.follow ? "filled" : "done"} where id=${d.plan}`,
      );
    if (d.cancel)
      await t.execute(
        sql`update orders set state='cancelled' where id=${d.cancel} and owner=${m.id}`,
      );
    else if (result.orderId)
      await t.execute(
        sql`insert into orders values(${result.orderId},${m.id},${d.summary},'open',now()) on conflict do nothing`,
      );
  });
  return result;
}
