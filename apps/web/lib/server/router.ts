import "server-only";
import { z } from "zod";
import Decimal from "decimal.js";
import bs58 from "bs58";
import {
  Keypair,
  SendTransactionError,
  SystemProgram,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { mainnetUsdc, sol, usdc } from "@arunika/shared";
import { balance, key, mintDetails, rpc, unsigned } from "./chain";
import { currentPrice } from "./price";
import { jupiter } from "./jupiter";
import { NotSent, Problem } from "./errors";

// One swap leg in base units. A taker turns the quote into a signable transaction.
export type Leg = {
  inputMint: string;
  outputMint: string;
  amount: bigint;
  taker?: string;
  slippageBps: number;
};
// What the devnet desk promised. It co-signs only this, after the wallet signs.
export type Fill = {
  rate: string;
  input: string;
  output: string;
};
export type Route = {
  outAmount: bigint;
  minimum: bigint;
  slippageBps: number;
  feeBps: number | null;
  venues: string[];
  transaction?: string;
  swapId?: string;
  fill?: Fill;
};

const positiveUnits = z
  .string()
  .regex(/^[1-9]\d{0,19}$/)
  .refine((n) => BigInt(n) <= 18446744073709551615n);

// Jupiter's keyless Swap API routes across Solana DEXs on mainnet.
async function viaJupiter(leg: Leg): Promise<Route> {
  const params = new URLSearchParams({
    inputMint: leg.inputMint,
    outputMint: leg.outputMint,
    amount: String(leg.amount),
    slippageBps: String(leg.slippageBps),
  });
  if (leg.taker) params.set("taker", leg.taker);
  const order = await jupiter(
    `swap/v2/order?${params}`,
    z.object({
      inputMint: z.literal(leg.inputMint),
      outputMint: z.literal(leg.outputMint),
      inAmount: z.literal(String(leg.amount)),
      outAmount: positiveUnits,
      swapMode: z.literal("ExactIn"),
      slippageBps: z.number().int().min(0).max(leg.slippageBps),
      otherAmountThreshold: positiveUnits,
      feeBps: z.number().nonnegative().nullish(),
      routePlan: z
        .array(
          z.object({
            swapInfo: z.object({ label: z.string().max(80).nullish() }),
          }),
        )
        .default([]),
      transaction: z.string().nullish(),
      requestId: z.string().nullish(),
      taker: z.string().nullish(),
    }),
  );
  const out = BigInt(order.outAmount);
  const minimum = BigInt(order.otherAmountThreshold);
  if (
    minimum > out ||
    minimum < (out * BigInt(10000 - order.slippageBps)) / 10000n
  )
    throw new Problem("Route exceeds the slippage limit.", 409);
  if (
    leg.taker &&
    (order.taker !== leg.taker || !order.transaction || !order.requestId)
  )
    throw new Problem("No executable route. Check funds and try again.", 409);
  return {
    outAmount: out,
    minimum,
    slippageBps: order.slippageBps,
    feeBps: order.feeBps ?? null,
    venues: [
      ...new Set(order.routePlan.flatMap((r) => r.swapInfo.label || [])),
    ],
    transaction: order.transaction ?? undefined,
    swapId: order.requestId ?? undefined,
  };
}

// Devnet has no DEX liquidity for the test USDC mint, so a desk wallet fills
// SOL and USDC swaps at the CoinGecko price. It never runs against mainnet.
const devnetGenesis = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const reserve = 50_000_000n; // The desk keeps 0.05 SOL for its own rent and fees.
let genesis: Promise<string> | undefined;
async function desk() {
  const secret = process.env.DEVNET_ROUTER_KEY;
  if (!secret || usdc === mainnetUsdc) return null;
  genesis ??= rpc()
    .getGenesisHash()
    .catch((e) => {
      genesis = undefined;
      throw e;
    });
  if ((await genesis) !== devnetGenesis)
    throw new Problem("The devnet router only runs on devnet.", 503);
  return Keypair.fromSecretKey(bs58.decode(secret));
}
export async function devnetRouter() {
  return !!(await desk());
}
async function usdcPerSol() {
  const [a, b] = await Promise.all([
    currentPrice("solana", "usd"),
    currentPrice("usd-coin", "usd"),
  ]);
  return new Decimal(a.usd).div(b.usd);
}
async function viaDesk(wallet: Keypair, leg: Leg): Promise<Route> {
  const selling = leg.inputMint === sol && leg.outputMint === usdc;
  if (!selling && !(leg.inputMint === usdc && leg.outputMint === sol))
    throw new Problem("Devnet swaps support SOL and USDC only.", 422);
  const rate = await usdcPerSol();
  // SOL has 9 decimals and USDC 6, so a lamport is a thousandth of a USDC unit.
  const amount = new Decimal(leg.amount.toString());
  const out = BigInt(
    (selling ? amount.mul(rate).div(1000) : amount.mul(1000).div(rate))
      .floor()
      .toFixed(),
  );
  if (out <= 0n) throw new Problem("Amount too small to swap.");
  const token = await mintDetails(usdc);
  const owner = wallet.publicKey;
  const stock = selling
    ? await balance(owner.toBase58(), token)
    : BigInt(await rpc().getBalance(owner)) - reserve;
  if (stock < out)
    throw new Problem(
      "The devnet router is low on " +
        (selling ? "USDC" : "SOL") +
        ". Try a smaller amount.",
      409,
    );
  const route: Route = {
    outAmount: out,
    minimum: out,
    slippageBps: 0,
    feeBps: 0,
    venues: ["conSOLe devnet router"],
  };
  if (!leg.taker) return route;
  const taker = key(leg.taker);
  const ata = (who: typeof owner) =>
    getAssociatedTokenAddressSync(token.mint, who, false, token.program);
  const ix = selling
    ? [
        createAssociatedTokenAccountIdempotentInstruction(
          taker,
          ata(taker),
          taker,
          token.mint,
          token.program,
        ),
        SystemProgram.transfer({
          fromPubkey: taker,
          toPubkey: owner,
          lamports: leg.amount,
        }),
        createTransferCheckedInstruction(
          ata(owner),
          token.mint,
          ata(taker),
          owner,
          out,
          token.decimals,
          [],
          token.program,
        ),
      ]
    : [
        createTransferCheckedInstruction(
          ata(taker),
          token.mint,
          ata(owner),
          taker,
          leg.amount,
          token.decimals,
          [],
          token.program,
        ),
        SystemProgram.transfer({
          fromPubkey: owner,
          toPubkey: taker,
          lamports: out,
        }),
      ];
  return {
    ...route,
    transaction: await unsigned(leg.taker, ix),
    fill: {
      rate: rate.toFixed(),
      input: String(leg.amount),
      output: String(out),
    },
  };
}

export async function order(leg: Leg) {
  const wallet = await desk();
  return wallet ? viaDesk(wallet, leg) : viaJupiter(leg);
}
// On devnet only SOL and USDC have a route, so say so before looking up a mint.
export async function supports(mint: string) {
  if (mint !== sol && mint !== usdc && (await desk()))
    throw new Problem("Devnet swaps support SOL and USDC only.", 422);
}

// The wallet has already signed the exact message the server built. The desk
// adds its signature only if the price has not moved, then broadcasts.
// Solana rejects a transaction before it lands when, for example, its blockhash expired.
export async function send(raw: Uint8Array) {
  try {
    return await rpc().sendRawTransaction(raw, { maxRetries: 2 });
  } catch (e) {
    // The RPC answered with a refusal. A network error leaves the outcome unknown.
    if (e instanceof SendTransactionError)
      throw new NotSent(
        "Solana did not accept this transaction, and nothing was sent. Confirm again to retry.",
      );
    throw e;
  }
}
export async function settle(signed: string, fill: Fill) {
  const wallet = await desk();
  if (!wallet) throw new Problem("Swap router unavailable.", 503);
  const rate = await usdcPerSol();
  if (rate.div(fill.rate).minus(1).abs().gt(0.02))
    throw new Problem("Price moved. Request a new quote.", 409);
  const tx = VersionedTransaction.deserialize(Buffer.from(signed, "base64"));
  tx.sign([wallet]);
  const signature = await send(tx.serialize());
  const result = await rpc().confirmTransaction(signature, "confirmed");
  if (result.value.err)
    throw new NotSent(
      "It failed on Solana, so only the network fee was charged. Confirm again to retry.",
    );
  return {
    signature,
    totalInputAmount: fill.input,
    totalOutputAmount: fill.output,
  };
}
