import { createApp } from './app.js'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Store } from './db.js'
import { buildFaucet } from './faucet.js'
import { buildPlanner } from './planner.js'
import { createSolanaRpc } from '@solana/kit'
import { makeSgtCheck } from './sgt.js'

const cfg = loadConfig()
const store = new Store(cfg.dbPath)
const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, keyless: cfg.cgKeyless, log: store })
const faucet = await buildFaucet(cfg, store)
const planner = await buildPlanner(cfg, cg, store, createSolanaRpc(cfg.rpcUrl), cfg.network === 'devnet' ? (cfg.tusdMint ?? null) : 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', makeSgtCheck(cfg.sgtRpcUrl))
createApp(cfg, cg, store, faucet, planner).listen(cfg.port, '127.0.0.1', () => console.log(`acervus server on 127.0.0.1:${cfg.port} plan=${cfg.cgPlan} key=${cfg.cgApiKey ? 'set' : 'MISSING'} network=${cfg.network}`))

if (planner) {
  // scheduler: a plan runs once its period is up (planner.runDue is idempotent)
  const tick = () => planner.runDue().then((r) => r.length && console.log('runDue', JSON.stringify(r))).catch((e) => console.error('runDue failed', e instanceof Error ? e.message : e))
  // check every 10 minutes when the period is short, hourly for a week; runDue only runs a plan that is actually due
  setInterval(tick, cfg.periodS < 86_400 ? 600_000 : 3_600_000).unref()
}
