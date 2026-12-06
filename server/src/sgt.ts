// Seeker Genesis Token check, on mainnet whatever network the plans live on (the token is a mainnet token).
import { createSolanaRpc, address } from '@solana/kit'
import { hasSeekerGenesisToken } from '@solana-mobile/skr-genesis-token'

const MAINNET = 'https://api.mainnet-beta.solana.com'

/** Cached for an hour per wallet. A failed lookup is "no" and is not cached, so a flaky RPC never grants or locks anything for long. */
export function makeSgtCheck(rpcUrl: string = MAINNET, now: () => number = Date.now, lookup?: (owner: string) => Promise<boolean>) {
  const rpc = createSolanaRpc(rpcUrl)
  const run = lookup ?? ((owner: string) => hasSeekerGenesisToken(rpc, address(owner)))
  const cache = new Map<string, { at: number; v: boolean }>()
  return async (owner: string): Promise<boolean> => {
    const hit = cache.get(owner)
    if (hit && now() - hit.at < 3_600_000) return hit.v
    const v = await run(owner)
    cache.set(owner, { at: now(), v })
    return v
  }
}
