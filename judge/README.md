# conSOLe judge guide

You can run conSOLe on your own machine in about five minutes. You don't need to sign in, set up a database or create a wallet. Every API key is optional.

> **Don't want to install anything?** The live app is at **https://console.firdanrifaldi.com**. It runs on Solana mainnet with sign-in enabled.

- [What you can try](#what-you-can-try)
- [1. Before you start](#1-before-you-start)
- [2. Run it](#2-run-it)
- [3. Add optional keys](#3-add-optional-keys)
- [4. Five-minute tour](#4-five-minute-tour)
- [5. Features that need sign-in](#5-features-that-need-sign-in)
- [6. Check the code](#6-check-the-code)
- [7. Troubleshooting](#7-troubleshooting)

## What you can try

| You add | What you can try |
| --- | --- |
| Nothing | Rupiah prices on the landing page, guest setup, the wallet screens, the Financial diary with sample data, and Learn mode with $1,000 of pretend money, lessons and a scam quiz. Invest shows coin lists, charts and market data. Settings covers themes, language and call protection. You can also fill in the Send and Patungan forms. |
| A free CoinGecko Demo key | Invest → Pools, on-chain token data such as GT Score and holder checks, and fewer waits when CoinGecko is busy. |
| An OpenRouter or Anthropic key | **Ask conSOLe**, the AI agent. It answers market questions and drafts payments, Patungan pools and swaps as review cards. |
| Sign-in, on the live app only | A reserved @handle, sending, gifts, the Patungan escrow and swaps. |

## 1. Before you start

- **Git**
- **Node.js 22.** Check with `node --version`. The app was tested on 22.23.2.
- **pnpm 10 or newer.** Check with `pnpm --version`. pnpm 10 switches itself to the version this repository pins (12.16.1). pnpm 9 stops with `ERR_PNPM_UNSUPPORTED_ENGINE`. If you have pnpm 9 or no pnpm, run:

  ```sh
  npm install -g pnpm@12.16.1
  ```

- About **1.3 GB** of free disk space for dependencies.

## 2. Run it

**macOS or Linux**

```sh
git clone https://github.com/dun999/Console.git conSOLe
cd conSOLe
pnpm install --frozen-lockfile
cp judge/judge.env apps/web/.env.local
pnpm dev
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/dun999/Console.git conSOLe
cd conSOLe
pnpm install --frozen-lockfile
Copy-Item judge\judge.env apps\web\.env.local
pnpm dev
```

Open **http://localhost:3000**. On a test machine the install took about 75 seconds and the server was ready in 2 seconds.

If port 3000 is taken, run `pnpm dev --port 3001` and open http://localhost:3001.

To confirm the server is up, open http://localhost:3000/api/health. You should see:

```json
{"database":false,"solana":false,"coingecko":true,"privy":false,"swapRouter":"jupiter","agentConfigured":false}
```

`false` for database, Solana and Privy is expected because guest mode uses none of them.

## 3. Add optional keys

Open `apps/web/.env.local` in a text editor. Remove the `#` in front of the lines you need, paste your key and save. Then stop the server with Ctrl+C and run `pnpm dev` again.

You can also append a key from the terminal. Replace the placeholder text first:

```sh
# Ask conSOLe through OpenRouter
echo 'OPENROUTER_API_KEY=paste-your-openrouter-key' >> apps/web/.env.local

# CoinGecko Demo key (both lines are needed)
printf 'COINGECKO_PLAN=demo\nCOINGECKO_API_KEY=paste-your-coingecko-demo-key\n' >> apps/web/.env.local
```

| Key | Where to get it | Notes |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | https://openrouter.ai/keys | Tested with the app's default model. Replies take about 15 to 20 seconds. |
| `ANTHROPIC_API_KEY` | https://console.anthropic.com/settings/keys | You can use this instead of OpenRouter. If you set both, the app uses OpenRouter. |
| `COINGECKO_PLAN=demo` and `COINGECKO_API_KEY` | https://docs.coingecko.com/docs/setting-up-your-api-key | Free. Pools and on-chain token data need it. |

After a restart, http://localhost:3000/api/health shows `"agentConfigured":true` when an AI key is set.

## 4. Five-minute tour

1. **Landing page.** Tap **SOL**, **cbBTC**, **USDC** and **JUP**. The rupiah price, artwork and background color change. Tap **EN** to switch to Bahasa Indonesia.
2. **Guest setup.** Tap **Continue as guest**. Try a @handle, which stays on your device and isn't reserved, or tap **Skip for now**. Drag the mode selector between **Safe**, **Balanced** and **Degen**, then tap **Open wallet**.
3. **Wallet**
   - **Financial diary** shows monthly spending by category. Guests see data marked "Sample data".
   - **Learn mode** gives you $1,000 of pretend money to trade at real CoinGecko prices, plus seven short lessons and a **Spot the scam** quiz.
   - **•••** next to the Tokens and Pools tabs lets you paste any public Solana address and view its holdings without signing in.
   - **Send** converts a rupiah amount into the token you'll send.
4. **Invest.** Safe and Balanced list Solana coins without meme coins or stablecoins other than USDC and USDT. Tap **Solana** to see its 1D, 7D, 30D and 1Y chart and market data. With a CoinGecko key, open **Pools**, filter with **All DEXs** and open a pool. Without one, Pools says it needs a key. Change the mode under **Settings → Market mode** to see how the lists change.
5. **Ask** (needs an AI key; without one, the Ask screen says it's off)
   - **What is the price of SOL?** returns a reply with a token card. Tap **Full analysis** for more detail.
   - **Send $2 to @abian** returns a review card with the SOL amount and network fee, marked "Preview only. Sign in to verify and approve."
   - **Jual SOL kalau naik 10%** ("sell SOL if it rises 10%"). Ask replies in Indonesian that price-target orders aren't supported and offers a swap at the current price instead.
   - **Show Solana pools** needs a CoinGecko key.
6. **Settings.** Try the five app themes, display currency, language, **Call protection → Lock for 20s**, **Ask spending limits** and **Reset guest setup**.
7. **Patungan → New pool** opens the shared-goal form. Creating the pool on chain needs sign-in.

Guest mode can't sign or send a transaction.

## 5. Features that need sign-in

Reserving an @handle, sending SOL or USDC, gifts, the Patungan escrow (create, contribute, release and refund), Jupiter swaps and alerts for your holdings all need Privy, Postgres and a Solana RPC. Rather than configuring those, use the live app:

- **https://console.firdanrifaldi.com**. Sign in and Privy creates an embedded Solana wallet. It's Solana mainnet, so funds are real. The new wallet starts empty, and nothing is spent unless you fund it and approve each transaction.
- **Patungan escrow program** `EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N` is on [mainnet](https://explorer.solana.com/address/EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N) and [devnet](https://explorer.solana.com/address/EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N?cluster=devnet).

## 6. Check the code

Run these from the repository root:

```sh
pnpm lint        # about 6 seconds
pnpm typecheck   # about 9 seconds
pnpm test        # about 3 seconds: 93 pass, 14 skipped (they need Postgres or live APIs)
pnpm build       # about 20 seconds
```

**Database tests (Docker).** This adds 5 database-backed tests, for 98 passing:

```sh
docker run -d --rm --name console-judge-pg -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=console_test -p 55432:5432 postgres:17-alpine
export TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/console_test
DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate
pnpm test
docker stop console-judge-pg
```

**Escrow program tests.** These need Rust, Anchor 1.2.0 and the Solana CLI with `solana-test-validator`. They build the program, check that the generated IDL and types match the committed copies, and run release, cancel, expiry and late-release cases on a throwaway local validator. They take about 1 to 2 minutes and spend no real SOL.

```sh
pnpm test:escrow
```

**Browser tests (Playwright).** These use live CoinGecko data, and the pool tests need data CoinGecko only serves with a key. Put your key in `apps/web/.env.local` ([step 3](#3-add-optional-keys)), then run the commands below. With a paid CoinGecko key, 29 pass and 1 is skipped.

```sh
pnpm --filter web exec playwright install chromium
pnpm build
LOCAL_GUEST_ACCESS=1 pnpm e2e
```

## 7. Troubleshooting

| What you see | What to do |
| --- | --- |
| "Needs a CoinGecko API key" | Pools and on-chain token data need a key. Add a free Demo key ([step 3](#3-add-optional-keys)) and restart. |
| "CoinGecko is busy. Retrying shortly…" | The keyless CoinGecko tier is throttled. Wait; the screen reloads by itself, usually within a minute. A Demo key avoids most of this. |
| "Ask is off on this server" or "Ask needs an AI model" | No AI key is set. Add one ([step 3](#3-add-optional-keys)) and restart. |
| Ask says the price feed is rate-limited | Same CoinGecko throttling. Wait a minute and ask again. |
| `ERR_PNPM_UNSUPPORTED_ENGINE` or `ERR_PNPM_BROKEN_LOCKFILE` | Your pnpm is older than 10. Run `npm install -g pnpm@12.16.1`. |
| `EADDRINUSE` or port 3000 busy | `pnpm dev --port 3001` |
| `bigint: Failed to load bindings` in the terminal | Harmless. A dependency falls back to plain JavaScript. |
| No **Sign in** button | Expected. `LOCAL_GUEST_ACCESS=1` keeps localhost in guest mode. |
| A change in `.env.local` does nothing | Restart `pnpm dev`. |
