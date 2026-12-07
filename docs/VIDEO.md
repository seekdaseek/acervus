# Video shot list (3 minutes at most, not recorded yet)

The audit has passed (Dec 7). Clips from the Seeker are in /Volumes/D/longtail/video-clips/final and the exact sentences are in docs/VOICEOVER.md, which is the version to record; this table is the first plan. Real Seeker, screen record plus a hand-held or tripod phone shot for the signing moment. Speak plainly; the numbers on screen are the proof. Never cut away from an error: if one shows, say what it is.

| Time | Shot | On screen | Say |
|---|---|---|---|
| 0:00 to 0:15 | Hook | Heap home screen: the price chart with the dashed ceiling and the green and hollow dots | "Stacking SOL every week is easy. Stacking it only when the price is under the line you set is what acervus does, and it tells you why every time it skips." |
| 0:15 to 0:35 | The rule | Plan screen: SOL, amount, periods, ceiling (30-day average by default) | "One plan: how much, how long, and the highest price I will pay." |
| 0:35 to 1:05 | One signature | Tap Approve once; Seed Vault sheet on the Seeker (phone shot); back in the app: "Capped on-chain. Revoke any time." | "One signature. The allowance is capped at the plan total and I can revoke it any time." |
| 1:05 to 1:30 | A buy | Heap, Run now; a test buy appears on the chart; tap the dot, reason card shows | "SOL was 61 dollars, my ceiling 73. It buys, here is the transaction." Show the devnet chip and say it is devnet, nothing swapped |
| 1:30 to 1:50 | A skip | Raise nothing; lower the ceiling on a second plan or show an earlier skip: "Skipped: SOL above your ceiling" | "Over my ceiling, so it did nothing, and said why." |
| 1:50 to 2:10 | It runs without me | History: grouped by day, the 04:11 UTC scheduled run, summary strip | "Nobody opened the app at 4:11 in the morning. The server ran the plan." |
| 2:10 to 2:25 | Widget | Home screen: the acervus heap widget, then a background run (logcat clip in `docs/proof/seeker-background-job-logcat.txt`, timer fire in `seeker-timer-fire-logcat.txt`) | "The widget shows my heap. A background job refreshes it every fifteen minutes, with the app closed." Do not promise a visible change: the price moves by cents. |
| 2:10 to 2:30 | Proof it is worth it | `docs/RESULTS.md` table on a laptop screen | "On a year of CoinGecko prices the rule averaged 83 dollars against 88 for plain weekly buying, and it bought half as often. The weeks it did worse are listed too." |
| 2:30 to 2:50 | Honesty | About: "How the cap is enforced" open; JUDGE_GUIDE "What is NOT proven" | "What is not proven: the mainnet swap has only been simulated, SKR buys are only tested on devnet, and the live SOL plan is one wallet." |
| 2:50 to 3:00 | Close | Heap screen, widget on the home screen if it renders by then | "acervus. Data by CoinGecko." |

Before recording: reinstall the final APK, fresh plan so the chart has more than three dots, record in dark theme, do not show the keystore or any key.
