const { readFileSync, mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { spawn } = require("node:child_process");
const { tmpdir } = require("node:os");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const { Program, BN, AnchorProvider, Wallet } = require("@anchor-lang/core");
const {
  Keypair,
  Connection,
  PublicKey,
  SystemProgram,
} = require("@solana/web3.js");
const {
  MintLayout,
  TOKEN_PROGRAM_ID,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
  createAccount,
} = require("@solana/spl-token");
const idl = require("../../../packages/shared/idl/arunika.json");
const dir = mkdtempSync(tmpdir() + "/arunika-");
const payer = Keypair.generate(),
  second = Keypair.generate();
const mint = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const bytes = Buffer.alloc(MintLayout.span);
MintLayout.encode(
  {
    mintAuthorityOption: 1,
    mintAuthority: payer.publicKey,
    supply: 0n,
    decimals: 6,
    isInitialized: true,
    freezeAuthorityOption: 0,
    freezeAuthority: PublicKey.default,
  },
  bytes,
);
writeFileSync(
  dir + "/mint.json",
  JSON.stringify({
    pubkey: mint.toString(),
    account: {
      data: [bytes.toString("base64"), "base64"],
      executable: false,
      lamports: 2000000,
      owner: TOKEN_PROGRAM_ID.toString(),
      rentEpoch: 0,
    },
  }),
);
const binary = resolve("../../target/deploy/arunika.so");
const log = require("node:fs").openSync(dir + "/validator.log", "w");
const validator = spawn(
  "solana-test-validator",
  [
    "--ledger",
    dir + "/ledger",
    "--bind-address",
    "127.0.0.1",
    "--rpc-port",
    "18999",
    "--account",
    mint.toString(),
    dir + "/mint.json",
    "--bpf-program",
    idl.address,
    binary,
  ],
  { cwd: dir, stdio: ["ignore", log, log] },
);
const conn = new Connection("http://127.0.0.1:18999", "confirmed");
const provider = new AnchorProvider(conn, new Wallet(payer), {
  commitment: "confirmed",
});
const p = new Program(idl, provider);
const pda = (tag, ...keys) =>
  PublicKey.findProgramAddressSync([Buffer.from(tag), ...keys], p.programId)[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function test() {
  for (let i = 0; i < 80; i++) {
    if (validator.exitCode !== null) throw new Error("Validator exited");
    if (await conn.getVersion().catch(() => null)) break;
    await sleep(500);
  }
  assert.equal(validator.exitCode, null);
  const ata = [];
  for (const wallet of [payer, second]) {
    const sig = await conn.requestAirdrop(wallet.publicKey, 2000000000);
    await conn.confirmTransaction(sig, "confirmed");
    const account = await getOrCreateAssociatedTokenAccount(
      conn,
      payer,
      mint,
      wallet.publicKey,
    );
    await mintTo(conn, payer, mint, account.address, payer, 10000000);
    ata.push(account.address);
  }
  const modes = ["release", "cancel", "expire", "late"];
  for (const mode of modes) {
    const id = new BN(modes.indexOf(mode) + 1);
    const creator = payer.publicKey;
    const pool = pda(
      "pool",
      creator.toBuffer(),
      id.toArrayLike(Buffer, "le", 8),
    );
    const vault = pda("vault", pool.toBuffer());
    const base = { pool, vault, mint, tokenProgram: TOKEN_PROGRAM_ID };
    const systemProgram = SystemProgram.programId;
    const deadline = new BN(
      Math.floor(Date.now() / 1000) +
        (mode === "expire" ? 5 : mode === "late" ? 12 : 300),
    );
    const create = () =>
      p.methods
        .createPool(id, new BN(2000000), deadline, creator)
        .accountsStrict({ ...base, creator, systemProgram })
        .rpc();
    await create();
    function action(i, refund = false) {
      const wallet = [payer, second][i],
        contributor = wallet.publicKey;
      const contribution = pda(
        "contribution",
        pool.toBuffer(),
        contributor.toBuffer(),
      );
      const common = { ...base, contributor, contribution };
      const builder = refund
        ? p.methods.refund().accountsStrict({ ...common, destination: ata[i] })
        : p.methods
            .contribute(new BN(1000000))
            .accountsStrict({ ...common, source: ata[i], systemProgram });
      return builder.signers(i ? [wallet] : []).rpc();
    }
    const release = (i = 0, caller = payer, destination = ata[i]) =>
      p.methods
        .release()
        .accountsStrict({ ...base, caller: caller.publicKey, destination })
        .signers(caller === payer ? [] : [caller])
        .rpc();
    await action(0);
    await assert.rejects(release());
    await assert.rejects(action(0, true));
    await assert.rejects(
      p.methods
        .cancel()
        .accountsStrict({ pool, creator: second.publicKey })
        .signers([second])
        .rpc(),
    );
    if (mode === "release") {
      await action(1);
      await assert.rejects(release(1));
      await release();
      assert.equal((await getAccount(conn, ata[0])).amount, 11000000n);
    } else if (mode === "late") {
      // A funded pool: only the creator may release before the deadline.
      await action(1);
      await assert.rejects(release(0, second));
      await sleep(Math.max(0, deadline.toNumber() * 1000 - Date.now()) + 2500);
      await assert.rejects(action(0, true));
      // After it, anyone may, but only into the recipient's associated account.
      const other = await createAccount(
        conn,
        payer,
        mint,
        creator,
        Keypair.generate(),
      );
      await assert.rejects(release(0, second, other));
      await assert.rejects(release(1, second));
      await release(0, second);
      assert.equal((await getAccount(conn, ata[0])).amount, 12000000n);
    } else {
      if (mode === "cancel")
        await p.methods.cancel().accountsStrict({ pool, creator }).rpc();
      else await sleep(6100);
      await assert.rejects(action(1));
      await action(0, true);
      await sleep(520);
      await assert.rejects(action(0, true));
    }
    assert.equal((await getAccount(conn, vault)).amount, 0n);
    await p.methods
      .closePool()
      .accountsStrict({ pool, creator, vault, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    await assert.rejects(create());
    console.log("Passed", mode);
  }
}
test()
  .catch((e) => {
    console.error(e, readFileSync(dir + "/validator.log", "utf8").slice(-1100));
    process.exitCode = 1;
  })
  .finally(() => {
    validator.kill();
    validator.once("exit", () => {
      rmSync(dir, { recursive: true, force: true });
      process.exit(process.exitCode || 0);
    });
  });
