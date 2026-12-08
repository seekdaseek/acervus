# Proof files (Dec 7 2026)

## Background job and widget, on the Seeker (build 1.0.2)

What was wrong in 1.0.1: the app registered its 15-minute WorkManager job only right after a new grant, so a wallet that already had a plan never got a job. `dumpsys jobscheduler` on the Seeker listed no job for app.ochinimus.acervus. The task was also defined inside a screen file, which a headless run does not load. Fixed in 1.0.2: the task is defined from `index.js`, and the job is registered on every app start when a wallet is stored.

Steps, all over adb on the Seeker (SM02E4060327059):
1. Installed 1.0.2, opened the app. logcat: `acervus-bg registered`. `dumpsys jobscheduler` now lists `androidx.work.systemjobscheduler:u0a471/0 ... app.ochinimus.acervus` (before: none).
2. Added the acervus heap widget to the home screen by hand (launcher, Widgets, drag).
3. Pressed Home, killed the app process (`am kill`, pidof empty), screenshot `seeker-widget-before-job.png`: "1.5 test dollars pulled, Avg cost $61.83 now $62.09".
4. Ran the scheduled job with JobScheduler: `cmd jobscheduler run -f -n androidx.work.systemjobscheduler app.ochinimus.acervus 0`. This runs the same WorkManager worker the 15-minute timer runs, only now. The first attempt only rescheduled (WorkManager logged "Application was force-stopped, rescheduling", a side effect of `am kill`), the second ran.
5. `seeker-background-job-logcat.txt`: `WM-WorkerWrapper Starting work for expo.modules.backgroundtask.BackgroundTaskWork`, `acervus-bg start`, `acervus-bg done notified=0 widgetUpdated=true`, `Worker result SUCCESS`, then the next run scheduled as job 1. The app was never opened in the foreground.
6. Screenshot `seeker-widget-after-job.png`: the widget now reads "now $62.28", with the app closed. The numbers come from the server's heap response.

## Run started by the timer itself

No adb command involved: the job re-enqueued after the forced run at 12:54:04 fired by itself 15 minutes later. `seeker-timer-fire-logcat.txt`: `acervus-bg start` at 13:09:48, `acervus-bg done notified=0 widgetUpdated=true`, `Worker result SUCCESS`, next run enqueued. Phone time (UTC+2). The app was in the background the whole time.

## Overnight, hours after the last open

`seeker-timer-fire-overnight-logcat.txt`: the app was last opened 13:53 phone time on Dec 7 (`overnight-last-open.txt`) and not touched again. From 18:01 that evening to 09:53 on Dec 8 the timer fired 56 times (about every 15 to 20 minutes), every run logged `acervus-bg done ... widgetUpdated=true`, none logged `acervus-bg failed`, every worker result was SUCCESS. All of these are more than 4 hours after the last open, so the 4 h sign-in token had expired and the job still worked, because it only uses the open read routes. Three runs reported `notified=1` (18:19, 00:31, 06:21), which is the scheduled decisions of the server reaching the phone as a notification. Limit: the app process (pid 32135) stayed alive all night, so this shows timer fires over hours of idle, not a cold start of a killed app (that case was the forced run above, after `am kill`).

## Thin-pool refusal, live data

`thin-pool.txt`: real CoinGecko onchain data for the real SKR pool ($464,076 liquidity), then the server's own `evaluate()` (the function behind `POST /api/decide` and the scheduler) with an amount of 4,641 USDC: SKIP, code `thin_pool`, "would move it about 2.00%, limit 1%". A 25 USDC control with the same ceiling is a BUY. Script: `server/src/tools/prove-thin-pool.ts`. The per-week cap is lifted inside the script only, because the cap check runs first. Against the live server the same 4,641 USDC is refused as `over_cap`, so on the live server the thin-pool check cannot fire while the pool is this deep and the caps are 5 and 25 USDC.
