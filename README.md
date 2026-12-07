# acervus

Price-aware stacking on a Solana Seeker. You sign **once** in Seed Vault: an amount per period, how many periods, and the highest price you will pay. A capped allowance on Solana lets our server pull that amount each period, and it buys only if the CoinGecko price is under your ceiling. Over the ceiling it skips and tells you why. Four screens (Heap is the home screen with a 30-day price chart, your ceiling and a dot per decision; then Plan, History, About), a home-screen widget, local notifications. Built for the Long Tail hackathon, Seeker track.

**Judges: start with [JUDGE_GUIDE.md](JUDGE_GUIDE.md)** (every claim, with the link or command that shows it, and a list of what is NOT proven).

## State, said plainly

- Privacy and terms: https://acervus.ochinimus.app/privacy and /terms. The APK is attached to the GitHub Release.
- **Live now: Solana devnet**, server https://acervus.ochinimus.app, plan period 6 hours so a judge sees many runs in a day. The stable token is "acervus test dollar" (tUSD), a devnet test token, never USDC. A devnet buy is **pull only, no swap**, and every devnet screen says so.
- **Mainnet:** the pull+swap path (Jupiter) is written and its swap half is simulated against live mainnet state ([docs/mainnet-swap-simulation.md](docs/mainnet-swap-simulation.md)). It has **never run with real money**; hard cap 5 USDC per week in code.
- **SKR stacking is blocked until a CoinGecko key exists.** The SKR price comes from CoinGecko's onchain endpoint, which needs a key; the Analyst key has not been claimed. The SKR option exists in the app and server but has not been tested.
- **Seeker Genesis Token perk:** one plan per wallet; a wallet holding a Seeker Genesis Token can run two. Checked on mainnet by the server (`server/src/sgt.ts`), tested in `server/src/planner.test.ts`. Live check with a real holder wallet: the endpoint returns limit 2 for it and limit 1 for the Seeker wallet used for the live plan (which does not hold one).
- The widget and the 15-minute background task are built; they have not been seen firing on the Seeker.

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
| `ACERVUS_NETWORK` | `devnet` (default) or `mainnet` |
| `ACERVUS_PERIOD_S` | devnet only: period length in seconds, 300 to 604800 (mainnet is always a week) |
| `PORT`, `ACERVUS_DB` | listen port, SQLite file |
| `SOLANA_RPC_URL`, `SGT_RPC_URL` | chain RPC for the network; mainnet RPC for the Genesis Token check |
| `TUSD_MINT`, `FAUCET_KEYPAIR`, `EXECUTOR_KEYPAIR` | devnet test token, its mint authority, and the delegatee that pulls |

(`server/.env.example` lists the first five; add the rest by hand.)

## How the CoinGecko API is used

All calls are made by the server, never the app; the key never leaves `server/.env` and `grep -ri x-cg src/` finds nothing. Every call is logged (`GET /api/calls`).
- `/simple/price`: the price at decision time. Older than 10 minutes, or an error, means SKIP "no fresh price"; we never buy blind.
- `/coins/{id}/market_chart`: the 30-day average (the default ceiling) and the 365-day series for the backtest ([docs/RESULTS.md](docs/RESULTS.md)).
- onchain token price and pool liquidity for SKR (needs the key; blocked, see above).
- "Data by CoinGecko", linked, appears wherever data is shown (Plan, Heap, History, About, widget).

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

# expo-kit-wallet

This is an [Expo](https://expo.dev) development-client app template for Solana Mobile wallets. It uses
[@solana/kit](https://www.solanakit.com/) and [@wallet-ui/react-native-kit](https://wallet-ui.dev/) to connect to a
mobile wallet, read account state, and run example wallet actions.

## Technologies

- [@solana/kit](https://www.solanakit.com/)
- [@wallet-ui/react-native-kit](https://wallet-ui.dev/)
- [Expo](https://expo.dev)
- [HeroUI Native](https://heroui.com/docs/native)
- [Uniwind](https://uniwind.dev/) (Tailwind CSS for React Native)

## Included wallet flows

- Connect and disconnect a mobile wallet.
- Read the connected account balance and recent activity for the selected cluster.
- Show the connected wallet's primary `.skr` domain and a "Seeker verified" badge when it holds a Seeker Genesis Token.
- Sign a message with the connected account.
- Sign a memo transaction.
- Sign a Solana Sign-In payload.
- Sign and submit a memo transaction after checking the connected account can pay the transaction fee.

## Get started

1. Install dependencies.

   ```bash
   npm install
   ```

2. Build and run the Android development client.

   ```bash
   npm run android
   ```

This template depends on native modules and `expo-dev-client`, so use a development build instead of Expo Go.

You can start developing by editing the files inside the `src` directory. Expo Router routes live in `src/app`, and
feature code lives in `src/features`.

## Wallet and network notes

- Devnet and Testnet have default RPC URLs. Localhost and Mainnet are disabled until you add an RPC URL in
  Settings > Cluster.
- The `.skr` domain and Seeker Genesis Token lookups always read from mainnet through the public
  `https://api.mainnet-beta.solana.com` RPC, whichever cluster is selected.
- The app asks the selected mobile wallet to approve connection, message signing, sign-in, transaction signing, and
  transaction submission requests.
- The sign-and-send demo creates a Memo Program transaction with the text entered in the app. It checks the wallet
  balance for the estimated fee before submitting.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Solana documentation](https://solana.com/docs): Learn how to build on Solana.
- [Solana Kit documentation](https://www.solanakit.com/): Learn how to use the JavaScript SDK for Solana.
- [Uniwind documentation](https://uniwind.dev/): Learn how to style your app with Tailwind CSS.
- [Wallet UI documentation](https://wallet-ui.dev/): Learn how to build wallet-enabled Solana apps on web and mobile.
