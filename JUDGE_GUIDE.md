# Judge guide: every claim, where to check it (about 5 minutes)

Each row is a claim, then the link, file or command that shows it. Commands need only `curl` (and Node 22+ for the tests). Nothing here needs a key.
What is NOT proven is listed at the bottom, so you do not have to hunt for it.

Latest build: the newest Release at https://github.com/seekdaseek/acervus/releases/latest (every build gets a new patch tag; v1.0.0 is kept as history). Install the APK from there and compare its sha256 with the Release's asset digest.
Live server: https://acervus.ochinimus.app (devnet, plan period 6 hours). Wallet used for the live plan: natX `ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX` on a Solana Seeker, signed through Seed Vault.
Test token: "acervus test dollar" (tUSD), mint `DF5ByiAg86BX1bGFch4wZpRqyxUSmJctbaWnKGAaRURT`. It is a devnet test token, never USDC.

## 1. One signature grants a capped allowance (live, devnet, Seeker)

| Claim | Check |
|---|---|
| The grant is a real transaction, signed once on the Seeker, finalized | [5gzyQ6Fk…](https://explorer.solana.com/tx/5gzyQ6FkPHiVzzBvDBFXRjMTzVBZzAxwNi6iPq4Hp9GN4r1XVcjxBcDCbQEYJPBQDUcCFLPSn2qGdFwYq9MhNVkE?cluster=devnet) or `curl -s https://api.devnet.solana.com -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getSignatureStatuses","params":[["5gzyQ6FkPHiVzzBvDBFXRjMTzVBZzAxwNi6iPq4Hp9GN4r1XVcjxBcDCbQEYJPBQDUcCFLPSn2qGdFwYq9MhNVkE"],{"searchTransactionHistory":true}]}'` shows `confirmationStatus: finalized`, `err: null` |
| The plan is 0.5 tUSD per 6-hour period, 36 periods, so the lifetime total is 18 | `curl -s 'https://acervus.ochinimus.app/api/plan?owner=ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX'` (`weeklyUsdc`, `weeks`, `expiryTs`) |
| The token-level cap is the plan's lifetime total, not unlimited | read the token account's delegate: `curl -s https://api.devnet.solana.com -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getTokenAccountsByOwner","params":["ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX",{"mint":"DF5ByiAg86BX1bGFch4wZpRqyxUSmJctbaWnKGAaRURT"},{"encoding":"jsonParsed"}]}'`. The account with a `delegate` shows `delegatedAmount` 18 right after the grant, and 17.5 after the first pull (18 minus 0.5), then falling by 0.5 per pull. The allowance shrinks as the executor pulls, so the token program itself refuses anything beyond it. |
| The program's first setup step approves its authority for u64::MAX, and we say so | the app's About screen ("How the cap is enforced", tap to open, last paragraph "One thing we do not hide") and `src/features/acervus/about-screen.tsx`; the same transaction then lowers the allowance (row above) |
| Only our executor can pull, one plan amount per period | the delegation account `9eH3MQ91fwS2kRyq5AA3toSxKFJn9DAegAXDgar6Q2sp` ([explorer](https://explorer.solana.com/address/9eH3MQ91fwS2kRyq5AA3toSxKFJn9DAegAXDgar6Q2sp?cluster=devnet)) is owned by the Subscriptions program `De1egAFMkMWZSN5rYXRj9CAdheBamobVNubTsi9avR44` |

## 2. The price gate: buy only under your ceiling, otherwise skip with a reason

| Claim | Check |
|---|---|
| First run bought because SOL was under the ceiling | `curl -s 'https://acervus.ochinimus.app/api/history?owner=ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX'`: decision 1, `BUY`, `under_ceiling`, "SOL was $61.48, under your ceiling $73.58" |
| That buy moved real (test) tokens | pull tx [5pig6hht…](https://explorer.solana.com/tx/5pig6hht5BNYRmyAxzDSJKc1MUEz9eivuyCXJ9m1DnzHUaVhbxgun3ZmPHbgkaxYqfRpfzpbdj956rS2TUXVA4z6?cluster=devnet), finalized, no error; 0.5 tUSD moved from natX into a user-owned stash account |
| The program refuses a second pull in the same period | decision 2 in the same history: `SKIP`, `week_already_pulled` (the program's error 0x190, found by simulating the pull first, so nothing was paid or moved) |
| Scheduled runs happen without anyone touching the app | Dec 7 04:11:39 UTC (06:11 in Chisinau), nobody had the app open: decision 7, `BUY`, `under_ceiling`, SOL $61.39 under the ceiling $73.58, tx [5P3zsdNy…](https://explorer.solana.com/tx/5P3zsdNywpNYXpjXoBjPcgjkKRKrzHgcxt7zxwtjNYN9dv13FvPtbtioEEXgBxP9752opPCcKXtkz92eQtifoGRA?cluster=devnet). `getSignatureStatuses` returns `finalized`, `err: null`, block time 04:11:39 UTC. It is in `/api/history` (ids 1 and 2 are the first manual BUY and the refused SKIP; id 7 is the scheduled run). A run is due every 6 hours: 10:10, 16:10, 22:10 UTC and so on until Dec 16, each listed there with time, price, action, reason and tx. |
| The ceiling default is the CoinGecko 30-day average | `curl -s 'https://acervus.ochinimus.app/api/quote?token=SOL'` returns `priceUsd` and `avg30dUsd`; the app shows both on the Plan screen |
| CoinGecko is called by the server only, the app never holds a key | `curl -s https://acervus.ochinimus.app/api/calls` lists every CoinGecko call (endpoint, status); the app has no key: `grep -ri "x-cg" src/` finds nothing |
| The Heap home screen draws the CoinGecko 30-day SOL price, the ceiling and every decision as a dot (filled = buy, hollow = skip, tap for the reason) | `curl -s https://acervus.ochinimus.app/api/chart?token=SOL` (about 120 points, cached 10 minutes), `src/features/acervus/chart.tsx`, screenshots in `docs/screens/second-pass/` |
| Privacy and terms pages for the store listing | https://acervus.ochinimus.app/privacy and https://acervus.ochinimus.app/terms |
| Attribution is shown wherever data is shown | "Data provided by CoinGecko" link on Plan, Heap, History (`src/features/acervus/*-screen.tsx`) |

## 2b. SKR path (live, devnet, CoinGecko Analyst key)

| Claim | Check |
|---|---|
| The SKR price comes from CoinGecko's onchain endpoint, with a 30-day average from the deepest SKR pool | `curl -s 'https://acervus.ochinimus.app/api/quote?token=SKR'` returns `priceUsd` and `avg30dUsd`; `/api/calls` lists `/onchain/simple/networks/solana/token_price/...`, `/onchain/networks/solana/tokens/.../pools`, and the pool `ohlcv/day` and `ohlcv/hour` calls, all 200 |
| The Heap chart for SKR is drawn from that pool's hourly OHLCV | `curl -s 'https://acervus.ochinimus.app/api/chart?token=SKR'` (about 120 points) |
| A real SKR plan ran: granted, registered, run now, finalized | emulator wallet `6aAyJ2kF...ziV`: decision 14, `BUY`, `under_ceiling`, "SKR was $0.00820, under your ceiling $0.00952", `devnet_pull_only`, tx [3UZjnC5N...](https://explorer.solana.com/tx/3UZjnC5NzdXTPxeLf4zP19fxN9MdhnRmMtZyCDTf8aUKAs7KCjstE8nv2kd8827ZTeHLqCJUFSKSsqrQm5mJCamY?cluster=devnet), `getSignatureStatuses` = finalized, err null; `curl -s 'https://acervus.ochinimus.app/api/history?owner=6aAyJ2kFcXt3JYQyzNtqQADW8F1vbzgAwQ31evGCzziV'` |
| The decision path refuses above the ceiling and above the cap | `POST /api/decide` with `{"token":"SKR","weeklyUsdc":5,"ceilingUsd":0.001}` returns SKIP `over_ceiling`; with `weeklyUsdc` 25000 SKIP `over_cap` (dry runs, nothing moves) |
| Pool depth is read and gates the buy | the same dry run `{"token":"SKR","weeklyUsdc":5}` is a BUY only because the pool depth is known (`no_liquidity_data` otherwise); `server/src/decide.ts`, tests `thin_pool` and `no_liquidity_data` |

## 3. Why the rule is worth having (backtest, not a promise)

| Claim | Check |
|---|---|
| 365 days of CoinGecko SOL data: buying only under the 30-day average cost $83.24 per SOL against $88.46 for plain weekly buying (5.9% lower), buying 24 of 48 weeks, but stacked 1.44 SOL against 2.71 | `node scripts/backtest.ts`, numbers and the table in [docs/RESULTS.md](docs/RESULTS.md), raw series in `docs/backtest-sol-365d.json` |
| The weeks the rule did worse are published | RESULTS.md, "Weeks the rule did worse": Aug 11 to Sep 8 2026, +15% to +37% missed |
| A carry-over variant was tested and rejected | RESULTS.md last section, `node scripts/sensitivity.mjs` |

## 4. Mainnet swap leg: simulated, never executed

[docs/mainnet-swap-simulation.md](docs/mainnet-swap-simulation.md) holds a Jupiter route (5 USDC to wSOL) simulated against live mainnet state from a public USDC-holding account, with the program logs. Rerun: `cd server && npm ci && npm run build && node dist/tools/simulate-swap.js H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS 5`. It prints `"sent": false`.
Code: `server/src/chain/swap.ts`; failure paths (wrong pair, amount, slippage, price off CoinGecko, unknown program, simulation mismatch) are in `server/src/chain/swap.test.ts`.

## 5. Tests

`cd server && npm ci && npm test`: 105 tests, 101 pass, 0 fail, 4 skipped (they need a local validator; `LOCALNET_RPC` set runs them, and the on-chain lifecycle was run that way, see LOG.md "Step 4").
The app type-checks: `npm ci && npx tsc --noEmit`.

## 6. Mobile

| Claim | Check |
|---|---|
| Connect and sign through Seed Vault on a Seeker | `docs/screens/step1-seeker-*.png`, `docs/screens/step5-*.png`, logcat in `docs/seeker-sign-*.txt` |
| The app follows the server's network by itself (no cluster setting to find) | `src/features/acervus/use-acervus.ts`, screenshots `step5-seeker-cluster-mismatch-before.png` and `step5-seeker-devnet-approve-active.png` |
| Notifications are local (expo-notifications), not push | `src/features/acervus/notify.ts` header; README |

## 6b. Who can act on a plan (audit fixes F1 to F3)

| Claim | Check |
|---|---|
| Every call that changes anything (grant-tx, register, run-now, revoke-tx, revoked) needs a sign-in from the wallet it names | `curl -s -X POST https://acervus.ochinimus.app/api/plan/run-now -d '{"owner":"<wallet>"}'` returns 401; with a token for another wallet 403. Tests: `server/src/security.test.ts` |
| The sign-in is a Sign In With Solana message signed by the wallet (domain acervus.ochinimus.app, nonce, expiry); the server verifies the ed25519 signature | `curl -s -X POST https://acervus.ochinimus.app/api/auth/nonce -d '{"owner":"<wallet>"}'` returns the message to sign. Code: `server/src/auth.ts`; the app signs in right after connect (`src/features/acervus/session.ts`) |
| A manual run that skips cannot cost a period its scheduled run | test "a manual SKIP does not cost the period its scheduled run" |
| Register keeps only a plan that matches the delegation record on chain (amount per period, period length, end date) | test "register refuses a plan that differs from the grant on chain"; code `Planner.registerPlan` |
| `/api/history` needs an owner | `curl -s -o /dev/null -w '%{http_code}' https://acervus.ochinimus.app/api/history` prints 400 |
| The release manifest requests no storage or DUMP permission | `aapt dump permissions acervus-<version>-release.apk` on the APK of the latest Release (plugin `plugins/with-strip-permissions.js`) |

Reads are open on purpose: plan, history and heap are readable by anyone who knows the wallet address (`GET /api/plans`, `/api/plan`, `/api/heap`, `/api/history` need only `owner`), the same data that is public on-chain for that wallet. Only the write routes need the sign-in token. This is stated on /privacy. It also means the background job and the widget carry no token. Test: `server/src/security.test.ts` ("token expiry"); live: `docs/proof/read-routes-need-no-token.txt`.

## 7. Seeker Genesis Token perk

| Claim | Check |
|---|---|
| One plan per wallet; a Seeker Genesis Token holder gets two | `curl -s 'https://acervus.ochinimus.app/api/plans?owner=<wallet>'` returns `limit`, `sgt`, `canAdd`. For `4a8o45skRPcyjAdyR8yES215Swvh8uTpZD6KLarhxCJ7` (a wallet that holds one) it returned limit 2, sgt true; for the Seeker wallet used for the live plan (`ASCQRp61...natX`) limit 1, sgt false (it holds none) |
| The server really asks mainnet | `server/src/sgt.ts` (`@solana-mobile/skr-genesis-token`, mainnet RPC whatever the plans' network) |
| The limit holds at grant and at register, each plan has its own heap, run, history and revoke, the scheduler runs both | `server/src/planner.test.ts`, tests named "SGT perk" |
| Not shown: a second plan actually granted on chain by a holder. No holder wallet was available to sign one. |  |

## What is NOT proven (read this)

- The mainnet pull+swap as one transaction has never run, not even in simulation (no mainnet grant exists, no funded wallet). Only the swap half is simulated.
- On devnet a buy is pull-only: tokens move into the user's stash account, nothing is swapped. Every devnet screen says so.
- SKR buys exist on devnet only (pull, no swap). On mainnet the server refuses an SKR buy (`swap_not_built`) and pulls nothing. The thin-pool refusal is shown with live CoinGecko data for the real SKR pool in `docs/proof/thin-pool.txt` (4,641 USDC refused, "would move it about 2.00%, limit 1%"), but only with the per-week cap lifted in a script: on the live server the cap refuses first, because the pool holds about $464k and even 25 USDC moves it 0.011%.
- The background task and widget were seen working on the Seeker in build 1.0.2 (`docs/proof/`): the WorkManager job ran with the app closed, logged `widgetUpdated=true` and the widget on the home screen changed. The first run was forced with `cmd jobscheduler run -f`; the next one started by itself 15 minutes later (`docs/proof/seeker-timer-fire-logcat.txt`). Build 1.0.1 never registered the job for a wallet that already had a plan, which is fixed in 1.0.2. Overnight, with the app untouched for hours after its last open (13:53 to 09:53 next morning), the timer fired 56 times with no failure and the widget updated each time (`docs/proof/seeker-timer-fire-overnight-logcat.txt`); the app process stayed alive, so a cold start of a killed app was only shown with the forced run.
- The live devnet plan is one wallet. It shows the loop works, not that it scales.
