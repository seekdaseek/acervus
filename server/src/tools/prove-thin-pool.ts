// Live proof of the thin-pool refusal. Real CoinGecko onchain data for the real SKR pool, then the server's own evaluate()
// (the same function behind POST /api/decide and the scheduler). The per-week cap is lifted in this script only, because the
// cap check runs first in decide() and 5 or 25 USDC never moves a pool this deep by 1%. Nothing is written to the live database.
import { CoingeckoClient, TOKENS } from '../coingecko.js'
import { loadConfig } from '../config.js'
import { Store } from '../db.js'
import { evaluate } from '../evaluate.js'

const store = new Store(':memory:')
const cfg = { ...loadConfig(), maxWeeklyUsdc: 1_000_000 }
const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store })
const line = (s: string) => console.log(s)

const price = await cg.onchainPrice(TOKENS.SKR.mint)
const pool = await cg.topPool(TOKENS.SKR.mint)
const limit = cfg.maxImpactPct
const threshold = (pool.liquidityUsd / 2) * (limit / 100)
line(`ran at ${new Date().toISOString()}`)
line(`source: CoinGecko onchain (plan ${cfg.cgPlan}, key ${cfg.cgApiKey ? 'set' : 'NOT set'}), Data provided by CoinGecko`)
line(`SKR mint ${TOKENS.SKR.mint}`)
line(`SKR price from /onchain/simple/networks/solana/token_price: $${price.priceUsd}`)
line(`deepest pool from /onchain/networks/solana/tokens/{mint}/pools: ${pool.address}`)
line(`pool liquidity (reserve_in_usd): $${pool.liquidityUsd.toFixed(2)}`)
line(`impact limit: ${limit}%  ->  largest amount accepted: about $${threshold.toFixed(2)} (amount / (liquidity / 2))`)
line('')
for (const [label, amount] of [['too large', Math.ceil(threshold * 2)], ['control, 25 USDC', 25]] as const) {
  const r = await evaluate({ token: 'SKR', weeklyUsdc: amount, ceilingUsd: price.priceUsd * 2 }, cg, cfg, store)
  line(`case: ${label}`)
  line(`  request: token SKR, weeklyUsdc ${amount}, ceilingUsd ${(price.priceUsd * 2).toPrecision(4)} (twice the price, so the ceiling is not the reason)`)
  line(`  response: ${JSON.stringify({ action: r.decision.action, code: r.decision.code, reason: r.decision.reason, priceUsd: r.priceUsd })}`)
}
const calls = store.db.prepare('SELECT endpoint, status FROM cg_calls ORDER BY id').all() as Array<{ endpoint: string; status: number }>
line('')
line('CoinGecko calls made: ' + calls.map((c) => `${c.endpoint.split('?')[0]} ${c.status}`).join(' | '))
