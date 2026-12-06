// Glue: fetch what CoinGecko gives, hand it to decide(), record the result. Any CoinGecko failure becomes
// price=null so decide() returns SKIP "no fresh price" (never buy blind).
import { ATTRIBUTION, CoingeckoClient, TOKENS, type TokenSymbol } from './coingecko.js'
import { decide, type Decision } from './decide.js'
import type { Config } from './config.js'
import type { Store } from './db.js'

export interface EvalRequest { token: TokenSymbol; weeklyUsdc: number; ceilingUsd?: number }
export interface EvalResult {
  decision: Decision
  priceUsd: number | null
  ceilingUsd: number | null
  ceilingSource: 'plan' | '30d_average' | 'none'
  attribution: typeof ATTRIBUTION
}

export async function evaluate(req: EvalRequest, cg: CoingeckoClient, cfg: Config, store: Store, nowMs = Date.now()): Promise<EvalResult> {
  const t = TOKENS[req.token]
  let price: { priceUsd: number; asOfMs: number } | null = null
  let poolLiq: number | null = null
  try {
    price = t.cgId ? await cg.spot(t.cgId) : await cg.onchainPrice(t.mint)
  } catch { price = null }
  if (req.token === 'SKR') {
    try { poolLiq = await cg.topPoolLiquidityUsd(t.mint) } catch { poolLiq = null }
  }
  let ceiling = req.ceilingUsd
  let source: EvalResult['ceilingSource'] = 'plan'
  if (ceiling === undefined) {
    // default ceiling = CoinGecko 30-day average; only SOL has a coin id, SKR plans must carry an explicit ceiling
    try { ceiling = t.cgId ? await cg.average30d(t.cgId) : undefined } catch { ceiling = undefined }
    source = ceiling === undefined ? 'none' : '30d_average'
  }
  const decision = decide({
    token: req.token,
    weeklyUsdc: req.weeklyUsdc,
    ceilingUsd: ceiling ?? null,
    capUsdc: cfg.maxWeeklyUsdc,
    price,
    nowMs,
    maxPriceAgeMs: cfg.maxPriceAgeMs,
    poolLiquidityUsd: poolLiq,
    maxImpactPct: cfg.maxImpactPct,
  })
  store.addDecision({
    ts: nowMs, token: req.token, action: decision.action, code: decision.code, reason: decision.reason,
    priceUsd: price?.priceUsd ?? null, ceilingUsd: ceiling ?? 0, weeklyUsdc: req.weeklyUsdc,
  })
  return { decision, priceUsd: price?.priceUsd ?? null, ceilingUsd: ceiling ?? null, ceilingSource: source, attribution: ATTRIBUTION }
}
