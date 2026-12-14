import { randomUUID } from "node:crypto";
import {
  Keypair,
  PublicKey,
  SystemInstruction,
  Transaction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { expect, it, vi } from "vitest";
import { sol, type Price } from "@arunika/shared";
import { step, dismiss } from "../lib/server/agent";
import { planWallet } from "../lib/server/wallet-plan";
import { deadline } from "../lib/wallet-intent";
import * as prices from "../lib/server/price";
import * as chain from "../lib/server/chain";
import { one, rows, sql } from "../lib/server/db";
import { setLimits } from "../lib/server/spending";
import idl from "../../../packages/shared/idl/arunika.json";

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  "binds Ask drafts to the owner, payment amount, invitees and final review",
  async () => {
    if (!url || !new URL(url).pathname.endsWith("_test"))
      throw new Error("Use a dedicated _test database.");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    vi.stubEnv("NEXT_PUBLIC_ARUNIKA_PROGRAM_ID", idl.address);
    vi.stubEnv("SOLANA_RPC_URL", "http://127.0.0.1:8899");
    const wallet = () => Keypair.generate().publicKey.toBase58();
    const member = () => ({
      id: randomUUID(),
      address: wallet(),
      handle: "m" + randomUUID().slice(0, 8),
      eligible: false,
      currency: "idr",
    });
    const m = member(),
      peer = member();
    const dest = "@" + peer.handle;
    const quote = (id: string): Price => ({
      id,
      usd: id === "solana" ? 100 : 1,
      value: id === "solana" ? 1500000 : 15000,
      change: null,
      source: "coingecko",
      lastUpdatedAt: Date.now(),
    });
    vi.spyOn(prices, "publicPrices").mockResolvedValue([
      quote("solana"),
      quote("usd-coin"),
    ]);
    vi.spyOn(prices, "currentPrice").mockImplementation(async (id) =>
      quote(id),
    );
    vi.spyOn(chain, "balance").mockResolvedValue(1_000_000_000n);
    vi.spyOn(chain, "mintDetails").mockResolvedValue({
      mint: new PublicKey(sol),
      decimals: 9,
      program: TOKEN_PROGRAM_ID,
      multiplier: 1,
      fee: null,
    });
    vi.spyOn(chain.rpc(), "getLatestBlockhash").mockResolvedValue({
      blockhash: wallet(),
      lastValidBlockHeight: 100,
    });
    vi.spyOn(chain, "inspect").mockResolvedValue({ fee: 5000, debit: 5000 });
    const broadcast = vi
      .spyOn(chain.rpc(), "sendRawTransaction")
      .mockRejectedValue(new Error("Test cannot broadcast"));
    await rows(
      sql`insert into members(id,handle,address) values (${m.id},${m.handle},${m.address}),(${peer.id},${peer.handle},${peer.address})`,
    );
    try {
      const payment = await planWallet(
        m,
        {
          kind: "send",
          to: dest,
          asset: "solana",
          amount: "2",
          currency: "usd",
        },
        false,
      );
      const id = payment.plan!.id;
      await expect(step(peer, id)).rejects.toThrow("unavailable");
      await expect(dismiss(peer, id)).rejects.toThrow();
      const review = await step(m, id);
      const decoded = Transaction.from(
        Buffer.from(review.transaction, "base64"),
      );
      const transfer = SystemInstruction.decodeTransfer(
        decoded.instructions[0],
      );
      expect(transfer.lamports).toBe(20000000n);
      expect(transfer.toPubkey.toBase58()).toBe(peer.address);
      expect(review.fee).toContain("0.000005 SOL");
      expect(decoded.signature).toBeNull();
      await setLimits(m.id, { perAction: 1, daily: 5 });
      await expect(step(m, id)).rejects.toThrow("per-transaction");
      await dismiss(m, id);
      await expect(step(m, id)).rejects.toThrow("unavailable");
      const goal = await planWallet(
        m,
        {
          kind: "create",
          title: "Trip",
          amount: "100",
          currency: "usd",
          deadline: deadline({ months: 3 }, Date.now())!,
          invites: [peer.handle],
          recipient: "",
        },
        false,
      );
      const pool = await step(m, goal.plan!.id);
      expect(pool.note).toContain(dest);
      const saved = await one<{
        details: {
          create: { recipient: string; invited: string[]; goal: string };
        };
      }>(sql`select details from operations where id=${pool.id}`);
      expect(saved?.details.create).toMatchObject({
        recipient: m.address,
        invited: [peer.address],
        goal: "100",
      });
      await rows(
        sql`update members set address=${wallet()} where id=${peer.id}`,
      );
      await expect(step(m, goal.plan!.id)).rejects.toThrow("wallet changed");
      expect(
        await one(sql`select * from pools where creator=${m.id}`),
      ).toBeUndefined();
      expect(broadcast).not.toHaveBeenCalled();
    } finally {
      await rows(sql`delete from operations where owner=${m.id}`);
      await rows(sql`delete from plans where owner=${m.id}`);
      await rows(sql`delete from members where id in (${m.id},${peer.id})`);
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  },
);
