// Minimal JSON API on node:http. The app only ever talks to this; the CoinGecko key never leaves the server.
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { isAddress } from '@solana/kit'
import { ATTRIBUTION, CoingeckoClient, TOKENS, type TokenSymbol } from './coingecko.js'
import type { Config } from './config.js'
import type { Store } from './db.js'
import { evaluate } from './evaluate.js'
import { TUSD, type Faucet } from './faucet.js'
import { HttpError, type Planner } from './planner.js'
import { Auth } from './auth.js'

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
const PAGE = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · acervus</title><style>body{font:16px/1.55 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#14171c;background:#fff}@media(prefers-color-scheme:dark){body{color:#f3f4f6;background:#0b0d10}a{color:#e0a33a}}h1{font-size:1.6rem}h2{font-size:1.1rem;margin-top:1.6rem}</style></head><body><h1>${title}</h1>${body}<p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p></body></html>`
const PRIVACY = PAGE('Privacy', `<p><em>Applies to the acervus app (app.ochinimus.acervus) and the server at acervus.ochinimus.app.</em></p>
<h2>What the app sends</h2><p>Your wallet address (public) and the plan you choose (token, amount per period, number of periods, price ceiling). The server uses them to read your plan and run it.</p>
<h2>What the server keeps</h2><p>Your wallet address, your plan, and each decision it makes for you (time, price, buy or skip, the reason, the transaction signature). It keeps no name, no email, no phone number, and no advertising or analytics identifiers. The app has no analytics.</p>
<h2>Who can read your plan</h2><p>Anyone who knows your wallet address can read your plan, your history and your heap from the server. That is by design: it is the same information that is public on the Solana chain for your wallet. Only your wallet can change anything (grant, run now, revoke), and each of those needs your signed sign-in.</p>
<h2>What we never have</h2><p>Your private keys. Signing happens in your wallet (Seed Vault on a Seeker). The server can only pull what your signed allowance permits, and you can revoke it from the app at any time.</p>
<h2>Prices</h2><p>Prices come from CoinGecko through our server. The app holds no API key. Data provided by CoinGecko.</p>
<h2>Notifications</h2><p>Notifications are created on your device. No push service is used.</p>
<h2>Network providers</h2><p>Requests pass through Cloudflare, which may log your IP address as part of normal operation. We do not use it to identify you.</p>
<h2>Deleting your data</h2><p>Revoke the plan in the app to end the permission on chain. Plan and decision records are kept on the server while the service runs; ask to have your wallet's records deleted at the contact below.</p><h2>Contact</h2><p>ochinimus&#64;gmail&#46;com</p>`)
const TERMS = PAGE('Terms', `<p><em>acervus is a hackathon build. Read this before you use it.</em></p>
<h2>What it is</h2><p>A tool that, after you approve a capped allowance in your wallet, buys a token for you only when the CoinGecko price is under the ceiling you set, and otherwise skips and says why.</p>
<h2>Test network</h2><p>The current build runs on Solana devnet with a test token. No real money is used, nothing is swapped, and the "stacked" figure is what each test buy would have bought. Mainnet buys are written and the swap leg has been simulated only; it has not run with real funds.</p>
<h2>No advice</h2><p>acervus is not investment advice. A price ceiling does not make a purchase profitable; a past backtest does not predict the future.</p>
<h2>Your funds, your limits</h2><p>The allowance you sign is capped at the plan total and expires on the plan's end date. You can revoke it at any time in the app. You are responsible for the plan you approve.</p>
<h2>No warranty</h2><p>The service is provided as is, may be down, may be wrong when its data source is, and may be changed or stopped. To the extent the law allows, we are not liable for losses from using it.</p><h2>Contact</h2><p>ochinimus&#64;gmail&#46;com</p>`)
const isToken = (t: unknown): t is TokenSymbol => typeof t === 'string' && Object.hasOwn(TOKENS, t)

export function createApp(cfg: Config, cg: CoingeckoClient, store: Store, faucet?: Faucet, planner?: Planner | null): Server {
  const lastRun = new Map<string, number>()
  // one line per auth event: time, route, wallet prefix, result. Never the token or the signature.
  const authLog = (route: string, owner: unknown, result: string): void => {
    const w = typeof owner === 'string' ? owner.slice(0, 6) : '-'
    console.log(`auth ${new Date().toISOString()} ${route} wallet=${w}.. ${result}`)
  }
  const auth = new Auth({ domain: cfg.authDomain, chain: cfg.network, secret: cfg.sessionSecret })
  const chartCache = new Map<string, { at: number; body: unknown }>()
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x')
      if (req.method === 'GET' && (url.pathname === '/privacy' || url.pathname === '/terms')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' })
        return void res.end(url.pathname === '/privacy' ? PRIVACY : TERMS)
      }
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
      if (req.method === 'GET' && url.pathname === '/api/chart') {
        // 30 days of CoinGecko prices for the Heap chart, thinned to about 120 points; cached 10 minutes so the app cannot drain the CoinGecko budget
        const token = url.searchParams.get('token') ?? 'SOL'
        if (!isToken(token)) return json(res, 400, { error: 'token must be SOL or SKR' })
        const t = TOKENS[token]
        const hit = chartCache.get(token)
        if (hit && Date.now() - hit.at < 600_000) return json(res, 200, hit.body)
        try {
          // SOL: market_chart; SKR: the deepest SKR pool's hourly onchain OHLCV
          const s = t.cgId ? await cg.chartSeries(t.cgId, 30) : await cg.poolSeries((await cg.topPool(t.mint)).address)
          const step = Math.max(1, Math.floor(s.length / 120))
          const prices = s.filter((_, i) => i % step === 0 || i === s.length - 1).map((p) => [p.tsMs, Number(p.priceUsd.toPrecision(6))])
          const body = { token, days: 30, prices, attribution: ATTRIBUTION }
          chartCache.set(token, { at: Date.now(), body })
          return json(res, 200, body)
        } catch {
          if (hit) return json(res, 200, hit.body)
          return json(res, 502, { error: 'no chart data right now', attribution: ATTRIBUTION })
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
      if (req.method === 'POST' && url.pathname === '/api/auth/nonce') {
        const b = (await readBody(req)) as { owner?: unknown }
        return json(res, 200, auth.issueNonce(b.owner))
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/verify') {
        const b = (await readBody(req)) as { owner?: unknown; nonce?: unknown; signature?: unknown }
        try {
          const v = auth.verifySignature(b.owner, b.nonce, b.signature)
          authLog(url.pathname, b.owner, 'sign-in verified')
          return json(res, 200, v)
        } catch (e) {
          authLog(url.pathname, b.owner, `sign-in refused ${e instanceof HttpError ? e.status : 500}`)
          throw e
        }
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
          // every state-changing call must come from the wallet it names: a token for wallet A is refused for wallet B
          try {
            auth.require(req.headers.authorization, b.owner)
            authLog(url.pathname, b.owner, 'token ok')
          } catch (e) {
            authLog(url.pathname, b.owner, `refused ${e instanceof HttpError ? e.status : 500}`)
            throw e
          }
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
      if (req.method === 'GET' && url.pathname === '/api/history') {
        const owner = url.searchParams.get('owner')
        if (!owner || !isAddress(owner)) return json(res, 400, { error: 'owner (a Solana address) is required' })
        return json(res, 200, { decisions: histRows(store, owner, url.searchParams.get('plan')), attribution: ATTRIBUTION })
      }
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
