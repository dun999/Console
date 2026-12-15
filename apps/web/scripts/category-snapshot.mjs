// Saves the CoinGecko category lists behind the Safe and Balanced filters to
// lib/server/category-snapshot.json. A server without a CoinGecko key uses the
// saved lists instead of spending its small keyless allowance on them, and a
// keyed server falls back to them when CoinGecko fails.
// Refresh now and then with: pnpm --filter web categories:snapshot
import { writeFileSync } from "node:fs";

// Keep in step with the page counts in lib/server/categories.ts.
const pages = {
  "meme-token": 4,
  "solana-meme-coins": 2,
  stablecoins: 1,
  "tokenized-products": 1,
};
const plan = process.env.COINGECKO_PLAN || "public";
const key = plan === "public" ? undefined : process.env.COINGECKO_API_KEY;
if (plan !== "public" && !key) throw new Error("Set COINGECKO_API_KEY.");
const base =
  "https://" +
  (plan === "pro" ? "pro-api" : "api") +
  ".coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250";
const headers = key
  ? { [plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: key }
  : {};
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function page(category, number) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const response = await fetch(
      base + "&category=" + category + "&page=" + number,
      { headers },
    );
    if (response.status === 429) {
      console.log("Rate-limited. Waiting a minute.");
      await pause(65000);
      continue;
    }
    if (!response.ok)
      throw new Error(category + " page " + number + ": " + response.status);
    return response.json();
  }
  throw new Error(category + " stayed rate-limited.");
}

const categories = {};
for (const [category, count] of Object.entries(pages)) {
  const ids = new Set();
  for (let number = 1; number <= count; number++) {
    const list = await page(category, number);
    for (const { id } of list) ids.add(id);
    // The keyless tier allows only a few requests a minute.
    if (!key) await pause(15000);
    if (list.length < 250) break;
  }
  categories[category] = [...ids].sort();
  console.log(category + ": " + ids.size);
}
writeFileSync(
  new URL("../lib/server/category-snapshot.json", import.meta.url),
  JSON.stringify(
    { updated: new Date().toISOString().slice(0, 10), categories },
    null,
    2,
  ) + "\n",
);
