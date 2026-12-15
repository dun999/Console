import { randomUUID } from "node:crypto";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { expect, it, vi } from "vitest";
import { sol, usdc } from "@arunika/shared";
import { prepare, refresh, submit } from "../lib/server/operations";
import * as chain from "../lib/server/chain";
import * as router from "../lib/server/router";
import { one, rows, sql } from "../lib/server/db";

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  "rebuilds a Jupiter swap at signing and recovers from every failed send",
  async () => {
    if (!url || !new URL(url).pathname.endsWith("_test"))
      throw new Error("Use a dedicated _test database.");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("SOLANA_RPC_URL", "http://127.0.0.1:8899");
    const wallet = Keypair.generate();
    const owner = randomUUID();
    const m = {
      id: owner,
      address: wallet.publicKey.toBase58(),
      handle: "swapper",
      eligible: false,
      currency: "idr",
    };
    // Stands in for a Jupiter order: unsigned until the wallet signs it.
    const jupiterOrder = () => {
      const tx = new Transaction({
        feePayer: wallet.publicKey,
        recentBlockhash: Keypair.generate().publicKey.toBase58(),
      }).add(
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: Keypair.generate().publicKey,
          lamports: 1,
        }),
      );
      const unsigned = tx
        .serialize({ requireAllSignatures: false })
        .toString("base64");
      return {
        unsigned,
        signed: () => {
          tx.sign(wallet);
          return tx.serialize().toString("base64");
        },
      };
    };
    const route = (o: { unsigned: string }, minimum = 990n) => ({
      outAmount: 1000n,
      minimum,
      slippageBps: 0,
      feeBps: 2,
      venues: [],
      transaction: o.unsigned,
      swapId: "req-" + randomUUID(),
    });
    const ok = { context: { slot: 1 }, value: true };
    vi.spyOn(chain, "inspect").mockResolvedValue({ fee: 5000, debit: 5000 });
    const valid = vi
      .spyOn(chain.rpc(), "isBlockhashValid")
      .mockResolvedValue(ok);
    const statuses = vi
      .spyOn(chain.rpc(), "getSignatureStatuses")
      .mockResolvedValue({ context: { slot: 1 }, value: [null] });
    const quote = vi.spyOn(router, "order");
    const jupiter = vi.spyOn(globalThis, "fetch");
    const status = async (id: string) =>
      (await one<{ status: string }>(
        sql`select status from operations where id=${id}`,
      ))!.status;
    await rows(
      sql`insert into members(id,address) values (${owner},${m.address})`,
    );
    try {
      const first = jupiterOrder();
      const op = await prepare(m, first.unsigned, {
        kind: "swap",
        title: "Review sale",
        summary: "1000 SOL units → ≈ 1000 USDC units",
        swapId: "req-0",
        leg: {
          inputMint: sol,
          outputMint: usdc,
          amount: "1000",
          slippageBps: 100,
          floor: "990",
        },
      });
      const again = { id: op.id, transaction: first.unsigned };

      // A signature that arrives too late is refused before anything is sent.
      await rows(
        sql`update operations set created=now()-interval '10 minutes' where id=${op.id}`,
      );
      await expect(
        submit(m, { id: op.id, signed: first.signed() }),
      ).rejects.toThrow(/expired.*nothing left your wallet/);
      expect(jupiter).not.toHaveBeenCalled();
      expect(await status(op.id)).toBe("prepared");

      // Signing again rebuilds the order, but never below the reviewed minimum.
      quote.mockResolvedValueOnce(route(jupiterOrder(), 989n));
      await expect(refresh(m, again)).rejects.toThrow(/below your minimum/);
      const second = jupiterOrder();
      quote.mockResolvedValueOnce(route(second));
      expect((await refresh(m, again)).transaction).toBe(second.unsigned);
      expect(quote).toHaveBeenLastCalledWith(
        expect.objectContaining({
          amount: 1000n,
          taker: m.address,
          slippageBps: 50,
        }),
      );
      await expect(
        submit(m, { id: op.id, signed: first.signed() }),
      ).rejects.toThrow(/changed/);

      // Jupiter says the swap failed: the review can be signed again at once.
      jupiter.mockResolvedValueOnce(
        Response.json({ status: "Failed", error: "Quote expired" }),
      );
      await expect(
        submit(m, { id: op.id, signed: second.signed() }),
      ).rejects.toThrow(/did not go through/);
      expect(await status(op.id)).toBe("prepared");

      // An unknown outcome is held until the chain decides it.
      const third = jupiterOrder();
      quote.mockResolvedValueOnce(route(third));
      await refresh(m, again);
      jupiter.mockRejectedValueOnce(new TypeError("fetch failed"));
      await expect(
        submit(m, { id: op.id, signed: third.signed() }),
      ).rejects.toThrow(/status unknown/);
      expect(await status(op.id)).toBe("submitted");
      await expect(refresh(m, again)).rejects.toThrow(/Still sending/);
      statuses.mockResolvedValueOnce({
        context: { slot: 1 },
        value: [
          {
            slot: 1,
            confirmations: null,
            err: null,
            confirmationStatus: "confirmed",
          },
        ],
      });
      await expect(refresh(m, again)).rejects.toThrow(/already went through/);
      expect(await status(op.id)).toBe("submitted");
      // Its blockhash expired without the signature landing, so it never will.
      valid.mockResolvedValueOnce({ ...ok, value: false });
      const fourth = jupiterOrder();
      quote.mockResolvedValueOnce(route(fourth));
      expect((await refresh(m, again)).transaction).toBe(fourth.unsigned);
      expect(await status(op.id)).toBe("prepared");

      jupiter.mockResolvedValueOnce(
        Response.json({
          status: "Success",
          signature: "sig-ok",
          totalInputAmount: "1000",
          totalOutputAmount: "1001",
        }),
      );
      expect(
        await submit(m, { id: op.id, signed: fourth.signed() }),
      ).toMatchObject({ signature: "sig-ok", totalOutputAmount: "1001" });
      expect(await status(op.id)).toBe("confirmed");
      await expect(refresh(m, again)).rejects.toThrow(/Already confirmed/);
    } finally {
      await rows(sql`delete from activity where owner=${owner}`);
      await rows(sql`delete from operations where owner=${owner}`);
      await rows(sql`delete from members where id=${owner}`);
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  },
);
