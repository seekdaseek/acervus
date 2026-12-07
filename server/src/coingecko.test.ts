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
const MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const poolRow = (address: string, liq: string, base = MINT) => ({ attributes: { address, reserve_in_usd: liq }, relationships: { base_token: { data: { id: 'solana_' + base } } } })
test('topPool takes the deepest pool where the token is BASE, ignoring pools where it is the quote', async () => {
  const { cg } = mk('demo', 'K', () => ({ status: 200, body: { data: [poolRow('small', '1000'), poolRow('deep', '9000.5'), poolRow('quoteside', '99999', 'OTHER'), { attributes: {} }] } }))
  assert.deepEqual(await cg.topPool(MINT), { address: 'deep', liquidityUsd: 9000.5 })
})
test('topPool throws when no base pool exists', async () => {
  const { cg } = mk('demo', 'K', () => ({ status: 200, body: { data: [poolRow('x', '5', 'OTHER')] } }))
  await assert.rejects(cg.topPool(MINT))
})
test('poolAverage30d: mean of closes (index 4), newest-first list, calls the ohlcv/day endpoint; < 20 days throws', async () => {
  const list = (n: number) => ({ data: { attributes: { ohlcv_list: Array.from({ length: n }, (_, i) => [1000 - i, 0, 0, 0, 0.01 + i * 0.001, 5]) } } })
  const a = mk('demo', 'K', () => ({ status: 200, body: list(30) }))
  assert.ok(Math.abs((await a.cg.poolAverage30d('POOL')) - (0.01 + 0.001 * 14.5)) < 1e-12)
  assert.ok(a.calls[0]!.url.includes('/onchain/networks/solana/pools/POOL/ohlcv/day?aggregate=1&limit=30&currency=usd&token=base'))
  const b = mk('demo', 'K', () => ({ status: 200, body: list(19) }))
  await assert.rejects(b.cg.poolAverage30d('POOL'))
})
test('tokenInfo reads name, symbol, decimals', async () => {
  const { cg } = mk('demo', 'K', () => ({ status: 200, body: { data: { attributes: { name: 'Seeker', symbol: 'SKR', decimals: 6, address: MINT } } } }))
  assert.deepEqual(await cg.tokenInfo(MINT), { name: 'Seeker', symbol: 'SKR', decimals: 6, address: MINT })
})
test('mirror mode: GeckoTerminal base, no /onchain prefix, no key header, no key needed', async () => {
  const calls: string[] = []; const hdrs: Array<Record<string, string>> = []
  const fetchFn = (async (u: string, init: RequestInit) => { calls.push(u); hdrs.push(init.headers as Record<string, string>); return new Response(JSON.stringify({ data: { attributes: { token_prices: { [MINT]: '0.008' } } } })) }) as unknown as typeof fetch
  const cg = new CoingeckoClient({ plan: 'demo', apiKey: undefined, mirror: 'geckoterminal', log: { record() {} }, fetchFn })
  assert.equal((await cg.onchainPrice(MINT)).priceUsd, 0.008)
  assert.equal(calls[0], `https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/${MINT}`)
  assert.deepEqual(Object.keys(hdrs[0]!), ['accept'])
})
test('the API key never appears in the logged endpoint', async () => {
  const { cg, logs } = mk('demo', 'SECRETKEY123', () => ({ status: 200, body: { solana: { usd: 1 } } }))
  await cg.spot('solana')
  assert.ok(!JSON.stringify(logs).includes('SECRETKEY123'))
})

test('poolSeries: hourly closes oldest first from the ohlcv/hour endpoint, hits limit=720; < 24 hours throws', async () => {
  const list = (n: number) => ({ data: { attributes: { ohlcv_list: Array.from({ length: n }, (_, i) => [1_700_000_000 + (n - i) * 3600, 0, 0, 0, 0.01 + (n - i) * 0.0001, 5]) } } })
  const a = mk('pro', 'K', () => ({ status: 200, body: list(48) }))
  const s = await a.cg.poolSeries('POOL')
  assert.equal(s.length, 48)
  assert.ok(s[0]!.tsMs < s[47]!.tsMs, 'oldest first')
  assert.equal(s[47]!.tsMs, (1_700_000_000 + 48 * 3600) * 1000)
  assert.ok(a.calls[0]!.url.includes('/onchain/networks/solana/pools/POOL/ohlcv/hour?aggregate=1&limit=720&currency=usd&token=base'))
  const b = mk('pro', 'K', () => ({ status: 200, body: list(23) }))
  await assert.rejects(b.cg.poolSeries('POOL'))
})
