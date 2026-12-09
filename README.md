# acervus

Price-aware stacking on a Solana Seeker. You sign **once** in Seed Vault: an amount per period, how many periods, and the highest price you will pay. A capped allowance on Solana lets our server pull that amount each period, and it buys only if the CoinGecko price is under your ceiling. Over the ceiling it skips and tells you why. Four screens (Heap is the home screen with a 30-day price chart, your ceiling and a dot per decision; then Plan, History, About), a home-screen widget, local notifications. Built for the Long Tail hackathon, Seeker track.

**Judges: start with [JUDGE_GUIDE.md](JUDGE_GUIDE.md)** (every claim, with the link or command that shows it, and a list of what is NOT proven).

## State, said plainly

- Privacy and terms: https://acervus.ochinimus.app/privacy and /terms. The APK is attached to the GitHub Release.
- **Live now: Solana devnet**, server https://acervus.ochinimus.app, plan period 6 hours so a judge sees many runs in a day. The stable token is "acervus test dollar" (tUSD), a devnet test token, never USDC. A devnet buy is **pull only, no swap**, and every devnet screen says so.
- **Mainnet:** the pull+swap path (Jupiter) is written and its swap half is simulated against live mainnet state ([docs/mainnet-swap-simulation.md](docs/mainnet-swap-simulation.md)). It has **never run with real money**; hard cap 5 USDC per week in code.
- **SKR stacking runs on devnet only.** The CoinGecko Analyst key is installed (Dec 7): SKR price from the onchain token-price endpoint, pool depth from the deepest SKR pool, a 30-day average ceiling and the Heap chart from that pool's OHLCV. A real SKR plan was granted, registered, run and finalized on devnet (JUDGE_GUIDE section 2b). Mainnet SKR buys are not built: the server refuses them with `swap_not_built` and pulls nothing. The thin-pool refusal is covered by unit tests only, because the live SKR pool (about $464k) is deep enough for the 25 USDC cap.
- **Seeker Genesis Token perk:** one plan per wallet; a wallet holding a Seeker Genesis Token can run two. Checked on mainnet by the server (`server/src/sgt.ts`), tested in `server/src/planner.test.ts`. Live check with a real holder wallet: the endpoint returns limit 2 for it and limit 1 for the Seeker wallet used for the live plan (which does not hold one).
- The widget and the 15-minute background task work on the Seeker as of build 1.0.2 (logcat and screenshots in `docs/proof/`). Build 1.0.1 did not register the job for a wallet that already had a plan; update to 1.0.2.

## Setup

App (Expo, React Native, native Android only):

```
npm ci
npx expo prebuild --platform android      # android/ is generated and git-ignored
python3 scripts/apply-release-signing.py  # only for a signed release, keys stay outside the repo
cd android && ./gradlew assembleRelease
```

Server (Node 22.13+, no native build): `cd server && npm ci && npm test && npm start`. Configuration is environment variables only. The names (set them in `server/.env`, never commit it):

| Name | Meaning |
|---|---|
| `COINGECKO_API_KEY`, `COINGECKO_PLAN` | the key (held by the server only) and `demo` or `pro` |
| `COINGECKO_KEYLESS=1` | dev only: use the keyless public endpoint |
| `SESSION_SECRET` | optional: HMAC key for sign-in tokens (random per start when unset) |
| `ACERVUS_AUTH_DOMAIN` | optional: the domain the wallet signs in to (default acervus.ochinimus.app) |
| `ACERVUS_NETWORK` | `devnet` (default) or `mainnet` |
| `ACERVUS_PERIOD_S` | devnet only: period length in seconds, 300 to 604800 (mainnet is always a week) |
| `PORT`, `ACERVUS_DB` | listen port, SQLite file |
| `SOLANA_RPC_URL`, `SGT_RPC_URL` | chain RPC for the network; mainnet RPC for the Genesis Token check |
| `TUSD_MINT`, `FAUCET_KEYPAIR`, `EXECUTOR_KEYPAIR` | devnet test token, its mint authority, and the delegatee that pulls |

(`server/.env.example` lists the first five; add the rest by hand.)

## Who can act on a plan

The wallet signs one Sign In With Solana message right after connecting (domain acervus.ochinimus.app, a server nonce, an expiry). The server checks the ed25519 signature and returns a token, valid 4 hours and bound to that wallet. Grant, register, run now and revoke all need it; a token for wallet A is refused for wallet B. Register also compares the plan with the delegation record on chain (amount per period, period length, end date) and refuses a mismatch, so the price ceiling can only be set by the wallet that signed the grant. A manual run that skips does not use the period up, only a landed pull does. Tests: `server/src/security.test.ts`, `server/src/auth.test.ts`. Optional `SESSION_SECRET` keeps tokens valid across a server restart; without it the app signs in again.

## How the CoinGecko API is used

All calls are made by the server, never the app; the key never leaves `server/.env` and `grep -ri x-cg src/` finds nothing. Every call is logged (`GET /api/calls`).
- `/simple/price`: the price at decision time. Older than 10 minutes, or an error, means SKIP "no fresh price"; we never buy blind.
- `/coins/{id}/market_chart`: the 30-day average (the default ceiling) and the 365-day series for the backtest ([docs/RESULTS.md](docs/RESULTS.md)).
- onchain token price, pool liquidity and pool OHLCV for SKR (devnet decision path tested end to end; mainnet SKR swap not built).
- "Data provided by CoinGecko", linked, appears wherever data is shown (Plan, Heap, History, About, widget).

## How Solana Mobile is used

- Mobile Wallet Adapter and Seed Vault: connect and sign the one grant transaction, and the revoke. `authorize` is called fresh inside each session.
- Seeker Genesis Token: second plan (above).
- Native Android only. The home-screen widget is native (Kotlin). Notifications are local (expo-notifications); there is no push server.
- Proven on a Seeker (Seed Vault) and on an emulator with a non-Seed-Vault wallet; see `docs/screens/` and JUDGE_GUIDE section 6.

## What came from earlier work

New from Dec 1: the CoinGecko price gate, the stacking plan, buy/skip logic, the heap, the widget, the backtest, SKR mode, the plan perk. Reused from github.com/seekdaseek/nuntius: the capped-delegation approach and the copied chain layer (`server/src/chain/mandate-chain.ts`, `allowance.ts`, `tx.ts`) on the Solana Subscriptions program `De1egAFMkMWZSN5rYXRj9CAdheBamobVNubTsi9avR44`. The app starts from the untouched `solana-mobile` expo-kit-wallet template (first commit).

## Screens

Before and after the design pass: `docs/screens/before/` and `docs/screens/after/`; reasoning in [docs/DESIGN.md](docs/DESIGN.md).

AI assistance: this project was built with Claude Code as a coding assistant.

## Troubleshooting

- **Seed Vault signing times out or the Approve button stays on screen** (log line `sign_transaction returned error f57e1007` from the Seed Vault trusted app): restart the Seeker, then retry. We hit this on 2026-12-06 with several apps and accounts; a restart cleared it. Details, versions and logs: [docs/seed-vault-f57e1007.md](docs/seed-vault-f57e1007.md). Root cause unknown.

## Credit

Built on the solana-mobile `expo-kit-wallet` template (the first commit in this repo is that template, untouched).

## Releases
The signed release APK (v1.0.5, universal arm64-v8a + x86_64) is attached to the newest GitHub Release: https://github.com/seekdaseek/acervus/releases/tag/v1.0.5 (also https://github.com/seekdaseek/acervus/releases/latest). Every new build gets a new patch tag (v1.0.1, v1.0.2, ...); older tags and their APKs are kept as history and never moved.

**x86_64 emulator check (1.0.5).** The same workflow passed on the 1.0.5 Release asset (run 48261873261: `primaryCpuAbi=x86_64`, process alive after 20 s, no `UnsatisfiedLinkError` or `FATAL EXCEPTION`); files in `docs/proof/x86_64-emulator-1.0.5/`. 1.0.5 only changes the attribution text to "Data provided by CoinGecko".

**x86_64 emulator check (1.0.4).** The 1.0.4 APK is universal (arm64-v8a and x86_64). The GitHub Actions workflow `.github/workflows/x86-emulator.yml` (manual trigger, ubuntu-latest with KVM) installed the Release asset on an x86_64 Android 14 emulator, launched it, waited 20 s and checked the process and logcat. Run 48099245383: device abi x86_64, `primaryCpuAbi=x86_64`, process alive, no `UnsatisfiedLinkError` or `FATAL EXCEPTION`, and the app drew its Connect screen. The report, logcat and screenshot are in `docs/proof/x86_64-emulator/`. What this proves: the app installs and runs on x86_64. What it does not: the wallet flow on x86_64. That flow is the same JavaScript, proven on arm64 and on the Seeker (connect, sign-in and grant on the Seeker; the second wallet's grant and the over-ceiling skip in `docs/proof/`). The emulator run did not connect a wallet.

