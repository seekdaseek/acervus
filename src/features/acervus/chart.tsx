import { useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from 'react-native-svg'
import { useUniwind } from 'uniwind'
import { COLORS } from './ui'
import type { DecisionRow } from './api'
import { usd } from './format'
import { placeLabels } from './chart-labels'

const H = 210
const PAD = { l: 8, r: 64, t: 14, b: 24 }
const LABEL_GAP = 14 // label font is 11, so 14 keeps lines apart

/**
 * 30 days of CoinGecko price, the user's ceiling as a dashed line, one dot per decision:
 * filled green = bought, hollow slate = skipped. Tap a dot (or near it) to pick it; tapping the same spot again cycles overlapping dots.
 */
export function PriceChart({ prices, ceiling, decisions, selectedId, onSelect }: {
  prices: Array<[number, number]>; ceiling: number | null; decisions: DecisionRow[]; selectedId: number | null; onSelect: (id: number) => void
}) {
  const [w, setW] = useState(0)
  const dark = useUniwind().theme !== 'light'
  const cardBg = dark ? '#14171C' : '#F4F1EA'
  const lineColor = dark ? '#B8C2CC' : '#4B5563'
  const g = useMemo(() => {
    if (w <= 0 || prices.length < 2) return null
    const t0 = prices[0][0]; const t1 = Math.max(prices[prices.length - 1][0], ...decisions.map((d) => d.ts))
    const vals = prices.map((p) => p[1]).concat(ceiling ? [ceiling] : [], decisions.map((d) => d.price_usd ?? 0).filter((v) => v > 0))
    const lo = Math.min(...vals); const hi = Math.max(...vals); const span = hi - lo || 1
    const yMin = lo - span * 0.08; const yMax = hi + span * 0.08
    const iw = w - PAD.l - PAD.r; const ih = H - PAD.t - PAD.b
    const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * iw
    const y = (v: number) => PAD.t + (1 - (v - yMin) / (yMax - yMin)) * ih
    // a refused repeat pull is not a price decision, so it gets no dot (it is still in History)
    const dots = decisions.filter((d) => d.ts >= t0 && d.price_usd && d.code !== 'week_already_pulled').map((d) => ({ d, cx: x(d.ts), cy: y(d.price_usd as number) }))
    // right-edge labels: top price, ceiling (if any), bottom price, spread so they never sit on each other
    const ys = placeLabels([y(hi), ...(ceiling ? [y(ceiling)] : []), y(lo)], { gap: LABEL_GAP, min: LABEL_GAP / 2, max: H - PAD.b + 6 })
    const labelY = { hi: ys[0], ceiling: ceiling ? ys[1] : 0, lo: ys[ys.length - 1] }
    return { x, y, labelY, lo, hi, line: prices.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' '), dots, iw, yMin, yMax }
  }, [w, prices, ceiling, decisions])

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }} accessibilityLabel="Price chart, last 30 days, with your ceiling and each decision">
      {g ? (
        <>
          <Svg width={w} height={H}>
            <Line x1={PAD.l} x2={w - PAD.r} y1={g.y(g.hi)} y2={g.y(g.hi)} stroke="rgba(138,151,166,0.18)" strokeWidth={1} />
            <Line x1={PAD.l} x2={w - PAD.r} y1={g.y(g.lo)} y2={g.y(g.lo)} stroke="rgba(138,151,166,0.18)" strokeWidth={1} />
            <SvgText x={w - PAD.r + 6} y={g.labelY.hi + 4} fill="#8A97A6" fontSize={11}>{usd(g.hi)}</SvgText>
            <SvgText x={w - PAD.r + 6} y={g.labelY.lo + 4} fill="#8A97A6" fontSize={11}>{usd(g.lo)}</SvgText>
            <Polyline points={g.line} fill="none" stroke={lineColor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {ceiling ? (
              <>
                <Line x1={PAD.l} x2={w - PAD.r} y1={g.y(ceiling)} y2={g.y(ceiling)} stroke={COLORS.heap} strokeWidth={2} strokeDasharray="6 5" />
                <SvgText x={w - PAD.r + 6} y={g.labelY.ceiling + 4} fill={COLORS.heap} fontSize={11} fontWeight="bold">ceiling</SvgText>
              </>
            ) : null}
            {g.dots.map(({ d, cx, cy }) => {
              const buy = d.action === 'BUY' && !!d.tx_signature
              const on = d.id === selectedId
              return (
                <G key={d.id}>
                  {on ? <Circle cx={cx} cy={cy} r={11} fill="none" stroke={dark ? '#FFFFFF' : '#111827'} strokeWidth={1.5} opacity={0.8} /> : null}
                  <Circle cx={cx} cy={cy} r={6} fill={buy ? COLORS.buy : cardBg} stroke={buy ? COLORS.buy : COLORS.skip} strokeWidth={2.5} />
                </G>
              )
            })}
            <SvgText x={PAD.l} y={H - 6} fill="#8A97A6" fontSize={11}>30 days ago</SvgText>
            <SvgText x={w - PAD.r} y={H - 6} fill="#8A97A6" fontSize={11} textAnchor="end">now</SvgText>
          </Svg>
          <Pressable
            accessibilityRole="button" accessibilityLabel="Pick a decision on the chart"
            style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
            onPress={(e) => {
              const { locationX: px, locationY: py } = e.nativeEvent
              const near = g.dots.filter((q) => Math.hypot(q.cx - px, q.cy - py) <= 26).sort((a, b) => b.d.ts - a.d.ts)
              if (!near.length) return
              const i = near.findIndex((q) => q.d.id === selectedId)
              onSelect(near[(i + 1) % near.length].d.id)
            }}
          />
        </>
      ) : <Text className="pt-16 text-center text-sm text-neutral-500">Loading chart…</Text>}
    </View>
  )
}
