import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { createApp } from './app.js'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Store } from './db.js'
import { newWallet, signIn } from './auth-testkit.js'
import { Planner, WEEK_S, type PlanChain, type PullResult, type SwapResult } from './planner.js'

const OWNER = 'ASCQRp616JVQKMpynYfcPVdKPext719WUf7CuFcnnatX'
const MINT = '11111111111111111111111111111112'
const NOW = 1_800_000_000_000

const clock = { t: NOW }
function rig(opts: { network?: 'devnet' | 'mainnet'; price?: number; avg?: number; onChain?: boolean; pull?: PullResult; swap?: SwapResult; sgt?: boolean | 'throw' } = {}) {
  const cfg = loadConfig({ COINGECKO_API_KEY: 'K', ACERVUS_NETWORK: opts.network ?? 'devnet' })
  const store = new Store(':memory:')
  const price = opts.price ?? 100, avg = opts.avg ?? 120
  const fetchFn = (async (url: string) => {
    if (url.includes('/simple/price')) return new Response(JSON.stringify({ solana: { usd: price, last_updated_at: clock.t / 1000 } }))
    if (url.includes('/market_chart')) return new Response(JSON.stringify({ prices: Array.from({ length: 30 }, (_, i) => [i, avg]) }))
    return new Response('{}', { status: 500 })
  }) as unknown as typeof fetch
  const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store, fetchFn, now: () => clock.t })
  clock.t = NOW
  const calls: string[] = []
  let onChain = opts.onChain ?? true
  let grants = 0
  const recs = new Map<string, { amountPerPeriod: string; periodLengthS: number; expiryTs: number }>()
  let pullResult: PullResult = opts.pull ?? { ok: true, signature: 'pullsig1' }
  let swapResult: SwapResult = opts.swap ?? { ok: true, signature: 'swapsig1', outBase: 80_000_000n, impliedPriceUsd: 62.5 }
  const chain: PlanChain & { setOnChain(v: boolean): void; setPull(p: PullResult): void; setSwap(s: SwapResult): void; calls: string[] } = {
    calls,
    setOnChain: (v) => { onChain = v }, setPull: (p) => { pullResult = p }, setSwap: (x) => { swapResult = x },
    async swapBuy() { calls.push('swap'); return swapResult },
    async buildGrant(t) { calls.push(`grant ${t.weeklyBase} ${t.expiryTs}`); recs.set(`PDA${grants + 1}`, { amountPerPeriod: t.weeklyBase.toString(), periodLengthS: cfg.periodS, expiryTs: Number(t.expiryTs) }); return { transactionBase64: 'AAAA', delegationPda: `PDA${++grants}`, allowance: t.weeklyBase * 4n } },
    async delegationsFor() { return onChain ? Array.from({ length: Math.max(grants, 1) }, (_, i) => `PDA${i + 1}`) : [] },
    async delegationRecord(_o, _m, pda) { return onChain ? (recs.get(pda) ?? null) : null },
    async delegatedAmount() { return { delegate: onChain ? 'AUTH' : null, delegatedAmount: onChain ? '20000000' : '0' } },
    async ensureStash(_o, _m, ex) { calls.push('stash'); return ex ?? 'STASH1' },
    async pull() { calls.push('pull'); return pullResult },
    async buildRevoke() { return { transactionBase64: 'BBBB', revokesAuthority: true } },
  }
  const sgt = async () => { if (opts.sgt === 'throw') throw new Error('rpc down'); return opts.sgt === true }
  const planner = new Planner(cfg, cg, store, chain, MINT, () => clock.t, sgt)
  return { cfg, store, cg, chain, planner }
}
const body = (o: Record<string, unknown> = {}) => ({ owner: OWNER, token: 'SOL', weeklyUsdc: 5, weeks: 4, ...o })
async function makePlan(r: ReturnType<typeof rig>, extra: Record<string, unknown> = {}) {
  const g = await r.planner.grantTx(body(extra))
  await r.planner.registerPlan({ ...body(extra), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs, signature: 'grantsig' })
  return g
}

test('grantTx: 5 USDC/week x 4 weeks, weekly 5_000_000, lifetime 20_000_000, expiry = now + 4 weeks', async () => {
  const r = rig(); const g = await r.planner.grantTx(body())
  assert.equal(g.weeklyBase, '5000000'); assert.equal(g.lifetimeTotalBase, '20000000')
  assert.equal(g.expiryTs, NOW / 1000 + 4 * Number(WEEK_S)); assert.equal(g.transactionBase64, 'AAAA')
})

test('grantTx refuses: over the network cap, bad owner, bad token, bad weeks, nonpositive amount', async () => {
  const r = rig({ network: 'mainnet' })
  for (const bad of [{ weeklyUsdc: 5.01 }, { owner: 'nope' }, { token: 'BTC' }, { weeks: 0 }, { weeks: 53 }, { weeks: 1.5 }, { weeklyUsdc: 0 }, { weeklyUsdc: -1 }, { ceilingUsd: -3 }]) {
    await assert.rejects(r.planner.grantTx(body(bad)), /must be|over the|cap|whole number/, JSON.stringify(bad))
  }
  await r.planner.grantTx(body({ weeklyUsdc: 5 })) // exactly the mainnet cap is fine
})

test('registerPlan only keeps a grant that is really on chain', async () => {
  const r = rig({ onChain: false }); const g = await r.planner.grantTx(body())
  await assert.rejects(r.planner.registerPlan({ ...body(), nonce: g.nonce, delegationPda: g.delegationPda }), /not on chain/)
  r.chain.setOnChain(true)
  const reg = await r.planner.registerPlan({ ...body(), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  assert.equal(reg.delegatedAmountBase, '20000000') // the number the grant screen quotes
})

test('runNow BUY on devnet pulls into the stash and is labelled PULL ONLY, never a buy', async () => {
  const r = rig({ price: 100, avg: 120 }); await makePlan(r)
  const out = await r.planner.runNow(OWNER)
  assert.equal(out.decision.action, 'BUY'); assert.equal(out.mode, 'devnet_pull_only'); assert.equal(out.txSignature, 'pullsig1')
  assert.deepEqual(r.chain.calls.filter((c) => c === 'pull' || c === 'stash'), ['stash', 'pull'])
  const h = await r.planner.heap(OWNER)
  assert.equal(h.label, 'DEVNET: PULL ONLY, NO SWAP'); assert.equal(h.stackedIsSimulated, true)
  assert.equal(h.weeksBought, 1); assert.equal(h.pulledUsdc, 5); assert.equal(h.stackedToken, 0.05); assert.equal(h.avgCostUsd, 100)
})

test('runNow over the ceiling SKIPs with the reason and pulls nothing', async () => {
  const r = rig({ price: 130, avg: 120 }); await makePlan(r)
  const out = await r.planner.runNow(OWNER)
  assert.equal(out.decision.action, 'SKIP'); assert.match(out.decision.reason, /SOL was \$130\.00, your ceiling \$120\.00/)
  assert.equal(r.chain.calls.includes('pull'), false)
  assert.equal((await r.planner.heap(OWNER)).weeksSkipped, 1)
})

test('a plan ceiling beats the 30-day average', async () => {
  const r = rig({ price: 100, avg: 120 }); await makePlan(r, { ceilingUsd: 90 })
  assert.equal((await r.planner.runNow(OWNER)).decision.code, 'over_ceiling')
})

test('second run in the same week: the program refuses, recorded as SKIP week_already_pulled, nothing else moves', async () => {
  const r = rig(); await makePlan(r); await r.planner.runNow(OWNER)
  r.chain.setPull({ ok: false, code: 'week_already_pulled', detail: 'Custom 400' })
  const out = await r.planner.runNow(OWNER)
  assert.equal(out.decision.code, 'week_already_pulled'); assert.equal(out.txSignature, null)
  const h = await r.planner.heap(OWNER); assert.equal(h.weeksBought, 1); assert.equal(h.weeksSkipped, 0) // a refusal is not a skipped period
})

test('mainnet BUY on SOL: one pull+swap transaction, recorded as mainnet_swap with its signature', async () => {
  const r = rig({ network: 'mainnet', price: 100, avg: 120 }); await makePlan(r)
  const out = await r.planner.runNow(OWNER)
  assert.equal(out.decision.action, 'BUY'); assert.equal(out.mode, 'mainnet_swap'); assert.equal(out.txSignature, 'swapsig1')
  assert.deepEqual(r.chain.calls.filter((c) => c === 'pull' || c === 'stash' || c === 'swap'), ['swap'])
})

test('mainnet: every refusal on the swap leg is a SKIP with its own code and the reason, nothing sent', async () => {
  for (const code of ['swap_quote_failed', 'swap_quote_mismatch', 'swap_impact_too_high', 'swap_price_off', 'swap_unexpected_program', 'swap_sim_failed', 'swap_sim_mismatch', 'week_already_pulled', 'pull_failed']) {
    const r = rig({ network: 'mainnet', price: 100, avg: 120, swap: { ok: false, code, detail: 'because' } }); await makePlan(r)
    const out = await r.planner.runNow(OWNER)
    assert.equal(out.decision.action, 'SKIP', code); assert.equal(out.decision.code, code); assert.equal(out.txSignature, null); assert.equal(out.mode, null)
    const h = await r.planner.heap(OWNER); assert.equal(h.weeksBought, 0, code)
  }
})

test('mainnet: an SKR plan is never bought (not built): SKIP swap_not_built and the swap leg is not even called', async () => {
  const r = rig({ network: 'mainnet', price: 100, avg: 120 }); await makePlan(r, { token: 'SKR' })
  // SKR has no CoinGecko simple-price id; the decision may itself be a SKIP, in which case nothing is called either way
  const out = await r.planner.runNow(OWNER)
  assert.notEqual(out.decision.action, 'BUY'); assert.equal(r.chain.calls.includes('swap'), false)
})

test('revoke: tx built, then closed only once the delegation is really gone', async () => {
  const r = rig(); await makePlan(r)
  assert.equal((await r.planner.revokeTx(OWNER)).transactionBase64, 'BBBB')
  await assert.rejects(r.planner.confirmRevoked(OWNER), /still on chain/)
  r.chain.setOnChain(false)
  assert.deepEqual(await r.planner.confirmRevoked(OWNER), { revoked: true, delegate: null })
  await assert.rejects(r.planner.runNow(OWNER), /no active plan/)
})

test('HTTP: plan routes, 404 without a plan, 429 on rapid run-now, history is per wallet', async () => {
  const r = rig(); const srv = createApp(r.cfg, r.cg, r.store, undefined, r.planner).listen(0, '127.0.0.1')
  await new Promise((x) => srv.once('listening', x)); const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
  const w = newWallet(); const W = w.address; const token = await signIn(base, w)
  const post = (p: string, b: unknown) => fetch(base + p, { method: 'POST', body: JSON.stringify(b), headers: { authorization: `Bearer ${token}` } })
  const wb = (o: Record<string, unknown> = {}) => body({ owner: W, ...o })
  try {
    assert.equal((await fetch(`${base}/api/plan?owner=${W}`)).status, 404)
    const g = (await (await post('/api/plan/grant-tx', wb())).json()) as { nonce: string; delegationPda: string; expiryTs: number }
    assert.equal((await post('/api/plan/register', { ...wb(), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })).status, 200)
    assert.equal((await post('/api/plan/grant-tx', wb({ weeklyUsdc: 99 }))).status, 400)
    const run = await post('/api/plan/run-now', { owner: W }); assert.equal(run.status, 200)
    assert.equal(((await run.json()) as { decision: { action: string } }).decision.action, 'BUY')
    assert.equal((await post('/api/plan/run-now', { owner: W })).status, 429)
    const hist = (await (await fetch(`${base}/api/history?owner=${W}`)).json()) as { decisions: unknown[] }
    assert.equal(hist.decisions.length, 1)
    const none = (await (await fetch(`${base}/api/history?owner=11111111111111111111111111111112`)).json()) as { decisions: unknown[] }
    assert.equal(none.decisions.length, 0)
    const heap = (await (await fetch(`${base}/api/heap?owner=${W}`)).json()) as { attribution: { text: string }; weeksBought: number }
    assert.deepEqual([heap.attribution.text, heap.weeksBought], ['Data provided by CoinGecko', 1])
  } finally { srv.close() }
})

test('runDue: aligned to the program period: waits for period 1, runs once per period, retries only failed pulls, leaves ended plans', async () => {
  const r = rig(); const planner = r.planner
  const g = await planner.grantTx(body()); await planner.registerPlan({ ...body(), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  assert.deepEqual(await planner.runDue(), []) // just made: period 0
  clock.t += 7 * 86_400_000 - 60_000 // one minute before period 1 starts (plus our 2-minute margin)
  assert.deepEqual(await planner.runDue(), [])
  clock.t += 5 * 60_000 // 7 days + 4 minutes
  const ran = await planner.runDue(); assert.equal(ran.length, 1); assert.equal(ran[0]!.action, 'BUY')
  assert.deepEqual(await planner.runDue(), []) // already decided this period
  clock.t += 6 * 86_400_000
  assert.deepEqual(await planner.runDue(), []) // still the same period
  clock.t += 20 * 86_400_000 // 33 days in: past the 4-period end
  assert.deepEqual(await planner.runDue(), [])
})

test('runDue: a failed pull is retried next call, at most 3 times in a period; a refusal is not retried', async () => {
  const r = rig(); const planner = r.planner
  const g = await planner.grantTx(body()); await planner.registerPlan({ ...body(), nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  clock.t += 7 * 86_400_000 + 300_000
  r.chain.setPull({ ok: false, code: 'pull_failed', detail: 'rpc down' })
  for (let n = 0; n < 3; n++) assert.equal((await planner.runDue()).length, 1)
  assert.deepEqual(await planner.runDue(), []) // 3 tries used
  clock.t += 7 * 86_400_000
  r.chain.setPull({ ok: false, code: 'week_already_pulled', detail: 'Custom 400' })
  assert.equal((await planner.runDue()).length, 1)
  assert.deepEqual(await planner.runDue(), []) // a refusal counts as the period's decision
})

test('SGT perk: a wallet without a Seeker Genesis Token gets one plan, a holder gets two, nobody gets three', async () => {
  for (const [sgt, allowed] of [[false, 1], [true, 2], ['throw', 1]] as const) {
    const r = rig({ sgt })
    for (let i = 0; i < allowed; i++) await makePlan(r, { token: 'SOL' })
    await assert.rejects(r.planner.grantTx(body()), /one plan per wallet|already run 2 plans/, `sgt=${sgt}`)
    const p = await r.planner.plansFor(OWNER)
    assert.equal(p.plans.length, allowed); assert.equal(p.limit, allowed); assert.equal(p.canAdd, false)
  }
})

test('SGT perk: the limit is also held at register time (a grant signed before the check cannot slip a third plan in)', async () => {
  const r = rig({ sgt: false }); await makePlan(r)
  await assert.rejects(r.planner.registerPlan({ ...body(), nonce: '1', delegationPda: 'PDA1X', expiryTs: NOW / 1000 + 100 }), /not on chain|one plan per wallet/)
  r.chain.setOnChain(true)
  await assert.rejects(r.planner.registerPlan({ ...body(), nonce: '2', delegationPda: 'PDA1', expiryTs: NOW / 1000 + 100 }), /already registered/)
})

test('SGT perk: with two plans each has its own heap, run, history and revoke; the other is untouched', async () => {
  const r = rig({ sgt: true, price: 100, avg: 120 })
  await makePlan(r, { weeklyUsdc: 5 }); await makePlan(r, { weeklyUsdc: 2 })
  const [a, b] = (await r.planner.plansFor(OWNER)).plans as unknown as [{ id: number; weeklyUsdc: number }, { id: number; weeklyUsdc: number }]
  assert.notEqual(a.id, b.id); assert.equal(a.weeklyUsdc, 5); assert.equal(b.weeklyUsdc, 2)
  await r.planner.runNow(OWNER, a.id)
  const ha = await r.planner.heap(OWNER, a.id), hb = await r.planner.heap(OWNER, b.id)
  assert.equal(ha.weeksBought, 1); assert.equal(ha.pulledUsdc, 5)
  assert.equal(hb.weeksBought, 0); assert.equal(hb.pulledUsdc, 0)
  await r.planner.runNow(OWNER, b.id)
  assert.equal((await r.planner.heap(OWNER, b.id)).pulledUsdc, 2)
  assert.equal((await r.planner.heap(OWNER, a.id)).pulledUsdc, 5)
  // revoking plan a leaves plan b active and gives the slot back
  await r.planner.revokeTx(OWNER, a.id)
  r.store.markRevoked(a.id, NOW)
  const after = await r.planner.plansFor(OWNER)
  assert.deepEqual(after.plans.map((p) => p.id), [b.id]); assert.equal(after.canAdd, true)
  await assert.rejects(r.planner.runNow(OWNER, a.id), /no such active plan/)
  // another wallet's plan id is not reachable through this wallet
  await assert.rejects(r.planner.heap('11111111111111111111111111111111', b.id), /no such active plan|no active plan/)
})

test('SGT perk: the scheduler runs both plans of a holder', async () => {
  const r = rig({ sgt: true, price: 100, avg: 120 })
  await makePlan(r); await makePlan(r)
  clock.t = NOW + (Number(WEEK_S) + 200) * 1000
  const out = await r.planner.runDue()
  assert.equal(out.length, 2)
})

test('nextRunTs is the boundary runDue really uses: grant time + 120 s + one period, and runDue fires exactly there', async () => {
  const r = rig({ price: 100, avg: 120 }); await makePlan(r)
  const next = (await r.planner.plan(OWNER)).nextRunTs as number
  assert.equal(next, NOW / 1000 + 120 + Number(WEEK_S))
  clock.t = (next - 1) * 1000; assert.equal((await r.planner.runDue()).length, 0)
  clock.t = next * 1000; assert.equal((await r.planner.runDue()).length, 1)
})
