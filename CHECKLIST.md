# What-wins checklist

The lines are the "what-wins checklist" from `RESEARCH-seeker.md` section 6 (line 8 does not exist there). Each says what the criterion asks, what acervus has, where to see it, and what is still missing. Status is one of DONE (observed), PARTIAL, OPEN.

| # | Line | Status | Evidence / gap |
|---|---|---|---|
| 1 | Rubric: five criteria + lens + bonus, so SKR mode and the SGT gate are on screen | PARTIAL | SGT two-plan perk is built and tested (`server/src/sgt.ts`, JUDGE_GUIDE section 7), Plan screen shows the SGT notice. Gap: no holder wallet signed a second plan; SKR mode ran end to end on devnet with the Analyst key (JUDGE_GUIDE 2b); mainnet SKR swap not built (README, JUDGE_GUIDE "What is NOT proven") |
| 2 | Primitives: CoinGecko simple price, market chart (30-day average), onchain token price for SKR; MWA, Seed Vault, Subscriptions delegation | PARTIAL | simple price, market_chart (average and the Heap chart), MWA, Seed Vault and Subscriptions: DONE, see `/api/calls` and the grant tx. Onchain SKR price, pool liquidity and pool OHLCV: DONE on the Analyst key (`/api/calls` lists them, JUDGE_GUIDE 2b) |
| 3 | Action: judge installs, connects, signs one grant on devnet, presses "run now", sees a buy or a skip with the reason | DONE on devnet | Signed APK in the GitHub Release; faucet gives test funds; Plan, Approve once, Heap, Run now. Observed on the emulator and the Seeker (LOG.md). Gap: a judge needs a Solana wallet with Seed Vault or MWA |
| 4 | Evidence: a backtest of the rule on 12 months of CoinGecko SOL prices (weeks bought, skipped, average cost vs plain DCA) | DONE | `docs/RESULTS.md`, `node scripts/backtest.ts`: $83.24 vs $88.46 average cost, 24 of 48 weeks bought; the weeks the rule did worse are listed. Plus one live scheduled run (JUDGE_GUIDE section 2) |
| 5 | Field: 4 Seeker entries, none saving | NOT OURS TO PROVE | Research claim from the track as of Dec 6; recheck before submit |
| 6 | Format: landscape phone + screen video, APK in Releases, <= 3 min | PARTIAL | APK (signed, cert SHA-256 189a7a46…c839eb) is attached to the Release of the private repo seekdaseek/acervus. Video: shot list is `docs/VIDEO.md`; not recorded (waits for the audit). Landscape: the app is portrait; the video can be a phone-in-landscape screen record or a composed landscape frame, decide at recording |
| 7 | Liveness: executor on the VPS to Dec 22 | PARTIAL | PM2 `acervus` runs the scheduler every 6 hours; the live plan ends Dec 16 (36 periods). To reach Dec 22 a new plan or a longer one is needed after Dec 16 |
| 9 | Fit: Solana Mobile pushes SKR and daily habits ("Seeker Season") | PARTIAL | Habit loop is on screen (next run, a reason per decision, local notification). SKR path works on devnet since the key (Dec 7); mainnet SKR swap not built |

Open items before submit: Pages site with privacy and terms (served from the server at /privacy and /terms now), dApp Store sign-in, video after the audit.

## Added Dec 7 (audit fixes)
- [ ] natX plan 1 scheduled run at ~10:10 UTC fired after the redeploy: history row id > 7 with ts >= 10:10 UTC and tx finalized (PENDING)
- [x] New APK installed on the Seeker; Heap and History render live (sign-in approval on the Seeker itself not independently confirmed)
- [x] Emulator full flow on the new APK: sign-in, Run now, Revoke, grant, register checked against chain
