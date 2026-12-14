import type { assets } from "@arunika/shared";

// CoinGecko images for the landing assets. The simple/price response has no image field.
const source = "https://coin-images.coingecko.com/coins/images/";
export const featuredIcons: Record<(typeof assets)[number]["id"], string> = {
  solana: source + "4128/large/solana.png?1718769756",
  "usd-coin": source + "6319/large/USDC.png?1769615602",
  "coinbase-wrapped-btc": source + "40143/large/cbbtc.webp?1726136727",
  "jupiter-exchange-solana": source + "34188/large/jup.png?1704266489",
};

export function iconURL(input?: string | null) {
  if (
    !input ||
    !/^https:\/\/(coin-images\.coingecko\.com|assets\.coingecko\.com|assets\.geckoterminal\.com)\//.test(
      input,
    )
  )
    return null;
  return input;
}
