// Pure decision function: no I/O, so the whole refusal table is testable. CoinGecko inputs arrive already fetched
// (or as an error), and the output is a BUY or a SKIP with a human reason that the History screen prints verbatim.
export type Token = 'SOL' | 'SKR'

export type Decision =
  | { action: 'BUY'; reason: string; code: 'under_ceiling' }
  | {
      action: 'SKIP'
      reason: string
      code: 'over_ceiling' | 'no_ceiling' | 'no_price' | 'stale_price' | 'over_cap' | 'bad_input' | 'thin_pool' | 'no_liquidity_data'
    }

export interface DecideInput {
  token: Token
  weeklyUsdc: number
  /** null = no ceiling could be determined (no plan ceiling and no 30-day average) */
  ceilingUsd: number | null
  /** hard cap in USDC for this network, enforced here as well as in the app and the program */
  capUsdc: number
  /** null when CoinGecko returned nothing usable (4xx/5xx/empty/no key) */
  price: { priceUsd: number; asOfMs: number } | null
  nowMs: number
  maxPriceAgeMs: number
  /** SKR only: deepest-pool liquidity in USD from CoinGecko onchain; null = unknown */
  poolLiquidityUsd?: number | null
  maxImpactPct?: number
}

const usd = (n: number) => `$${n >= 1 ? n.toFixed(2) : n.toPrecision(3)}`

/** constant-product estimate: half of reserve_in_usd is the quote side, so buying `amount` moves price about amount / (L/2) */
export function estimateImpactPct(amountUsd: number, liquidityUsd: number): number {
  return (amountUsd / (liquidityUsd / 2)) * 100
}

export function decide(i: DecideInput): Decision {
  if (!Number.isFinite(i.weeklyUsdc) || i.weeklyUsdc <= 0 || (i.ceilingUsd !== null && !(Number.isFinite(i.ceilingUsd) && i.ceilingUsd > 0))) {
    return { action: 'SKIP', code: 'bad_input', reason: 'invalid plan: weekly amount and ceiling must be positive numbers' }
  }
  if (i.weeklyUsdc > i.capUsdc) {
    return { action: 'SKIP', code: 'over_cap', reason: `weekly amount ${i.weeklyUsdc} USDC is over the ${i.capUsdc} USDC cap` }
  }
  if (!i.price || !(i.price.priceUsd > 0)) {
    return { action: 'SKIP', code: 'no_price', reason: 'no fresh price' }
  }
  if (i.nowMs - i.price.asOfMs > i.maxPriceAgeMs) {
    return { action: 'SKIP', code: 'stale_price', reason: 'no fresh price' }
  }
  if (i.ceilingUsd === null) {
    return { action: 'SKIP', code: 'no_ceiling', reason: 'no ceiling: set one on the plan (30-day average unavailable)' }
  }
  if (i.token === 'SKR') {
    if (i.poolLiquidityUsd == null || !(i.poolLiquidityUsd > 0)) {
      return { action: 'SKIP', code: 'no_liquidity_data', reason: 'SKR pool liquidity unknown, not buying blind' }
    }
    const impact = estimateImpactPct(i.weeklyUsdc, i.poolLiquidityUsd)
    const max = i.maxImpactPct ?? 1
    if (impact > max) {
      return {
        action: 'SKIP',
        code: 'thin_pool',
        reason: `SKR pool too thin: ${i.weeklyUsdc} USDC would move it about ${impact.toFixed(2)}%, limit ${max}%`,
      }
    }
  }
  const p = i.price.priceUsd
  if (p > i.ceilingUsd) {
    return { action: 'SKIP', code: 'over_ceiling', reason: `${i.token} was ${usd(p)}, your ceiling ${usd(i.ceilingUsd)}` }
  }
  return { action: 'BUY', code: 'under_ceiling', reason: `${i.token} was ${usd(p)}, under your ceiling ${usd(i.ceilingUsd)}` }
}
