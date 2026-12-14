import { recordHistory } from "../lib/server/jupiter";
import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { sql, rows, limit, one } from "../lib/server/db";
import { claimHandle, available, setMarketMode } from "../lib/server/auth";
const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  "checks registration, uniqueness, private operations and throttling with Postgres",
  async () => {
    if (!url || !new URL(url).pathname.endsWith("_test"))
      throw new Error("Use a dedicated _test database.");
    process.env.DATABASE_URL = url;
    const m = {
      id: randomUUID(),
      handle: null,
      address: randomUUID(),
      eligible: false,
      currency: "idr",
    };
    const n = { ...m, id: randomUUID(), address: randomUUID() };
    const name = "user" + m.id.slice(0, 8);
    await rows(
      sql`insert into members (id,address) values (${m.id},${m.address}),(${n.id},${n.address})`,
    );
    try {
      await expect(setMarketMode(m, { mode: "safe" })).rejects.toMatchObject({
        status: 403,
      });
      const claimed = await claimHandle(m, { handle: name.toUpperCase() });
      expect(claimed.handle).toBe(name);
      await expect(setMarketMode(m, { mode: "unknown" })).rejects.toThrow();
      await expect(
        setMarketMode(m, { mode: "safe", id: n.id }),
      ).rejects.toThrow();
      expect(await setMarketMode(m, { mode: "safe" })).toEqual({
        mode: "safe",
      });
      expect(await setMarketMode(m, { mode: "degen" })).toEqual({
        mode: "degen",
      });
      expect(
        await one(sql`select market_mode from members where id=${m.id}`),
      ).toEqual({ market_mode: "degen" });
      expect(
        await one(sql`select market_mode from members where id=${n.id}`),
      ).toEqual({ market_mode: null });
      expect((await available(name)).available).toBe(false);
      await expect(claimHandle(n, { handle: name })).rejects.toThrow();
      await limit(m.id, "write", 1);
      await expect(limit(m.id, "write", 1)).rejects.toMatchObject({
        status: 429,
      });
      const saved = await one<{ details: { kind: string } }>(
        sql`insert into operations (owner,kind,digest,details) values(${m.id},'send','test',${JSON.stringify({ kind: "send" })}::jsonb) returning details`,
      );
      expect(saved?.details.kind).toBe("send");
      expect(
        await one(sql`select id from operations where owner=${n.id}`),
      ).toBeUndefined();
    } finally {
      await rows(sql`delete from operations where owner=${m.id}`);
      await rows(sql`delete from limits where owner=${m.id}`);
      await rows(sql`delete from members where id in (${m.id},${n.id})`);
    }
  },
);

it.skipIf(!url)(
  "keeps only successful fills for the owner and deduplicates repeated syncs",
  async () => {
    if (!url || !new URL(url).pathname.endsWith("_test"))
      throw new Error("Use a dedicated _test database.");
    process.env.DATABASE_URL = url;
    const owner = randomUUID(),
      order = randomUUID(),
      id = randomUUID();
    const event = {
      type: "fill",
      state: "success",
      txSignature: id,
      timestamp: Date.now(),
    };
    const orders = [
      {
        id: order,
        orderState: "filled",
        events: [
          event,
          { ...event, txSignature: randomUUID(), state: "failed" },
          { ...event, txSignature: randomUUID(), type: "deposit" },
        ],
      },
    ];
    await rows(sql`insert into members(id,address) values(${owner},${owner})`);
    try {
      await rows(
        sql`insert into orders(id,owner,summary,state) values(${order},${owner},'test','open')`,
      );
      await recordHistory(randomUUID(), { orders });
      expect(
        await one(sql`select state from orders where id=${order}`),
      ).toMatchObject({ state: "open" });
      await recordHistory(owner, { orders });
      await recordHistory(owner, { orders });
      expect(
        await one(sql`select state from orders where id=${order}`),
      ).toMatchObject({ state: "filled" });
      expect(
        await rows(
          sql`select signature,kind from activity where owner=${owner}`,
        ),
      ).toEqual([{ signature: id, kind: "fill" }]);
    } finally {
      await rows(sql`delete from activity where owner=${owner}`);
      await rows(sql`delete from orders where owner=${owner}`);
      await rows(sql`delete from members where id=${owner}`);
    }
  },
);

it.skipIf(!url)(
  "reserves Ask spend once under contention and rechecks lower limits",
  async () => {
    if (!url || !new URL(url).pathname.endsWith("_test"))
      throw new Error("Use a dedicated _test database.");
    process.env.DATABASE_URL = url;
    const { db } = await import("../lib/server/db");
    const { reservePlan, settings, setLimits } =
      await import("../lib/server/spending");
    const owner = randomUUID(),
      other = randomUUID();
    await rows(sql`insert into members(id,address) values(${owner},${owner})`);
    const insert = async (usd: string) => {
      const row = await one<{ id: string }>(
        sql`insert into plans(owner,details,usd) values(${owner},'{}'::jsonb,${usd}) returning id`,
      );
      return row!.id;
    };
    const reserve = (id: string, member = owner) =>
      db().transaction((tx) => reservePlan(tx, member, id));
    try {
      await expect(
        setLimits(owner, { perAction: 101, daily: 400 }),
      ).rejects.toThrow();
      await setLimits(owner, { perAction: 8, daily: 10 });
      const plans = await Promise.all([insert("6"), insert("6")]);
      await expect(reserve(plans[0], other)).rejects.toThrow();
      const results = await Promise.allSettled(plans.map((p) => reserve(p)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      expect(Number((await settings(owner)).used)).toBe(6);
      const approved =
        plans[results.findIndex((r) => r.status === "fulfilled")];
      await expect(reserve(approved)).rejects.toThrow("already processed");
      const pending = await insert("3");
      await setLimits(owner, { perAction: 2, daily: 10 });
      await expect(reserve(pending)).rejects.toThrow("per-transaction");
      await reserve(await insert("0"));
      await rows(
        sql`update plans set reserved_at=now()-interval '25 hours' where id=${approved}`,
      );
      expect(Number((await settings(owner)).used)).toBe(0);
    } finally {
      await rows(sql`delete from plans where owner=${owner}`);
      await rows(sql`delete from members where id=${owner}`);
    }
  },
);
