// CoinGecko client. Demo key: api.coingecko.com + x-cg-demo-api-key. Pro key: pro-api.coingecko.com + x-cg-pro-api-key.
// Every call (cache hits excluded) is logged through the CallLog (SQLite) with endpoint, status, timestamp.
import type { CgPlan } from './config.js'

export const ATTRIBUTION = { text: 'Data provided by CoinGecko', url: 'https://www.coingecko.com' } as const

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
  /** proof-only mirror: CoinGecko's keyless GeckoTerminal API serves the same onchain data at /networks/... (no /onchain prefix, no key) */
  mirror?: 'geckoterminal'
  /** dev only: call the public api.coingecko.com with no key header (real CoinGecko data, tight rate limit). Never used when a key is set. */
  keyless?: boolean
  log: CallLog
  fetchFn?: typeof fetch
  now?: () => number
  cacheMs?: number
}

const GT_BASE = 'https://api.geckoterminal.com/api/v2'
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
    const mirror = this.o.mirror === 'geckoterminal'
    const keyless = !this.o.apiKey && this.o.keyless === true
    if (!mirror && !this.o.apiKey && !keyless) {
      this.o.log.record({ endpoint: path, status: 0, ts: this.now(), note: 'no api key configured' })
      throw new CgError(0, 'COINGECKO_API_KEY not set')
    }
    let res: Response
    try {
      res = await this.f(mirror ? GT_BASE + path.replace(/^\/onchain/, '') : (keyless ? baseUrl('demo') : baseUrl(this.o.plan)) + path, {
        headers: mirror ? { accept: 'application/json' } : { accept: 'application/json', ...(keyless ? {} : authHeader(this.o.plan, this.o.apiKey as string)) },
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

  /** /coins/{id}/market_chart for the chart: hourly points for 2-90 days, oldest first */
  async chartSeries(cgId: string, days: number): Promise<Array<{ tsMs: number; priceUsd: number }>> {
    const j = await this.get<{ prices?: Array<[number, number]> }>(
      `/coins/${encodeURIComponent(cgId)}/market_chart?vs_currency=usd&days=${days}`,
    )
    if (!j.prices || j.prices.length < 2) throw new CgError(200, `no series for ${cgId}`)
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

  /** the deepest pool that has this token as BASE (so ohlcv/price are in the token's own terms): address + liquidity in USD */
  async topPool(mint: string): Promise<{ address: string; liquidityUsd: number }> {
    const j = await this.get<{
      data?: Array<{ attributes?: { address?: string; reserve_in_usd?: string }; relationships?: { base_token?: { data?: { id?: string } } } }>
    }>(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`)
    const rows = (j.data ?? [])
      .filter((d) => d.relationships?.base_token?.data?.id === `solana_${mint}` && d.attributes?.address)
      .map((d) => ({ address: d.attributes!.address as string, liquidityUsd: Number(d.attributes!.reserve_in_usd) }))
      .filter((r) => r.liquidityUsd > 0)
    if (rows.length === 0) throw new CgError(200, `no pools for ${mint}`)
    return rows.reduce((a, b) => (b.liquidityUsd > a.liquidityUsd ? b : a))
  }

  /** 30-day average of daily closes from the onchain pool OHLCV (newest first in the response). Needs >= 20 days. */
  async poolAverage30d(pool: string): Promise<number> {
    const j = await this.get<{ data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } } }>(
      `/onchain/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/day?aggregate=1&limit=30&currency=usd&token=base`,
    )
    const closes = (j.data?.attributes?.ohlcv_list ?? []).map((r) => r[4]).filter((c) => typeof c === 'number' && c > 0)
    if (closes.length < 20) throw new CgError(200, `only ${closes.length} ohlcv days for ${pool}`)
    return closes.reduce((a, b) => a + b, 0) / closes.length
  }

  /** hourly closes from the onchain pool OHLCV for the Heap chart (limit 720 = 30 days), oldest first. Needs >= 24 hours. */
  async poolSeries(pool: string): Promise<Array<{ tsMs: number; priceUsd: number }>> {
    const j = await this.get<{ data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } } }>(
      `/onchain/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/hour?aggregate=1&limit=720&currency=usd&token=base`,
    )
    const rows = (j.data?.attributes?.ohlcv_list ?? []).filter((r) => typeof r[0] === 'number' && typeof r[4] === 'number' && r[4] > 0)
    if (rows.length < 24) throw new CgError(200, `only ${rows.length} ohlcv hours for ${pool}`)
    return rows.map((r) => ({ tsMs: r[0] * 1000, priceUsd: r[4] })).sort((a, b) => a.tsMs - b.tsMs)
  }

  /** onchain token metadata, used to verify a mint reads as the token we think it is */
  async tokenInfo(mint: string): Promise<{ name: string; symbol: string; decimals: number; address: string }> {
    const j = await this.get<{ data?: { attributes?: { name?: string; symbol?: string; decimals?: number; address?: string } } }>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}`,
    )
    const a = j.data?.attributes
    if (!a?.name || !a.symbol || typeof a.decimals !== 'number' || !a.address) throw new CgError(200, `no token info for ${mint}`)
    return { name: a.name, symbol: a.symbol, decimals: a.decimals, address: a.address }
  }
}

export { CgError as CoingeckoError }
