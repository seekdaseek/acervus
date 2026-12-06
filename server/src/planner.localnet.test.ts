// Real-chain proof of the plan lifecycle on a local validator running the cloned Subscriptions program
// (skipped without LOCALNET_RPC): one-signature grant, quoted allowance, pull into the user's own stash account,
// the program refusing a second pull in the same week, one-signature revoke.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Address } from '@solana/kit'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Store } from './db.js'
import { Planner, SolanaPlanChain } from './planner.js'
import { deviceSignAndSend, funded, mintTo, requireLocal, skipLocalnet, tokenBalance, assertOk } from './chain/test/localnet.js'
import { readAta, userAtaOf } from './chain/mandate-chain.js'

const NOW = Date.now()
test('plan lifecycle on the real program: grant, pull to stash, week limit, revoke', { skip: skipLocalnet }, async () => {
  const rpc = requireLocal()
  const owner = await funded(rpc, 3), executor = await funded(rpc, 3), minter = await funded(rpc, 3)
  const { mint } = await mintTo(rpc, minter, owner.address, 100_000_000n)
  const cfg = loadConfig({ COINGECKO_API_KEY: 'K', ACERVUS_NETWORK: 'devnet' })
  const store = new Store(':memory:')
  const fetchFn = (async (url: string) =>
    url.includes('/simple/price') ? new Response(JSON.stringify({ solana: { usd: 100, last_updated_at: NOW / 1000 } }))
      : url.includes('/market_chart') ? new Response(JSON.stringify({ prices: Array.from({ length: 30 }, (_, i) => [i, 120]) }))
        : new Response('{}', { status: 500 })) as unknown as typeof fetch
  const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store, fetchFn, now: () => NOW })
  const planner = new Planner(cfg, cg, store, new SolanaPlanChain(rpc, executor), mint as string, () => NOW)
  const b = { owner: owner.address, token: 'SOL', weeklyUsdc: 5, weeks: 4 }

  const g = await planner.grantTx(b)
  assertOk(await deviceSignAndSend(rpc, owner, g.transactionBase64))
  const reg = await planner.registerPlan({ ...b, nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs })
  const ata = await userAtaOf(owner.address, mint as Address)
  // the token-level allowance equals the lifetime total (5 x 4 = 20 tokens), not unlimited
  assert.equal(reg.delegatedAmountBase, '20000000'); assert.equal(g.lifetimeTotalBase, '20000000')

  const run1 = await planner.runNow(owner.address)
  assert.equal(run1.decision.action, 'BUY'); assert.equal(run1.mode, 'devnet_pull_only'); assert.ok(run1.txSignature)
  const plan = await planner.plan(owner.address)
  assert.ok(plan.stash && plan.stash !== ata)
  assert.equal(await tokenBalance(rpc, plan.stash as Address), 5_000_000n) // landed in the user's own second account
  assert.equal(await tokenBalance(rpc, ata), 95_000_000n)
  assert.equal((await readAta(rpc, plan.stash as Address)).owner, owner.address) // owned by the user, not by us

  const run2 = await planner.runNow(owner.address)
  assert.equal(run2.decision.code, 'week_already_pulled'); assert.equal(run2.txSignature, null)
  assert.equal(await tokenBalance(rpc, plan.stash as Address), 5_000_000n) // nothing else moved

  const rv = await planner.revokeTx(owner.address)
  assertOk(await deviceSignAndSend(rpc, owner, rv.transactionBase64))
  assert.deepEqual(await planner.confirmRevoked(owner.address), { revoked: true, delegate: null })
  console.log('pull', run1.txSignature)
})
