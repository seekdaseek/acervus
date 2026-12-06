// Minimal JSON API on node:http. The app only ever talks to this; the CoinGecko key never leaves the server.
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { ATTRIBUTION, CoingeckoClient, TOKENS, type TokenSymbol } from './coingecko.js'
import type { Config } from './config.js'
import type { Store } from './db.js'
import { evaluate } from './evaluate.js'
import { TUSD, type Faucet } from './faucet.js'
import { HttpError, type Planner } from './planner.js'

export const MAINNET_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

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

export function createApp(cfg: Config, cg: CoingeckoClient, store: Store, faucet?: Faucet, planner?: Planner | null): Server {
  const lastRun = new Map<string, number>()
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x')
      if (req.method === 'GET' && url.pathname === '/api/health') {
        const devnetMode = cfg.network === 'devnet'
        return json(res, 200, {
          ok: true, plan: cfg.cgPlan, keyConfigured: Boolean(cfg.cgApiKey), maxWeeklyUsdc: cfg.maxWeeklyUsdc, attribution: ATTRIBUTION,
          network: cfg.network, periodS: cfg.periodS,
          // the stable token the plan is paid in: real USDC on mainnet, our own test token on devnet (never called USDC there)
          stable: devnetMode
            ? { symbol: TUSD.symbol, name: TUSD.name, label: TUSD.label, decimals: TUSD.decimals, mint: cfg.tusdMint ?? null }
            : { symbol: 'USDC', name: 'USD Coin', label: 'USDC', decimals: 6, mint: MAINNET_USDC },
          faucet: devnetMode && Boolean(cfg.tusdMint && cfg.faucetKeypair),
        })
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
      if (req.method === 'POST' && url.pathname === '/api/faucet') {
        if (!faucet) return json(res, 404, { error: 'not found' })
        const b = (await readBody(req)) as { wallet?: unknown }
        // behind the Cloudflare tunnel the client address is in cf-connecting-ip; the socket address is the tunnel's
        const ip = String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? 'unknown')
        const r = await faucet.claim(b.wallet, ip)
        if (r.ok) return json(res, 200, r)
        const status = r.code === 'bad_wallet' ? 400 : r.code === 'disabled' ? 404 : r.code === 'send_failed' ? 502 : 429
        return json(res, status, r)
      }
      if (url.pathname.startsWith('/api/plan') || url.pathname === '/api/heap') {
        if (!planner) return json(res, 503, { error: 'plans are off: set EXECUTOR_KEYPAIR (or FAUCET_KEYPAIR) and TUSD_MINT' })
        const owner = url.searchParams.get('owner')
        const planId = url.searchParams.get('plan')
        if (req.method === 'GET' && url.pathname === '/api/plans') return json(res, 200, await planner.plansFor(owner))
        if (req.method === 'GET' && url.pathname === '/api/plan') return json(res, 200, await planner.plan(owner, planId))
        if (req.method === 'GET' && url.pathname === '/api/heap') return json(res, 200, { ...(await planner.heap(owner, planId)), attribution: ATTRIBUTION })
        if (req.method === 'POST') {
          const b = (await readBody(req)) as Record<string, unknown>
          if (url.pathname === '/api/plan/grant-tx') return json(res, 200, await planner.grantTx(b))
          if (url.pathname === '/api/plan/register') return json(res, 200, await planner.registerPlan(b))
          if (url.pathname === '/api/plan/revoke-tx') return json(res, 200, await planner.revokeTx(b.owner, b.planId))
          if (url.pathname === '/api/plan/revoked') return json(res, 200, await planner.confirmRevoked(b.owner, b.planId))
          if (url.pathname === '/api/plan/run-now') {
            const key = `${String(b.owner)}:${String(b.planId ?? '')}`
            const now = Date.now()
            if (now - (lastRun.get(key) ?? 0) < 10_000) return json(res, 429, { error: 'one run every 10 seconds per wallet' })
            lastRun.set(key, now)
            const r = await planner.runNow(b.owner, b.planId)
            return json(res, 200, r)
          }
        }
        return json(res, 404, { error: 'not found' })
      }
      if (req.method === 'GET' && url.pathname === '/api/history') return json(res, 200, { decisions: histRows(store, url.searchParams.get('owner') ?? undefined, url.searchParams.get('plan')), attribution: ATTRIBUTION })
      if (req.method === 'GET' && url.pathname === '/api/calls') return json(res, 200, { calls: store.calls() })
      return json(res, 404, { error: 'not found' })
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message })
      return json(res, 400, { error: e instanceof SyntaxError ? 'bad json' : 'bad request' })
    }
  })
}

/** History for a wallet; with ?plan=<id> only that plan's decisions. */
function histRows(store: Store, owner: string | undefined, plan: string | null) {
  const rows = store.decisions(plan ? 200 : 50, owner) as Array<{ plan_id: number | null }>
  return plan ? rows.filter((r) => String(r.plan_id) === plan).slice(0, 50) : rows
}
