import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { createApp } from './app.js'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Store } from './db.js'
import { Faucet, IP_MAX_CLAIMS, WALLET_COOLDOWN_MS, type FaucetChain } from './faucet.js'

const W1 = 'ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX'
const fakeChain = (): FaucetChain & { calls: string[]; fail: boolean } => {
  const c = { calls: [] as string[], fail: false, async fund(o: string) { if (c.fail) throw new Error('rpc down'); c.calls.push(o); return `sig${c.calls.length}` } }
  return c
}

test('claim grants 25 tUSD + 0.02 SOL, labelled devnet test token, never USDC', async () => {
  const chain = fakeChain(), f = new Faucet(new Store(':memory:'), chain, () => 1000)
  const r = await f.claim(W1, '1.2.3.4')
  assert.deepEqual(r.ok && [r.tusd, r.sol, r.label, r.token], [25, 0.02, 'devnet test token', 'tUSD'])
  assert.deepEqual(chain.calls, [W1])
})

test('same wallet again within 24 h is refused with retryAfter; after 24 h it works', async () => {
  let t = 1_000_000
  const chain = fakeChain(), f = new Faucet(new Store(':memory:'), chain, () => t)
  assert.equal((await f.claim(W1, 'a')).ok, true)
  t += 3600_000
  const r = await f.claim(W1, 'b')
  assert.equal(r.ok, false)
  assert.equal(!r.ok && r.code, 'wallet_cooldown')
  assert.equal(!r.ok && r.retryAfterS, (WALLET_COOLDOWN_MS - 3600_000) / 1000)
  t += WALLET_COOLDOWN_MS
  assert.equal((await f.claim(W1, 'b')).ok, true)
  assert.equal(chain.calls.length, 2)
})

test('one IP is limited to IP_MAX_CLAIMS wallets per 24 h', async () => {
  const chain = fakeChain(), f = new Faucet(new Store(':memory:'), chain, () => 5000)
  const { generateKeyPairSigner } = await import('@solana/kit')
  for (let i = 0; i < IP_MAX_CLAIMS; i++) assert.equal((await f.claim((await generateKeyPairSigner()).address, '9.9.9.9')).ok, true)
  const r = await f.claim((await generateKeyPairSigner()).address, '9.9.9.9')
  assert.equal(!r.ok && r.code, 'ip_limit')
  assert.equal((await f.claim((await generateKeyPairSigner()).address, '8.8.8.8')).ok, true) // another IP is fine
})

test('bad wallet strings are refused before the chain is touched', async () => {
  const chain = fakeChain(), f = new Faucet(new Store(':memory:'), chain)
  for (const bad of [undefined, 42, '', 'not-an-address', W1 + 'x', '0'.repeat(44)]) {
    const r = await f.claim(bad, 'ip')
    assert.equal(!r.ok && r.code, 'bad_wallet', String(bad))
  }
  assert.equal(chain.calls.length, 0)
})

test('a failed send does not burn the wallet\'s 24 h claim', async () => {
  const chain = fakeChain(), f = new Faucet(new Store(':memory:'), chain)
  chain.fail = true
  assert.equal((await f.claim(W1, 'ip')).ok, false)
  chain.fail = false
  assert.equal((await f.claim(W1, 'ip')).ok, true)
})

test('disabled faucet (no chain) says so', async () => {
  const r = await new Faucet(new Store(':memory:'), null).claim(W1, 'ip')
  assert.equal(!r.ok && r.code, 'disabled')
})

async function serve(env: Record<string, string>, faucet?: Faucet) {
  const cfg = loadConfig({ COINGECKO_API_KEY: 'K', ...env })
  const store = new Store(':memory:')
  const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store, fetchFn: (async () => new Response('{}', { status: 500 })) as never })
  const srv = createApp(cfg, cg, store, faucet).listen(0, '127.0.0.1')
  await new Promise((r) => srv.once('listening', r))
  return { srv, base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` }
}

test('HTTP: POST /api/faucet 200 then 429; health names the devnet token, not USDC', async () => {
  const f = new Faucet(new Store(':memory:'), fakeChain(), () => 1000)
  const { srv, base } = await serve({ ACERVUS_NETWORK: 'devnet', TUSD_MINT: '11111111111111111111111111111112', FAUCET_KEYPAIR: '[1]' }, f)
  try {
    const post = () => fetch(`${base}/api/faucet`, { method: 'POST', body: JSON.stringify({ wallet: W1 }) })
    const a = await post(); assert.equal(a.status, 200); assert.equal(((await a.json()) as { label: string }).label, 'devnet test token')
    const b = await post(); assert.equal(b.status, 429)
    const h = (await (await fetch(`${base}/api/health`)).json()) as { stable: { symbol: string; label: string }; faucet: boolean; network: string }
    assert.deepEqual([h.network, h.stable.symbol, h.stable.label, h.faucet], ['devnet', 'tUSD', 'devnet test token', true])
    const bad = await fetch(`${base}/api/faucet`, { method: 'POST', body: JSON.stringify({ wallet: 'nope' }) }); assert.equal(bad.status, 400)
  } finally { srv.close() }
})

test('HTTP: mainnet has no faucet route and health says real USDC with the 5 cap', async () => {
  const { srv, base } = await serve({ ACERVUS_NETWORK: 'mainnet' })
  try {
    assert.equal((await fetch(`${base}/api/faucet`, { method: 'POST', body: '{}' })).status, 404)
    const h = (await (await fetch(`${base}/api/health`)).json()) as { stable: { symbol: string; mint: string }; faucet: boolean; maxWeeklyUsdc: number }
    assert.deepEqual([h.stable.symbol, h.stable.mint, h.faucet, h.maxWeeklyUsdc], ['USDC', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', false, 5])
  } finally { srv.close() }
})
