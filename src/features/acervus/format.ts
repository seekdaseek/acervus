import type { DecisionRow } from './api'

export const usd = (n: number | null | undefined) => (n == null ? '—' : `$${n >= 1 ? n.toFixed(2) : n.toPrecision(3)}`)
export const amt = (n: number, dp = 4) => (Number.isFinite(n) ? n.toFixed(dp).replace(/\.?0+$/, '') || '0' : '—')
export const when = (tsMs: number) => new Date(tsMs).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const day = (tsSec: number) => new Date(tsSec * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`
export const baseToUi = (base: string | null, decimals = 6) => (base === null ? '—' : amt(Number(base) / 10 ** decimals, decimals))

export function describeDecision(d: DecisionRow, unitIn?: string): { title: string; body: string; kind: 'buy' | 'pull' | 'skip' } {
  if (d.action === 'BUY' && d.tx_signature) {
    const unit = unitIn ?? (d.mode === 'devnet_pull_only' ? 'tUSD' : 'USDC')
    const body = `${d.token} was ${usd(d.price_usd)}, under your ceiling ${usd(d.ceiling_usd)}.`
    return d.mode === 'devnet_pull_only'
      ? { kind: 'pull', title: `${amt(d.weekly_usdc)} ${unit} set aside`, body: `${body} Devnet: nothing was swapped.` }
      : { kind: 'buy', title: `Bought ${d.token} with ${amt(d.weekly_usdc)} ${unit}`, body }
  }
  switch (d.code) {
    case 'over_ceiling': return { kind: 'skip', title: `Skipped: ${d.token} above your ceiling`, body: d.reason }
    case 'week_already_pulled': return { kind: 'skip', title: 'Skipped: already bought this period', body: 'The plan allows one buy per period, and this one was already done.' }
    case 'no_price': case 'stale_price': return { kind: 'skip', title: 'Skipped: no fresh price', body: 'CoinGecko had no recent price, so nothing was bought.' }
    case 'no_ceiling': return { kind: 'skip', title: 'Skipped: no ceiling set', body: d.reason }
    default: return { kind: 'skip', title: 'Skipped', body: d.reason }
  }
}

/** "Today", "Yesterday" or a date, for grouping decisions by day. */
export function dayLabel(tsMs: number, nowMs = Date.now()) {
  const d = new Date(tsMs); const n = new Date(nowMs)
  const mid = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((mid(n) - mid(d)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}
export const clock = (tsMs: number) => new Date(tsMs).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

/** Words for the plan's period: a week normally, "period" (with its length) when a devnet server runs short ones. */
export function unitOf(periodS?: number) {
  const week = !periodS || periodS >= 604_800
  const hours = periodS ? Math.round(periodS / 3600) : 168
  return week
    ? { one: 'week', many: 'weeks', Weekly: 'Weekly', Weeks: 'Weeks', thisOne: 'this week', every: 'Each week', max: 52 }
    : { one: 'period', many: 'periods', Weekly: `Per ${hours}-hour period`, Weeks: 'Periods', thisOne: 'this period', every: `Every ${hours} hours`, max: 52 }
}

/** Next-run text: a date for week-long periods, date and clock time when the period is shorter than a day. */
export const runAt = (tsSec: number, periodS?: number) =>
  periodS && periodS < 86_400 ? when(tsSec * 1000) : day(tsSec)
