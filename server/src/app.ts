// Minimal JSON API on node:http. The app only ever talks to this; the CoinGecko key never leaves the server.
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { ATTRIBUTION, CoingeckoClient, TOKENS, type TokenSymbol } from './coingecko.js'
import type { Config } from './config.js'
import type { Store } from './db.js'
import { evaluate } from './evaluate.js'

const json = (res: import('node:http').ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}
async function readBody(req: IncomingMessage): Promise<unknown> {
  let n = 0
  const chunks: Buffer[] = []
  for await (const c of req) {
    n += (c as Buffer).length
    if (n > 8192) throw new Error('body too large')
    chunks.push(c as Buffer)
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
}
const isToken = (t: unknown): t is TokenSymbol => typeof t === 'string' && Object.hasOwn(TOKENS, t)

export function createApp(cfg: Config, cg: CoingeckoClient, store: Store): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x')
      if (req.method === 'GET' && url.pathname === '/api/health') {
        return json(res, 200, { ok: true, plan: cfg.cgPlan, keyConfigured: Boolean(cfg.cgApiKey), maxWeeklyUsdc: cfg.maxWeeklyUsdc, attribution: ATTRIBUTION })
      }
      if (req.method === 'GET' && url.pathname === '/api/quote') {
        const token = url.searchParams.get('token') ?? 'SOL'
        if (!isToken(token)) return json(res, 400, { error: 'token must be SOL or SKR' })
        const t = TOKENS[token]
        try {
          const q = t.cgId ? await cg.spot(t.cgId) : await cg.onchainPrice(t.mint)
          let avg30d: number | null = null
          try {
            avg30d = t.cgId ? await cg.average30d(t.cgId) : await cg.poolAverage30d((await cg.topPool(t.mint)).address)
          } catch { avg30d = null }
          return json(res, 200, { token, priceUsd: q.priceUsd, asOfMs: q.asOfMs, avg30dUsd: avg30d, attribution: ATTRIBUTION })
        } catch {
          return json(res, 502, { error: 'no fresh price', attribution: ATTRIBUTION })
        }
      }
      if (req.method === 'POST' && url.pathname === '/api/decide') {
        // dry run for the judge path ("Run this week now" shows the same decision); does not move funds
        const b = (await readBody(req)) as { token?: unknown; weeklyUsdc?: unknown; ceilingUsd?: unknown }
        if (!isToken(b.token) || typeof b.weeklyUsdc !== 'number') return json(res, 400, { error: 'token and weeklyUsdc required' })
        if (b.ceilingUsd !== undefined && typeof b.ceilingUsd !== 'number') return json(res, 400, { error: 'ceilingUsd must be a number' })
        const r = await evaluate({ token: b.token, weeklyUsdc: b.weeklyUsdc, ceilingUsd: b.ceilingUsd as number | undefined }, cg, cfg, store)
        return json(res, 200, r)
      }
      if (req.method === 'GET' && url.pathname === '/api/history') return json(res, 200, { decisions: store.decisions(), attribution: ATTRIBUTION })
      if (req.method === 'GET' && url.pathname === '/api/calls') return json(res, 200, { calls: store.calls() })
      return json(res, 404, { error: 'not found' })
    } catch (e) {
      return json(res, 400, { error: e instanceof SyntaxError ? 'bad json' : 'bad request' })
    }
  })
}
