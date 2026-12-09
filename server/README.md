# acervus server

Node 22.13+ / TypeScript, no native deps (SQLite is `node:sqlite`). The app talks only to this server; the CoinGecko key lives only here.

## Environment (an `.env.example` with these names is owed, see LOG.md)

| var | default | meaning |
|---|---|---|
| `COINGECKO_API_KEY` | none | Demo or Pro key. Without it every decision is SKIP "no fresh price" |
| `COINGECKO_PLAN` | `demo` | `demo` = api.coingecko.com + `x-cg-demo-api-key`; `pro` = pro-api.coingecko.com + `x-cg-pro-api-key` |
| `ACERVUS_NETWORK` | `devnet` | `mainnet` hard-limits the weekly amount to 5 USDC in code; devnet allows up to 25 |
| `PORT` | `3046` | listens on 127.0.0.1 only |
| `ACERVUS_DB` | `acervus.db` | SQLite file: CoinGecko call log + decision history |
| `SOLANA_RPC_URL` | `https://api.devnet.solana.com` | RPC for the devnet faucet |
| `TUSD_MINT` | unset | devnet "acervus test dollar" (tUSD, 6 decimals) mint address (public). Unset = faucet off |
| `FAUCET_KEYPAIR` | unset | JSON array of 64 secret-key bytes, the tUSD mint authority. `.env` only, never logged or returned. Unset = faucet off |

## Run and test

    npm install && npm test        # tsc + node --test (44 tests)
    node --env-file-if-exists=.env dist/index.js

## API

- `GET /api/health`: plan, whether a key is configured (never the key), cap, attribution
- `GET /api/quote?token=SOL|SKR`: price, 30-day average (SOL), "Data provided by CoinGecko"
- `POST /api/decide {token, weeklyUsdc, ceilingUsd?}`: dry-run BUY/SKIP with the reason; recorded in history
- `GET /api/history`, `GET /api/calls`: decisions and every CoinGecko call (endpoint, status, timestamp)

## Decision rules (src/decide.ts, table-tested)

Order: invalid input, over cap, no price, stale price (>10 min), no ceiling, SKR pool depth (>1% estimated impact, refuse), price over ceiling (SKIP "SOL was $X, your ceiling $Y"), else BUY. Any CoinGecko error, empty answer or missing key means price=null, so the week is skipped with "no fresh price" and nothing is bought blind. Default ceiling is the CoinGecko 30-day average; SKR has no coin id in this client, so its default ceiling is the 30-day average of the deepest SKR/USDC pool daily OHLCV.

## Not covered yet (Step 3+)

Grant, pull, swap and revoke are not in this server yet. Live CoinGecko calls are UNTESTED until a key is configured: all tests inject `fetch`.

## Chain layer (src/chain/): what came from nuntius

Copied unchanged from github.com/seekdaseek/nuntius (local /Volumes/D/nuntius, commit d321ea7, 2026-10-24), server/src: `mandate-chain.ts`, `allowance.ts`, `tx.ts`, `program-accounts.ts`, `test/localnet.ts`, `allowance.localnet.test.ts`, `mandate-chain.localnet.test.ts`. Program: Solana Subscriptions and Allowances `De1egAFMkMWZSN5rYXRj9CAdheBamobVNubTsi9avR44`. The localnet tests skip unless `LOCALNET_RPC` points at a loopback validator:

    solana-test-validator --reset --clone-upgradeable-program De1egAFMkMWZSN5rYXRj9CAdheBamobVNubTsi9avR44 --url https://api.mainnet-beta.solana.com
    LOCALNET_RPC=http://127.0.0.1:8899 npm test

Results of the 14 localnet tests are in `docs/localnet-mainnet-clone.txt` and `docs/localnet-devnet-clone.txt`.
