# Mainnet swap leg: simulated, never executed

**Label: SIMULATED on mainnet state. No transaction was sent. No funds moved. No key was used.**

What this proves: the swap leg's instructions (create the two token accounts if missing, then Jupiter's route USDC to wSOL
paid into the owner's own wSOL account) are valid against current mainnet state, and the simulation shows the output
account gaining what the quote promised.

What this does not prove: the pull from the Subscriptions program in front of it. No acervus delegation exists on mainnet
(no funded wallet), so that instruction cannot be simulated there. The pull is proven on devnet and on a local validator
(see LOG.md Step 4). The full pull+swap transaction has therefore NEVER run, simulated or real, on mainnet.

How: `cd server && npm run build && node dist/tools/simulate-swap.js H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS 5`
The account is a public wallet that holds USDC (chosen from public token-account balances); `simulateTransaction` with
`sigVerify:false, replaceRecentBlockhash:true`, reading the two token accounts before and after. The payer signature is
empty. In this run the simulated payer's USDC account is the one that is spent, so its delta is -5 USDC; in the real
transaction the pull fills the executor's account first and its delta must be 0 (checked the same way).

Run at the time shown, CoinGecko SOL price against Jupiter's implied price within the 1.5% guard.

```json
{
  "simulatedOnMainnetState": true,
  "sent": false,
  "at": "2026-12-06T21:45:36.769Z",
  "owner": "H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS",
  "usdcIn": "5",
  "coingeckoSolUsd": 61.79,
  "jupiterImpliedSolUsd": 61.848558411535066,
  "quotedOutLamports": "80842628",
  "minOutLamports": "80438415",
  "simulatedUserGainLamports": "80842628",
  "simulatedPayerUsdcDelta": "-5000000",
  "unitsConsumed": "49372",
  "wireBytes": 598
}
```

Program logs:

```
Program ComputeBudget111111111111111111111111111111 invoke [1]
Program ComputeBudget111111111111111111111111111111 success
Program ComputeBudget111111111111111111111111111111 invoke [1]
Program ComputeBudget111111111111111111111111111111 success
Program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL invoke [1]
Program log: CreateIdempotent
Program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL consumed 5838 of 449700 compute units
Program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL success
Program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL invoke [1]
Program log: CreateIdempotent
Program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL consumed 4339 of 443862 compute units
Program ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL success
Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 invoke [1]
Program log: Instruction: Route
Program whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc invoke [2]
Program log: Instruction: Swap
Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [3]
Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 76 of 408023 compute units
Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA success
Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [3]
Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA consumed 83 of 405930 compute units
Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA success
Program data: 4cpJr5MroJZowQw6x63HLj9fsqaHKhx7g1G0uMOlkMFIUUE/4Y2EZgBaH89vTVmpPwAAAAAAAAAA7CTCb2TNqT8AAAAAAAAAAEBLTAAAAAAAhI/RBAAAAAAAAAAAAAAAAAAAAAAAAAAAswEAAAAAAABBAAAAAAAAAA==
Program whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc consumed 32626 of 435844 compute units
Program whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc success
Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 invoke [2]
Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 consumed 90 of 401339 compute units
Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 success
Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 consumed 38895 of 439523 compute units
Program return: JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 hI/RBAAAAAA=
Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 success
```

Checks the code makes before it would ever send (src/chain/swap.ts, tests in src/chain/swap.test.ts):
quote is the pair, amount, slippage (50 bps) and exact-in we asked for; price impact at most 1%; implied price within 1.5%
of the CoinGecko price the decision used; only Jupiter, token, associated-token, system and compute-budget programs appear;
simulation must show the user's wSOL account gaining at least the quote's minimum and the executor's USDC account ending where
it started. Any miss records a SKIP with the code and nothing is sent.
