import "server-only";
import {
  Connection,
  PublicKey,
  Transaction,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  unpackMint,
  getScaledUiAmountConfig,
  getTransferFeeConfig,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { requireEnv, Problem } from "./errors";
import { sol } from "@arunika/shared";
let connection: Connection | undefined;
export function rpc() {
  return (connection ??= new Connection(
    requireEnv("SOLANA_RPC_URL"),
    "confirmed",
  ));
}
export const key = (value: string) => new PublicKey(value);
let publicConnection: Connection | undefined;
export function readConnection() {
  if (process.env.SOLANA_RPC_URL) return rpc();
  return (publicConnection ??= new Connection(
    "https://api.mainnet-beta.solana.com",
    { commitment: "confirmed", disableRetryOnRateLimit: true },
  ));
}
export async function mintDetails(address: string, connection = rpc()) {
  const mint = key(address);
  const info = await connection.getAccountInfo(mint);
  if (
    !info ||
    ![TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((t) => info.owner.equals(t))
  )
    throw new Problem("Unsupported token.");
  const token = unpackMint(mint, info, info.owner);
  const scale = getScaledUiAmountConfig(token);
  const multiplier = scale
    ? Number(scale.newMultiplierEffectiveTimestamp) * 1000 <= Date.now()
      ? scale.newMultiplier
      : scale.multiplier
    : 1;
  return {
    mint,
    program: info.owner,
    decimals: token.decimals,
    multiplier,
    fee: getTransferFeeConfig(token),
  };
}
export type Token = Awaited<ReturnType<typeof mintDetails>>;
export async function balance(address: string, token: Token) {
  const owner = key(address);
  if (token.mint.toBase58() === sol)
    return BigInt(await rpc().getBalance(owner));
  const ata = getAssociatedTokenAddressSync(
    token.mint,
    owner,
    false,
    token.program,
  );
  if (!(await rpc().getAccountInfo(ata))) return 0n;
  return BigInt((await rpc().getTokenAccountBalance(ata)).value.amount);
}
export async function unsigned(address: string, ix: TransactionInstruction[]) {
  const tx = new Transaction({
    feePayer: key(address),
    ...(await rpc().getLatestBlockhash()),
  }).add(...ix);
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}
export async function inspect(address: string, transaction: string) {
  const tx = VersionedTransaction.deserialize(
    Buffer.from(transaction, "base64"),
  );
  if (
    !tx.message.staticAccountKeys
      .slice(0, tx.message.header.numRequiredSignatures)
      .some((k) => k.toBase58() === address)
  )
    throw new Problem("Unexpected signer.");
  const simulation = await rpc().simulateTransaction(tx, {
    accounts: { encoding: "base64", addresses: [address] },
    sigVerify: false,
  });
  const before = await rpc().getBalance(key(address));
  const after = simulation.value.accounts?.[0]?.lamports;
  if (simulation.value.err || after == null)
    throw new Problem(
      "Transaction check failed. Check balances and SOL for fees.",
      409,
    );
  const fee = (await rpc().getFeeForMessage(tx.message)).value;
  if (fee === null) throw new Problem("Quote expired. Please try again.", 409);
  return {
    debit: Math.max(0, before - after),
    fee: tx.message.staticAccountKeys[0].toBase58() === address ? fee : 0,
  };
}
