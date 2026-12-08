# acervus LOG

## Dec 6 2026 — Step 1 prep
- Disk root cause: 773 MB free. Top consumers (du -d2): /Volumes/D/backups 39.6 GB (504 files, VPS DB pulls Sep 15 -> Dec 5; aequum dumps 0.6-1.0 GB each, specula-pre-klend-stop 1.0 GB, sounding 0.56 GB x42); ~/Library/Application Support/Claude/vm_bundles 13.9 GB; _home-moved 9.3 GB; recoup 5.4 GB; .gradle 4.8 GB; interpres/video 4.2 GB; docker-data 4.2 GB; Android-sdk 4.3 GB; _data-backups 3.0 GB; plugin-agentfeed-work 2.5 GB. Nothing deleted from these.
- Approved deletions done: ~/.npm (1.7 GB), ~/Library/Caches (all but two SIP/in-use entries), build output .expo in backbone/lode/mensura + mensura/app/android/build (~1.4 MB; nuntius .expo and android/build left, only android/app/build was approved there and none exists).
- df /Volumes/D: 773 MiB free before, 5.4 GiB after. Below the 8 GiB gate: emulator NOT installed.
- gh api user --jq .id = 290621456 (login seekdaseek).
- `npx solana-mobile@latest create` was DENIED by the auto-mode classifier; npm view shows solana-mobile 0.6.0, repo solana-mobile/solana-mobile-cli, maintainers beeman, olivier.goutay. Waiting on user.

## Dec 6 2026 — Step 1 execution
- Template: `npx solana-mobile@0.6.0 create acervus -t expo-kit-wallet --pm npm --skip-install --skip-git --skip-init` (expo 58, RN 0.88, @solana/kit 8, @wallet-ui/react-native-kit 4.4.1, skr-genesis-token pkg included). First commit ce51ea7 (untouched template, author seekdaseek noreply, hook on, no trailers).
- Backups prune (approved): newest 3 + everything <7 days per series. 187 files, 23.23 GB deleted (sounding 8.15, agentfeed__liquidations 4.51, partitio-v2 2.47, bid-sampler 2.26, launchledger 2.12, caliper 1.73, aequum 1.18). /Volumes/D free 5.4 -> 27 GiB.
- Root cause of growth: cron `0 19 * * * ~/pull-backups.sh` (rsync of VPS /opt/backups, last 7 days, then ~/prune-backups.py --apply --thin). Retention existed but its regex only matched `-YYYYMMDD.db|jsonl.gz`, so the sounding dumps (`sounding-YYYY-MM-DD.db`, 560 MB each, 42 files) and other plain .db were never pruned; also KEEP=7 of ~1 GB daily series. Fix: ~/prune-backups.py regex now accepts YYYY-MM-DD and plain .db (diff shown in chat; original at scratchpad prune-backups.py.orig). Regex tested positive on 3 names; ran once with --apply --thin: 0 files left to delete.
- Emulator: cmdline-tools 14742923 (sha256 ed304c5e...), emulator, system-images;android-34;google_apis;arm64-v8a installed into /Volumes/D/Android-sdk; AVD acervus34 created.
- fakewallet: built from solana-mobile/mobile-wallet-adapter @738110b, `:fakewallet:assembleDebug` OK -> android/fakewallet/build/outputs/apk/v1/debug/fakewallet-v1-debug.apk (/Volumes/D/longtail/_tools/).

## Dec 6 2026 — Docker VM death + rules
- 12:11:20Z (14:11 local) Docker Desktop log: "the Docker Desktop VM stopped unexpectedly: the virtualization process exited without being asked to"; ~4 min after the release Gradle build started. At 14:13 local swap was 7.4 of 8 GB used, VM memory 2560 MiB. Docker recovered itself: VM restarted 12:14:18Z, mawari-node Up (healthy) since 12:15:03Z, restart policy already unless-stopped (not changed), heartbeat + auto-claim OK in logs. tessera-proof-server also Up. Cause = memory pressure is the likely one (swap nearly full), NOT proven: no jetsam line found in `log show`.
- RULE: run `./gradlew --stop` (and kill the Kotlin daemon) after each Android build; never run the emulator and Docker at full load at the same time; builds use --no-daemon.
- ~/pull-backups.sh now prunes BEFORE rsync (set -e used to skip the prune when rsync died on a full disk). Original in scratchpad pull-backups.sh.orig.

## Dec 6 2026 — Step 1: Seeker
- Release APK (template, untouched app code): `expo prebuild -p android` + `gradlew --no-daemon assembleRelease -PreactNativeArchitectures=arm64-v8a`, 30m56s, 46.6 MB, package com.anonymous.expo_kit_wallet (placeholder id, to be renamed). android/ is gitignored by the template.
- Installed on the Seeker (adb SM02E4060327059): launches, Wallet tab + Connect Wallet (cluster Devnet). Tapping Connect opens the Seed Vault wallet picker (dapp2, DAPP, ochinimus.skr). Screenshots: step1-seeker-launch.png, step1-seeker-connect.png.
- NOT yet done: wallet pick + authorize + sign on the Seeker (his hands; ochinimus.skr is cj7 treasury, brief says never use it; DAPP = natX test), emulator boot + fakewallet connect/sign.

## Dec 6 2026 — Step 1: emulator (non-Seed-Vault MWA wallet) PASS
- Emulator acervus34 (android-34 google_apis arm64, headless, 2 GB RAM). Installed fakewallet (mobile-wallet-adapter @738110b, v1 debug) + the template release APK.
- Connect Wallet -> fakewallet "AUTHORIZE DAPP" (Status: Verification failed is expected: template has no assetlinks/identity URI proof) -> AUTHORIZE -> app shows "fakewallet account 0" 45okGK...J4W9Kz on Devnet. Tools > Sign Message -> fakewallet SIGN MESSAGE(S) -> AUTHORIZE -> app shows "Message signed". Screens: docs/screens/step1-emu-*.png.
- Emulator killed and `gradlew --stop` run afterward (memory rule).
- Seeker: picker still open waiting for him (not tapped by me). Connect+sign on Seed Vault UNTESTED.
- Seeker: the unattended picker timed out ("Could not connect wallet: TimeoutException id=1", step1-seeker-now.png). Needs him to tap Connect, pick DAPP, approve within the timeout.

## Dec 6 2026 — Step 1 follow-up, rename, Step 2
- Seeker, old id (natX): connect OK, account shown as ASCQRp...cnnatX (matches ASCQRp616J...CuFcnnatX prefix/suffix; app truncates, full address not displayed), balance 0.01993 SOL devnet. Sign Message: Seed Vault Approve sheet appeared (Wallet DAPP), then Seed Vault logged `sign_transaction returned error f57e1007, attempts_left 255` / "actionSignTransaction result empty" and the app got `TimeoutException id=2`. Cause NOT established (secure-element/fingerprint step in the wallet, not app code); needs a retry with the user at the device. Screens: step1-seeker-connected/sign-request/sign-failed.
- Rename: app.json android.package app.ochinimus.acervus, name/slug/scheme acervus, package.json name, app identity (acervus://acervus), APP_STORAGE_ID, SIWS APP_DOMAIN. android/ is gitignored, deleted and regenerated by prebuild. Release rebuilt in 16m42s; aapt2 confirms package app.ochinimus.acervus, label acervus. ./gradlew --stop + Kotlin daemon kill after the build. Installed on the Seeker.
- Seeker connect on the new build: picker opened, nobody picked within the timeout -> TimeoutException id=1 (step1b-seeker-connected.png). Connect+sign on app.ochinimus.acervus is UNTESTED on the Seeker.
- Step 2: server/ (Node 24 / TS, node:sqlite, no native deps): CoinGecko client (Demo/Pro switch, 60 s cache, call log), decide.ts, evaluate.ts, HTTP API. 44 tests pass (npm test). Mutation check: removing the stale-price condition fails 3 tests. server/.env.example BLOCKED by path-guard hook (not worked around): var names are in server/README.md; he must create the file by hand.

## Dec 6 2026 — Seeker sign on app.ochinimus.acervus (natX / DAPP)
- Connect OK (ASCQRp...cnnatX, 0.01993 SOL devnet), screens step1b-seeker-*.png.
- Sign Message x2 (14:43 old id, 15:06 new id): the Approve sheet shows, user presses Approve, Seed Vault logs `SVCA: sign_transaction invoke failed with ret 0xf57e1007 origin: 4 (TA)` ~0.4 s later and `SeedVault-AuthorizeActivity: actionSignTransaction result empty`; the sheet stays up; the app gets TimeoutException id=2. Reproducible, so the failure is inside Seed Vault's trusted applet, not our code.
- Sign Transaction (15:08): app invoked sign_transactions, app showed TimeoutException id=2; no new TA error line, unclear whether Approve was pressed in time. UNCONFIRMED.
- Open question: does the same happen with another Seed Vault account (dapp2) or with the nuntius app (which signed on this device Sep 22)? Not tested.
- server/env.example.txt added (names only) because path-guard blocks .env.example; he renames it by hand.

## Dec 6 2026 — Step 2 SKR + Step 3 local validator
- SKR mint SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3 verified: on chain (public mainnet RPC getAccountInfo) owner TokenkegQ... (SPL Token), decimals 6, supply 10,768,083,513.603979, mint authority FMNn5sor... SET, no freeze authority. CoinGecko-side (keyless GeckoTerminal mirror, same data; api.coingecko.com onchain answers 401 without a key): name Seeker, symbol SKR, decimals 6, coingecko_coin_id "seeker".
- SKR pricing: /onchain/simple/networks/solana/token_price/{mint}; ceiling = 30-day avg of the deepest pool where SKR is BASE, via /onchain/networks/solana/pools/{pool}/ohlcv/day. Live proof run (docs/live-check.json): price 0.008246, pool VY1ZQXj... $465k, 30d avg 0.009677, evaluate 5 USDC -> BUY. SKR fell ~35% over the 30 days (0.0127 -> 0.0083). Keyless mirror 429s appeared in the run and are in the call log. Keyed api.coingecko.com / pro route: UNTESTED (no key; no demo key in env).
- 54 server tests pass without a validator (SKR path included).
- Step 3: validator cloned from MAINNET (--clone-upgradeable-program): 14/14 localnet tests pass (grant one tx/one signer, pull within cap, over-cap pull refused 0x190 with nothing moved, token-level allowance, revoke clears delegate). Same 14/14 against a validator cloned from DEVNET.
- `solana program show De1eg... --url devnet`: deployed, ProgramData HaYb5J9e..., Authority FC2HWzdiw8..., slot 506642674, 133280 bytes. Mainnet: authority DXtFpbPj..., slot 438440823, 133856 bytes. The two binaries DIFFER (sha256 2675ad1d... devnet vs af3cefa5... mainnet), different authority. Behavior on the 14 tests identical.
- FINDING vs brief: nuntius main (d321ea7) follows init with an SPL approveChecked that lowers the allowance to the lifetime total of all live delegations (tested: delegatedAmount '300', not u64::MAX; token program itself refuses beyond it, SPL error 1). The brief's "u64::MAX" sentence is true only of init alone; acervus's grant screen should say the cap is enforced by BOTH the program record and the token allowance.
- Devnet USDC mint 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU checked: SPL Token, 6 decimals, mint authority GrNg1XM2... (Circle) so we cannot mint it; judges need Circle faucet USDC or a self-made devnet mint (decision owed).

## 2026-12-06 Seeker sign: mainnet-chain hypothesis test
- Method: no rebuild. In the app's own Settings > Cluster set Mainnet RPC URL to https://api.mainnet-beta.solana.com and selected Mainnet (app setting, no wallet/Seed Vault setting touched). Fresh authorize sent chain "solana:mainnet" (stored-token authorize failed with "authorization request failed", then fresh authorize succeeded after account pick DAPP/natX, auth record 808). Then Tools > Wallet actions > Sign Message.
- Result: FAIL, same as devnet. Seed Vault showed Verify/Approve, user approved, then SeedVaultService actionSignTransaction -> SV_CA_GLUELAYER sign_transaction returned error f57e1007, attempts_left 255 -> "actionSignTransaction result empty". Approve button stays up; app side TimeoutException id=2 (earlier run).
- Conclusion: hypothesis REFUTED. Chain (devnet vs mainnet) does not change the result; the TA rejects in both. Evidence: docs/seeker-sign-mainnet-test-logcat.txt, docs/screens/test-m-*.png.
- Note: the authorize result's advertised chain is not printed in logcat (the module logs only params), so not captured.
- Next: item (iii) order a) nuntius natX, b) acervus natX, c) acervus dapp2.

## 2026-12-06 Seeker sign: item (iii)(a) nuntius sign-in
- nuntius (RN MWA module, identity https://nuntius.ochinimus.app, chain solana:mainnet) authorize with sign_in_payload on the Seeker at 15:33 local, user approved in Seed Vault.
- Result: FAIL, identical to acervus: SVCA sign_transaction invoke failed ret 0xf57e1007 origin 4 (TA), attempts_left 255 -> "actionSignTransaction result empty"; MWA session terminated, nuntius CancellationException, app shows "sign in dismissed".
- Account used: which card was picked is NOT in logcat; the user reported only the failure (natX was requested; unconfirmed).
- Conclusion so far: the same app that signed on mainnet Sep 22 now fails with the same TA error as acervus => not an acervus bug, not a chain issue. Points at Seed Vault side (Seed Vault Wallet 1.23.0 updated 2026-11-29 is the main suspect). No MWA lib diff needed.
- Evidence: docs/seeker-sign-nuntius-test-logcat.txt.

## 2026-12-06 Seeker sign: item (iii)(c) acervus, dapp2
- Disconnected natX in acervus, reconnected picking dapp2 (5wVPtZ...cToMPm; sign payload address decodes to it), cluster Mainnet. Connect gave no approve prompt (app already authorized). Sign Message -> Seed Vault Verify/Approve for dapp2 -> user approved.
- Result: FAIL, identical: SVCA sign_transaction ret 0xf57e1007 origin 4 (TA), attempts_left 255, "actionSignTransaction result empty"; app TimeoutException id=2.
- Table: a nuntius natX? FAIL f57e1007 | b acervus natX mainnet FAIL f57e1007 | b' acervus natX devnet FAIL f57e1007 | c acervus dapp2 mainnet FAIL f57e1007.
- Both-fail rule: STOP. No wallet/Seed Vault setting changed. Suspect Seed Vault Wallet 1.23.0 (updated 2026-11-29); judge-path decision needed.

## 2026-12-06 Seeker sign cleared after restart; Step 1 device proof
- After a Seeker restart (uptime 3 min at 15:45): acervus Sign Message with dapp2 SUCCESS at 15:44 (screens/step1-dapp2-signed-after-restart.png, docs/seeker-sign-dapp2-after-restart-logcat.txt) and with natX (DAPP) SUCCESS at 15:46 (screens/step1-natx-signed.png, docs/seeker-sign-natx-after-restart-logcat.txt), chain solana:mainnet, no f57e1007. Step 1 device proof done (MWA connect + sign on Seeker; emulator proof earlier).
- docs/seed-vault-f57e1007.md updated: cleared by restart, root cause unknown, workaround restart; earlier failures/times/versions kept. README got a status + troubleshooting block.
- Test mint + faucet built (server): src/faucet.ts, faucet.test.ts (8 tests), faucet.localnet.test.ts, tools/faucet-init.ts, config/db/app/index wiring. tUSD "acervus test dollar", 6 decimals, 25 tUSD + 0.02 SOL per wallet per 24 h, 5 claims/IP/24 h, label "devnet test token", mainnet has no faucet route, health reports stable token. npm test: 62 pass, 2 skipped (localnet), 0 fail. Local validator: faucet.localnet.test PASS (tx 3djWxvh6...QkjA2p; 25 tUSD, 0.02 SOL, second claim refused).
- UNTESTED: devnet faucet (needs the user's FAUCET_KEYPAIR in server/.env, devnet SOL on it, then `node dist/tools/faucet-init.js create-mint`, TUSD_MINT in .env). server/.env.example was renamed by the user from env.example.txt; the new variable names (SOLANA_RPC_URL, TUSD_MINT, FAUCET_KEYPAIR) are documented in server/README.md, not yet in .env.example (path-guard blocks my writes to .env*).

## 2026-12-06 Step 4 app (in progress)
- Commit 999144e: Plan/Heap/History/About screens, grant+revoke signing flow (server builds tx, Seed Vault signs via MWA, app sends), local notifications + background check, widget module (modules/acervus-widget), cleartext only for localhost/10.0.2.2.
- Server: COINGECKO_KEYLESS=1 (dev only) calls the public api.coingecko.com with no key. Real data: SOL $60.92, 30-day avg $73.56 at 14:09Z. SKR quote needs the onchain endpoint, which needs a key: UNTESTED.
- Release build 1 (APK 84 MB) installed on emulator: crashed at start, `NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init>` = R8 stripped WorkManager's Room class. Fix: plugins/with-keep-workmanager.js (keep rules). Rebuild 2 running (prebuild wipes android/, so full rebuild).
- Local proof stack: solana-test-validator with De1eg... cloned, test mint + faucet keypair in scratchpad (not in repo), server :8787 devnet mode, adb reverse 8787/8899.

## 2026-12-06 Step 4 emulator proof (observed)
Stack: local validator (De1eg... cloned), server :8787 devnet mode + COINGECKO_KEYLESS=1, emulator acervus34, fakewallet, adb reverse 8787/8899, release APK build 3.
- Get test funds: banner "Sent 25 tUSD (a devnet test token, not USDC) and 0.02 devnet SOL". docs/screens/step4-emulator-plan-faucet.png
- Approve once: fakewallet sign sheet, grant landed; app shows "Read back from chain after signing: delegatedAmount = 40" (5 x 8 weeks). docs/screens/step4-emulator-grant-readback.png
- Run this week now: BUY pulled 5 tUSD, "SOL was $62.15, under your ceiling $73.59. DEVNET: PULL ONLY, NO SWAP", tx link, would-be stack 0.0805 SOL. A local notification fired (status bar). step4-emulator-heap-run-now.png
- Second run: SKIP "already pulled this week: the program allows one weekly amount per period". step4-emulator-history.png
- Revoke: fakewallet sign, Heap shows "No active plan" (server confirmed the delegation was gone before closing the plan). step4-emulator-after-revoke.png
- Bugs found and fixed on the way: R8 stripped WorkManager (startup crash), content under status bar, hidden Cluster route unreachable (RPC field in About), nextRunTs shown as 1970 (seconds vs ms).
- Seeker: APK installed and launched (dark theme). Not signed there: the Seeker cannot sign the local-validator chain, and real devnet needs the test mint (his step). SKR quote: UNTESTED (needs a CoinGecko key). Widget render on a home screen: UNTESTED (module built, not placed). Background task firing: UNTESTED.

## Mainnet swap leg + backtest (2026-12-06, evening)
Changed (commit 95163ef + this one): server/src/chain/swap.ts (pull + Jupiter in ONE tx, output into the user's own wSOL account, quote/program/simulation guards), planner wiring (mainnet BUY on SOL -> `mainnet_swap`; every refusal is a SKIP with its code; SKR stays `swap_not_built`), `ACERVUS_PERIOD_S` (devnet only, 300..604800, default a week; mainnet always a week), `periodS` in /api/health, tools/simulate-swap.ts, scripts/backtest.ts, docs/mainnet-swap-simulation.md, docs/RESULTS.md.
Ran: `npm test` 87 tests, 83 pass, 0 fail, 4 skipped (localnet). `node dist/tools/simulate-swap.js H8sMJ... 5` against mainnet: simulation OK, 5 USDC -> 80,842,628 lamports wSOL quoted, simulated gain equals the quote, 56,341 CU, 519 bytes; nothing sent. `node scripts/backtest.ts`: numbers in docs/RESULTS.md.
Program minimum period: 1 second (create_recurring_delegation.rs: period_length_s > 0, max 365 days; per nuntius BIBLE.md line 305). Our own floor is 300 s because the program resets the period lazily on each pull.
UNTESTED: the pull+swap transaction as one unit on mainnet (no delegation exists there, no funds); a real Jupiter swap send; the app's labels still say "week" when ACERVUS_PERIOD_S is shortened; SKR quote (needs a CoinGecko key).

## Devnet live plan started (2026-12-07 ~00:08 Chisinau / 22:08 UTC Dec 6)
Server: https://acervus.ochinimus.app (VPS /opt/acervus, PM2 acervus + acervus-tunnel, tunnel 4b9b93da, port 3046), devnet, ACERVUS_PERIOD_S=21600, keyless CoinGecko. tUSD mint DF5ByiAg86BX1bGFch4wZpRqyxUSmJctbaWnKGAaRURT (create tx 4koJ6AMF...), authority/executor = throwaway key on the box only.
natX plan: 0.5 tUSD per 6 h, 36 periods, ceiling $73.58 (30-day average), ends 2026-12-16. Grant tx 5gzyQ6FkPHiV... finalized on devnet (getSignatureStatuses). App read back delegatedAmount = 18.
First run (manual run-now): BUY, SOL $61.48 under ceiling $73.58, pull tx 5pig6hht5BNYRmyAx... finalized, err null.
Scheduler: in-process runDue every 10 min (periodS < 1 day); a plan runs when 6 h minus 36 min have passed since its last decision. Restart-safe (state in sqlite).
Changes: app cluster follows server network (5ad8fca); scheduler tick 10 min.
UNTESTED: a scheduled (not manual) run; labels still say "week".

## Overnight Dec 7: design pass, SGT perk, release signing (written ~01:00 EET)

- Design: docs/DESIGN.md (research honestly limited to what the pages stated), restyled ui.tsx + four screens + widget XML. Before screenshots: docs/screens/before/ (emulator, build6); after: docs/screens/after/ (emulator, release build 9). First before-set was of the launcher by mistake (adb focus), redone.
- A stray solana-test-validator from my own earlier emulator testing had run 8h44m at ~98% CPU and made the Mac, the emulator (ANR) and the gradle build crawl (build 9 took 18 min). Killed by PID after checking its cwd/args were mine.
- SGT perk: server/src/sgt.ts, planner quota (1, or 2 for a holder; checked at grant and register), plansFor(), planId on run-now/revoke/heap/history, activePlans() no longer dedupes per owner (scheduler runs both). 94 tests, 90 pass, 4 skipped (localnet). Live check against real mainnet: cj7 (4a8o45...) true, natX false, random false.
- Deployed to the VPS twice (new dep via staged npm ci, then nextRunTs fix); only the acervus PM2 process was touched. Pre-deploy DB copy /opt/backups/acervus-pre-sgt.db, old trees /opt/acervus.old and /opt/acervus/dist.prev. Live plan 1 intact after both (1 BUY, 1 SKIP); next scheduled run 04:10:27 UTC Dec 7.
- nextRunTs now equals the boundary runDue uses (it was 100 s earlier).
- Release signing: keystore + gradle properties under /Volumes/D/_keys/acervus/ (mode 600, outside the repo); scripts/apply-release-signing.py patches the generated android/. Signed APK release/acervus-1.0.0-release.apk, cert CN=ochinimus O=seekdaseek, SHA-256 189a7a46...c839eb, versionName 1.0.0 (app.json version added). Not installed on the Seeker.
- Not submitted anywhere. Listing draft: docs/STORE-LISTING.md.

## Second design pass (Dec 7)
- Heap is the home screen (30-day CoinGecko chart via new `GET /api/chart`, ceiling line, decision dots with tap-for-reason), DEVNET chip in the header, cap text moved to About "How the cap is enforced", History with summary strip and day groups, copy pass, branded Connect button. Bar row removed. A refused repeat pull no longer counts as a skipped period (`planner.heap`, test updated) and gets no chart dot.
- Server deployed twice to the VPS (dist swapped, `pm2 delete` + `start` + `save`, only acervus touched): chart, then /privacy and /terms. Live plan 1 untouched (2 buys). Scheduled run Dec 7 04:11:39 UTC, tx 5P3zsdNy, verified finalized on devnet.
- Release APK rebuilt 4 times (same cert 189a7a46…c839eb); final sha256 91ea8c84…0d8463. Installed on the emulator and, with the owner's instruction, on the Seeker: the old install had a different signing key, so it was uninstalled first (app data only; wallets and plans are untouched). Connected the DAPP (natX) card in Seed Vault, nothing signed.
- Screenshots dark and light, emulator and Seeker: `docs/screens/second-pass/`. Tap-for-reason tested on the emulator (cycles overlapping dots).
- Docs: JUDGE_GUIDE cites the scheduled run, CHECKLIST.md, docs/VIDEO.md, privacy and terms served by the server.

## Dec 7 2026: audit fixes (F1-F6), b7ebc31
Done: SIWS owner auth, period accounting, register checked against chain, history needs owner, permissions stripped, template code and README removed, contact on privacy and terms. See AUDIT.md "FIXES" for evidence. Release asset v1.0.0 replaced (sha256 0eed4932...3ebd, digest verified). Tag v1.0.0 still points at 7611f2d (not moved).
Open: natX scheduled run at 10:10 UTC after the redeploy (watcher scratchpad/watch-1010.sh); Seeker sign-in approval not independently confirmed.

## Dec 7 2026: CoinGecko Analyst key, SKR path
- Key in /opt/acervus/.env (COINGECKO_API_KEY len 27, COINGECKO_PLAN=pro, keyless removed; never printed). acervus cycled (delete, start, save): /api/health plan pro, keyConfigured true. SOL quote still works ($61.91, avg30d $72.66).
- SKR: /api/quote?token=SKR = $0.008196, avg30d $0.009525 (pool OHLCV day). Top SKR pool VY1ZQXjq.. liquidity $463,677.76; impact of 5 USDC = 0.0022%, 25 USDC = 0.0108% (limit 1%), so thin_pool cannot fire live within the cap: unit tests only.
- Dry runs via /api/decide: BUY under_ceiling, SKIP over_ceiling (ceiling 0.001), SKIP over_cap (25000).
- Chart for SKR was 501 (no id); added poolSeries (ohlcv/hour limit 720) and the route now serves SKR. coingecko.test.ts +1 (105 tests, 101 pass, 0 fail, 4 skipped).
- Emulator, real devnet: SKR plan granted, registered, Run now -> decision 14 BUY, tx 3UZjnC5N... finalized, Heap shows 610.044 SKR (test run, nothing swapped), chart with ceiling and dot.
- Found while testing: tokens were random per server start (SESSION_SECRET unset), so every redeploy logged users out; I added SESSION_SECRET (43 chars, generated on the box, not printed) to the box .env and cycled acervus. A sign-in started before a restart is refused ("sign-in expired", logged as sign-in refused 401). Anyone signed in before 08:09 UTC must approve once more.
- App: banners (red error from an earlier failed grant stayed on Heap) now clear when you leave the tab; new APK pending.

## Dec 7 ~13:00 Chisinau: 1.0.2, background job and thin-pool proof
- Found on the Seeker: `dumpsys jobscheduler` listed no WorkManager job for acervus. Cause: registerBackgroundCheck ran only after a new grant, and the task was defined in a screen file. Fix: task defined from index.js, job registered on every start when a wallet is stored, log lines `acervus-bg ...`.
- Build 1.0.2 (versionCode 3), same cert, no storage or DUMP permissions, sha256 088397aa91190eeff1c77531e96cc32c714889dec5ba8f202b9813a208850a3c. Installed on the Seeker and the emulator.
- Seeker: job registered, widget placed, forced run with the app closed: `acervus-bg done notified=0 widgetUpdated=true`, widget "now $62.09" became "now $62.28". Files in docs/proof/.
- Thin pool: docs/proof/thin-pool.txt, live SKR pool $464,076, 4,641 USDC refused thin_pool at 2.00%; cap lifted in the script only.

## Dec 8 Chisinau: 1.0.3, overnight proof, second-wallet clips
- Overnight: 56 timer fires from 18:01 Dec 7 to 09:53 Dec 8 with no app open since 13:53, no failure, widget updated (docs/proof/seeker-timer-fire-overnight-logcat.txt). The app process stayed alive, so a cold start is covered only by the forced run after `am kill`.
- Second wallet (dapp2): faucet, plan with a $50 ceiling granted through the Seed Vault sheet, Run now: SKIP over_ceiling, SOL $59.45 against ceiling $50.00 (10:03 AM). natX reconnected afterwards: plan 1 and its history intact (0.0577 SOL stacked). dapp2's plan stays active on the server.
- Bug: on the Heap chart the ceiling price label ("$50.00") overlapped the word "ceiling" when the ceiling sat near the top or bottom price. Cause: the three right-edge labels were each placed at their own price line. Fix: src/features/acervus/chart-labels.ts spreads all labels by a minimum gap with clamping; right padding 58 to 64. scripts/chart-labels.test.ts, 26 tests (2-, 3- and 4-digit prices; the old placement failed 13 of them), all pass.
- Build 1.0.3 (versionCode 4), same cert (189a7a46...c839eb), arm64-v8a only (the x86_64 native step failed on a full disk, and the Seeker is arm64), no storage or DUMP permissions, sha256 1104458676d1cd3d7cb25ac9734b6e6021b5e79cfe22e73218078f73175de18e. Tag v1.0.3, Release published as latest, asset digest equals the local file. Installed on the Seeker over 1.0.2 (natX still connected); Heap chart labels checked on the device.
- Video clips re-recorded on 1.0.3 with natX: c1, c5 (widget alone on a temporary home page, removed afterwards), c6. d1 (second-wallet grant, 25 s) and d2 (skip in History, 7 s) added. Total 2:04. docs/VOICEOVER.md updated.

## Dec 8 evening: 1.0.4 universal APK (audit F7)
- Audit F7: the listing lets judges test on an emulator with the Fake Wallet, and 1.0.3 was arm64-v8a only, so an x86_64 emulator could not install it. 1.0.3 was arm64 only because the first x86_64 build died mid-compile with no error in its log (the disk had filled); the arm64-only rebuild then passed. The universal build passed in 37 min with 9 to 10 GB free.
- Build 1.0.4 (versionCode 5), arm64-v8a and x86_64, same cert (189a7a46...c839eb), no storage permissions, no Alert.alert, 30 native libraries per ABI, the same set, x86_64 ones are x86-64 ELF. sha256 7550747ce069cbf85e40ac92a89092919e508fd8fc263fd44129f3670dfc1a7b, 84,249,021 bytes. Tag v1.0.4, Release published as latest, asset digest equals the local file.
- Seeker: installed over 1.0.3, natX data intact (0.0577 SOL, plan, history), primaryCpuAbi arm64-v8a, process alive, no UnsatisfiedLinkError or FATAL EXCEPTION.
- This Mac is an Apple M2, which cannot run x86_64 Android emulators, so the x86_64 run is a manual GitHub Actions workflow (.github/workflows/x86-emulator.yml).
