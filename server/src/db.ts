// SQLite via node:sqlite (built in, no native build). Holds the CoinGecko call log and the decision history.
import { DatabaseSync } from 'node:sqlite'
import type { CallLog } from './coingecko.js'

export interface DecisionRow {
  id: number
  ts: number
  token: string
  action: string
  code: string
  reason: string
  priceUsd: number | null
  ceilingUsd: number
  weeklyUsdc: number
  owner: string | null
  planId: number | null
  txSignature: string | null
  mode: string | null
}

export interface PlanRow {
  id: number
  createdAt: number
  owner: string
  token: string
  mint: string
  weeklyUsdc: number
  ceilingUsd: number | null
  weeks: number
  nonce: string
  delegationPda: string
  expiryTs: number
  stash: string | null
  grantSig: string | null
  revokedAt: number | null
}

export class Store implements CallLog {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cg_calls (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, endpoint TEXT NOT NULL, status INTEGER NOT NULL, note TEXT);
      CREATE TABLE IF NOT EXISTS decisions (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, token TEXT NOT NULL, action TEXT NOT NULL, code TEXT NOT NULL,
        reason TEXT NOT NULL, price_usd REAL, ceiling_usd REAL NOT NULL, weekly_usdc REAL NOT NULL,
        owner TEXT, plan_id INTEGER, tx_signature TEXT, mode TEXT);
      CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, created_at INTEGER NOT NULL, owner TEXT NOT NULL, token TEXT NOT NULL, mint TEXT NOT NULL,
        weekly_usdc REAL NOT NULL, ceiling_usd REAL, weeks INTEGER NOT NULL, nonce TEXT NOT NULL, delegation_pda TEXT NOT NULL, expiry_ts INTEGER NOT NULL,
        stash TEXT, grant_sig TEXT, revoked_at INTEGER);
      CREATE TABLE IF NOT EXISTS faucet_claims (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, wallet TEXT NOT NULL, ip_hash TEXT NOT NULL, signature TEXT);
      CREATE INDEX IF NOT EXISTS faucet_wallet ON faucet_claims (wallet, ts);
      CREATE INDEX IF NOT EXISTS faucet_ip ON faucet_claims (ip_hash, ts);
    `)
    this.migrate()
  }
  private migrate(): void {
    for (const col of ['owner TEXT', 'plan_id INTEGER', 'tx_signature TEXT', 'mode TEXT', 'src TEXT']) {
      try { this.db.exec(`ALTER TABLE decisions ADD COLUMN ${col}`) } catch { /* already there */ }
    }
  }
  lastClaimTs(wallet: string): number | null {
    const r = this.db.prepare('SELECT MAX(ts) AS t FROM faucet_claims WHERE wallet = ?').get(wallet) as { t: number | null }
    return r.t
  }
  ipClaimsSince(ipHash: string, since: number): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM faucet_claims WHERE ip_hash = ? AND ts >= ?').get(ipHash, since) as { n: number }).n
  }
  addClaim(ts: number, wallet: string, ipHash: string): number {
    return Number(this.db.prepare('INSERT INTO faucet_claims (ts, wallet, ip_hash) VALUES (?,?,?)').run(ts, wallet, ipHash).lastInsertRowid)
  }
  setClaimSignature(id: number, sig: string): void { this.db.prepare('UPDATE faucet_claims SET signature = ? WHERE id = ?').run(sig, id) }
  deleteClaim(id: number): void { this.db.prepare('DELETE FROM faucet_claims WHERE id = ?').run(id) }
  record(e: { endpoint: string; status: number; ts: number; note?: string }): void {
    // never log the key: endpoint is the path+query only
    this.db.prepare('INSERT INTO cg_calls (ts, endpoint, status, note) VALUES (?,?,?,?)').run(e.ts, e.endpoint, e.status, e.note ?? null)
  }
  calls(limit = 50) {
    return this.db.prepare('SELECT ts, endpoint, status, note FROM cg_calls ORDER BY id DESC LIMIT ?').all(limit)
  }
  addDecision(d: Omit<DecisionRow, 'id' | 'owner' | 'planId' | 'txSignature' | 'mode'> & Partial<Pick<DecisionRow, 'owner' | 'planId' | 'txSignature' | 'mode'>>): number {
    return Number(
      this.db
        .prepare('INSERT INTO decisions (ts, token, action, code, reason, price_usd, ceiling_usd, weekly_usdc, owner, plan_id, tx_signature, mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(d.ts, d.token, d.action, d.code, d.reason, d.priceUsd, d.ceilingUsd, d.weeklyUsdc, d.owner ?? null, d.planId ?? null, d.txSignature ?? null, d.mode ?? null).lastInsertRowid,
    )
  }
  /** mark a decision as made by the scheduler (anything else is a manual run) */
  setSource(id: number, src: 'scheduled'): void { this.db.prepare('UPDATE decisions SET src = ? WHERE id = ?').run(src, id) }
  /** A BUY that turned into a pull (tx + mode) or into a SKIP after the chain said no. */
  updateDecision(id: number, u: { action?: string; code?: string; reason?: string; txSignature?: string | null; mode?: string | null }): void {
    const cur = this.db.prepare('SELECT action, code, reason, tx_signature, mode FROM decisions WHERE id = ?').get(id) as { action: string; code: string; reason: string; tx_signature: string | null; mode: string | null }
    this.db.prepare('UPDATE decisions SET action=?, code=?, reason=?, tx_signature=?, mode=? WHERE id=?').run(
      u.action ?? cur.action, u.code ?? cur.code, u.reason ?? cur.reason, u.txSignature === undefined ? cur.tx_signature : u.txSignature, u.mode === undefined ? cur.mode : u.mode, id)
  }
  decisions(limit = 50, owner?: string) {
    return owner
      ? this.db.prepare('SELECT * FROM decisions WHERE owner = ? ORDER BY id DESC LIMIT ?').all(owner, limit)
      : this.db.prepare('SELECT * FROM decisions ORDER BY id DESC LIMIT ?').all(limit)
  }
  addPlan(p: Omit<PlanRow, 'id' | 'stash' | 'revokedAt'>): number {
    return Number(this.db.prepare('INSERT INTO plans (created_at, owner, token, mint, weekly_usdc, ceiling_usd, weeks, nonce, delegation_pda, expiry_ts, grant_sig) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(p.createdAt, p.owner, p.token, p.mint, p.weeklyUsdc, p.ceilingUsd, p.weeks, p.nonce, p.delegationPda, p.expiryTs, p.grantSig).lastInsertRowid)
  }
  private planFrom(r: Record<string, unknown> | undefined): PlanRow | null {
    if (!r) return null
    return { id: r.id as number, createdAt: r.created_at as number, owner: r.owner as string, token: r.token as string, mint: r.mint as string, weeklyUsdc: r.weekly_usdc as number,
      ceilingUsd: (r.ceiling_usd as number | null) ?? null, weeks: r.weeks as number, nonce: r.nonce as string, delegationPda: r.delegation_pda as string, expiryTs: r.expiry_ts as number,
      stash: (r.stash as string | null) ?? null, grantSig: (r.grant_sig as string | null) ?? null, revokedAt: (r.revoked_at as number | null) ?? null }
  }
  activePlan(owner: string): PlanRow | null {
    return this.planFrom(this.db.prepare('SELECT * FROM plans WHERE owner = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1').get(owner) as Record<string, unknown> | undefined)
  }
  /** every active plan, newest first (a wallet can hold two) */
  activePlans(): PlanRow[] {
    return (this.db.prepare('SELECT * FROM plans WHERE revoked_at IS NULL ORDER BY id DESC').all() as Array<Record<string, unknown>>).map((r) => this.planFrom(r)!)
  }
  /** one wallet's active plans, oldest first so "plan 1" stays plan 1 */
  activePlansOf(owner: string): PlanRow[] {
    return (this.db.prepare('SELECT * FROM plans WHERE owner = ? AND revoked_at IS NULL ORDER BY id ASC').all(owner) as Array<Record<string, unknown>>).map((r) => this.planFrom(r)!)
  }
  lastDecisionTs(planId: number): number | null {
    const r = this.db.prepare('SELECT MAX(ts) AS t FROM decisions WHERE plan_id = ?').get(planId) as { t: number | null }
    return r.t
  }
  setStash(planId: number, stash: string): void { this.db.prepare('UPDATE plans SET stash = ? WHERE id = ?').run(stash, planId) }
  markRevoked(planId: number, ts: number): void { this.db.prepare('UPDATE plans SET revoked_at = ? WHERE id = ?').run(ts, planId) }
  close() { this.db.close() }
}
