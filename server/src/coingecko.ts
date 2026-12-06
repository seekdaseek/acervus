// CoinGecko client. Demo key: api.coingecko.com + x-cg-demo-api-key. Pro key: pro-api.coingecko.com + x-cg-pro-api-key.
// Every call (cache hits excluded) is logged through the CallLog (SQLite) with endpoint, status, timestamp.
import type { CgPlan } from './config.js'

export const ATTRIBUTION = { text: 'Data by CoinGecko', url: 'https://www.coingecko.com/' } as const

export interface CallLog {
  record(entry: { endpoint: string; status: number; ts: number; note?: string }): void
}

export const TOKENS = {
  SOL: { cgId: 'solana', mint: 'So11111111111111111111111111111111111111112' },
  SKR: { cgId: undefined, mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3' },
} as const
export type TokenSymbol = keyof typeof TOKENS

export class CgError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export interface Quote {
  priceUsd: number
  /** when CoinGecko says the price was last updated (ms); falls back to fetch time if absent */
  asOfMs: number
  fetchedAtMs: number
}

export interface ClientOpts {
  plan: CgPlan
  apiKey: string | undefined
  log: CallLog
  fetchFn?: typeof fetch
  now?: () => number
  cacheMs?: number
}

export function baseUrl(plan: CgPlan): string {
  return plan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3'
}
export function authHeader(plan: CgPlan, key: string): Record<string, string> {
  return plan === 'pro' ? { 'x-cg-pro-api-key': key } : { 'x-cg-demo-api-key': key }
}

export class CoingeckoClient {
  private cache = new Map<string, { at: number; value: unknown }>()
  private f: typeof fetch
  private now: () => number
  private cacheMs: number
  constructor(private o: ClientOpts) {
    this.f = o.fetchFn ?? fetch
    this.now = o.now ?? Date.now
    this.cacheMs = o.cacheMs ?? 60_000
  }

  private async get<T>(path: string): Promise<T> {
    const hit = this.cache.get(path)
    if (hit && this.now() - hit.at < this.cacheMs) return hit.value as T
    if (!this.o.apiKey) {
      this.o.log.record({ endpoint: path, status: 0, ts: this.now(), note: 'no api key configured' })
      throw new CgError(0, 'COINGECKO_API_KEY not set')
    }
    let res: Response
    try {
      res = await this.f(baseUrl(this.o.plan) + path, {
        headers: { accept: 'application/json', ...authHeader(this.o.plan, this.o.apiKey) },
        signal: AbortSignal.timeout(10_000),
      })
    } catch (e) {
      this.o.log.record({ endpoint: path, status: 0, ts: this.now(), note: String(e) })
      throw new CgError(0, `network: ${String(e)}`)
    }
    this.o.log.record({ endpoint: path, status: res.status, ts: this.now() })
    if (!res.ok) throw new CgError(res.status, `CoinGecko ${res.status}`)
    const value = (await res.json()) as T
    this.cache.set(path, { at: this.now(), value })
    return value
  }

  /** /simple/price: spot price with last_updated_at */
  async spot(cgId: string): Promise<Quote> {
    const j = await this.get<Record<string, { usd?: number; last_updated_at?: number }>>(
      `/simple/price?ids=${encodeURIComponent(cgId)}&vs_currencies=usd&include_last_updated_at=true`,
    )
    const row = j[cgId]
    if (!row || typeof row.usd !== 'number' || !(row.usd > 0)) throw new CgError(200, `no price for ${cgId}`)
    const t = this.now()
    return { priceUsd: row.usd, asOfMs: typeof row.last_updated_at === 'number' ? row.last_updated_at * 1000 : t, fetchedAtMs: t }
  }

  /** /coins/{id}/market_chart: daily USD prices, oldest first */
  async dailySeries(cgId: string, days: number): Promise<Array<{ tsMs: number; priceUsd: number }>> {
    const j = await this.get<{ prices?: Array<[number, number]> }>(
      `/coins/${encodeURIComponent(cgId)}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
    )
    if (!j.prices || j.prices.length === 0) throw new CgError(200, `no series for ${cgId}`)
    return j.prices.map(([tsMs, priceUsd]) => ({ tsMs, priceUsd }))
  }

  /** 30-day average of the daily closes (needs >= 20 points, else throws) */
  async average30d(cgId: string): Promise<number> {
    const s = await this.dailySeries(cgId, 30)
    if (s.length < 20) throw new CgError(200, `only ${s.length} points for ${cgId}`)
    return s.reduce((a, p) => a + p.priceUsd, 0) / s.length
  }

  /** onchain /simple/networks/solana/token_price/{mint} */
  async onchainPrice(mint: string): Promise<Quote> {
    const j = await this.get<{ data?: { attributes?: { token_prices?: Record<string, string> } } }>(
      `/onchain/simple/networks/solana/token_price/${encodeURIComponent(mint)}`,
    )
    const raw = j.data?.attributes?.token_prices?.[mint]
    const p = raw === undefined ? NaN : Number(raw)
    if (!(p > 0)) throw new CgError(200, `no onchain price for ${mint}`)
    const t = this.now()
    return { priceUsd: p, asOfMs: t, fetchedAtMs: t }
  }

  /** deepest pool for a token: liquidity in USD (onchain /networks/solana/tokens/{mint}/pools) */
  async topPoolLiquidityUsd(mint: string): Promise<number> {
    const j = await this.get<{ data?: Array<{ attributes?: { reserve_in_usd?: string } }> }>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
    )
    const vals = (j.data ?? []).map((d) => Number(d.attributes?.reserve_in_usd)).filter((n) => n > 0)
    if (vals.length === 0) throw new CgError(200, `no pools for ${mint}`)
    return Math.max(...vals)
  }
}

export { CgError as CoingeckoError }
