import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Store } from './db.js'
import { evaluate } from './evaluate.js'
import { createApp } from './app.js'
import type { AddressInfo } from 'node:net'

const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const NOW = 1_800_000_000_000
const series = (n: number, start: number) => ({ prices: Array.from({ length: n }, (_, i) => [i, start + i]) }) // mean = start + (n-1)/2

function rig(routes: Record<string, { status: number; body: unknown }>, env: Record<string, string> = {}) {
  const cfg = loadConfig({ COINGECKO_API_KEY: 'K', ACERVUS_NETWORK: 'mainnet', ...env })
  const store = new Store(':memory:')
  const fetchFn = (async (url: string) => {
    const hit = Object.entries(routes).find(([k]) => url.includes(k))
    const r = hit ? hit[1] : { status: 500, body: {} }
    return new Response(JSON.stringify(r.body), { status: r.status })
  }) as unknown as typeof fetch
  const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store, fetchFn, now: () => NOW })
  return { cfg, store, cg }
}
const solRoutes = (price: number, lastUpdatedSec = NOW / 1000) => ({
  '/simple/price': { status: 200, body: { solana: { usd: price, last_updated_at: lastUpdatedSec } } },
  '/market_chart': { status: 200, body: series(30, 100) }, // 30d avg = 114.5
})

test('default ceiling is the CoinGecko 30-day average; price under it buys', async () => {
  const { cfg, store, cg } = rig(solRoutes(110))
  const r = await evaluate({ token: 'SOL', weeklyUsdc: 5 }, cg, cfg, store, NOW)
  assert.equal(r.ceilingSource, '30d_average'); assert.equal(r.ceilingUsd, 114.5)
  assert.equal(r.decision.action, 'BUY')
})
test('price over the 30-day average skips with the reason', async () => {
  const { cfg, store, cg } = rig(solRoutes(130))
  const r = await evaluate({ token: 'SOL', weeklyUsdc: 5 }, cg, cfg, store, NOW)
  assert.equal(r.decision.action, 'SKIP'); assert.equal(r.decision.reason, 'SOL was $130.00, your ceiling $114.50')
})
test('plan ceiling beats the average', async () => {
  const { cfg, store, cg } = rig(solRoutes(130))
  const r = await evaluate({ token: 'SOL', weeklyUsdc: 5, ceilingUsd: 140 }, cg, cfg, store, NOW)
  assert.equal(r.ceilingSource, 'plan'); assert.equal(r.decision.action, 'BUY')
})
test('CoinGecko 500 on price: SKIP no fresh price, recorded in history and call log', async () => {
  const { cfg, store, cg } = rig({ '/simple/price': { status: 500, body: {} } })
  const r = await evaluate({ token: 'SOL', weeklyUsdc: 5, ceilingUsd: 140 }, cg, cfg, store, NOW)
  assert.equal(r.decision.code, 'no_price'); assert.equal(r.decision.reason, 'no fresh price')
  assert.equal((store.decisions() as Array<{ action: string }>)[0]!.action, 'SKIP')
  assert.equal((store.calls() as Array<{ status: number }>)[0]!.status, 500)
})
test('stale last_updated_at (15 min) skips', async () => {
  const { cfg, store, cg } = rig(solRoutes(100, NOW / 1000 - 900))
  const r = await evaluate({ token: 'SOL', weeklyUsdc: 5, ceilingUsd: 140 }, cg, cfg, store, NOW)
  assert.equal(r.decision.code, 'stale_price')
})
test('mainnet cap is 5 USDC in code; devnet allows 25', async () => {
  const m = rig(solRoutes(100)); const r1 = await evaluate({ token: 'SOL', weeklyUsdc: 6, ceilingUsd: 140 }, m.cg, m.cfg, m.store, NOW)
  assert.equal(r1.decision.code, 'over_cap')
  const d = rig(solRoutes(100), { ACERVUS_NETWORK: 'devnet' }); const r2 = await evaluate({ token: 'SOL', weeklyUsdc: 25, ceilingUsd: 140 }, d.cg, d.cfg, d.store, NOW)
  assert.equal(r2.decision.action, 'BUY')
  const r3 = await evaluate({ token: 'SOL', weeklyUsdc: 26, ceilingUsd: 140 }, d.cg, d.cfg, d.store, NOW)
  assert.equal(r3.decision.code, 'over_cap')
})
test('no key at all: SKIP no fresh price, no fetch', async () => {
  const cfg = loadConfig({}); const store = new Store(':memory:')
  let hits = 0
  const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store, fetchFn: (async () => { hits++; return new Response('{}') }) as unknown as typeof fetch })
  const r = await evaluate({ token: 'SOL', weeklyUsdc: 5, ceilingUsd: 140 }, cg, cfg, store, NOW)
  assert.equal(r.decision.reason, 'no fresh price'); assert.equal(hits, 0)
})
const skrPrice = { status: 200, body: { data: { attributes: { token_prices: { [SKR]: '0.02' } } } } }
const skrPools = (liq: string, address = 'POOLX') => ({ status: 200, body: { data: [{ attributes: { address, reserve_in_usd: liq }, relationships: { base_token: { data: { id: 'solana_' + SKR } } } }] } })
const skrOhlcv = (n: number, close: number) => ({ status: 200, body: { data: { attributes: { ohlcv_list: Array.from({ length: n }, (_, i) => [1000 - i, 0, 0, 0, close, 1]) } } } })
test('SKR: thin pool refuses, deep pool buys (explicit ceiling)', async () => {
  const thin = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('300') })
  const a = await evaluate({ token: 'SKR', weeklyUsdc: 5, ceilingUsd: 0.05 }, thin.cg, thin.cfg, thin.store, NOW)
  assert.equal(a.decision.code, 'thin_pool')
  const deep = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('900000') })
  const b = await evaluate({ token: 'SKR', weeklyUsdc: 5, ceilingUsd: 0.05 }, deep.cg, deep.cfg, deep.store, NOW)
  assert.equal(b.decision.action, 'BUY')
})
test('SKR default ceiling = 30-day average of the deepest pool OHLCV; price over it skips with the reason', async () => {
  const r = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('900000'), '/pools/POOLX/ohlcv/day': skrOhlcv(30, 0.015) })
  const e = await evaluate({ token: 'SKR', weeklyUsdc: 5 }, r.cg, r.cfg, r.store, NOW)
  assert.equal(e.ceilingSource, '30d_average'); assert.ok(Math.abs((e.ceilingUsd ?? 0) - 0.015) < 1e-12)
  assert.equal(e.decision.action, 'SKIP'); assert.equal(e.decision.reason, 'SKR was $0.0200, your ceiling $0.0150')
})
test('SKR default ceiling: price under the 30-day average buys', async () => {
  const r = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('900000'), '/pools/POOLX/ohlcv/day': skrOhlcv(30, 0.03) })
  assert.equal((await evaluate({ token: 'SKR', weeklyUsdc: 5 }, r.cg, r.cfg, r.store, NOW)).decision.action, 'BUY')
})
test('SKR with OHLCV failing and no plan ceiling: SKIP no_ceiling, never guesses', async () => {
  const r = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('900000'), '/ohlcv/': { status: 500, body: {} } })
  const e = await evaluate({ token: 'SKR', weeklyUsdc: 5 }, r.cg, r.cfg, r.store, NOW)
  assert.equal(e.decision.code, 'no_ceiling'); assert.equal(e.ceilingSource, 'none')
})
test('SKR with fewer than 20 OHLCV days: no_ceiling', async () => {
  const r = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('900000'), '/ohlcv/': skrOhlcv(10, 0.015) })
  assert.equal((await evaluate({ token: 'SKR', weeklyUsdc: 5 }, r.cg, r.cfg, r.store, NOW)).decision.code, 'no_ceiling')
})
test('SKR pools endpoint down: SKIP no_liquidity_data (never buy blind)', async () => {
  const r = rig({ '/token_price/': skrPrice, '/tokens/': { status: 429, body: {} } })
  assert.equal((await evaluate({ token: 'SKR', weeklyUsdc: 5, ceilingUsd: 0.05 }, r.cg, r.cfg, r.store, NOW)).decision.code, 'no_liquidity_data')
})
test('SKR price endpoint down: SKIP no fresh price', async () => {
  const r = rig({ '/token_price/': { status: 500, body: {} }, '/tokens/': skrPools('900000') })
  assert.equal((await evaluate({ token: 'SKR', weeklyUsdc: 5, ceilingUsd: 0.05 }, r.cg, r.cfg, r.store, NOW)).decision.reason, 'no fresh price')
})
test('SKR weekly amount over the mainnet cap is refused before any pricing matters', async () => {
  const r = rig({ '/token_price/': skrPrice, '/tokens/': skrPools('900000') })
  assert.equal((await evaluate({ token: 'SKR', weeklyUsdc: 6, ceilingUsd: 0.05 }, r.cg, r.cfg, r.store, NOW)).decision.code, 'over_cap')
})

test('HTTP: /api/decide returns the decision + "Data provided by CoinGecko"; bad input is 400; key never in /api/calls', async () => {
  const { cfg, store, cg } = rig(solRoutes(100, Date.now() / 1000), { COINGECKO_API_KEY: 'SECRETKEY123' })
  const srv = createApp(cfg, cg, store).listen(0, '127.0.0.1')
  await new Promise((r) => srv.once('listening', r))
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
  try {
    const ok = await (await fetch(base + '/api/decide', { method: 'POST', body: JSON.stringify({ token: 'SOL', weeklyUsdc: 5, ceilingUsd: 140 }) })).json() as { decision: { action: string }; attribution: { text: string; url: string } }
    assert.equal(ok.decision.action, 'BUY'); assert.equal(ok.attribution.text, 'Data provided by CoinGecko'); assert.equal(ok.attribution.url, 'https://www.coingecko.com')
    assert.equal((await fetch(base + '/api/decide', { method: 'POST', body: JSON.stringify({ token: 'DOGE', weeklyUsdc: 5 }) })).status, 400)
    assert.equal((await fetch(base + '/api/decide', { method: 'POST', body: '{nope' })).status, 400)
    assert.equal((await fetch(base + '/api/nothing')).status, 404)
    const calls = await (await fetch(base + '/api/calls')).text()
    assert.ok(!calls.includes('SECRETKEY123'))
    const health = await (await fetch(base + '/api/health')).json() as Record<string, unknown>
    assert.equal(health.keyConfigured, true); assert.ok(!JSON.stringify(health).includes('SECRETKEY123'))
  } finally { srv.close() }
})
