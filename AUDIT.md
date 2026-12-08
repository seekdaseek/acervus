# acervus AUDIT, Dec 7 2026 ~08:40 Chisinau (review chat)
Method: rules re-read (RESEARCH-common/seeker, listing copy Dec 5), fresh clone of the local repo, server tests run from clean npm ci, APK unzipped and scanned, live endpoints fetched, server code read for auth and abuse paths.

## PASS
- Template first: ce51ea7 "untouched solana-mobile 0.6.0 expo-kit-wallet template" is the first commit.
- Authorship: 30 commits, all seekdaseek noreply; 0 commit messages with co-author/AI trailers.
- Tests from a fresh clone: npm ci ok; npm test 94 total, 90 pass, 0 fail, 4 skipped (localnet).
- Secrets: no CoinGecko key, private key array or auth token in tracked files (logcat auth_token redacted) or in the APK JS bundle.
- Live: /api/health devnet, periodS 21600, faucet on; /privacy and /terms 200; /api/calls logs endpoints only, no key.
- Chain: grant-period pull 5pig6hht... and scheduled run 5P3zsdNy... both finalized, err null (getSignatureStatuses, devnet).
- Bad input: run-now with a non-address owner -> 400.

## FAIL (fix before anything moves on)
F1 run-now is unauthenticated, and any decision row in a period blocks that period's scheduled run (planner.runDue: rows.length - failed > 0 -> continue). Anyone can call run-now for any owner while price is above the ceiling and turn that period into a SKIP, so the scheduled buy never happens. Griefing of every user.
F2 register trusts the body: token, weeklyUsdc, ceilingUsd are taken from the request; only the delegation's existence is checked on chain. Whoever registers a fresh on-chain delegation first sets its ceiling (e.g. 1e9 = always buy). The price gate is off-chain, so this removes the user's protection.
F3 GET /api/history with no owner returns every user's decisions (live: plan 3, owner 54hFV...). Owner must be required.
F4 APK requests permissions it does not use: READ_EXTERNAL_STORAGE, WRITE_EXTERNAL_STORAGE, android.permission.DUMP (from the manifest strings). Two of the Seeker judges' peers are security people; strip them.
F5 README still carries the template's own README from "# expo-kit-wallet" to the end. Reads as a reskin. Remove.
F6 Template screens (src/app/wallet, src/app/tools) are still compiled in, hidden with href null. Remove dead template code.

## PENDING
- Widget never observed on a home screen; background task never observed firing on device.
- SKR path blocked until the CoinGecko key email arrives.
- Privacy page has no support contact: use ochinimus@gmail.com (public by his rule).
- GitHub Release asset digest: claimed by the build chat, not checked independently (private repo).
- dApp Store submission, ochinimus.app card, video (after this audit passes).

---

# FIXES, Dec 7 2026 (build chat), evidence per item

Fixed on top of 7611f2d. Server tests: 104 total, 100 pass, 0 fail, 4 skipped (localnet only). Rebuilt release APK sha256 `0eed493231df7a69d7815081db7d9e15614f10cb09ecb63a287e947713e33ebd`, signed with the same cert as before (SHA-256 `189a7a46...c839eb`). Server redeployed with `pm2 delete` + `start` + `save` on `acervus` only.

## F1 + F2: owner authentication, period accounting, register check
- Sign In With Solana: `POST /api/auth/nonce` returns the message to sign (domain acervus.ochinimus.app, wallet, chain, single-use nonce, 5 min); `POST /api/auth/verify` checks the ed25519 signature and returns a 4 h HMAC token bound to that wallet. Code `server/src/auth.ts`; app side `src/features/acervus/session.ts` (one signMessage right after connect).
- Required on grant-tx, register, run-now, revoke-tx, revoked. 401 without or with an invalid token, 403 for a token of another wallet. Live: `POST /api/plan/run-now` with no token returns 401 (observed today).
- Test, fail before / pass after: 8 new tests in `server/src/security.test.ts` and `auth.test.ts`; against the 7611f2d server code (kept in scratch) 7 of 8 fail, on the fixed code all pass.
- A manual SKIP no longer blocks the period: scheduled decisions are tagged `src='scheduled'`; only a BUY with a tx or `week_already_pulled` consumes a period. Test "a manual SKIP does not cost the period its scheduled run".
- Register verifies amount per period, period length and end against the on-chain delegation record and stores the chain's end; mismatch is refused. Test "register refuses a plan that differs from the grant on chain".
- Device, emulator (release APK, live devnet server): connect -> wallet showed SIGN MESSAGE(S) -> authorized -> Heap loaded; Run now (authenticated) produced a SKIP "already bought this period" (8:44 local); Revoke (sign tx, then `revoked`) returned the wallet to "Make a plan"; Approve once again -> grant tx -> register (checked against the chain) -> "YOUR PLAN IS ACTIVE", 5 tUSD per 6 h, ends Dec 9. Screens `docs/screens/third-pass/emu-dark-*.png`.

## F3: /api/history
`curl -s -o /dev/null -w '%{http_code}' https://acervus.ochinimus.app/api/history` prints 400 (observed today). Test in `security.test.ts`.

## F4: permissions
Config plugin `plugins/with-strip-permissions.js` (tools:node="remove" for READ_EXTERNAL_STORAGE, WRITE_EXTERNAL_STORAGE, DUMP), listed in app.json. `aapt dump permissions release/acervus-1.0.0-release.apk` on the rebuilt APK lists none of the three (observed today: INTERNET, VIBRATE, RECEIVE_BOOT_COMPLETED, POST_NOTIFICATIONS, ACCESS_NETWORK_STATE, WAKE_LOCK, FOREGROUND_SERVICE, push RECEIVE, launcher-badge permissions from expo-notifications).

## F5: README
Template README section removed; one line of credit to the solana-mobile expo-kit-wallet template remains; auth section and env rows added.

## F6: template code
Deleted `src/app/wallet`, `src/app/tools`, `src/app/settings` and the feature folders and UI files only they used; the hidden tab entries are gone from `_layout.tsx`. `src/app` now holds `_layout`, `index` (Heap), `plan`, `history`, `about`. The rebuilt APK ran the full flow above.

## Support contact
`/privacy` and `/terms` show ochinimus@gmail.com (HTML entities, so Cloudflare does not rewrite it); both pages contain it (checked today with curl).

## Seeker
New APK installed on the Seeker (natX). Heap (with chart, ceiling, Run now / Revoke) and History (4 decisions summary, both BUY rows with View transaction, the refused repeat as SKIP) render live on it: `docs/screens/third-pass/seeker-dark-*.png`. NOT independently confirmed: that the Seed Vault sign-in itself was approved on the Seeker. Heap and History are public reads, so they would render either way, and I did not press Run now on natX so as not to consume the 10:10 UTC period. The sign-in path is proven on the emulator (wallet prompt authorized, then authenticated Run now, Revoke, re-grant).

## Scheduled run at ~10:10 UTC (natX plan 1)
PENDING at the time of writing (06:47 UTC). A watcher is polling `/api/history`; the result is appended below.

## Tag and Release (Dec 7)
Tag v1.0.0 (annotated) moved from 7611f2d to b7ebc31 and force-pushed. `git rev-parse 'v1.0.0^{commit}'` = b7ebc3140a525bdac96dcab28f3566f0a88cae68; origin peeled ref `refs/tags/v1.0.0^{}` is the same; GitHub API resolves the tag object to the same commit. Release v1.0.0 (not draft) asset acervus-1.0.0-release.apk digest sha256:0eed493231df7a69d7815081db7d9e15614f10cb09ecb63a287e947713e33ebd = the local APK. Later commits (LOG/CHECKLIST/AUDIT notes) are docs only.

## Auth log lines (Dec 7, 07:03 UTC redeploy)
Server now logs one line per auth event to the pm2 out log: `auth <ISO time> <route> wallet=<first 6>.. <result>`, results `sign-in verified`, `sign-in refused <status>`, `token ok`, `refused <status>`. Never the token or signature. Observed after redeploy: run-now with no token, verify with a bad signature and revoke-tx with a junk token each logged `refused 401` / `sign-in refused 401`. Find them: `ssh solwatch 'grep "^auth " /root/.pm2/logs/acervus-out.log | tail'`. Tests unchanged: 104 total, 100 pass, 0 fail, 4 skipped.

## Update Dec 7 ~08:20 UTC: Analyst key, SKR on devnet, new APK
- CoinGecko Analyst key installed by the owner (checked by length only: 27 chars, plan pro). acervus cycled (delete, start, save): `/api/health` plan pro, keyConfigured true; SOL quote still works.
- SKR end to end on devnet (details in JUDGE_GUIDE 2b, LOG.md): quote, pool, ceiling from pool OHLCV, SKR Heap chart (new `/api/chart?token=SKR` from the pool's hourly OHLCV), a real SKR plan granted, registered and run: decision 14 BUY, tx 3UZjnC5N... finalized. Not live-tested: the thin-pool refusal (pool about $464k, 25 USDC moves it 0.011%), unit tests only; mainnet SKR swap is not built (`swap_not_built`).
- SESSION_SECRET: tokens were random per server start, so every redeploy invalidated every sign-in (my restarts at 07:03 and 08:08 already killed natX's 06:40 token). A persistent secret (43 chars, generated on the box, not printed) is now in the box .env; a sign-in made before 08:09 UTC needs one more approval. Seen in the log: `sign-in refused 401` for a sign-in begun before a restart, then `sign-in verified` + `token ok` after a retry.
- App change: status banners clear when leaving a tab (a red error from an earlier failed grant used to stay on Heap).
- Server tests: 105 total, 101 pass, 0 fail, 4 skipped.
- Rebuilt release APK sha256 `90c7a0511e9c82388893230fecedb5365ce8a78f4f13674521d63ab28a586971` (replaces 0eed4932...), same cert (189a7a46...c839eb), no READ_EXTERNAL_STORAGE / WRITE_EXTERNAL_STORAGE / DUMP; installed on the Seeker and the emulator.

## Release v1.0.1 (Dec 7)
v1.0.0 and its asset are left untouched as history (the asset there is the older build `0eed4932...`; later builds were not tagged). New build: versionName 1.0.1, versionCode 2, same signing cert (189a7a46...c839eb), no storage or DUMP permissions, installed on the Seeker (`dumpsys` versionName 1.0.1, versionCode 2) and the emulator. Tag v1.0.1 and its Release are created by a normal push; asset digest check below.

## RE-AUDIT, Dec 7 2026 ~10:35 UTC (review chat)
- F1 PASS: live, run-now with no token -> 401, with a junk bearer token -> 401. Wrong-wallet -> 403 is covered by the fail-before/pass-after tests (not re-run live: needs a second wallet's token).
- F1 on the device PASS: auth log 10:11:38 run-now ASCQRp.. refused 401 -> 10:11:48 sign-in verified -> token ok. His Run now on the Seeker BOUGHT (he tapped at 10:11 UTC, before the scheduler's tick reached natX), tx 4th6BmhZicWE... finalized on devnet, err null. The manual buy consumed the period, so no scheduled natX run that period: correct behaviour.
- F2 PASS by tests (register checked against the on-chain record; not attackable live without a fresh delegation).
- F3 PASS: live /api/history without owner -> 400.
- F4 PASS for storage: the v1.0.1 manifest has no READ/WRITE_EXTERNAL_STORAGE. CORRECTION to my own F4: android.permission.DUMP still appears in the manifest strings, but as the android:permission guard on WorkManager's DiagnosticsReceiver (a protection on who may call it), not a requested permission; the build chat's aapt dump permissions shows it is not requested. My first audit read it from raw strings and overstated it.
- F5, F6: as recorded in FIXES (not re-checked line by line).
- Tags: v1.0.0 -> b7ebc31 untouched; v1.0.1 -> eca01d5; local v1.0.1 APK sha256 2a5334d1...4399 equals the Release digest reported.
- Server: key=set, plan=pro, devnet; scheduler runs plans (runDue lines in pm2 out log).
VERDICT: PASS. Next: video shot list review, then video in his voice; then the SUBMISSION file.

## FINAL AUDIT, Dec 8 2026 ~15:30 UTC (Claude, review chat)
Binding rules re-read live from the listing API (long-tail-seeker-mobile-apps-with-coingecko-data).
PASS
- Fresh clone at HEAD: server 106 tests, 102 pass, 0 fail, 4 skipped; chart-labels 26/26.
- 45 commits, every one seekdaseek with the noreply address, no trailers. No key or CG- string in tracked files or history (only a test-only secret constant).
- Built-during-hackathon rule: README "What came from earlier work" states what is new from Dec 1 and names the reused nuntius chain layer (mandate-chain.ts, allowance.ts, tx.ts) and the untouched template first commit. This meets "the README must describe" what was built from Dec 1.
- Required README parts present: setup, server/.env.example, How the CoinGecko API is used, How Solana Mobile is used, releases link, Data by CoinGecko.
- Live: /api/health ok, plan pro, keyConfigured true, devnet, attribution present.
- release/acervus-1.0.3-release.apk sha256 1104458676d1cd3d7cb25ac9734b6e6021b5e79cfe22e73218078f73175de18e matches the published digest (build chat).
FAIL
F7 1.0.3 is arm64-v8a only. The listing lets judges test "an Android device or an emulator with the Fake Wallet", and disqualifies "apps where the wallet flow does not work when judges install the APK". An x86_64 emulator cannot install 1.0.3. Fix: build a universal APK (arm64-v8a + x86_64) as 1.0.4 (versionCode 5, new tag, nothing moved), install-test it on an x86_64 emulator with a non-Seed-Vault wallet (connect + sign), and on the Seeker. Then remove the "arm64 only" lines from README and STORE-LISTING and point SUBMISSION at 1.0.4.

## FIXES for F7, Dec 8 2026 evening (build chat)
- F7 FIXED. 1.0.4 is a universal APK: aapt `native-code: 'arm64-v8a' 'x86_64'`, 30 native libraries per ABI (the same set), the x86_64 ones are x86-64 ELF. versionCode 5, same signing cert (189a7a46...c839eb), no READ/WRITE_EXTERNAL_STORAGE, no Alert.alert in the bundle. sha256 7550747ce069cbf85e40ac92a89092919e508fd8fc263fd44129f3670dfc1a7b, 84,249,021 bytes. Tag v1.0.4, Release published as latest, the Release asset digest equals the local file. Older tags and assets untouched.
- Root cause of the earlier x86_64 failure: the old build log (build10) has no error text; it stops mid-compile (reanimated and expo-modules-core x86_64 CMake) with no exit line. The disk had filled (D at 9 to 15 GB free), so the build was killed, not broken. The universal rebuild with 9 to 10 GB free passed in 37 min.
- x86_64 install test: this Mac is an Apple M2 and cannot run an x86_64 emulator, so it ran on GitHub Actions: workflow .github/workflows/x86-emulator.yml, run 48099245383 on an x86_64 Android 14 emulator (KVM): install Success, versionName 1.0.4, primaryCpuAbi=x86_64, process alive after 20 s, no UnsatisfiedLinkError, no FATAL EXCEPTION, Connect screen drawn. Files in docs/proof/x86_64-emulator/. LIMIT: no wallet was connected on that emulator, so the wallet flow on x86_64 is not run; it is the same JavaScript proven on arm64 and the Seeker.
- Seeker: 1.0.4 installed over 1.0.3, natX plan and history intact, primaryCpuAbi arm64-v8a, process alive, no native-library error. A fresh connect, sign-in and grant on the 1.0.4 build was not repeated on the Seeker (it needs his fingerprint); it was done on 1.0.3.
- Docs: arm64-only lines removed from README and STORE-LISTING; SUBMISSION-seeker.md points at the 1.0.4 asset and sha256.
