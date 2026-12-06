import { updateWidget } from '../../../modules/acervus-widget/src'
import type { Heap } from './api'
import { amt, usd } from './format'

/** Writes the last heap summary for the home-screen widget. Numbers are the server's; nothing is computed here. */
export function pushWidget(h: Heap | null): boolean {
  if (!h) return updateWidget({ heap: 'No plan yet', avg: 'Open the app to start a plan', nextRunTs: 0 })
  const stacked = h.network === 'devnet'
    ? `${amt(h.pulledUsdc)} test dollars pulled`
    : `Stacked ${amt(h.stackedToken)} ${h.token}`
  const avg = h.avgCostUsd != null
    ? `Avg cost ${usd(h.avgCostUsd)} · now ${usd(h.currentPriceUsd)}`
    : `${h.weeksBought} bought · ${h.weeksSkipped} skipped · now ${usd(h.currentPriceUsd)}`
  return updateWidget({ heap: stacked, avg, nextRunTs: h.nextRunTs ?? 0, note: h.label ?? '' })
}
