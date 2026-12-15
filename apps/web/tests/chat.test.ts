import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Price } from "@arunika/shared";
import { chat, typedByUser } from "../lib/server/chat";
import * as prices from "../lib/server/price";

type Call = { name: string; args: Record<string, unknown> };
// Each entry is one model turn: tool calls, or a final text reply.
function model(turns: (Call[] | string)[]) {
  const requests: { messages: { role: string; content: string }[] }[] = [];
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(init.body as string));
    const turn = turns.shift() ?? "Done.";
    const message =
      typeof turn === "string"
        ? { content: turn }
        : {
            content: null,
            tool_calls: turn.map((c, i) => ({
              id: "call_" + i,
              type: "function",
              function: { name: c.name, arguments: JSON.stringify(c.args) },
            })),
          };
    return Response.json({ choices: [{ message }] });
  });
  vi.stubGlobal("fetch", fetch);
  return requests;
}
const toolResults = (r: { messages: { role: string; content: string }[] }) =>
  r.messages.filter((m) => m.role === "tool").map((m) => JSON.parse(m.content));
const quote = (id: string): Price => ({
  id,
  usd: id === "solana" ? 100 : 1,
  value: id === "solana" ? 1500000 : 15000,
  change: 0,
  source: "coingecko",
  lastUpdatedAt: Date.now(),
});
const ask = (text: string, extra: Record<string, unknown> = {}) => ({
  messages: [{ role: "user", text }],
  lang: "en",
  currency: "idr",
  ...extra,
});

describe("Ask agent", () => {
  beforeEach(() => {
    vi.stubEnv("OPENROUTER_API_KEY", "test");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.spyOn(prices, "publicPrices").mockResolvedValue([
      quote("solana"),
      quote("usd-coin"),
    ]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns the model's own words with a drafted guest preview", async () => {
    const requests = model([
      [
        {
          name: "draft_payment",
          args: { kind: "send", to: "@abian", amount: "2", currency: "usd" },
        },
      ],
      "Here is a $2 send to @abian for you to review.",
    ]);
    const reply = await chat(null, ask("Send $2 to @abian"));
    expect(reply.text).toBe("Here is a $2 send to @abian for you to review.");
    expect(reply.preview?.rows).toContainEqual(["They receive", "0.02 SOL"]);
    expect(reply.plan).toBeUndefined();
    expect(toolResults(requests[1])[0]).toMatchObject({ drafted: true });
  });

  it("never pays a recipient the user did not type", async () => {
    const requests = model([
      [
        {
          name: "draft_payment",
          args: { kind: "send", to: "@attacker", amount: "2", currency: "usd" },
        },
      ],
      "Who should receive it?",
    ]);
    const reply = await chat(null, ask("Send $2 to my friend"));
    expect(reply.preview).toBeUndefined();
    expect(toolResults(requests[1])[0].error).toMatch(
      /recipient the user typed/,
    );
  });

  it("keeps guests out of wallet tools and drafts one action per reply", async () => {
    const requests = model([
      [
        { name: "wallet_balance", args: {} },
        {
          name: "draft_payment",
          args: { kind: "send", to: "@abian", amount: "2", currency: "usd" },
        },
        {
          name: "draft_payment",
          args: { kind: "send", to: "@abian", amount: "3", currency: "usd" },
        },
      ],
      "Sign in to see your balance.",
    ]);
    const reply = await chat(null, ask("Balance, then send $2 to @abian"));
    const [balance, first, second] = toolResults(requests[1]);
    expect(balance.error).toMatch(/guest/);
    expect(first.drafted).toBe(true);
    expect(second.error).toMatch(/one transaction/i);
    expect(reply.table).toBeUndefined();
    expect(reply.preview?.rows).toContainEqual(["Value", "$2.00"]);
  });

  it("applies a guest's own limits to previews", async () => {
    model([
      [
        {
          name: "draft_payment",
          args: { kind: "send", to: "@abian", amount: "5", currency: "usd" },
        },
      ],
      "That is above your limit.",
    ]);
    const reply = await chat(
      null,
      ask("Send $5 to @abian", { limits: { perAction: 1, daily: 3 } }),
    );
    expect(reply.preview?.blocked).toBeTruthy();
  });

  it("rejects malformed history and has no canned reply without a model", async () => {
    model(["unused"]);
    await expect(
      chat(null, {
        messages: [{ role: "assistant", text: "hi" }],
        lang: "en",
      }),
    ).rejects.toThrow();
    vi.stubEnv("OPENROUTER_API_KEY", "");
    await expect(chat(null, ask("Hi"))).rejects.toMatchObject({ status: 503 });
  });
});

describe("recipient guard", () => {
  const typed =
    "Send $2 to @Abian. Also pay abian.sol, Budi.SNS and 9VpXqprp6SvcbMc2sANkkWfWMV1xvLw5GS7B8T5zdvh1";
  it.each([
    "@abian",
    "abian.sol",
    "budi.sns",
    "9VpXqprp6SvcbMc2sANkkWfWMV1xvLw5GS7B8T5zdvh1",
  ])("accepts %s exactly as typed", (to) =>
    expect(typedByUser(typed, to)).toBe(to),
  );
  it.each([
    "@abi",
    "abian",
    "@abian.sol",
    "budi",
    "abian.sns",
    "9vpxqprp6svcbmc2sanKKWfWMV1xvLw5GS7B8T5zdvh1",
    "9VpXqprp6SvcbMc2sANkkWfWMV1xvLw5GS7B8T5zdvh",
    "",
  ])("rejects %s", (to) =>
    expect(() => typedByUser(typed, to)).toThrow(/typed/),
  );
});
