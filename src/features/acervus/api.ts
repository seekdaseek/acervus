// The app talks only to the acervus server. It holds the CoinGecko key; this app never sees one.
import { createMMKV } from 'react-native-mmkv'

const storage = createMMKV({ id: 'acervus-app' })
export const DEFAULT_API = 'https://acervus.ochinimus.app'
export const getApiBase = () => storage.getString('apiBase') ?? DEFAULT_API
export const setApiBase = (url: string) => (url.trim() ? storage.set('apiBase', url.trim().replace(/\/$/, '')) : storage.remove('apiBase'))
export const kv = storage

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message) }
}

export interface Attribution { text: string; url: string }
export interface Health {
  ok: boolean
  network: 'devnet' | 'mainnet'
  maxWeeklyUsdc: number
  /** seconds per plan period: a week on mainnet, shorter on a devnet demo server */
  periodS?: number
  attribution: Attribution
  stable: { symbol: string; name: string; label: string; decimals: number; mint: string | null }
  faucet: boolean
}
export interface Quote { token: string; priceUsd: number; asOfMs: number; avg30dUsd: number | null; attribution: Attribution }
export interface GrantTx { transactionBase64: string; delegationPda: string; nonce: string; expiryTs: number; weeklyBase: string; lifetimeTotalBase: string; allowanceBase: string | null }
export interface Plan { id: number; owner: string; token: 'SOL' | 'SKR'; mint: string; weeklyUsdc: number; ceilingUsd: number | null; weeks: number; delegationPda: string; expiryTs: number; nextRunTs: number | null; createdAt: number }
export interface Plans { plans: Plan[]; limit: number; sgt: boolean; canAdd: boolean }
export interface DecisionRow { id: number; ts: number; token: string; action: 'BUY' | 'SKIP'; code: string; reason: string; price_usd: number | null; ceiling_usd: number; weekly_usdc: number; tx_signature: string | null; mode: string | null }
export interface Heap {
  planId?: number; token: string; weeklyUsdc: number; weeksBought: number; weeksSkipped: number; pulledUsdc: number; stackedToken: number; stackedIsSimulated: boolean
  avgCostUsd: number | null; currentPriceUsd: number | null; last: DecisionRow | null; nextRunTs: number | null /* unix seconds */; network: 'devnet' | 'mainnet'; label: string | null; attribution: Attribution
}

export async function api<T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown; token?: string }): Promise<T> {
  let res: Response
  try {
    res = await fetch(getApiBase() + path, {
      method: init?.method ?? 'GET',
      headers: { ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(init?.token ? { authorization: `Bearer ${init.token}` } : {}) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'Cannot reach the acervus server. Check your connection.')
  }
  const text = await res.text()
  let json: unknown = null
  try { json = text ? JSON.parse(text) : null } catch { /* not json */ }
  if (!res.ok) throw new ApiError(res.status, (json as { error?: string } | null)?.error ?? `server said ${res.status}`, json)
  return json as T
}

export const getHealth = () => api<Health>('/api/health')
export const getQuote = (token: string) => api<Quote>(`/api/quote?token=${token}`)
export const getPlan = async (owner: string): Promise<Plan | null> => {
  try { return await api<Plan>(`/api/plan?owner=${owner}`) } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e }
}
export const getPlans = (owner: string) => api<Plans>(`/api/plans?owner=${owner}`)
const pq = (planId?: number | null) => (planId ? `&plan=${planId}` : '')
export const getHeap = (owner: string, planId?: number | null) => api<Heap>(`/api/heap?owner=${owner}${pq(planId)}`)
export const getHistory = (owner: string, planId?: number | null) => api<{ decisions: DecisionRow[]; attribution: Attribution }>(`/api/history?owner=${owner}${pq(planId)}`)
export interface Chart { token: string; days: number; prices: Array<[number, number]>; attribution: Attribution }
export const getChart = (token: string) => api<Chart>(`/api/chart?token=${token}`)
