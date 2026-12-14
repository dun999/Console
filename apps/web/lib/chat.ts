import type { AgentPreview, IntentPlan } from "@arunika/shared";
import type { DexPool, Token } from "./explore";

// One turn of the conversation the client keeps and sends back each time.
export type ChatMessage = { role: "user" | "assistant"; text: string };
// What the user was looking at when they opened Ask from a token or pool page.
export type About = { coin?: string; pool?: string };
// The model writes `text`. The cards hold the data its tools returned.
export type ChatReply = {
  text: string;
  coins?: Token[];
  pools?: DexPool[];
  // Read-only facts such as balances or Patungan status.
  table?: AgentPreview;
  // A drafted transaction the user reviews and signs.
  preview?: AgentPreview;
  plan?: IntentPlan;
  // The answer used data from CoinGecko's MCP server.
  mcp?: boolean;
};
