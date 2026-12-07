// Audit F1-F3, checked over HTTP and through the planner. Each test names the attack it closes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { createApp } from './app.js'
import { newWallet, signIn, type TestWallet } from './auth-testkit.js'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Auth } from './auth.js'
import { Store } from './db.js'
import { Planner, type PlanChain } from './planner.js'

const MINT = '11111111111111111111111111111112'
const NOW = 1_800_000_000_000
const clock = { t: NOW }

function rig(env: Record<string, string> = {}) {
  const cfg = loadConfig({ COINGECKO_API_KEY: 'K', ACERVUS_NETWORK: 'devnet', ...env })
  const store = new Store(':memory:')
  const px = { price: 100, avg: 120 }
  const fetchFn = (async (url: string) => {
    if (url.includes('/simple/price')) return new Response(JSON.stringify({ solana: { usd: px.price, last_updated_at: clock.t / 1000 } }))
    if (url.includes('/market_chart')) return new Response(JSON.stringify({ prices: Array.from({ length: 30 }, (_, i) => [i, px.avg]) }))
    return new Response('{}', { status: 500 })
  }) as unknown as typeof fetch
  clock.t = NOW
  const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store, fetchFn, now: () => clock.t, cacheMs: 0 })
  const recs = new Map<string, { amountPerPeriod: string; periodLengthS: number; expiryTs: number }>()
  let grants = 0
  const chain = {
    async swapBuy() { throw new Error('devnet') },
    async buildGrant(t: { weeklyBase: bigint; expiryTs: bigint }) { recs.set(`PDA${grants + 1}`, { amountPerPeriod: t.weeklyBase.toString(), periodLengthS: cfg.periodS, expiryTs: Number(t.expiryTs) }); return { transactionBase64: 'AAAA', delegationPda: `PDA${++grants}`, allowance: t.weeklyBase * 4n } },
    async delegationsFor() { return Array.from({ length: Math.max(grants, 1) }, (_, i) => `PDA${i + 1}`) },
    async delegationRecord(_o: string, _m: string, pda: string) { return recs.get(pda) ?? null },
    async delegatedAmount() { return { delegate: 'AUTH', delegatedAmount: '20000000' } },
    async ensureStash(_o: string, _m: string, ex: string | null) { return ex ?? 'STASH1' },
    async pull() { return { ok: true as const, signature: 'pullsig1' } },
    async buildRevoke() { return { transactionBase64: 'BBBB', revokesAuthority: true } },
  } as unknown as PlanChain
  const planner = new Planner(cfg, cg, store, chain, MINT, () => clock.t)
  return { cfg, cg, store, planner, px }
}
async function serve(r: ReturnType<typeof rig>) {
  const srv = createApp(r.cfg, r.cg, r.store, undefined, r.planner).listen(0, '127.0.0.1')
  await new Promise((x) => srv.once('listening', x))
  return { srv, base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` }
}
const plan = (owner: string, o: Record<string, unknown> = {}) => ({ owner, token: 'SOL', weeklyUsdc: 5, weeks: 4, ...o })

test('F1: every state-changing route refuses a request with no sign-in', async () => {
  const r = rig(); const { srv, base } = await serve(r); const A = newWallet()
  try {
    for (const p of ['/api/plan/grant-tx', '/api/plan/register', '/api/plan/run-now', '/api/plan/revoke-tx', '/api/plan/revoked']) {
      const res = await fetch(base + p, { method: 'POST', body: JSON.stringify(plan(A.address)) })
      assert.equal(res.status, 401, p)
    }
  } finally { srv.close() }
})

test('F1: a token for wallet A is refused for wallet B on every route; a forged or garbled token is refused', async () => {
  const r = rig(); const { srv, base } = await serve(r); const A = newWallet(); const B = newWallet()
  try {
    const tokenA = await signIn(base, A)
    for (const p of ['/api/plan/grant-tx', '/api/plan/register', '/api/plan/run-now', '/api/plan/revoke-tx', '/api/plan/revoked']) {
      const res = await fetch(base + p, { method: 'POST', body: JSON.stringify(plan(B.address)), headers: { authorization: `Bearer ${tokenA}` } })
      assert.equal(res.status, 403, p)
    }
    const [payload] = tokenA.split('.')
    for (const bad of ['x.y', `${payload}.AAAA`, `${payload}`, '']) {
      const res = await fetch(base + '/api/plan/run-now', { method: 'POST', body: JSON.stringify(plan(A.address)), headers: { authorization: `Bearer ${bad}` } })
      assert.equal(res.status, 401, bad)
    }
    // a payload re-written to name wallet B keeps A's MAC, so it fails
    const forged = Buffer.from(JSON.stringify({ o: B.address, e: Date.now() + 3_600_000 })).toString('base64url') + '.' + tokenA.split('.')[1]
    assert.equal((await fetch(base + '/api/plan/run-now', { method: 'POST', body: JSON.stringify(plan(B.address)), headers: { authorization: `Bearer ${forged}` } })).status, 401)
  } finally { srv.close() }
})

test('F1: sign-in needs the wallet\'s own signature, works once, and only for the nonce it was issued for', async () => {
  const r = rig(); const { srv, base } = await serve(r); const A = newWallet(); const B = newWallet()
  const nonce = async (w: TestWallet) => (await (await fetch(`${base}/api/auth/nonce`, { method: 'POST', body: JSON.stringify({ owner: w.address }) })).json()) as { nonce: string; message: string }
  const verify = (w: TestWallet, n: string, sig: string) => fetch(`${base}/api/auth/verify`, { method: 'POST', body: JSON.stringify({ owner: w.address, nonce: n, signature: sig }) })
  try {
    const n1 = await nonce(A)
    assert.equal((await verify(A, n1.nonce, B.sign(n1.message))).status, 401, "B's signature does not sign A in")
    assert.equal((await verify(A, n1.nonce, A.sign(n1.message))).status, 401, 'a nonce is spent even by a failed attempt')
    const n2 = await nonce(A)
    assert.equal((await verify(A, n2.nonce, A.sign('some other message'))).status, 401)
    const n3 = await nonce(A)
    assert.equal((await verify(B, n3.nonce, B.sign(n3.message))).status, 401, "B cannot use A's nonce")
    const n4 = await nonce(A)
    const ok = await verify(A, n4.nonce, A.sign(n4.message)); assert.equal(ok.status, 200)
    assert.equal((await verify(A, n4.nonce, A.sign(n4.message))).status, 401, 'replay refused')
    assert.match(n4.message, /^acervus\.ochinimus\.app wants you to sign in with your Solana account:/)
  } finally { srv.close() }
})

test('F1: a manual SKIP does not cost the period its scheduled run; a landed pull does', async () => {
  const r = rig(); const p = r.planner; const A = newWallet()
  const g = await p.grantTx(plan(A.address)); await p.registerPlan({ ...plan(A.address), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  clock.t += 7 * 86_400_000 + 4 * 60_000 // inside period 1, the scheduler has not ticked yet
  r.px.price = 130 // above the ceiling (120)
  const grief = await p.runNow(A.address); assert.equal(grief.decision.action, 'SKIP') // what an attacker's run-now does
  r.px.price = 100
  const ran = await p.runDue()
  assert.equal(ran.length, 1, 'the scheduled run still happens'); assert.equal(ran[0]!.action, 'BUY')
  assert.deepEqual(await p.runDue(), [], 'a landed pull uses the period up')
})

test('F1: a scheduled SKIP is final for its period (a tick every 10 minutes must not pile up rows)', async () => {
  const r = rig(); const p = r.planner; const A = newWallet()
  const g = await p.grantTx(plan(A.address)); await p.registerPlan({ ...plan(A.address), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  clock.t += 7 * 86_400_000 + 4 * 60_000
  r.px.price = 130
  const first = await p.runDue(); assert.equal(first.length, 1); assert.equal(first[0]!.action, 'SKIP')
  clock.t += 10 * 60_000
  assert.deepEqual(await p.runDue(), [])
  assert.equal((r.store.decisions(50, A.address) as unknown[]).length, 1)
})

test('F2: register refuses a plan that differs from the grant on chain (amount, period count), and keeps the chain\'s end date', async () => {
  const r = rig(); const p = r.planner; const A = newWallet()
  const g = await p.grantTx(plan(A.address)) // 5 per period, 4 periods
  const reg = (o: Record<string, unknown>) => p.registerPlan({ ...plan(A.address, o), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  await assert.rejects(reg({ weeklyUsdc: 1 }), /does not match the grant on chain/)
  await assert.rejects(reg({ weeks: 52 }), /does not match the grant on chain/)
  await assert.rejects(reg({ weeks: 1 }), /does not match the grant on chain/)
  assert.equal(r.store.activePlansOf(A.address).length, 0, 'nothing was kept')
  await reg({ ceilingUsd: 90 })
  assert.equal(r.store.activePlansOf(A.address)[0]!.expiryTs, g.expiryTs)
})

test('F2: a wallet can only register a grant that is its own delegation (token for A cannot register B)', async () => {
  const r = rig(); const { srv, base } = await serve(r); const A = newWallet(); const B = newWallet()
  try {
    const tokenA = await signIn(base, A)
    const res = await fetch(base + '/api/plan/register', { method: 'POST', headers: { authorization: `Bearer ${tokenA}` }, body: JSON.stringify({ ...plan(B.address, { ceilingUsd: 1e9 }), nonce: '1', delegationPda: 'PDA1', expiryTs: 1 }) })
    assert.equal(res.status, 403)
    assert.equal(r.store.activePlansOf(B.address).length, 0)
  } finally { srv.close() }
})

test('F3: /api/history needs an owner: none or a bad one is 400, and no row of another wallet is returned', async () => {
  const r = rig(); const { srv, base } = await serve(r); const A = newWallet()
  try {
    r.store.addDecision({ ts: NOW, token: 'SOL', action: 'SKIP', code: 'over_ceiling', reason: 'x', priceUsd: 1, ceilingUsd: 1, weeklyUsdc: 1, owner: A.address })
    assert.equal((await fetch(`${base}/api/history`)).status, 400)
    assert.equal((await fetch(`${base}/api/history?owner=`)).status, 400)
    assert.equal((await fetch(`${base}/api/history?owner=nope`)).status, 400)
    const mine = (await (await fetch(`${base}/api/history?owner=${A.address}`)).json()) as { decisions: Array<{ owner: string }> }
    assert.deepEqual(mine.decisions.map((d) => d.owner), [A.address])
  } finally { srv.close() }
})

test('token expiry: an expired write token is refused (401); the read routes the background job uses answer with no token and with an expired one', async () => {
  const SECRET = 'test-secret-test-secret-test-secret-1234'
  const r = rig({ SESSION_SECRET: SECRET }); const { srv, base } = await serve(r); const A = newWallet()
  try {
    // a token issued by the same server secret 5 hours ago: past the 4 h life
    const old = new Auth({ domain: r.cfg.authDomain, chain: r.cfg.network, secret: SECRET, now: () => Date.now() - 5 * 3_600_000 })
    const n = old.issueNonce(A.address)
    const expired = old.verifySignature(A.address, n.nonce, A.sign(n.message)).token
    const fresh = await signIn(base, A)
    // control: a fresh token passes the auth check on a write route (the route then fails on its own business rules, not with 401/403)
    const ok = await fetch(base + '/api/plan/run-now', { method: 'POST', body: JSON.stringify(plan(A.address)), headers: { authorization: `Bearer ${fresh}` } })
    assert.ok(ok.status !== 401 && ok.status !== 403, `fresh token gave ${ok.status}`)
    for (const p of ['/api/plan/grant-tx', '/api/plan/register', '/api/plan/run-now', '/api/plan/revoke-tx', '/api/plan/revoked']) {
      const res = await fetch(base + p, { method: 'POST', body: JSON.stringify(plan(A.address)), headers: { authorization: `Bearer ${expired}` } })
      assert.equal(res.status, 401, `expired token on ${p}`)
    }
    // reads need no token at all: the background job sends none
    r.store.addDecision({ ts: NOW, token: 'SOL', action: 'SKIP', code: 'over_ceiling', reason: 'x', priceUsd: 1, ceilingUsd: 1, weeklyUsdc: 1, owner: A.address })
    for (const headers of [{}, { authorization: `Bearer ${expired}` }, { authorization: 'Bearer junk' }] as Array<Record<string, string>>) {
      for (const p of ['/api/history', '/api/plans', '/api/heap']) {
        const res = await fetch(`${base}${p}?owner=${A.address}`, { headers })
        assert.notEqual(res.status, 401, `${p} must not need a token`)
        assert.notEqual(res.status, 403, `${p} must not need a token`)
      }
      assert.equal((await fetch(`${base}/api/history?owner=${A.address}`, { headers })).status, 200)
    }
  } finally { srv.close() }
})
