// @ts-nocheck (imports .ts files directly so plain node can run it)
// Run: node --test scripts/chart-labels.test.ts   (Node 24 strips the types itself)
import test from 'node:test'
import assert from 'node:assert/strict'
import { placeLabels } from '../src/features/acervus/chart-labels.ts'
import { usd } from '../src/features/acervus/format.ts'

// same geometry as chart.tsx
const H = 210, PAD = { r: 64, t: 14, b: 24 }, GAP = 14
const ih = H - PAD.t - PAD.b
function layout(lo: number, hi: number, ceiling: number) {
  const vals = [lo, hi, ceiling]
  const l = Math.min(...vals), h = Math.max(...vals), span = h - l || 1
  const yMin = l - span * 0.08, yMax = h + span * 0.08
  const y = (v: number) => PAD.t + (1 - (v - yMin) / (yMax - yMin)) * ih
  // chart.tsx draws the price labels at the 30-day lo/hi of prices AND the ceiling-extended range
  const ys = placeLabels([y(hi), y(ceiling), y(lo)], { gap: GAP, min: GAP / 2, max: H - PAD.b + 6 })
  return { ys, wanted: [y(hi), y(ceiling), y(lo)] }
}
const cases: Array<[string, number, number]> = [
  ['2-digit', 55.03, 89.5], ['3-digit', 118.4, 181.9], ['4-digit', 2410.55, 3104.2],
]
for (const [name, lo, hi] of cases) {
  // ceiling: equal to lo, just above lo, middle, just under hi, equal to hi, below the range, above the range
  const mid = (lo + hi) / 2
  const ceilings = [lo, lo + (hi - lo) * 0.02, mid, hi - (hi - lo) * 0.02, hi, lo * 0.9, hi * 1.1]
  for (const c of ceilings) {
    test(`${name}: ceiling ${c.toFixed(2)} gets its own spot`, () => {
      const { ys } = layout(lo, hi, c)
      assert.equal(ys.length, 3)
      for (const y of ys) { assert.ok(y >= GAP / 2 - 0.01 && y <= H - PAD.b + 6 + 0.01, `inside the chart: ${y}`) }
      const sorted = [...ys].sort((a, b) => a - b)
      for (let k = 1; k < 3; k++) assert.ok(sorted[k] - sorted[k - 1] >= GAP - 0.05, `labels ${sorted[k - 1].toFixed(1)} and ${sorted[k].toFixed(1)} are less than ${GAP} apart`)
    })
  }
  test(`${name}: the price labels fit the right margin`, () => {
    // 11 px font, about 6.3 px a digit; room is the margin minus the 6 px offset
    for (const v of [lo, hi, hi * 1.1, lo * 0.9]) assert.ok(usd(v).length * 6.3 <= PAD.r - 6, `${usd(v)} is too wide`)
    assert.ok('ceiling'.length * 6.8 <= PAD.r - 6)
  })
}
test('the overlap seen on the Seeker (ceiling 50.00 = bottom price 50.00) is spread', () => {
  const { ys, wanted } = layout(50, 89.5, 50)
  assert.ok(Math.abs(wanted[1] - wanted[2]) < 0.01)
  assert.ok(Math.abs(ys[1] - ys[2]) >= GAP - 0.05)
  assert.ok(ys[1] < ys[2], 'ceiling reads above the price when they tie')
})
test('a label with room stays exactly on its line', () => {
  const { ys, wanted } = layout(55.03, 89.5, 73.58)
  ys.forEach((y, i) => assert.ok(Math.abs(y - wanted[i]) < 0.01))
})
