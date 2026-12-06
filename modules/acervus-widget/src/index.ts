import { requireOptionalNativeModule } from 'expo-modules-core'

type Native = { update(json: string): boolean }
const native = requireOptionalNativeModule<Native>('AcervusWidget')

export interface WidgetSummary {
  heap: string // "Stacked 0.15 SOL (simulated)"
  avg: string // "Avg cost $98.40 · now $101.20"
  nextRunTs: number // unix seconds, 0 = none
  note?: string
}

/** Android only; a no-op elsewhere. Returns whether the widget layer took the update. */
export function updateWidget(s: WidgetSummary): boolean {
  try { return native?.update(JSON.stringify(s)) ?? false } catch { return false }
}
