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
