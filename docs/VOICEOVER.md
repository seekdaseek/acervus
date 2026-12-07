# Voiceover, read in this order (Dec 7 draft)

Total: about 1:47 of picture, about 85 seconds of speech (223 words at 2.5 a second). Each sentence fits its clip with a second or more to spare, except 1, 4 and 5, which fit with under a second: if you read slower than 2.5 words a second, trim those first. The limit is 2:55. Pace: plain, about 2.5 words a second, a short pause between shots. Every sentence below is something the screen shows or the repo proves.

Clips are in /Volumes/D/longtail/video-clips/final (720x1602, 30 fps, dark theme, devnet chip visible, no keys). Their length is fixed, so a sentence that runs long needs cutting, not a faster read. The raw captures are in raw/.

| # | Time on the video | Clip (length) | What is on screen |
|---|---|---|---|
| 1 | 0:00 to 0:12 | c1-hook (12.2 s) | Heap: stacked 0.0243 SOL, 30-day chart, dashed ceiling, green dots, the buy card |
| 2 | 0:12 to 0:21 | c2-plan (8.9 s) | Plan tab: SOL, 0.5 tUSD per 6 hours, ceiling $73.58, next run, end date |
| 3 | 0:21 to 0:36 | you, live (15 s) | Seed Vault sheet, one approval (not captured, see note A) |
| 4 | 0:36 to 0:49 | c3-history (13.3 s) | History: buy, buy at 6:11 AM, the refused repeat as SKIP, the grant buy |
| 5 | 0:49 to 1:01 | c5-widget (12.4 s) | Home screen widget, background job run |
| 6 | 1:01 to 1:19 | you, laptop (18 s) | docs/RESULTS.md table |
| 7 | 1:19 to 1:38 | c4-about (19.4 s) | About: "How the cap is enforced" open, then JUDGE_GUIDE "What is NOT proven" if you want it on screen |
| 8 | 1:38 to 1:46 | c6-close (8.0 s) | Heap again, Data by CoinGecko |

## Sentences

1. Stacking SOL on a schedule is easy. Stacking it only under a price I set is what acervus does. Devnet, test money, and it says why every time.

2. One plan: half a test dollar every six hours, and never above seventy-three dollars fifty-eight a SOL.

3. One signature in Seed Vault. The allowance is capped at the plan total, the program refuses anything more, and I can revoke it any time.

4. Every decision is a row. A buy with the price and my ceiling. A skip with its reason. And six eleven this morning: nobody opened the app, the server ran the plan.

5. The widget on the home screen shows my heap. A background job refreshes it every fifteen minutes, with the app closed. The log of a run is in the repo.

6. On a year of CoinGecko prices, the rule paid eighty-three dollars a SOL against eighty-eight for buying every week. It bought half as often, so it stacked about half as much. The weeks it got wrong are listed too.

7. The cap is enforced twice, by the Solana program and by our server's price gate. What is not proven: the mainnet swap is only simulated, SKR is only tested on devnet, and the live plan is one wallet.

8. acervus. Stack under your line. Data by CoinGecko.

## Notes

A. Shot 3 is not captured. The plan on the Seeker is already active, and a new grant needs a wallet with no plan and your approval on the Seed Vault sheet, which adb cannot give. Record it yourself with a second wallet, or revoke and grant again knowing that resets the plan's history. If you skip it, drop sentence 3 and the video is about 1:30.

B. Sentence 4 says "a skip with its reason". The only skip on this phone is "already bought this period", a refused repeat. There is no row where the price was over the ceiling. If you want that on camera, grant a plan with a ceiling under the current SOL price (about 62 dollars) from a second wallet, press Run now, and read: "Over my ceiling, so it did nothing, and said why."

C. Sentence 5: the clip shows the widget while the job runs, but the numbers move by cents, so do not promise a visible change. The two logged runs, one forced and one fired by its own timer, are in docs/proof. The proof for a fire more than four hours after the last app open is collecting overnight.

D. Sentence 6: 83.24 against 88.46 dollars, 24 of 48 weeks bought, 1.44 SOL against 2.71. Keep "about half" for the SOL.

E. Do not show: the repo's .env, any key, the Seed Vault seed phrase screen. The home screen clip shows your other widgets (nuntius and a usage widget); crop or re-record if you do not want them.
