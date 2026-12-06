import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decide, estimateImpactPct, type DecideInput } from './decide.js'

const NOW = 1_800_000_000_000
const base: DecideInput = {
  token: 'SOL', weeklyUsdc: 5, ceilingUsd: 150, capUsdc: 5,
  price: { priceUsd: 140, asOfMs: NOW - 60_000 }, nowMs: NOW, maxPriceAgeMs: 600_000,
}
const table: Array<[string, Partial<DecideInput>, string, string]> = [
  ['buy: price under ceiling', {}, 'BUY', 'under_ceiling'],
  ['buy: price equals ceiling', { price: { priceUsd: 150, asOfMs: NOW } }, 'BUY', 'under_ceiling'],
  ['skip: price over ceiling', { price: { priceUsd: 151, asOfMs: NOW } }, 'SKIP', 'over_ceiling'],
  ['skip: no price (CoinGecko failed)', { price: null }, 'SKIP', 'no_price'],
  ['skip: zero price', { price: { priceUsd: 0, asOfMs: NOW } }, 'SKIP', 'no_price'],
  ['skip: stale price (11 min)', { price: { priceUsd: 100, asOfMs: NOW - 11 * 60_000 } }, 'SKIP', 'stale_price'],
  ['buy: price exactly 10 min old is still fresh', { price: { priceUsd: 100, asOfMs: NOW - 600_000 } }, 'BUY', 'under_ceiling'],
  ['skip: over cap', { weeklyUsdc: 5.01 }, 'SKIP', 'over_cap'],
  ['skip: over cap beats a good price', { weeklyUsdc: 25, price: { priceUsd: 1, asOfMs: NOW } }, 'SKIP', 'over_cap'],
  ['skip: zero amount', { weeklyUsdc: 0 }, 'SKIP', 'bad_input'],
  ['skip: negative ceiling', { ceilingUsd: -1 }, 'SKIP', 'bad_input'],
  ['skip: no ceiling available', { ceilingUsd: null }, 'SKIP', 'no_ceiling'],
  ['skip: no ceiling but no price reports the price first', { ceilingUsd: null, price: null }, 'SKIP', 'no_price'],
]
for (const [name, over, action, code] of table) {
  test(name, () => {
    const d = decide({ ...base, ...over })
    assert.equal(d.action, action)
    assert.equal(d.code, code)
  })
}

test('skip reason reads like the History row', () => {
  const d = decide({ ...base, price: { priceUsd: 160, asOfMs: NOW } })
  assert.equal(d.reason, 'SOL was $160.00, your ceiling $150.00')
})
test('no fresh price reason is the brief wording', () => {
  assert.equal(decide({ ...base, price: null }).reason, 'no fresh price')
  assert.equal(decide({ ...base, price: { priceUsd: 1, asOfMs: NOW - 700_000 } }).reason, 'no fresh price')
})

const skr: DecideInput = { ...base, token: 'SKR', ceilingUsd: 0.05, price: { priceUsd: 0.02, asOfMs: NOW }, poolLiquidityUsd: 2_000_000, maxImpactPct: 1 }
test('SKR buys when the pool absorbs the amount', () => assert.equal(decide(skr).action, 'BUY'))
test('SKR skips on a thin pool (5 USDC into $400 pool ~2.5%)', () => {
  const d = decide({ ...skr, poolLiquidityUsd: 400 })
  assert.equal(d.code, 'thin_pool')
})
test('SKR skips when liquidity is unknown', () => {
  assert.equal(decide({ ...skr, poolLiquidityUsd: null }).code, 'no_liquidity_data')
  assert.equal(decide({ ...skr, poolLiquidityUsd: undefined }).code, 'no_liquidity_data')
})
test('impact estimate: 5 into 1000 total liquidity = 1%', () => assert.equal(estimateImpactPct(5, 1000), 1))
test('SKR boundary: exactly 1% impact is allowed', () => assert.equal(decide({ ...skr, poolLiquidityUsd: 1000 }).action, 'BUY'))
