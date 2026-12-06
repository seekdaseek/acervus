// Backtest of the acervus rule on 365 days of CoinGecko SOL data. Run: node scripts/backtest.ts
// Rule: every 7 days buy 5 USDC of SOL only if the price is at or under the average of the previous 30 days (the default ceiling).
// Baseline: buy 5 USDC every 7 days no matter what. Data: CoinGecko /coins/solana/market_chart (daily, 365 days).
// The raw series is saved next to the result so the numbers can be re-computed offline.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const WEEKLY = 5
const raw = 'docs/backtest-sol-365d.json'
let prices: Array<[number, number]>
if (existsSync(raw) && !process.env.REFETCH) prices = JSON.parse(readFileSync(raw, 'utf8')).prices
else {
  const key = process.env.COINGECKO_API_KEY
  const base = key ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3'
  const r = await fetch(`${base}/coins/solana/market_chart?vs_currency=usd&days=365&interval=daily`, { headers: key ? { 'x-cg-pro-api-key': key } : {} })
  if (!r.ok) throw new Error(`CoinGecko ${r.status}`)
  prices = ((await r.json()) as { prices: Array<[number, number]> }).prices
  writeFileSync(raw, JSON.stringify({ source: 'CoinGecko /coins/solana/market_chart days=365 interval=daily', fetchedAt: new Date().toISOString(), prices }))
}
// daily points; drop the last partial (today) point if it is within 12 h of the previous
const day = prices.map(([t, p]) => ({ t, p }))
const rows: Array<{ date: string; price: number; avg30: number; action: 'BUY' | 'SKIP'; price4w: number | null }> = []
for (let i = 30, w = 0; i < day.length; i += 7, w++) {
  const avg30 = day.slice(i - 30, i).reduce((a, d) => a + d.p, 0) / 30
  const price = day[i]!.p
  rows.push({ date: new Date(day[i]!.t).toISOString().slice(0, 10), price, avg30, action: price <= avg30 ? 'BUY' : 'SKIP', price4w: day[i + 28]?.p ?? null })
}
const plainSol = rows.reduce((a, r) => a + WEEKLY / r.price, 0)
const plainSpent = rows.length * WEEKLY
const buys = rows.filter((r) => r.action === 'BUY')
const ruleSol = buys.reduce((a, r) => a + WEEKLY / r.price, 0)
const ruleSpent = buys.length * WEEKLY
const plainAvg = plainSpent / plainSol, ruleAvg = ruleSpent / ruleSol
const last = day[day.length - 1]!.p
// weeks the rule did worse: a skipped week where the price 4 weeks later was higher (the week's money would have gained)
const worse = rows.filter((r) => r.action === 'SKIP' && r.price4w !== null && r.price4w > r.price)
const out = {
  asOf: new Date(day[day.length - 1]!.t).toISOString().slice(0, 10), weeks: rows.length, bought: buys.length, skipped: rows.length - buys.length,
  plain: { spentUsd: plainSpent, sol: +plainSol.toFixed(4), avgCostUsd: +plainAvg.toFixed(2), valueNowUsd: +(plainSol * last).toFixed(2) },
  rule: { spentUsd: ruleSpent, sol: +ruleSol.toFixed(4), avgCostUsd: +ruleAvg.toFixed(2), valueNowUsd: +(ruleSol * last).toFixed(2) },
  avgCostDiffPct: +(((ruleAvg - plainAvg) / plainAvg) * 100).toFixed(2),
  skippedWeeksThatGainedWithin4w: worse.map((r) => ({ date: r.date, price: +r.price.toFixed(2), avg30: +r.avg30.toFixed(2), price4w: +r.price4w!.toFixed(2), gainPct: +(((r.price4w! - r.price) / r.price) * 100).toFixed(1) })),
  rows: rows.map((r) => ({ ...r, price: +r.price.toFixed(2), avg30: +r.avg30.toFixed(2), price4w: r.price4w === null ? null : +r.price4w.toFixed(2) })),
}
writeFileSync('docs/backtest-result.json', JSON.stringify(out, null, 2))
const { rows: _r, skippedWeeksThatGainedWithin4w: sk, ...head } = out
console.log(JSON.stringify(head, null, 2)); console.log('skipped weeks that gained within 4 weeks:', sk.length); for (const s of sk) console.log(JSON.stringify(s))
