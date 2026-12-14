import "server-only";
import { z } from "zod";
import { solanaAddress } from "./catalog";
import { contributions } from "./pools";

const usd = z.number().nonnegative();
const totals = z
  .object({ amount_x_usd: usd, amount_y_usd: usd })
  .transform((v) => v.amount_x_usd + v.amount_y_usd);
const dlmm = z.object({
  hasNext: z.boolean(),
  pools: z.array(
    z.object({
      poolAddress: solanaAddress,
      tokenX: z.string(),
      tokenY: z.string(),
      balances: z.string().min(1).transform(Number).pipe(usd),
      unclaimedFees: z.string().min(1).transform(Number).pipe(usd),
      outOfRange: z.boolean().nullish(),
    }),
  ),
});
const damm = z.object({
  next_cursor: z.string().nullish(),
  data: z.array(
    z.object({
      pool_address: solanaAddress,
      position_address: solanaAddress,
      pool_name: z.string(),
      current_position: z.object({
        current_deposits: totals,
        unclaimed_fees: totals,
      }),
    }),
  ),
});

type Liquidity = {
  id: string;
  address: string;
  name: string;
  venue: string;
  balance: number;
  fees: number;
  outOfRange?: boolean | null;
};

async function read(url: string) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("Position feed unavailable.");
  return response.json();
}

async function dynamicPools(owner: string) {
  const items: Liquidity[] = [];
  // Bound the fan-out per request and make truncation explicit to the caller.
  for (let page = 1; page <= 5; page++) {
    const data = dlmm.parse(
      await read(
        "https://dlmm.datapi.meteora.ag/portfolio/open?user=" +
          owner +
          "&page=" +
          page +
          "&page_size=50",
      ),
    );
    for (const p of data.pools)
      items.push({
        id: p.poolAddress,
        address: p.poolAddress,
        name: p.tokenX + " / " + p.tokenY,
        venue: "DLMM",
        balance: p.balances,
        fees: p.unclaimedFees,
        outOfRange: p.outOfRange,
      });
    if (!data.hasNext) return { items, more: false };
  }
  return { items, more: true };
}
async function ammPools(owner: string) {
  const data = damm.parse(
    await read(
      "https://damm-v2.datapi.meteora.ag/wallets/" +
        owner +
        "/open_positions?limit=250",
    ),
  );
  const items: Liquidity[] = data.data.map((p) => ({
    id: p.position_address,
    address: p.pool_address,
    name: p.pool_name,
    venue: "DAMM v2",
    balance: p.current_position.current_deposits,
    fees: p.current_position.unclaimed_fees,
  }));
  return { items, more: !!data.next_cursor };
}

export async function positions(address: string, includePatungan: boolean) {
  const owner = solanaAddress.parse(address);
  const [dl, am, patungan] = await Promise.all([
    dynamicPools(owner).catch(() => null),
    ammPools(owner).catch(() => null),
    includePatungan ? contributions(owner).catch(() => null) : [],
  ]);
  return {
    liquidity: [...(dl?.items ?? []), ...(am?.items ?? [])].sort(
      (a, b) => b.balance - a.balance,
    ),
    patungan: patungan ?? [],
    missing: [
      ...(!dl ? ["DLMM"] : []),
      ...(!am ? ["DAMM v2"] : []),
      ...(!patungan ? ["Patungan"] : []),
    ],
    more: !!(dl?.more || am?.more),
  };
}
export type Positions = Awaited<ReturnType<typeof positions>>;
