# conSOLe

conSOLe is a Solana wallet for friends who split costs, send gifts and plan purchases in Indonesian rupiah. Open Markets to check a price, then sign in to send money, start a Patungan pool or review a trade. The interface supports English and Bahasa Indonesia. Some server messages and transaction details are still in English.

**Try it:** [live app](https://console.firdanrifaldi.com) on Solana mainnet · [judge guide](judge/README.md) to run it locally in about five minutes with no sign-in or keys · [Patungan escrow program](https://explorer.solana.com/address/EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N) on Solana Explorer

[Run locally](#run-locally) · [Architecture brief](ARCHITECTURE.md) · [Demo outline](docs/demo.md)

<p align="center">
  <img src="docs/markets.png" width="24%" alt="conSOLe market price in rupiah">
  <img src="docs/wallet.png" width="24%" alt="Monochrome guest wallet with Tokens and Pools tabs">
  <img src="docs/brief.png" width="24%" alt="SOL price chart and market data in the purple theme">
  <img src="docs/pools.png" width="24%" alt="Solana liquidity pools in Balanced mode">
</p>

These browser captures show live quotes at the time of capture. The app loads current market data separately.

## First visit

<p align="center">
  <img src="docs/welcome.png" width="28%" alt="Privy sign-in and guest options">
  <img src="docs/handle.png" width="28%" alt="A guest can try a handle on their device">
  <img src="docs/mode.png" width="28%" alt="Safe, Balanced and Degen on the mode selector">
</p>

1. Choose **Sign in** on the landing page to open Privy, or **Continue as guest** to go straight to the handle step. Without a public Privy app ID, only the guest option is available.
2. Claim a unique @handle. Guests can try a name locally or skip this step. A guest name never reserves a handle.
3. Tap or drag the mode selector, then select **Open wallet**. The selector supports arrow keys, Home and End. Existing members who already have a handle start at the mode step.

The account stores the selected mode in Postgres. Guest choices stay in the current browser. **Settings → Reset guest setup** clears the preview name and mode. The private API requires a claimed handle and a mode before wallet actions become available.

## Wallet

**Tokens** shows token balances. **Pools** shows open Meteora positions and unclaimed fees, plus Patungan contributions for signed-in users. Signing in loads the connected wallet automatically. Guests can tap **•••** beside the tabs to look up a public Solana address in read-only mode. Tap **Close** to stop viewing it.

### Financial diary and call protection

<p>
  <img src="docs/diary.png" width="26%" alt="Guest spending example with a monthly category chart">
  <img src="docs/call-lock.png" width="26%" alt="Simulated call warning with 20 seconds remaining">
</p>

**Wallet → Financial diary** shows monthly spending and income for the last 12 months in Jakarta time. Tap a category to see its payments. Signed-in accounts use confirmed transfers, gifts, Patungan contributions, refunds and payouts recorded by this app. Swaps, pool goals, fees and outside deposits are excluded. Guests see labeled examples.

Run `pnpm db:migrate` before serving the new version. Migration 004 adds a field for fiat estimates and an index for monthly queries. The diary uses quote-time values when available and labels conversions using current rates. It can read older transfer, gift, contribution and refund receipts with a recognizable IDR or USD estimate. Earlier pool releases lack a reliable recipient record in the activity feed and are excluded.

**Notifications → Market alerts** checks the five largest non-cash tokens in the wallet every two minutes. It shows trades in the last 24 hours of at least $10K or 0.5% of the deepest pool's liquidity, a top 10 that holds half the supply or more, and mint or freeze authority the issuer kept. Pools are measured by their SOL, USDC or USDT side, so a spam token with inflated liquidity cannot stand in for SOL's market.

The wallet balance shows what the current holdings were worth 7 and 30 days ago at CoinGecko's daily prices. It ignores trades and transfers in between, so it is not profit or loss. In the diary, SOL, BTC and JUP payments show what the same amount is worth today. Older payments without a recorded rate use CoinGecko's price on that day and say so.

On the swap review screen, a paid CoinGecko plan adds the token's live price from the [CoinGecko WebSocket stream](https://docs.coingecko.com/websocket) and warns when it has moved 2% or more since the quote. The server holds one stream connection and relays prices to browsers, so the key stays server-side.

**Settings → Call protection** lets you lock the wallet for 20 seconds. The [Android and iOS hosts](docs/mobile.md) also trigger the warning when they detect a call and keep it open until both the call and the countdown have ended. Browser detection depends on audio interruption events and can miss calls.

## Explore markets

Open **Invest** to browse tokens or **Invest → Pools** to compare DEX pools. The label beside the Invest heading shows the current mode. After onboarding, change it under **Settings → Market mode**, alongside currency and language. The mode filters discovery and leaves existing holdings visible.

| Mode | Crypto | Solana DEX pools |
| --- | --- | --- |
| Safe | Top 10 eligible coins by market cap. Meme coins, stablecoins other than USDC and USDT, and tokenized funds are left out | Both mints in the top 10, at least $1M in liquidity |
| Balanced (default) | Top 25 eligible coins by market cap, with the same exclusions as Safe | Both mints in the top 25, at least $100K in liquidity |
| Degen | Paginated markets, name or ticker search, and direct Solana mint lookups | Top, new, trending and screened pools, plus pair and address search |

Rankings use CoinGecko’s Solana ecosystem category, keeping SOL and coins with a Solana mint. Meme coins come from CoinGecko's `meme-token` and `solana-meme-coins` categories. Safe and Balanced also drop the `stablecoins` and `tokenized-products` categories except USDC and USDT. The category lists refresh every six hours. Without a CoinGecko key they come from a saved snapshot, `apps/web/lib/server/category-snapshot.json`, and keyed servers fall back to it when CoinGecko fails. Refresh it with `pnpm --filter web categories:snapshot`. Safe and Balanced start with SOL pairs and check both mints against the selected ranking. Token details show pools for the selected mint. Wrapped SOL represents SOL in DEX pairs. The filters cannot guarantee safety.

On **Crypto**, **Show** switches between market cap, **Trending**, **Top gainers** and **Top losers**. Safe and Balanced sort their own list by 24-hour change and mark the coins that appear in CoinGecko's trending searches. Degen uses CoinGecko's trending search and top gainers and losers across the top 1,000 coins, keeping those with a Solana mint. **Pools → Screened** in Degen uses CoinGecko's Megafilter for trending Solana pools with a GT Score of 75 or more, a CoinGecko listing, at least $50K in liquidity and $25K in 24-hour volume. Token security also shows the share of supply in the ten largest wallets.

Use **All DEXs** to filter by venue. Sort the current page by volume, liquidity, estimated gross fees or the ratio of estimated fees to liquidity. Each sort omits pools missing the selected metric.

Stocks and ETFs use the Solana-mapped xStocks category and CoinGecko's tokenized ETF category, including SPYX and QQQX when listed. Wrapped duplicates are excluded and Safe omits TQQQX. These are token prices and market caps. Viewing an instrument does not enable a trade. Existing wallet, country, eligibility and signing checks still apply.

**Swap ↗** opens Jupiter with the selected Solana mint for external swaps. Supported signed-in trades use conSOLe’s review flow. **Deposit ↗** opens the pool on a supported DEX. Check both mints, pool address and terms before signing at the venue. Other pools have a copyable address and a GeckoTerminal link.

## Learn mode

Many people lose money in crypto because blockchains feel too complex to understand, so a fake support call or a "guaranteed profit" group sounds believable. **Learn mode** lets anyone build market sense before risking real money. Open it from **Invest → Learn** or the card on the wallet screen. Guests can use it too.

- **Practice balance.** You start with $1,000 of pretend money, shown in your currency. Buy and sell coins from your market mode at real CoinGecko prices, or at the live stream price when the plan includes it. Every practice trade pays a 0.3% fee, like a DEX swap. The card shows profit or loss, an equity line and the maximum drawdown, the largest fall from your best balance.
- **Practice on token pages.** Turn this on to add a practice ticket to every listed coin in Invest.
- **Crypto from scratch.** Seven short lessons cover what a blockchain is, seed phrases, guaranteed-profit and fake-support scams, fake tokens and rug pulls, pump-and-dump whales, and volatility. Several link to the matching feature: call protection, token safety data and whale questions in Ask.
- **Spot the scam.** A five-question quiz explains each answer.

The practice book is a zustand store saved in the browser's local storage. It never reaches the server or the wallet. **Reset practice** starts over.

## Ask conSOLe

<p align="center">
  <img src="docs/ask.png" width="24%" alt="Ask conSOLe with suggested prompts">
  <img src="docs/chat.png" width="24%" alt="SOL price and follow-up actions">
  <img src="docs/dexmenu.png" width="24%" alt="Exchange picker in Invest">
  <img src="docs/pool.png" width="24%" alt="Orca pool detail with chart and deposit link">
</p>

Ask is an AI agent. It reads the whole conversation, calls server tools for market data, pools, your wallet and drafts, and writes every reply itself. **Are whales dumping SOL?** checks large trades on the token's deepest SOL, USDC or USDT pool. **What's trending?** stays inside the market mode. For questions the other tools cannot answer, such as Bitcoin dominance or a coin on another chain, Ask writes a short read-only script that runs in [CoinGecko's MCP server](https://docs.coingecko.com/docs/mcp-server). Those answers carry a **Data by CoinGecko MCP** mark. In Safe and Balanced, Ask never suggests meme coins: the server removes them from MCP results and market lists, and labels one the user names. Start with **What is the price of SOL?** or tap **Ask conSOLe** on a token or pool, then follow up in your own words. Token and pool cards under a reply link to the full analysis. The conversation stays in memory across tabs until a new chat, page reload or account switch. Guests can ask about markets and preview drafts. Every transaction needs a separate review and wallet signature.

### Wallet requests

<p align="center">
  <img src="docs/payment.png" width="31%" alt="SOL payment with an estimated fee and editable limits">
  <img src="docs/patungan.png" width="31%" alt="Three-month Patungan with separate invitee and recipient">
  <img src="docs/allocation.png" width="31%" alt="Editable SOL and USDC target weights">
</p>

Try a complete instruction, or start in **Patungan → Create with Ask conSOLe**. Ask asks for a missing amount, recipient or deadline instead of guessing. Sending a new message replaces a draft that is still waiting for review. Guest drafts use public prices and cannot resolve private accounts or submit transactions.

| Message | What Ask prepares |
| --- | --- |
| Send $2 to @abian | A SOL transfer for the dollar value. Specify USDC to send that token instead. Check the resolved destination at review. |
| Kirim Rp50.000 ke @abian | A rupiah-denominated payment in SOL, rounded down to whole lamports. |
| Create a $100 Patungan for three months and invite @abian | A fixed USDC goal with a Jakarta calendar deadline. The creator receives the payout by default. Invitees see the pool in Patungan after confirmation. No contribution is made by creating a pool. |
| Contribute $5 to Patungan "Dinner" | A USDC contribution to a uniquely matching pool. Release, cancel and refund actions check eligibility before review. |
| Allocate $100 conservatively | An editable example of 80% USDC and 20% SOL. Signed-in users see a single proposed swap for the difference. A specified budget uses a proportional slice of available SOL and USDC unless the request names the source. With no budget, Ask considers the available SOL and USDC balance after reserving 0.01 SOL for fees. Other holdings stay untouched. |
| My balance, my Patungan or recent activity | A signed-in wallet summary. |

The allocation preset is independent of market mode. SOL prices move and [USDC can diverge from its target](https://www.circle.com/legal/usdc-risk-factors). Prices and target amounts are estimates before swap costs.

Use **Edit limits** in a draft or **Settings → Ask spending limits** to lower the per-action and rolling 24-hour limits. Zero disables positive spending. Limits apply to the quoted principal of Ask payments, gifts, contributions and trades. Pool goals, escrow releases, network fees, account rent, manual screens and external venues are outside this allowance. Postgres serializes reservations per member at submission. A second signature for a linked sell does not reserve the same plan again.

A draft estimates [one Solana signature](https://solana.com/developers/docs/core/fees) per transaction. Review uses [getFeeForMessage](https://solana.com/developers/docs/rpc/http/getfeeformessage) and simulation to check the actual message and display its estimated network fee and SOL debit. Cancel discards an unsubmitted proposal. Each transaction requires explicit wallet approval.

### Market research

**Full analysis** shows price changes, position in the daily range, volume relative to market cap, available pool data and dated [CoinGecko Insights](https://docs.coingecko.com/reference/insights). Contract-only lookups use USD and can lack global rankings or news.

In a pool conversation, **Pool analysis** compares rolling 24-hour volume to the previous seven complete UTC days when available, explains fees and shows scores for both contracts when reported. Some venues also report recent liquidity additions and withdrawals. Drag across a price chart or use arrow keys to read the price and timestamp. Pool and contract charts also show interval volume when available.

[GT Score](https://support.coingecko.com/articles/4338257779-what-is-the-gt-score-how-is-the-gt-score-calculated) appears where the token contract has a score. Compare within the same chain. The SOL score refers to wrapped SOL. Gross fee estimates multiply the last 24 hours of trading volume by the current reported fee percentage divided by 100. The [pool API](https://docs.coingecko.com/reference/pool-address) can omit fee tiers. Missing values remain unavailable. The estimate covers the entire pool before protocol fees and cannot establish individual LP yield or APY.

## Run locally

To try the app as a guest with no keys, follow the [judge guide](judge/README.md).

Use Node 22.23 or later in the Node 22 series and pnpm 12.16.1. pnpm 10 or newer switches to 12.16.1 by itself. From the workspace root, run the following commands.

```sh
pnpm install --frozen-lockfile
test -f apps/web/.env.local || cp .env.example apps/web/.env.local
chmod 600 apps/web/.env.local
git config core.hooksPath .githooks
pnpm dev
```

[Markets](http://localhost:3000/) uses CoinGecko's rate-limited public API by default. It shows a retry action when prices are unavailable. CoinGecko refuses its onchain endpoints without a key, so pools, token security and GT Score need a Demo or Pro key, and those screens say so. When CoinGecko throttles the server, the app pauses CoinGecko calls for the wait it asks for, and Invest screens retry by themselves. [Health](http://localhost:3000/api/health) reports the database, RPC and price checks separately from whether credentials exist. A working public page does not establish that the wallet or trades work.

Select a token on [the homepage](http://localhost:3000/) to change its price, artwork and background color. [Open the app](http://localhost:3000/app) to use the wallet, Patungan, Invest and Ask. The app keeps the address at `/app` and supports browser Back and Forward between screens.

Public market research is available before sign-in. To skip Privy initialization entirely on localhost or loopback addresses, set `LOCAL_GUEST_ACCESS=1` in `apps/web/.env.local` and restart the server. Private account data and transactions still require authentication. Set the flag to `0` and restart to enable configured sign-in. The app name defaults to conSOLe and can be set with `NEXT_PUBLIC_APP_NAME` before building.

For private screens, supply the relevant settings in `apps/web/.env.local`. Run `pnpm db:migrate` for new and existing Postgres databases and restart the app. Numbered SQL scripts run in order. Migration 002 adds market mode. Migration 003 adds personal spending limits and reservation timestamps for Ask. Rebuild after changing any public environment variable.

| Feature | Configuration |
| --- | --- |
| Markets | Set `COINGECKO_PLAN=pro` for Analyst or `demo` for Demo, and supply `COINGECKO_API_KEY` server-side. The public option sends no key. Use a Pro key for the full onchain and Insights experience. |
| Account | Set `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `DATABASE_URL` and `SOLANA_RPC_URL`. Enable email, Google, embedded Solana wallets and external wallets in Privy. Allow the app origin. |
| Network | Use a Solana mainnet HTTPS RPC. The public mainnet endpoint refuses requests from websites, so point `NEXT_PUBLIC_SOLANA_RPC_URL` at the app's own `https://<your-domain>/api/rpc`. It forwards read and simulate calls to `SOLANA_RPC_URL`, keeps that key on the server and refuses broadcasts. Set `NEXT_PUBLIC_SOLANA_WS_URL` when the RPC URL has no WebSocket of its own. |
| Swaps | Mainnet swaps route through Jupiter's keyless Swap API. `JUPITER_API_KEY` is optional and only raises its rate limit. On devnet, set `DEVNET_ROUTER_KEY` to a funded desk wallet that fills SOL and USDC swaps at the CoinGecko price. It is ignored unless the USDC mint is a test mint and the RPC reports the devnet genesis hash. |
| Ask | Set `OPENROUTER_API_KEY` (and optionally `OPENROUTER_MODEL`, which must support tool calls), or `ANTHROPIC_API_KEY` with `ANTHROPIC_MODEL`. The model receives the conversation and the tool results, including any names or addresses the user typed. Without a key, the Ask screen says that Ask is off and how to turn it on. The rest of the app still works. |
| Patungan | Set `NEXT_PUBLIC_ARUNIKA_PROGRAM_ID` only after an authorized deployment matching the shared IDL. |
| Region off Vercel | Set `GEOIP_COUNTRY_DB` to a country `.mmdb` file such as the free [DB-IP Lite](https://db-ip.com/db/download/ip-to-country-lite) (CC BY 4.0, refreshed monthly). The app reads the visitor IP from `X-Real-IP`, so the proxy must overwrite that header with the client address. Without either Vercel or this file, tokenized stocks stay disabled. |
| Scheduled cleanup | Set a private `CRON_SECRET`. The Vercel schedule calls `/api/cron/sync-orders` daily at 03:00 UTC to clear expired rate-limit buckets and cached prices. |

Keep all secrets out of public variables, URLs, screenshots and Git. The pre-commit hook runs the environment guard and Gitleaks locally or via Docker. The workflow in `.github/workflows/checks.yml` also checks Git history. A deployment should use `apps/web` as the project root with access to workspace files and secrets supplied by the hosting platform.

## How it fits together

```mermaid
flowchart LR
  UI[Next.js interface] -->|access token| API[Next.js routes]
  UI <-->|login and signing| Wallet[Privy or connected wallet]
  API <-->|prices and metadata| CG[CoinGecko]
  API <-->|members and activity| DB[(Postgres)]
  API -->|instruction text| AI[Claude]
  API <-->|swap and order requests| JUP[Jupiter]
  API <-->|balances and signed transactions| RPC[Solana mainnet]
  RPC --- Pool[Patungan program]
```

- `apps/web/app` holds routes, the public page and the responsive stylesheet. `components` holds the wallet screens and the shared review step.
- `apps/web/lib/server` holds provider clients, transaction preparation, validation and persistence. `apps/web/migrations` defines the Postgres schema used by Drizzle.
- `packages/shared` holds shared types, Zod schemas, amount conversions and the Anchor IDL. `programs/arunika` holds the Rust escrow program.

## How CoinGecko API is used

| API v3 endpoint | Product use |
| --- | --- |
| `simple/price` | IDR, USD, selected currencies, changes over 24 hours, source timestamps, transfer estimates, pool goals and quote checks |
| `simple/supported_vs_currencies` | Currency choices supported by both CoinGecko and the formatter |
| `coins/markets` | Ranked markets, tokenized equities and ETFs, 7-day sparklines, volume, supply, price ranges and performance |
| `search` and `insights` | Degen ticker search and market news by coin ID |
| `onchain/networks/solana/tokens/{address}`, `/info` and `/pools` | Contract quotes, holder and security signals, GT Score and token pools |
| `onchain/networks/solana/pools`, `new_pools`, `trending_pools`, `onchain/search/pools` | Live DEX discovery and pool search on Solana |
| `onchain/networks/solana/pools/{address}` and `pools/multi/{addresses}` | Reserves, liquidity, trade counts, fees, volume and pool age |
| [Pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) and [token OHLCV](https://docs.coingecko.com/reference/token-ohlcv-token-address) | 1, 7 and 30 day close prices and volume, with a full-week check for comparisons |
| [Pool liquidity events](https://docs.coingecko.com/reference/pool-liquidity-events-contract-address) | Up to 20 recent changes for Solana PumpSwap and Meteora DAMM v2 pools when reported |
| `coins/list?include_platform=true` and `coins/{id}` | Wallet mint lookup and asset contract resolution |
| `coins/{id}/market_chart` | 1, 7, 30 and 365 day charts |
| `onchain/simple/networks/solana/token_price/{addresses}` and `exchange_rates` | Pricing by mint and conversion for assets missing a CoinGecko ID. Requires a Demo or Pro key. |
| `coins/markets?category=` for `meme-token`, `solana-meme-coins`, `stablecoins` and `tokenized-products` | Mode filters for Safe and Balanced and for Ask |
| `search/trending` and `coins/top_gainers_losers` | Trending, top gainers and top losers. Top movers and up to 30 trending coins need Analyst |
| `onchain/pools/megafilter` | Screened Degen pools. Analyst |
| `onchain/networks/solana/tokens/{address}/top_holders` | Top 10 share in token security and alerts. Analyst, beta |
| `onchain/networks/solana/pools/{address}/trades` | Whale trades in Ask and market alerts |
| `coins/{id}/market_chart/range` and `coins/{id}/history` | Holdings 7 and 30 days ago, and diary payments without a recorded rate |
| [WebSocket](https://docs.coingecko.com/websocket) `CGSimplePrice` | Live price on the swap review screen. Paid plans |
| [MCP server](https://docs.coingecko.com/docs/mcp-server) `execute` and `search_docs` | Ask's open market questions, marked **Data by CoinGecko MCP**. Uses the keyless server; `COINGECKO_MCP_URL` overrides it |

The server uses the [CoinGecko REST API](https://docs.coingecko.com/reference/introduction). It coalesces overlapping requests, caches by plan and query and observes rate limits. `PRICE_TTL_SECONDS` controls quote caching. The public selector refreshes every minute. If only part of a portfolio can be priced, the total is labeled accordingly. Trading checks reject unavailable or stale references. Prices link to [Data provided by CoinGecko](https://www.coingecko.com).

## How Solana is used

| Flow | What happens |
| --- | --- |
| Wallet | The server checks the Privy access token and obtains a linked Solana address. The account can claim a unique handle. Holdings include native SOL and both token programs. |
| Send and receive | The recipient can be a handle, saved contact, .sol domain or address. The sender reviews the destination and signs. Receive shows the address and a QR code. |
| Direct gifts | The wallet sends an existing balance or offers a separate purchase first. The subsequent gift requires another review and signature. |
| Patungan | The creator fixes a USDC goal, recipient and deadline. The program controls a separate vault per pool. The creator can release once the goal is met. After the deadline anyone can release a funded pool, so it never depends on the creator's keys, and the payout still only goes to the recipient's USDC account. Contributors can reclaim their own deposits after cancellation or an unsuccessful deadline. |
| Invest | Jupiter Swap V2 handles purchases and sales against USDC. The server checks quoted input, output and implied price against CoinGecko. |
| Ask | The model answers through tools and drafts at most one transaction per reply. The server prices every draft, enforces your limits and accepts only recipients and invitees the user typed, so tool data can never choose a destination. Buys, sells and swaps fill at the current routed price; price targets, take profit and stop loss are declined. The review card shows what the server built, and the wallet signs only that. |

conSOLe requests wallet signatures for each transaction. The server simulates before review and checks the message digest and wallet signature before submission. A prepared request expires after 75 seconds. If confirmation times out, inspect the wallet and [Solana Explorer](https://explorer.solana.com/) before attempting another payment. The app does not automatically replay ambiguous submissions.

The escrow program address in this source tree is `EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N`. It is deployed under that ID on [Solana mainnet](https://explorer.solana.com/address/EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N) and [devnet](https://explorer.solana.com/address/EqdNkDenDoG3RKofP5o5rDA1yVY6LrRt5Fn7R8JqcQ4N?cluster=devnet). The validator tests below cover release, late release by a non-creator, cancellation, expiry and rejection cases, and the devnet deployment has been exercised end to end with test USDC. The IDL is included as source for reproducible client builds. The private deployment key is excluded from the repository. A fresh checkout can run the validator tests without that key. Deployment under a different ID requires updating the Rust declaration, Anchor configuration, IDL, generated types and environment together.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter web exec playwright install chromium
pnpm e2e
```

- For the database integration tests, set `TEST_DATABASE_URL` to a dedicated database whose name ends in `_test`. Run `DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate` followed by `pnpm test`.
- `pnpm test:escrow` runs Anchor's SBF build, compares the generated IDL and types, and starts a disposable validator for release, late release by a non-creator, cancellation, expiry and rejection cases. Requires Rust, Anchor 1.2.0 and the Solana CLI including the test validator. No mainnet spend is involved.
- `pnpm test:markets` checks the configured provider using real requests, including xStocks. The mint fallback test runs only on keyed plans. Public mode spaces requests out over about two minutes. A keyed plan is recommended.
- `pnpm test:parser` is an opt-in evaluation of 30 English and Indonesian instructions. It consumes Anthropic API credits and makes no transactions. Ordinary tests skip live API evaluations.
- `PLAYWRIGHT_CHANNEL=chrome pnpm e2e` uses an installed Chrome. Public tests cover English and Indonesian navigation, asset selection, attribution, price errors, unauthorized requests and widths from 320 to 1920 pixels. Set `LOCAL_GUEST_ACCESS=1` in the command environment for the full guest path, including drag and keyboard selection, mode persistence, navigation motion, DEX charts and market briefs. These checks use live CoinGecko data.

## Design

The landing page and first-time setup keep their changing colors. Once you open your wallet, **Settings → App theme** offers Monochrome (default), Purple, Green, Orange and Blue. Your choice applies immediately across tabs, including the market mode selector, and stays in this browser on this device. Token and provider logos keep their original colors.

<p align="center">
  <img src="docs/settings.png" width="31%" alt="Five theme swatches in Settings">
  <img src="docs/purple.png" width="31%" alt="Guest wallet in purple">
  <img src="docs/purple-payment.png" width="31%" alt="A purple outgoing message with a transfer preview">
</p>

The wallet takes cues from [PayPal’s mobile dashboard](https://newsroom.paypal-corp.com/2021-10-04-Exploring-the-New-PayPal-App). The balance card and payment shortcuts come first. A fixed navigation bar leaves room for the chat composer and the device safe area. Desktop centers the same 430 px layout on black.

The landing page uses Plus Jakarta Sans. First-time setup uses Barlow Condensed for display headings. Inside the app, locally hosted Plus Jakarta Sans uses sentence case, dark primary text and gray supporting text. Tabular figures help align prices. Ask places your messages on the right in the selected accent and replies on the left in light gray. Transaction cards use the full chat width for amounts, fees and review actions. The sunrise and wallet artwork are SVGs in [Pocket.tsx](apps/web/components/Pocket.tsx). The theme picker supports arrow keys and the app respects reduced motion.

Design references included Figma's writing on [web typography and color](https://www.figma.com/blog/updating-our-web-system-for-a-new-era/), [UI3 navigation and labeling](https://www.figma.com/blog/our-approach-to-designing-ui3/) and [shared accessible components](https://www.figma.com/blog/figma-pattern-library/).

## Release limits

- The app runs at [console.firdanrifaldi.com](https://console.firdanrifaldi.com) on Solana mainnet with sign-in, Postgres and the escrow program. Member flows have been tested on mainnet up to signing and on devnet end to end. No funded mainnet transaction has run on production yet. There has been no independent security audit. Resolve outstanding dependency advisories before handling real funds.
- No rupiah deposit or withdrawal service is included. Funding uses Solana transfers. Users pay their own SOL fees and any token account rent. The wallet links to SOL purchases when low.
- The app requires a supported region and eligibility confirmation for tokenized stocks. It blocks missing region data, the US, Canada, Australia, the UK and other restricted countries. `LOCAL_TEST_COUNTRY` is for development only. Off Vercel, the region comes from `GEOIP_COUNTRY_DB`. Review the [issuer restrictions](https://xstocks.com/partner) before launch. The geographic check alone does not establish eligibility.
- Default Ask ceilings are USD 100 per action and USD 300 per rolling 24 hours. Every swap still needs a review and a wallet signature.
- Direct gifts require an existing recipient wallet. Claim links, Blinks, X handle resolution and alerts remain outside this implementation.
- Each funded test requires explicit owner approval. No public license has been selected.
