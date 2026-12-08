# Voiceover, read in this order (Dec 8 version)

Total: 2:04 of picture (124.2 s), about 100 seconds of speech (247 words at 2.5 a second). The limit is 2:55. Each sentence fits its clip with a second or more to spare, except 1, 5 and 6, which fit with under a second: if you read slower than 2.5 words a second, trim those first. Pace: plain, a short pause between shots. Every sentence below is something the screen shows or the repo proves.

Clips are in /Volumes/D/longtail/video-clips/final (720x1602, 30 fps, dark theme, devnet chip visible, no keys). Their length is fixed, so a sentence that runs long needs cutting, not a faster read. The raw captures are in raw/. c1, c5 and c6 were re-recorded on 1.0.3 with natX; d1 and d2 are the second wallet (dapp2).

| # | Time on the video | Clip (length) | What is on screen |
|---|---|---|---|
| 1 | 0:00 to 0:12 | c1-hook (12.2 s) | Heap: stacked 0.0577 SOL, 30-day chart, dashed ceiling, green dots, the buy card |
| 2 | 0:12 to 0:21 | c2-plan (8.9 s) | Plan tab: SOL, 0.5 tUSD per 6 hours, ceiling $73.58, next run, end date |
| 3 | 0:21 to 0:46 | d1-dapp2-grant (25.0 s) | Second wallet: Connect sheet, the Seed Vault transaction sheet showing the cap, Approve, "Plan is active" |
| 4 | 0:46 to 0:53 | d2-dapp2-skip-history (7.0 s) | History: "Skipped: SOL above your ceiling. SOL was $59.45, your ceiling $50.00" |
| 5 | 0:53 to 1:06 | c3-history (13.3 s) | natX History: buys, the refused repeat as SKIP, the 6:11 AM buy |
| 6 | 1:06 to 1:19 | c5-widget (12.4 s) | Home screen, only the acervus widget |
| 7 | 1:19 to 1:37 | you, laptop (18 s) | docs/RESULTS.md table |
| 8 | 1:37 to 1:57 | c4-about (19.4 s) | About: "How the cap is enforced" open, then JUDGE_GUIDE "What is NOT proven" if you want it on screen |
| 9 | 1:57 to 2:04 | c6-close (8.0 s) | Heap again, Data by CoinGecko |

## Sentences

1. Stacking SOL on a schedule is easy. Stacking it only under a price I set is what acervus does. Devnet, test money, and it says why every time.

2. One plan: half a test dollar every six hours, and never above seventy-three dollars fifty-eight a SOL.

3. Here a second wallet grants a new plan with a fifty dollar ceiling. One signature in Seed Vault, and the sheet shows the cap. The program refuses anything above it, and I can revoke any time.

4. SOL is fifty-nine forty-five, my ceiling is fifty. Skipped, with the reason.

5. Every decision is a row: a buy with the price and my ceiling, a skip with its reason. At six eleven one morning nobody opened the app, and the server ran the plan.

6. The widget on the home screen shows my heap. A background job refreshes it every fifteen minutes, with the app closed. The log of a run is in the repo.

7. On a year of CoinGecko prices, the rule paid eighty-three dollars a SOL against eighty-eight for buying every week. It bought half as often, so it stacked about half as much. The weeks it got wrong are listed too.

8. The cap is enforced twice, by the Solana program and by our server's price gate. What is not proven: the mainnet swap is only simulated, SKR is only tested on devnet, and the live plan is one wallet.

9. acervus. Stack under your line. Data by CoinGecko.

## Notes

A. Sentence 3 and 4 use the second wallet (dapp2). Its plan is still active on the server (ceiling $50, 0.5 tUSD per period); if SOL falls under $50 it can buy. natX's plan and history are untouched and are what the judges see. The skip in sentence 4 is the History clip only (7 s); the Run now tap on the Heap chart was not kept because that capture showed the old chart label.

B. The real skip numbers are SOL $59.45 and ceiling $50.00 (10:03 AM on Dec 8). The only skip on natX's phone is "already bought this period", a refused repeat, shown in c3.

C. Sentence 6: the clip shows the widget on a page of its own; the numbers move by cents, so do not promise a visible change. The proof of timer fires is in docs/proof: two logged runs (one forced, one by its own timer) and an overnight capture of 56 timer fires hours after the last app open (the app process stayed alive, so a cold start is covered only by the forced run after `am kill`).

D. Sentence 7: 83.24 against 88.46 dollars, 24 of 48 weeks bought, 1.44 SOL against 2.71. Keep "about half" for the SOL.

E. Do not show: the repo's .env, any key, the Seed Vault seed phrase screen. The home screen clip c5 was recorded on a new page with only the acervus widget (the page was removed afterwards).

F. 1.0.3 is arm64 only, so it runs on the Seeker and modern phones, not on x86 emulators. Mention it only if asked.
