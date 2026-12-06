import { createApp } from './app.js'
import { CoingeckoClient } from './coingecko.js'
import { loadConfig } from './config.js'
import { Store } from './db.js'

const cfg = loadConfig()
const store = new Store(cfg.dbPath)
const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, log: store })
createApp(cfg, cg, store).listen(cfg.port, '127.0.0.1', () => console.log(`acervus server on 127.0.0.1:${cfg.port} plan=${cfg.cgPlan} key=${cfg.cgApiKey ? 'set' : 'MISSING'}`))
