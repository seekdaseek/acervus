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
}

export class Store implements CallLog {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cg_calls (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, endpoint TEXT NOT NULL, status INTEGER NOT NULL, note TEXT);
      CREATE TABLE IF NOT EXISTS decisions (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, token TEXT NOT NULL, action TEXT NOT NULL, code TEXT NOT NULL,
        reason TEXT NOT NULL, price_usd REAL, ceiling_usd REAL NOT NULL, weekly_usdc REAL NOT NULL);
    `)
  }
  record(e: { endpoint: string; status: number; ts: number; note?: string }): void {
    // never log the key: endpoint is the path+query only
    this.db.prepare('INSERT INTO cg_calls (ts, endpoint, status, note) VALUES (?,?,?,?)').run(e.ts, e.endpoint, e.status, e.note ?? null)
  }
  calls(limit = 50) {
    return this.db.prepare('SELECT ts, endpoint, status, note FROM cg_calls ORDER BY id DESC LIMIT ?').all(limit)
  }
  addDecision(d: Omit<DecisionRow, 'id'>): void {
    this.db
      .prepare('INSERT INTO decisions (ts, token, action, code, reason, price_usd, ceiling_usd, weekly_usdc) VALUES (?,?,?,?,?,?,?,?)')
      .run(d.ts, d.token, d.action, d.code, d.reason, d.priceUsd, d.ceilingUsd, d.weeklyUsdc)
  }
  decisions(limit = 50) {
    return this.db.prepare('SELECT * FROM decisions ORDER BY id DESC LIMIT ?').all(limit)
  }
  close() { this.db.close() }
}
