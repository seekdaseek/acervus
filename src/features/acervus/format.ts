import type { DecisionRow } from './api'

export const usd = (n: number | null | undefined) => (n == null ? '—' : `$${n >= 1 ? n.toFixed(2) : n.toPrecision(3)}`)
export const amt = (n: number, dp = 4) => (Number.isFinite(n) ? n.toFixed(dp).replace(/\.?0+$/, '') || '0' : '—')
export const when = (tsMs: number) => new Date(tsMs).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const day = (tsSec: number) => new Date(tsSec * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`
export const baseToUi = (base: string | null, decimals = 6) => (base === null ? '—' : amt(Number(base) / 10 ** decimals, decimals))

export function describeDecision(d: DecisionRow): { title: string; body: string; kind: 'buy' | 'pull' | 'skip' } {
  if (d.action === 'BUY' && d.tx_signature) {
    const devnet = d.mode === 'devnet_pull_only'
    return devnet
      ? { kind: 'pull', title: `${d.token}: pulled ${amt(d.weekly_usdc)} (devnet, no swap)`, body: `${d.token} was ${usd(d.price_usd)}, under your ceiling ${usd(d.ceiling_usd)}. DEVNET: PULL ONLY, NO SWAP.` }
      : { kind: 'buy', title: `${d.token}: bought with ${amt(d.weekly_usdc)} USDC`, body: `${d.token} was ${usd(d.price_usd)}, under your ceiling ${usd(d.ceiling_usd)}.` }
  }
  return { kind: 'skip', title: `${d.token}: skipped this run`, body: d.reason }
}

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
