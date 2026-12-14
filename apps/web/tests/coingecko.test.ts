import { afterEach, describe, expect, it, vi } from "vitest";
import { mainnetUsdc, sol } from "@arunika/shared";
import type { DexPool, PoolSide } from "../lib/explore";
import { withoutCoins } from "../lib/server/categories";
import * as categories from "../lib/server/categories";
import { rpcReply } from "../lib/server/mcp";
import * as mcp from "../lib/server/mcp";
import { movedAsset } from "../lib/server/diary";
import { pairedDepth } from "../lib/server/dex";
import { chat } from "../lib/server/chat";

const memes = new Set(["bonk", "dogwifcoin", "data"]);

describe("meme filter for MCP output", () => {
  it("drops list entries, trending items and keyed records that name a meme coin", () => {
    const { value, removed } = withoutCoins(
      {
        result: {
          markets: [
            { id: "solana", symbol: "sol" },
            { id: "bonk", symbol: "bonk" },
          ],
          trending: [
            { item: { id: "dogwifcoin" } },
            { item: { id: "jupiter" } },
          ],
          prices: { solana: { usd: 57 }, bonk: { usd: 0.00002 } },
          single: { coin_id: "bonk", price: 1 },
          // A coin id that is also a response key is never treated as a coin.
          data: { total: 1 },
        },
      },
      memes,
    );
    expect(value).toEqual({
      result: {
        markets: [{ id: "solana", symbol: "sol" }],
        trending: [{ item: { id: "jupiter" } }],
        prices: { solana: { usd: 57 } },
        data: { total: 1 },
      },
    });
    expect(removed).toBe(4);
  });

  it("leaves output without meme coins untouched", () => {
    const input = { result: [{ id: "solana" }, 3, "text"] };
    expect(withoutCoins(input, memes)).toEqual({ value: input, removed: 0 });
  });
});

describe("MCP replies", () => {
  it("reads JSON-RPC from server-sent events and from plain JSON", () => {
    const body = { jsonrpc: "2.0", id: 2, result: { content: [] } };
    expect(
      rpcReply(
        "event: message\ndata: " + JSON.stringify(body) + "\n\n",
        "text/event-stream",
      )?.result,
    ).toEqual({ content: [] });
    expect(rpcReply(JSON.stringify(body), "application/json")?.result).toEqual({
      content: [],
    });
    expect(rpcReply("not json", "application/json")).toBeNull();
  });
});

describe("diary assets", () => {
  it("reads the moved asset from generated summaries only", () => {
    expect(movedAsset("0.5 SOL ≈ Rp1.000.000")).toMatchObject({
      id: "solana",
    });
    expect(
      movedAsset("Received from @abi · 2 JUP ≈ $0.40")?.quantity.toFixed(),
    ).toBe("2");
    expect(movedAsset("10 USDC ≈ $10.00")).toBeNull();
    expect(movedAsset("Patungan for a trip")).toBeNull();
  });
});

describe("whale pool choice", () => {
  const side = (address: string, value: number | null): PoolSide => ({
    id: null,
    symbol: "?",
    address,
    image: null,
    value,
    balance: null,
  });
  const pool = (base: PoolSide, quote: PoolSide) =>
    ({ base, quote, liquidity: 1_600_000_000 }) as DexPool;
  const fake = "MoNeRo1111111111111111111111111111111111111";

  it("measures a pool by its SOL, USDC or USDT side, never a spam token", () => {
    expect(pairedDepth(pool(side(fake, 1.6e9), side(sol, 900)), sol)).toBe(
      null,
    );
    expect(
      pairedDepth(pool(side(sol, 4e6), side(mainnetUsdc, 3.9e6)), sol),
    ).toBe(3.9e6);
    expect(pairedDepth(pool(side(fake, 5e5), side(sol, 2e5)), fake)).toBe(2e5);
  });
});

describe("Ask with CoinGecko MCP", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function model(turns: (object[] | string)[]) {
    const requests: { messages: { role: string; content: string }[] }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        requests.push(JSON.parse(init.body as string));
        const turn = turns.shift() ?? "Done.";
        return Response.json({
          choices: [
            {
              message:
                typeof turn === "string"
                  ? { content: turn }
                  : {
                      content: null,
                      tool_calls: turn.map((args, i) => ({
                        id: "call_" + i,
                        type: "function",
                        function: {
                          name: "coingecko_mcp",
                          arguments: JSON.stringify(args),
                        },
                      })),
                    },
            },
          ],
        });
      }),
    );
    return requests;
  }
  const code =
    "async function run(client) { return client.coins.markets.get({ vs_currency: 'usd' }); }";
  const ask = (mode: string) => ({
    messages: [{ role: "user", text: "Which coins are biggest today?" }],
    lang: "en",
    currency: "usd",
    mode,
  });

  it("marks the answer and removes meme coins outside Degen", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test");
    vi.spyOn(categories, "memeCoins").mockResolvedValue(memes);
    const call = vi
      .spyOn(mcp, "callMcp")
      .mockResolvedValue(
        JSON.stringify({ result: [{ id: "solana" }, { id: "bonk" }] }),
      );
    const requests = model([[{ code }], "SOL leads."]);
    const reply = await chat(null, ask("balanced"));
    expect(call).toHaveBeenCalledWith(
      "execute",
      expect.objectContaining({ code }),
    );
    expect(reply.mcp).toBe(true);
    const result = JSON.parse(
      requests[1].messages.filter((m) => m.role === "tool")[0].content,
    );
    expect(result.data).toEqual({ result: [{ id: "solana" }] });
    expect(result.note).toMatch(/meme-token entries were removed/);
    expect(requests[0].messages[0].content).toMatch(
      /never suggest, list, rank or recommend meme tokens/,
    );
  });

  it("keeps meme coins in Degen and leaves answers without MCP unmarked", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test");
    vi.spyOn(categories, "memeCoins").mockResolvedValue(memes);
    vi.spyOn(mcp, "callMcp").mockResolvedValue(
      JSON.stringify({ result: [{ id: "bonk" }] }),
    );
    const requests = model([[{ code }], "BONK is up."]);
    const reply = await chat(null, ask("degen"));
    expect(
      JSON.parse(
        requests[1].messages.filter((m) => m.role === "tool")[0].content,
      ).data,
    ).toEqual({ result: [{ id: "bonk" }] });
    expect(reply.mcp).toBe(true);

    model(["Hello."]);
    expect((await chat(null, ask("safe"))).mcp).toBeUndefined();
  });

  it("returns a code failure to the model without marking the answer", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test");
    vi.spyOn(categories, "memeCoins").mockResolvedValue(memes);
    vi.spyOn(mcp, "callMcp").mockRejectedValue(
      new (await import("../lib/server/errors")).Problem(
        "Your CoinGecko code failed: Error: 404",
      ),
    );
    const requests = model([[{ code }], "I could not load that."]);
    const reply = await chat(null, ask("safe"));
    expect(reply.mcp).toBeUndefined();
    expect(
      JSON.parse(
        requests[1].messages.filter((m) => m.role === "tool")[0].content,
      ).error,
    ).toMatch(/code failed/);
  });
});
