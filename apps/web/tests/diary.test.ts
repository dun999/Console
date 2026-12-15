import { randomUUID } from "node:crypto";
import { Keypair, Transaction, SystemProgram } from "@solana/web3.js";
import Decimal from "decimal.js";
import { expect, it, vi } from "vitest";
import { breakdown, diaryMonths } from "../lib/diary";
import { legacyValue, readDiary, valuation } from "../lib/server/diary";
import { prepare, submit } from "../lib/server/operations";
import * as chain from "../lib/server/chain";
import * as prices from "../lib/server/price";
import { rows, sql } from "../lib/server/db";

it("groups outflows separately from income and orders by exact totals", () => {
  const common = { description: "", created: "" };
  const entries = [
    { ...common, category: "send", amount: "0.1" },
    { ...common, category: "receive", amount: "40" },
    { ...common, category: "gift", amount: "0.7" },
    { ...common, category: "send", amount: "0.2" },
  ] as const;
  const result = breakdown([...entries], "out");
  expect(result.total.toFixed()).toBe("1");
  expect(
    result.categories.map((c) => [c.category, c.share, c.items.length]),
  ).toEqual([
    ["gift", 0.7, 1],
    ["send", 0.3, 2],
  ]);
  expect(breakdown([...entries], "in").total.toFixed()).toBe("40");
  expect(breakdown([], "out").categories).toEqual([]);
  expect(diaryMonths(new Date("2026-12-31T17:00:00Z"), "id-ID")[0]).toEqual({
    label: "Januari 2027",
    value: "2027-01",
  });
});

it("recognizes older payment formats without counting notes or pool goals", () => {
  expect(
    legacyValue("receive", "Gift from @friend · 0.1 SOL ≈ Rp1.200.000 · $100"),
  ).toEqual({ category: "giftReceived", idr: "1200000" });
  expect(legacyValue("send", "0.1 SOL ≈ $1,300.25")).toEqual({
    category: "send",
    usd: "1300.25",
  });
  expect(
    legacyValue("receive", "Gift from @friend · unpriced · 1 SOL ≈ $40.00"),
  ).toBeUndefined();
  expect(legacyValue("create", "1 USDC ≈ Rp16.000")).toBeUndefined();
});

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  "reads all monthly confirmations per owner in WIB, including both sides of a gift",
  async () => {
    if (!url || !new URL(url).pathname.endsWith("_test"))
      throw new Error("Use a dedicated _test database.");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("SOLANA_RPC_URL", "http://127.0.0.1:8899");
    const wallet = Keypair.generate(),
      other = Keypair.generate();
    const owner = randomUUID(),
      friend = randomUUID(),
      signature = randomUUID();
    const m = {
      id: owner,
      address: wallet.publicKey.toBase58(),
      handle: "sender",
      eligible: false,
      currency: "idr",
    };
    const quote = {
      id: "usd-coin",
      value: 16000,
      usd: 1,
      change: null,
      source: "coingecko" as const,
      lastUpdatedAt: Date.now(),
    };
    vi.spyOn(prices, "currentPrice").mockResolvedValue(quote);
    vi.spyOn(chain, "inspect").mockResolvedValue({ fee: 5000, debit: 5000 });
    vi.spyOn(chain.rpc(), "sendRawTransaction").mockResolvedValue(signature);
    vi.spyOn(chain.rpc(), "isBlockhashValid").mockResolvedValue({
      context: { slot: 1 },
      value: true,
    });
    vi.spyOn(chain.rpc(), "confirmTransaction").mockResolvedValue({
      context: { slot: 1 },
      value: { err: null },
    });
    await rows(
      sql`insert into members(id,address) values (${owner},${m.address}),(${friend},${other.publicKey.toBase58()})`,
    );
    try {
      const tx = new Transaction({
        feePayer: wallet.publicKey,
        recentBlockhash: Keypair.generate().publicKey.toBase58(),
      }).add(
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: other.publicKey,
          lamports: 1,
        }),
      );
      tx.sign(wallet);
      const signed = tx.serialize().toString("base64");
      const op = await prepare(m, signed, {
        kind: "gift",
        title: "Gift",
        summary: "test",
        recipient: {
          address: other.publicKey.toBase58(),
          source: "@peer",
          isFirstTime: true,
        },
        cashflow: {
          category: "gift",
          ...valuation(new Decimal("2.5"), quote, "idr"),
        },
      });
      await submit(m, { id: op.id, signed });
      await submit(m, { id: op.id, signed });
      await rows(
        sql`update activity set created='2026-11-30 17:00Z' where signature=${signature}`,
      );
      await rows(sql`insert into activity(owner,signature,kind,description,created)
      select ${owner}, i::text, 'send', '1 USDC ≈ $1.00', '2026-12-31 16:59Z' from generate_series(1,101) i`);
      await rows(sql`insert into activity(owner,signature,kind,description,created) values
      (${owner},'jan','send','1 SOL ≈ Rp400.000','2026-12-31 17:00Z'),
      (${owner},'swap','swap','1 SOL ≈ Rp400.000','2026-12-01 10:00Z')`);
      const diary = await readDiary(owner, "2026-12", "idr");
      expect(diary.entries).toHaveLength(102);
      expect(diary.converted).toBe(true);
      expect(breakdown(diary.entries, "out").total.toFixed()).toBe("1656000");
      expect((await readDiary(friend, "2026-12", "usd")).entries).toMatchObject(
        [{ category: "giftReceived", amount: "2.5" }],
      );
      await expect(readDiary(owner, "2026-13", "usd")).rejects.toThrow();
    } finally {
      await rows(sql`delete from activity where owner in (${owner},${friend})`);
      await rows(sql`delete from operations where owner=${owner}`);
      await rows(sql`delete from members where id in (${owner},${friend})`);
      vi.unstubAllEnvs();
    }
  },
);
