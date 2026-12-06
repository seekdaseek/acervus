import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authHeader, baseUrl, CgError, CoingeckoClient, type CallLog } from './coingecko.js'

type Call = { url: string; headers: Record<string, string> }
function mk(plan: 'demo' | 'pro', apiKey: string | undefined, responder: (url: string) => { status: number; body: unknown }, now = () => 1_000) {
  const calls: Call[] = []
  const logs: Array<{ endpoint: string; status: number; ts: number; note?: string }> = []
  const log: CallLog = { record: (e) => logs.push(e) }
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string> })
    const r = responder(url)
    return new Response(JSON.stringify(r.body), { status: r.status })
  }) as unknown as typeof fetch
  return { cg: new CoingeckoClient({ plan, apiKey, log, fetchFn, now }), calls, logs }
}

test('demo plan: api.coingecko.com + x-cg-demo-api-key', async () => {
  const { cg, calls } = mk('demo', 'KEY', () => ({ status: 200, body: { solana: { usd: 150, last_updated_at: 1 } } }))
  await cg.spot('solana')
  assert.ok(calls[0]!.url.startsWith('https://api.coingecko.com/api/v3/simple/price'))
  assert.deepEqual(Object.keys(calls[0]!.headers).sort(), ['accept', 'x-cg-demo-api-key'])
})
test('pro plan: pro-api.coingecko.com + x-cg-pro-api-key', async () => {
  const { cg, calls } = mk('pro', 'KEY', () => ({ status: 200, body: { solana: { usd: 150 } } }))
  await cg.spot('solana')
  assert.ok(calls[0]!.url.startsWith('https://pro-api.coingecko.com/api/v3/'))
  assert.equal(calls[0]!.headers['x-cg-pro-api-key'], 'KEY')
  assert.equal(calls[0]!.headers['x-cg-demo-api-key'], undefined)
})
test('helpers', () => {
  assert.equal(baseUrl('demo'), 'https://api.coingecko.com/api/v3')
  assert.deepEqual(authHeader('pro', 'k'), { 'x-cg-pro-api-key': 'k' })
})
test('spot parses price and last_updated_at', async () => {
  const { cg } = mk('demo', 'K', () => ({ status: 200, body: { solana: { usd: 142.5, last_updated_at: 1700 } } }))
  const q = await cg.spot('solana')
  assert.equal(q.priceUsd, 142.5)
  assert.equal(q.asOfMs, 1_700_000)
})
test('4xx and 5xx throw CgError and are logged with status', async () => {
  for (const status of [401, 429, 500, 503]) {
    const { cg, logs } = mk('demo', 'K', () => ({ status, body: {} }))
    await assert.rejects(cg.spot('solana'), (e: unknown) => e instanceof CgError && e.status === status)
    assert.equal(logs.at(-1)!.status, status)
  }
})
test('empty body / missing coin / zero price throw', async () => {
  for (const body of [{}, { solana: {} }, { solana: { usd: 0 } }, { solana: { usd: 'x' } }]) {
    const { cg } = mk('demo', 'K', () => ({ status: 200, body }))
    await assert.rejects(cg.spot('solana'))
  }
})
test('missing API key: throws, makes no network call, logs it', async () => {
  const { cg, calls, logs } = mk('demo', undefined, () => ({ status: 200, body: {} }))
  await assert.rejects(cg.spot('solana'))
  assert.equal(calls.length, 0)
  assert.equal(logs[0]!.status, 0)
})
test('network failure is logged and thrown', async () => {
  const log: CallLog = { record: (e) => logs.push(e) }
  const logs: Array<{ status: number }> = []
  const cg = new CoingeckoClient({ plan: 'demo', apiKey: 'K', log, fetchFn: (async () => { throw new Error('boom') }) as unknown as typeof fetch })
  await assert.rejects(cg.spot('solana'))
  assert.equal(logs[0]!.status, 0)
})
test('60 s cache: second call inside the window does not hit the network or the log', async () => {
  let t = 1_000
  const { cg, calls, logs } = mk('demo', 'K', () => ({ status: 200, body: { solana: { usd: 1 } } }), () => t)
  await cg.spot('solana'); t += 59_000; await cg.spot('solana')
  assert.equal(calls.length, 1); assert.equal(logs.length, 1)
  t += 2_000; await cg.spot('solana')
  assert.equal(calls.length, 2)
})
test('failed calls are not cached', async () => {
  let ok = false
  const { cg, calls } = mk('demo', 'K', () => (ok ? { status: 200, body: { solana: { usd: 5 } } } : { status: 500, body: {} }))
  await assert.rejects(cg.spot('solana')); ok = true
  assert.equal((await cg.spot('solana')).priceUsd, 5); assert.equal(calls.length, 2)
})
test('average30d: mean of daily closes; < 20 points throws', async () => {
  const mkSeries = (n: number) => ({ prices: Array.from({ length: n }, (_, i) => [i, 100 + i]) })
  const a = mk('demo', 'K', () => ({ status: 200, body: mkSeries(30) }))
  assert.equal(await a.cg.average30d('solana'), 114.5)
  const b = mk('demo', 'K', () => ({ status: 200, body: mkSeries(10) }))
  await assert.rejects(b.cg.average30d('solana'))
})
test('onchainPrice reads token_prices[mint]', async () => {
  const mint = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
  const { cg, calls } = mk('demo', 'K', () => ({ status: 200, body: { data: { attributes: { token_prices: { [mint]: '0.0213' } } } } }))
  assert.equal((await cg.onchainPrice(mint)).priceUsd, 0.0213)
  assert.ok(calls[0]!.url.includes('/onchain/simple/networks/solana/token_price/' + mint))
})
test('topPoolLiquidityUsd takes the deepest pool', async () => {
  const { cg } = mk('demo', 'K', () => ({ status: 200, body: { data: [{ attributes: { reserve_in_usd: '1000' } }, { attributes: { reserve_in_usd: '9000.5' } }, { attributes: {} }] } }))
  assert.equal(await cg.topPoolLiquidityUsd('m'), 9000.5)
})
test('the API key never appears in the logged endpoint', async () => {
  const { cg, logs } = mk('demo', 'SECRETKEY123', () => ({ status: 200, body: { solana: { usd: 1 } } }))
  await cg.spot('solana')
  assert.ok(!JSON.stringify(logs).includes('SECRETKEY123'))
})
