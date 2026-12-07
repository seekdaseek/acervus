// The plan lifecycle the app talks to: build the one-signature grant, record the plan once it is on chain,
// run a week (decide -> pull), build the one-signature revoke, and read the heap. The chain is behind PlanChain
// so the rules are unit-tested with a fake and the real thing is proven on a local validator.
import { createKeyPairSignerFromBytes, generateKeyPairSigner, isAddress, type Address, type KeyPairSigner } from '@solana/kit'
import { getCreateAccountInstruction } from '@solana-program/system'
import { getInitializeAccount3Instruction, getTokenSize, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { CoingeckoClient, TOKENS, type TokenSymbol } from './coingecko.js'
import type { Config } from './config.js'
import type { PlanRow, Store } from './db.js'
import { evaluate } from './evaluate.js'
import { buildGrantTx, buildRevokeTx, listDelegations, pullInstruction, readAta, userAtaOf, ERR } from './chain/mandate-chain.js'
import { buildSwapBuy, SwapRefused, WSOL, type Fetch } from './chain/swap.js'
import { latestBlockhash, sendWire, signOnly, simulateWire, waitFor, type Rpc } from './chain/tx.js'

export const WEEK_S = 604_800n
export const MAX_WEEKS = 52
export const PLANS_BASE = 1
export const PLANS_SGT = 2

export interface GrantTxResult {
  transactionBase64: string
  delegationPda: string
  nonce: string
  expiryTs: number
  weeklyBase: string
  lifetimeTotalBase: string
  /** the SPL allowance the grant leaves, in base units; null = left unlimited */
  allowanceBase: string | null
}
export type PullResult = { ok: true; signature: string } | { ok: false; code: 'week_already_pulled' | 'pull_failed'; detail: string }

export interface PlanChain {
  buildGrant(t: { owner: string; mint: string; nonce: bigint; weeklyBase: bigint; expiryTs: bigint }): Promise<{ transactionBase64: string; delegationPda: string; allowance: bigint | null }>
  /** the delegation addresses the owner has granted to our delegatee on this mint */
  delegationsFor(owner: string, mint: string): Promise<string[]>
  /** the on-chain record of one of the owner's delegations to our delegatee (what the program will enforce), or null */
  delegationRecord(owner: string, mint: string, pda: string): Promise<{ amountPerPeriod: string | null; periodLengthS: number | null; expiryTs: number | null } | null>
  /** the token allowance the grant left: what the user's token account shows as delegated */
  delegatedAmount(owner: string, mint: string): Promise<{ delegate: string | null; delegatedAmount: string | null }>
  ensureStash(owner: string, mint: string, existing: string | null): Promise<string>
  pull(p: { owner: string; mint: string; delegationPda: string; stash: string; amountBase: bigint }): Promise<PullResult>
  buildRevoke(owner: string, delegationPda: string, mint: string): Promise<{ transactionBase64: string; revokesAuthority: boolean }>
  /** mainnet: pull the weekly USDC and swap it in ONE transaction, the output landing in the owner's own account */
  swapBuy(p: { owner: string; mint: string; delegationPda: string; amountBase: bigint; cgPriceUsd: number; maxImpactPct: number }): Promise<SwapResult>
}
export type SwapResult = { ok: true; signature: string; outBase: bigint; impliedPriceUsd: number } | { ok: false; code: string; detail: string }

export class Planner {
  constructor(
    private cfg: Config,
    private cg: CoingeckoClient,
    private store: Store,
    private chain: PlanChain,
    private mint: string,
    private now: () => number = Date.now,
    /** true when the wallet holds a Seeker Genesis Token (checked on mainnet); a failed check counts as no */
    private sgt: (owner: string) => Promise<boolean> = async () => false,
  ) {}

  /** One plan per wallet; a Seeker Genesis Token holder may run two at once. */
  async planLimit(owner: string): Promise<{ limit: number; sgt: boolean }> {
    let holder = false
    try { holder = await this.sgt(owner) } catch { holder = false }
    return { limit: holder ? PLANS_SGT : PLANS_BASE, sgt: holder }
  }
  async plansFor(ownerIn: unknown) {
    if (typeof ownerIn !== 'string' || !isAddress(ownerIn)) throw new HttpError(400, 'owner must be a Solana address')
    const { limit, sgt } = await this.planLimit(ownerIn)
    const plans = this.store.activePlansOf(ownerIn).map((p) => ({ ...p, nextRunTs: this.nextRunTs(p) }))
    return { plans, limit, sgt, canAdd: plans.length < limit }
  }
  private async checkQuota(owner: string) {
    const have = this.store.activePlansOf(owner).filter((p) => !p.expiryTs || p.expiryTs * 1000 > this.now()).length
    const { limit, sgt } = await this.planLimit(owner)
    if (have >= limit) throw new HttpError(409, sgt ? `you already run ${limit} plans, the most a Seeker Genesis Token holder can` : 'one plan per wallet. A wallet holding a Seeker Genesis Token can run two')
  }

  private checkPlan(b: { owner?: unknown; token?: unknown; weeklyUsdc?: unknown; ceilingUsd?: unknown; weeks?: unknown }) {
    if (typeof b.owner !== 'string' || !isAddress(b.owner)) throw new HttpError(400, 'owner must be a Solana address')
    if (typeof b.token !== 'string' || !Object.hasOwn(TOKENS, b.token)) throw new HttpError(400, 'token must be SOL or SKR')
    if (typeof b.weeklyUsdc !== 'number' || !(b.weeklyUsdc > 0) || !Number.isFinite(b.weeklyUsdc)) throw new HttpError(400, 'weeklyUsdc must be a positive number')
    if (b.weeklyUsdc > this.cfg.maxWeeklyUsdc) throw new HttpError(400, `weeklyUsdc is over the ${this.cfg.maxWeeklyUsdc} cap on this network`)
    if (Math.round(b.weeklyUsdc * 1e6) !== b.weeklyUsdc * 1e6 && Math.abs(Math.round(b.weeklyUsdc * 1e6) - b.weeklyUsdc * 1e6) > 1e-6) throw new HttpError(400, 'weeklyUsdc has more than 6 decimals')
    if (!Number.isInteger(b.weeks) || (b.weeks as number) < 1 || (b.weeks as number) > MAX_WEEKS) throw new HttpError(400, `weeks must be a whole number from 1 to ${MAX_WEEKS}`)
    if (b.ceilingUsd !== undefined && b.ceilingUsd !== null && (typeof b.ceilingUsd !== 'number' || !(b.ceilingUsd > 0))) throw new HttpError(400, 'ceilingUsd must be a positive number')
    return { owner: b.owner, token: b.token as TokenSymbol, weeklyUsdc: b.weeklyUsdc, ceilingUsd: (b.ceilingUsd as number | null | undefined) ?? null, weeks: b.weeks as number }
  }

  async grantTx(body: Record<string, unknown>): Promise<GrantTxResult> {
    const p = this.checkPlan(body)
    await this.checkQuota(p.owner)
    const weeklyBase = BigInt(Math.round(p.weeklyUsdc * 1e6))
    const nonce = BigInt(this.now())
    const expiryTs = BigInt(Math.floor(this.now() / 1000)) + BigInt(p.weeks) * BigInt(this.cfg.periodS)
    let g
    try { g = await this.chain.buildGrant({ owner: p.owner, mint: this.mint, nonce, weeklyBase, expiryTs }) }
    catch (e) { throw new HttpError(409, e instanceof Error ? e.message : 'could not build the grant') }
    return {
      transactionBase64: g.transactionBase64, delegationPda: g.delegationPda, nonce: nonce.toString(), expiryTs: Number(expiryTs),
      weeklyBase: weeklyBase.toString(), lifetimeTotalBase: (weeklyBase * BigInt(p.weeks)).toString(), allowanceBase: g.allowance === null ? null : g.allowance.toString(),
    }
  }

  /** After the device signed and the grant landed: confirm on chain, then keep the plan. */
  async registerPlan(body: Record<string, unknown>) {
    const p = this.checkPlan(body)
    if (typeof body.nonce !== 'string' || !/^\d+$/.test(body.nonce)) throw new HttpError(400, 'nonce required')
    if (typeof body.delegationPda !== 'string') throw new HttpError(400, 'delegationPda required')
    if (this.store.activePlansOf(p.owner).some((q) => q.delegationPda === body.delegationPda)) throw new HttpError(409, 'that grant is already registered')
    await this.checkQuota(p.owner)
    const live = await this.chain.delegationsFor(p.owner, this.mint)
    if (!live.includes(body.delegationPda)) throw new HttpError(409, 'that grant is not on chain (yet)')
    // The plan we keep must be the plan the program will enforce: amount per period, period length and end date come from the
    // on-chain record, never from the request. A mismatch means the body lies about what the user signed.
    const rec = await this.chain.delegationRecord(p.owner, this.mint, body.delegationPda)
    if (!rec) throw new HttpError(409, 'that grant is not on chain (yet)')
    const wantBase = BigInt(Math.round(p.weeklyUsdc * 1e6)).toString()
    if (rec.amountPerPeriod !== wantBase) throw new HttpError(409, `the plan does not match the grant on chain: amount per period is ${rec.amountPerPeriod ?? 'unknown'}, not ${wantBase}`)
    if (rec.periodLengthS !== this.cfg.periodS) throw new HttpError(409, `the plan does not match the grant on chain: period is ${rec.periodLengthS ?? 'unknown'} s, not ${this.cfg.periodS}`)
    const nowS = Math.floor(this.now() / 1000)
    const endWant = p.weeks * this.cfg.periodS
    if (rec.expiryTs == null || rec.expiryTs < nowS + endWant - 3600 || rec.expiryTs > nowS + endWant + 120) throw new HttpError(409, 'the plan does not match the grant on chain: the end date differs from the number of periods')
    const allowance = await this.chain.delegatedAmount(p.owner, this.mint)
    const id = this.store.addPlan({
      createdAt: this.now(), owner: p.owner, token: p.token, mint: this.mint, weeklyUsdc: p.weeklyUsdc, ceilingUsd: p.ceilingUsd, weeks: p.weeks,
      nonce: body.nonce, delegationPda: body.delegationPda, expiryTs: rec.expiryTs,
      grantSig: typeof body.signature === 'string' ? body.signature : null,
    })
    return { planId: id, delegatedAmountBase: allowance.delegatedAmount, delegate: allowance.delegate }
  }

  /** The wallet's newest active plan, or the one named by planId (which must be this wallet's). */
  planOf(owner: unknown, planId?: unknown): PlanRow {
    if (typeof owner !== 'string' || !isAddress(owner)) throw new HttpError(400, 'owner must be a Solana address')
    if (planId !== undefined && planId !== null && planId !== '') {
      const id = Number(planId)
      const hit = Number.isInteger(id) ? this.store.activePlansOf(owner).find((q) => q.id === id) : undefined
      if (!hit) throw new HttpError(404, 'no such active plan for this wallet')
      return hit
    }
    const plan = this.store.activePlan(owner)
    if (!plan) throw new HttpError(404, 'no active plan for this wallet')
    return plan
  }

  /** Decisions that belong to one plan. With a single active plan, older rows without a plan id are kept (they predate plan ids). */
  private rowsOf(plan: PlanRow) {
    const all = this.store.decisions(500, plan.owner) as Array<{ plan_id: number | null; action: string; code: string; price_usd: number | null; weekly_usdc: number; tx_signature: string | null; mode: string | null; ts: number; reason: string; ceiling_usd: number }>
    const solo = this.store.activePlansOf(plan.owner).length === 1
    return all.filter((r) => r.plan_id === plan.id || (solo && r.plan_id == null))
  }

  /** "Run this week now": the same decision the weekly job makes; on BUY the pull happens. */
  async runNow(ownerIn: unknown, planId?: unknown) {
    const plan = this.planOf(ownerIn, planId)
    const ev = await evaluate({ token: plan.token as TokenSymbol, weeklyUsdc: plan.weeklyUsdc, ceilingUsd: plan.ceilingUsd ?? undefined, owner: plan.owner, planId: plan.id }, this.cg, this.cfg, this.store, this.now())
    if (ev.decision.action !== 'BUY') return { ...ev, mode: null as string | null, txSignature: null as string | null }
    if (this.cfg.network === 'mainnet') {
      const skip = (code: string, reason: string) => {
        this.store.updateDecision(ev.decisionId, { action: 'SKIP', code, reason })
        return { ...ev, decision: { action: 'SKIP' as const, code: code as never, reason }, mode: null, txSignature: null }
      }
      // SKR is not routed on mainnet in this version; never pull without buying, so say so.
      if (plan.token !== 'SOL') return skip('swap_not_built', `mainnet buys of ${plan.token} are not built in this version; nothing was pulled`)
      if (ev.priceUsd === null) return skip('no_price', 'no fresh price; nothing was pulled')
      let r: SwapResult
      try { r = await this.chain.swapBuy({ owner: plan.owner, mint: plan.mint, delegationPda: plan.delegationPda, amountBase: BigInt(Math.round(plan.weeklyUsdc * 1e6)), cgPriceUsd: ev.priceUsd, maxImpactPct: this.cfg.maxImpactPct }) }
      catch (e) {
        const detail = e instanceof Error ? e.message : 'swap failed'
        // the program's AmountExceedsPeriodLimit (400) inside the simulation = this period was already pulled
        r = { ok: false, code: /"Custom":400\b/.test(detail) ? 'week_already_pulled' : e instanceof SwapRefused ? e.code : 'pull_failed', detail }
      }
      if (r.ok) {
        this.store.updateDecision(ev.decisionId, { txSignature: r.signature, mode: 'mainnet_swap' })
        return { ...ev, mode: 'mainnet_swap', txSignature: r.signature }
      }
      const reason = r.code === 'week_already_pulled' ? 'already pulled this period: the program allows one amount per period' : `the buy was refused before anything moved (${r.detail})`
      return skip(r.code, reason)
    }
    const stash = await this.chain.ensureStash(plan.owner, plan.mint, plan.stash)
    if (stash !== plan.stash) this.store.setStash(plan.id, stash)
    const r = await this.chain.pull({ owner: plan.owner, mint: plan.mint, delegationPda: plan.delegationPda, stash, amountBase: BigInt(Math.round(plan.weeklyUsdc * 1e6)) })
    if (r.ok) {
      this.store.updateDecision(ev.decisionId, { txSignature: r.signature, mode: 'devnet_pull_only' })
      return { ...ev, mode: 'devnet_pull_only', txSignature: r.signature }
    }
    const reason = r.code === 'week_already_pulled' ? 'already pulled this period: the program allows one amount per period' : 'the pull failed, nothing moved'
    this.store.updateDecision(ev.decisionId, { action: 'SKIP', code: r.code, reason })
    return { ...ev, decision: { action: 'SKIP' as const, code: r.code, reason }, mode: null, txSignature: null }
  }

  /**
   * The scheduler. The program's period starts when the grant lands, so a run is due once per program period:
   * from the grant time, period 1, 2, ... until the end date. A plan with a decision in the current period is left alone
   * (calling this every few minutes is safe and a restart cannot double-run). A pull that failed (not a refusal) is retried on
   * the next call, at most 3 times a period. Runs start 2 minutes after the boundary so the chain's period has really turned.
   */
  async runDue(): Promise<Array<{ owner: string; action: string; code: string }>> {
    const out: Array<{ owner: string; action: string; code: string }> = []
    const nowS = Math.floor(this.now() / 1000)
    const periodS = this.cfg.periodS
    for (const p of this.store.activePlans()) {
      if (p.expiryTs && nowS > p.expiryTs) continue
      const start = (p.expiryTs ? p.expiryTs - p.weeks * periodS : Math.floor(p.createdAt / 1000)) + 120
      const idx = Math.floor((nowS - start) / periodS)
      if (idx < 1) continue // period 0 is the grant's own; the user can run it by hand
      const from = (start + idx * periodS) * 1000
      const rows = (this.store.decisions(500, p.owner) as Array<{ plan_id: number | null; ts: number; code: string; action: string; tx_signature: string | null; src: string | null }>).filter((r) => r.plan_id === p.id && r.ts >= from)
      // Only a landed pull (or the program saying this period was already pulled) uses the period up. A manual SKIP must not
      // cost the user the scheduled run; a scheduled decision (SKIP included) is final for the period, so a tick every 10 minutes is safe.
      const consumed = rows.some((r) => (r.action === 'BUY' && r.tx_signature) || r.code === 'week_already_pulled')
      const failed = rows.filter((r) => r.code === 'pull_failed').length
      const scheduledDone = rows.some((r) => r.src === 'scheduled' && r.code !== 'pull_failed')
      if (consumed || scheduledDone || failed >= 3) continue
      try {
        const r = await this.runNow(p.owner, p.id)
        this.store.setSource(r.decisionId, 'scheduled')
        out.push({ owner: p.owner, action: r.decision.action, code: r.decision.code })
      } catch { out.push({ owner: p.owner, action: 'ERROR', code: 'run_failed' }) }
    }
    return out
  }

  async revokeTx(ownerIn: unknown, planId?: unknown) {
    const plan = this.planOf(ownerIn, planId)
    return { ...(await this.chain.buildRevoke(plan.owner, plan.delegationPda, plan.mint)), planId: plan.id }
  }

  /** After the revoke landed: confirm the delegation is gone, then close the plan. */
  async confirmRevoked(ownerIn: unknown, planId?: unknown) {
    const plan = this.planOf(ownerIn, planId)
    const live = await this.chain.delegationsFor(plan.owner, plan.mint)
    if (live.includes(plan.delegationPda)) throw new HttpError(409, 'the permission is still on chain')
    this.store.markRevoked(plan.id, this.now())
    const allowance = await this.chain.delegatedAmount(plan.owner, plan.mint)
    return { revoked: true, delegate: allowance.delegate }
  }

  async plan(ownerIn: unknown, planId?: unknown) {
    const p = this.planOf(ownerIn, planId)
    return { ...p, nextRunTs: this.nextRunTs(p) }
  }

  /** The next scheduled run: the same boundary runDue uses (the program's period start plus the 2-minute margin), never period 0. */
  private nextRunTs(p: PlanRow): number | null {
    const wk = this.cfg.periodS
    const start = (p.expiryTs ? p.expiryTs - p.weeks * wk : Math.floor(p.createdAt / 1000)) + 120
    const nowS = Math.floor(this.now() / 1000)
    const idx = Math.max(1, Math.floor((nowS - start) / wk) + 1)
    const t = start + idx * wk
    return t <= p.expiryTs + 120 || p.expiryTs === 0 ? t : null
  }

  async heap(ownerIn: unknown, planId?: unknown) {
    const plan = this.planOf(ownerIn, planId)
    const rows = this.rowsOf(plan)
    const bought = rows.filter((r) => r.action === 'BUY' && r.tx_signature)
    // a refused second pull in the same period is not a skipped period, so it is not counted
    const skipped = rows.filter((r) => r.action === 'SKIP' && r.code !== 'week_already_pulled')
    const spent = bought.reduce((a, r) => a + r.weekly_usdc, 0)
    // what the pulls would have bought at the decision price; labelled simulated on devnet (nothing is swapped there)
    const notional = bought.reduce((a, r) => a + (r.price_usd ? r.weekly_usdc / r.price_usd : 0), 0)
    const avgCost = notional > 0 ? spent / notional : null
    let current: number | null = null
    try { const t = TOKENS[plan.token as TokenSymbol]; current = (t.cgId ? await this.cg.spot(t.cgId) : await this.cg.onchainPrice(t.mint)).priceUsd } catch { current = null }
    return {
      planId: plan.id, token: plan.token, weeklyUsdc: plan.weeklyUsdc, weeksBought: bought.length, weeksSkipped: skipped.length, pulledUsdc: spent,
      stackedToken: notional, stackedIsSimulated: this.cfg.network === 'devnet', avgCostUsd: avgCost, currentPriceUsd: current,
      last: rows[0] ?? null, nextRunTs: this.nextRunTs(plan), network: this.cfg.network,
      label: this.cfg.network === 'devnet' ? 'DEVNET: PULL ONLY, NO SWAP' : null,
    }
  }
}

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg) } }

/** The real chain: Solana Subscriptions program through the copied chain layer. */
export class SolanaPlanChain implements PlanChain {
  constructor(private rpc: Rpc, private delegatee: KeyPairSigner, private periodS: number = Number(WEEK_S), private fetcher: Fetch = fetch as unknown as Fetch) {}

  async buildGrant(t: { owner: string; mint: string; nonce: bigint; weeklyBase: bigint; expiryTs: bigint }) {
    const g = await buildGrantTx(this.rpc, { owner: t.owner as Address, mint: t.mint as Address, delegatee: this.delegatee.address, nonce: t.nonce, amountPerPeriod: t.weeklyBase, periodLengthS: BigInt(this.periodS), startTs: 0n, expiryTs: t.expiryTs })
    return { transactionBase64: g.transactionBase64, delegationPda: g.delegationPda as string, allowance: g.allowance }
  }
  async delegationsFor(owner: string, mint: string) {
    return (await listDelegations(this.rpc, owner as Address)).filter((d) => d.mint === mint && d.delegatee === this.delegatee.address).map((d) => d.address as string)
  }
  async delegationRecord(owner: string, mint: string, pda: string) {
    const d = (await listDelegations(this.rpc, owner as Address)).find((x) => x.address === pda && x.mint === mint && x.delegatee === this.delegatee.address)
    return d ? { amountPerPeriod: d.amountPerPeriod, periodLengthS: d.periodLengthS, expiryTs: d.expiryTs } : null
  }
  async delegatedAmount(owner: string, mint: string) {
    const a = await readAta(this.rpc, await userAtaOf(owner as Address, mint as Address))
    return { delegate: a.delegate, delegatedAmount: a.delegatedAmount }
  }
  /** A second token account owned by the user, created and paid for by the server. Pulled funds land here, never with us. */
  async ensureStash(owner: string, mint: string, existing: string | null) {
    if (existing) return existing
    const acct = await generateKeyPairSigner()
    const space = BigInt(getTokenSize())
    const rent = await this.rpc.getMinimumBalanceForRentExemption(space).send()
    const signed = await signOnly(this.delegatee, [
      getCreateAccountInstruction({ payer: this.delegatee, newAccount: acct, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
      getInitializeAccount3Instruction({ account: acct.address, mint: mint as Address, owner: owner as Address }),
    ], await latestBlockhash(this.rpc))
    await sendWire(this.rpc, signed.wire)
    const landed = await waitFor(this.rpc, signed.signature, signed.lastValidBlockHeight)
    if (landed.err) throw new Error('could not create the stash account')
    return acct.address as string
  }
  async pull(p: { owner: string; mint: string; delegationPda: string; stash: string; amountBase: bigint }): Promise<PullResult> {
    const ix = await pullInstruction({
      delegatee: this.delegatee, delegationPda: p.delegationPda as Address, delegator: p.owner as Address,
      delegatorAta: await userAtaOf(p.owner as Address, p.mint as Address), receiverAta: p.stash as Address, mint: p.mint as Address, amount: p.amountBase,
    })
    const signed = await signOnly(this.delegatee, [ix], await latestBlockhash(this.rpc))
    // simulate first: a pull the program refuses is never paid for
    const sim = await simulateWire(this.rpc, signed.wire)
    if (sim.err) return { ok: false, code: sim.customCode === ERR.AmountExceedsPeriodLimit ? 'week_already_pulled' : 'pull_failed', detail: sim.err }
    await sendWire(this.rpc, signed.wire)
    const landed = await waitFor(this.rpc, signed.signature, signed.lastValidBlockHeight)
    return landed.err ? { ok: false, code: 'pull_failed', detail: landed.err } : { ok: true, signature: landed.signature }
  }
  async swapBuy(p: { owner: string; mint: string; delegationPda: string; amountBase: bigint; cgPriceUsd: number; maxImpactPct: number }): Promise<SwapResult> {
    const b = await buildSwapBuy({
      rpc: this.rpc, fetch: this.fetcher, payer: this.delegatee, owner: p.owner, outMint: WSOL, outDecimals: 9, amountBase: p.amountBase,
      cgPriceUsd: p.cgPriceUsd, maxImpactPct: p.maxImpactPct, findAta: userAtaOf,
      pullInto: async (execAta) => pullInstruction({ delegatee: this.delegatee, delegationPda: p.delegationPda as Address, delegator: p.owner as Address, delegatorAta: await userAtaOf(p.owner as Address, p.mint as Address), receiverAta: execAta, mint: p.mint as Address, amount: p.amountBase }),
    })
    await sendWire(this.rpc, b.signed.wire)
    const landed = await waitFor(this.rpc, b.signed.signature, b.signed.lastValidBlockHeight)
    return landed.err ? { ok: false, code: 'pull_failed', detail: landed.err } : { ok: true, signature: landed.signature, outBase: b.outBase, impliedPriceUsd: b.impliedPriceUsd }
  }
  async buildRevoke(owner: string, delegationPda: string, mint: string) {
    return buildRevokeTx(this.rpc, owner as Address, delegationPda as Address, mint as Address)
  }
}

/** Real planner from config; null when the executor key or the stable mint is not configured. */
export async function buildPlanner(cfg: Config, cg: CoingeckoClient, store: Store, rpc: Rpc, stableMint: string | null, sgt?: (owner: string) => Promise<boolean>): Promise<Planner | null> {
  const secret = cfg.executorKeypair ?? cfg.faucetKeypair
  if (!secret || !stableMint) return null
  const delegatee = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(secret) as number[]))
  return new Planner(cfg, cg, store, new SolanaPlanChain(rpc, delegatee, cfg.periodS), stableMint, Date.now, sgt)
}
