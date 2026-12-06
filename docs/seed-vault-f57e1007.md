# Seed Vault signing failure `0xf57e1007` on the Seeker (2026-12-06)

Status: CLEARED by restarting the Seeker (2026-12-06 ~15:42 local). Root cause UNKNOWN. Workaround: restart the Seeker. All earlier failures, times and versions below are kept as observed. The app itself was never the cause (see "What this rules out").

## Failure table (all on the same Seeker, all observed in logcat, 2026-12-06)

| Row | App | Account | Chain | Action | Result | Error |
|---|---|---|---|---|---|---|
| a | nuntius (`app.ochinimus.nuntius`) | natX requested (pick not logged) | mainnet | Sign-in (sign message) | FAIL | `0xf57e1007` (TA) |
| b | acervus (`app.ochinimus.acervus`) | natX | mainnet | Sign Message | FAIL | `0xf57e1007` (TA) |
| b' | acervus | natX | devnet | Sign Message | FAIL | `0xf57e1007` (TA) |
| c | acervus | dapp2 | mainnet | Sign Message | FAIL | `0xf57e1007` (TA) |

In every row the wallet reaches its own Verify/Approve sheet, the user approves (fingerprint), and then Seed Vault logs:

```
SVCA: sign_transaction invoke failed with ret: 0xf57e1007 origin: 4 (TA)
SV_CA_GLUELAYER: sign_transaction returned error f57e1007, attempts_left 255
SeedVaultService: Could not get signed transaction from JNI/TA!
SeedVault-AuthorizeActivity: actionSignTransaction result empty. Something went wrong
```

The Approve button then stays on screen and the app times out (`TimeoutException: Timed out waiting for response with id=N`, or `CancellationException` in nuntius). Connect/authorize succeeds in every row; only the TA signing step fails.

## Versions on the device

| Item | Value |
|---|---|
| Device | Solana Seeker, serial redacted |
| Build fingerprint | `solanamobile/seeker_eea/seeker:16/BP2A.261008.100.A3/mp1V1320:user/release-keys` |
| Android | 16, security patch 2026-09-05 |
| Seed Vault (`com.solanamobile.seedvaultimpl`) | 1.1.2 (43), updated 2026-02-19 |
| Seed Vault Wallet (`com.solanamobile.wallet`) | 1.23.0 (21965), **updated 2026-11-29** |

## Timeline

- nuntius signed on this same phone on **2026-09-22** (mainnet `initSubscriptionAuthority`, from a second Seed Vault account) and again on **2026-10-05** (owner-stated).
- Seed Vault Wallet updated to 1.23.0 on **2026-11-29**.
- Today (2026-12-06) the same nuntius build fails with `0xf57e1007`, as does acervus. Neither app changed in a way that touches the sign path.

## What this rules out

- Not acervus: nuntius fails identically.
- Not the account: natX and dapp2 both fail.
- Not the chain: devnet and mainnet both fail. (Hypothesis "wallet is on mainnet, app asked for devnet" tested and refuted; acervus sent `chain: solana:mainnet` in row b and c.)
- Not an MWA library or payload difference: nuntius uses its own MWA stack and fails the same way.

What it points at: the Seed Vault trusted application (TA, `origin: 4`), most likely tied to the Seed Vault Wallet 1.23.0 update. This is a suspicion from the timeline, not proven.

## Logcat excerpts (auth tokens redacted)

Excerpts live in this repo:
- `docs/seeker-sign-mainnet-test-logcat.txt` (row b)
- `docs/seeker-sign-nuntius-test-logcat.txt` (row a)
- `docs/seeker-sign-dapp2-test-logcat.txt` (row c)
- Screens: `docs/screens/test-m-*.png`, `docs/screens/test-c-*.png`

## Resolution (2026-12-06)

After the user restarted the Seeker (uptime 3 min at 15:45), the failure cleared. Same app build, same accounts, same chain (`solana:mainnet`), same Seed Vault versions as before the restart:

| Time (local) | App | Account | Chain | Result | Evidence |
|---|---|---|---|---|---|
| 15:44 | acervus Sign Message | dapp2 | mainnet | **SUCCESS** ("Message signed") | `docs/seeker-sign-dapp2-after-restart-logcat.txt`, `docs/screens/step1-dapp2-signed-after-restart.png` |
| 15:46 | acervus Sign Message | natX (DAPP) | mainnet | **SUCCESS** ("Message signed") | `docs/seeker-sign-natx-after-restart-logcat.txt`, `docs/screens/step1-natx-signed.png` |

In both successful runs `actionSignTransaction` is followed by `Responding with result for id=2` and there is no `f57e1007` line (`grep -c f57e` on the excerpts is 0).

What this means:
- The Seed Vault Wallet 1.23.0 update (2026-11-29) is no longer a good suspect: the same version signs after a restart. A stuck trusted-app (TA) state that a restart clears fits the evidence better, but that is a guess. Root cause unknown.
- Not retested after the restart: nuntius, and acervus on devnet.
- The `attempts_left 255` field never changed during the failures.

Workaround for users and judges: if Seed Vault signing hangs on Approve or times out, restart the Seeker, then retry.
