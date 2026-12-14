import type { DexPool } from "./explore";

// Destinations are fixed here. Provider metadata supplies addresses, never a URL.
const venues = new Map([
  ["orca", "https://www.orca.so/pools/"],
  ["raydium-clmm", "https://raydium.io/clmm/create-position/?pool_id="],
  ["raydium", "https://raydium.io/liquidity/increase/?pool_id="],
  ["raydium-cpmm", "https://raydium.io/liquidity/increase/?pool_id="],
  ["meteora", "https://www.meteora.ag/dlmm/"],
  ["meteora-damm-v2", "https://www.meteora.ag/dammv2/"],
  ["pumpswap", "https://swap.pump.fun/deposit?pool="],
]);
const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function depositUrl(pool: Pick<DexPool, "dexId" | "address">) {
  const prefix = venues.get(pool.dexId);
  return prefix && addressPattern.test(pool.address)
    ? prefix + pool.address
    : null;
}
