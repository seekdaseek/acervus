// Live proof run. Keyless: CoinGecko's GeckoTerminal mirror serves the same onchain data. With COINGECKO_API_KEY set it ALSO runs
// the real api.coingecko.com / pro-api route. Writes docs/live-check.json (machine-written; every number is a live response).
import { writeFileSync } from 'node:fs'
import { CoingeckoClient, TOKENS } from '../coingecko.js'
import { loadConfig } from '../config.js'
import { Store } from '../db.js'
import { evaluate } from '../evaluate.js'

const out: Record<string, unknown> = { ranAt: new Date().toISOString() }
const store = new Store(':memory:')
const cfg = loadConfig({ ...process.env, ACERVUS_NETWORK: 'mainnet' })

async function run(label: string, cg: CoingeckoClient) {
  const r: Record<string, unknown> = {}
  // retry on 429 only (the keyless mirror throttles per IP); every attempt is in the call log
  const t = async (k: string, f: () => Promise<unknown>) => {
    for (let a = 1; a <= 4; a++) {
      try { r[k] = await f(); return } catch (e) {
        r[k] = { error: String(e), attempts: a }
        if (!String(e).includes('429')) return
        await new Promise((res) => setTimeout(res, 20_000))
      }
    }
  }
  await t('skrTokenInfo', () => cg.tokenInfo(TOKENS.SKR.mint))
  await t('skrOnchainPrice', () => cg.onchainPrice(TOKENS.SKR.mint))
  await t('wsolOnchainPrice', () => cg.onchainPrice(TOKENS.SOL.mint))
  await t('skrTopPool', () => cg.topPool(TOKENS.SKR.mint))
  const pool = r.skrTopPool as { address?: string }
  if (pool?.address) await t('skrPool30dAvg', () => cg.poolAverage30d(pool.address as string))
  await t('skrEvaluate5usdc', () => evaluate({ token: 'SKR', weeklyUsdc: 5 }, cg, cfg, store))
  out[label] = r
}

// the keyless mirror allows ~30 calls/min, so space the calls out (a 429 here is a real response and is logged, not hidden)
const slowFetch = (async (u: string, i: RequestInit) => { await new Promise((r) => setTimeout(r, 4000)); return fetch(u, i) }) as typeof fetch
await run('keyless_geckoterminal_mirror', new CoingeckoClient({ plan: 'demo', apiKey: undefined, mirror: 'geckoterminal', log: store, fetchFn: slowFetch }))
if (cfg.cgApiKey) {
  const live = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store })
  await run(`coingecko_${cfg.cgPlan}`, live)
  try { out[`coingecko_${cfg.cgPlan}_sol_spot`] = await live.spot('solana'); out[`coingecko_${cfg.cgPlan}_sol_avg30d`] = await live.average30d('solana') } catch (e) { out[`coingecko_${cfg.cgPlan}_sol`] = { error: String(e) } }
} else {
  out.coingecko_keyed = 'SKIPPED: COINGECKO_API_KEY not set. api.coingecko.com onchain without a key answers 401 (curl, Dec 6 2026).'
}
out.callLog = store.calls(100)
writeFileSync(new URL('../../../docs/live-check.json', import.meta.url), JSON.stringify(out, null, 2) + '\n')
console.log(JSON.stringify(out, null, 2))
