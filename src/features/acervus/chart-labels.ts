/**
 * Vertical placement of the labels on the right edge of the price chart (top price, ceiling, bottom price).
 * Each label wants to sit level with its own line, but the ceiling can be anywhere between, or beyond, the 30-day range,
 * so two or three labels can land on the same spot. Instead of nudging one label for one price, every label is placed
 * from its wanted height and then spread apart until neighbours are at least `gap` apart, kept inside [min, max].
 * Input order is the tie-break: equal heights keep the order they were given in.
 */
export function placeLabels(wanted: number[], opts: { gap: number; min: number; max: number }): number[] {
  const { gap, min, max } = opts
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b] || a - b)
  const y = order.map((i) => Math.min(max, Math.max(min, wanted[i])))
  for (let pass = 0; pass < 50; pass++) {
    let moved = false
    for (let k = 1; k < y.length; k++) {
      const over = gap - (y[k] - y[k - 1])
      if (over > 0.01) { y[k - 1] -= over / 2; y[k] += over / 2; moved = true }
    }
    for (let k = 0; k < y.length; k++) y[k] = Math.min(max, Math.max(min, y[k]))
    if (!moved) break
  }
  const out = new Array<number>(wanted.length)
  order.forEach((i, k) => { out[i] = y[k] })
  return out
}
