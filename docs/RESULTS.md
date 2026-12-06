# Backtest: the acervus rule on SOL, 365 days of CoinGecko data

Reproduce: `node scripts/backtest.ts` (uses the saved series `docs/backtest-sol-365d.json`; `REFETCH=1` pulls it again from CoinGecko).
Per-week rows: `docs/backtest-result.json`. Data: CoinGecko `/coins/solana/market_chart`, daily, 365 days to 2026-12-06.

Rule tested: every 7 days, 5 USDC of SOL, bought only if the price is at or under the average of the previous 30 days (acervus's default ceiling). Baseline: 5 USDC every 7 days regardless. 48 weeks, because the first 30 days are the lookback.

| | plain weekly | acervus rule |
|---|---|---|
| weeks bought | 48 | 24 |
| weeks skipped | 0 | 24 |
| spent | $240 | $120 |
| SOL stacked | 2.7131 | 1.4416 |
| average cost per SOL | $88.46 | $83.24 (5.9% lower) |
| value at the last price in the series | $167.77 | $89.14 |

Note: "value" uses the last daily price in the series, not the live spot.

**Headline (README top line):** over the last 365 days of CoinGecko SOL prices, buying only under the 30-day average paid an average $83.24 per SOL against $88.46 for plain weekly buying (5.9% lower), buying 24 of 48 weeks and skipping 24, but stacking 1.44 SOL against 2.71.

What that does and does not say: the rule lowered the average price, but it did so by spending half as much, so it ended with about half the SOL. It is a price discipline, not a way to stack more. Per dollar spent the rule's stack was worth $0.74 and the plain one $0.70 at the end of the series.

## Weeks the rule did worse

Skipped weeks where the price four weeks later was higher, so the skipped money would have gained: 10 of the 24 skips.
The costly ones are one episode, Aug 11 to Sep 8 2026:

| week | price | 30-day avg | 4 weeks later | missed gain |
|---|---|---|---|---|
| 2026-08-11 | $75.92 | $75.14 | $103.77 | +36.7% |
| 2026-08-18 | $75.97 | $74.98 | $102.51 | +34.9% |
| 2026-08-25 | $98.87 | $77.43 | $118.87 | +20.2% |
| 2026-09-01 | $103.01 | $84.04 | $118.82 | +15.3% |
| 2026-09-08 | $103.77 | $90.91 | $120.76 | +16.4% |

Reason: an average-based ceiling lags a breakout. On Aug 11 and 18 the price was about 1% over the 30-day average, enough to skip, and then SOL rose by a third. By Aug 25 to Sep 8 the price was far above the average, so the rule kept skipping all the way up. The rule protects against buying a local top and pays for it in a trend. The other five of the ten: Apr 14 (+12.3%), Sep 15 (+3.0%), and three of 1.3% or less (Apr 21, Apr 28, Jul 14).

A user who wants less of this can set their own ceiling (the app allows one); the default is not tuned to this year.
