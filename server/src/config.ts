// All configuration comes from the environment. COINGECKO_API_KEY lives only here, never in the app.
export type CgPlan = 'demo' | 'pro'

export interface Config {
  port: number
  dbPath: string
  cgPlan: CgPlan
  cgApiKey: string | undefined
  cgKeyless: boolean
  /** hard per-week cap in USDC enforced in code; mainnet is 5, the app UI may allow up to 25 on devnet */
  maxWeeklyUsdc: number
  /** a quote older than this is stale (brief: >10 min => SKIP "no fresh price") */
  maxPriceAgeMs: number
  /** SKR is refused when the weekly amount moves the pool by more than this (percent) */
  maxImpactPct: number
  network: 'devnet' | 'mainnet'
  /** plan period in seconds: a week on mainnet always; devnet may shorten it (ACERVUS_PERIOD_S) so a live plan shows many runs. The program floor is 1 s. */
  periodS: number
  /** mainnet RPC used only to look for a Seeker Genesis Token (the token lives on mainnet) */
  sgtRpcUrl: string
  /** domain the wallet signs in to (Sign In With Solana) */
  authDomain: string
  /** HMAC key for session tokens (optional; random per process when unset) */
  sessionSecret: string | undefined
  /** RPC for the faucet's chain calls (devnet only) */
  rpcUrl: string
  /** 'acervus test dollar' (tUSD) mint on devnet; public address, safe in env */
  tusdMint: string | undefined
  /** JSON array of 64 secret-key bytes: the tUSD mint authority. Lives in server/.env only, never logged. */
  faucetKeypair: string | undefined
  /** delegatee that pulls the weekly amount; falls back to FAUCET_KEYPAIR on devnet. .env only. */
  executorKeypair: string | undefined
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const plan = (env.COINGECKO_PLAN ?? 'demo').toLowerCase()
  if (plan !== 'demo' && plan !== 'pro') throw new Error(`COINGECKO_PLAN must be demo or pro, got ${plan}`)
  const network = (env.ACERVUS_NETWORK ?? 'devnet').toLowerCase()
  return {
    port: Number(env.PORT ?? 3046),
    dbPath: env.ACERVUS_DB ?? 'acervus.db',
    cgPlan: plan,
    cgApiKey: env.COINGECKO_API_KEY || undefined,
    cgKeyless: env.COINGECKO_KEYLESS === '1',
    maxWeeklyUsdc: network === 'mainnet' ? 5 : 25,
    maxPriceAgeMs: 10 * 60_000,
    maxImpactPct: 1,
    network: network === 'mainnet' ? 'mainnet' : 'devnet',
    periodS: network === 'mainnet' ? 604_800 : periodOf(env.ACERVUS_PERIOD_S),
    sgtRpcUrl: env.SGT_RPC_URL ?? 'https://api.mainnet-beta.solana.com',
    authDomain: env.ACERVUS_AUTH_DOMAIN || 'acervus.ochinimus.app',
    sessionSecret: env.SESSION_SECRET || undefined,
    rpcUrl: env.SOLANA_RPC_URL ?? (network === 'mainnet' ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com'),
    tusdMint: env.TUSD_MINT || undefined,
    faucetKeypair: env.FAUCET_KEYPAIR || undefined,
    executorKeypair: env.EXECUTOR_KEYPAIR || undefined,
  }
}

function periodOf(raw: string | undefined): number {
  if (!raw) return 604_800
  const n = Number(raw)
  // 300 s floor of ours: the program allows 1 s, but its period resets lazily on each pull, so a period this short proves no cap
  if (!Number.isInteger(n) || n < 300 || n > 604_800) throw new Error('ACERVUS_PERIOD_S must be a whole number from 300 to 604800')
  return n
}
