// Simulates the mainnet swap leg on CURRENT mainnet state. Never sends anything and holds no key: the "owner" is a public
// account that already holds USDC, signatures are not verified. Output is what docs/mainnet-swap-simulation.md records.
//   node dist/tools/simulate-swap.js <public-usdc-holder> [usdc-amount=5]
import { address, createNoopSigner, createSolanaRpc } from '@solana/kit'
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { CoingeckoClient, TOKENS } from '../coingecko.js'
import { buildSwapBuy, WSOL, type Fetch } from '../chain/swap.js'
import { loadConfig } from '../config.js'

const [owner, amt = '5'] = process.argv.slice(2)
if (!owner) throw new Error('usage: simulate-swap <public USDC-holding wallet> [usdc]')
const rpc = createSolanaRpc(process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com')
const cfg = loadConfig({ ...process.env, COINGECKO_KEYLESS: process.env.COINGECKO_API_KEY ? '' : '1' })
const cg = new CoingeckoClient({ plan: cfg.cgPlan, apiKey: cfg.cgApiKey, keyless: cfg.cgKeyless, log: { record() {} } })
const spot = await cg.spot(TOKENS.SOL.cgId)
const amountBase = BigInt(Math.round(Number(amt) * 1e6))
const findAta = async (o: string, m: string) => (await findAssociatedTokenPda({ owner: address(o), mint: address(m), tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]
const b = await buildSwapBuy({
  rpc, fetch: fetch as unknown as Fetch, payer: createNoopSigner(address(owner)), owner, outMint: WSOL, outDecimals: 9, amountBase,
  cgPriceUsd: spot.priceUsd, maxImpactPct: cfg.maxImpactPct, pullInto: null, unsigned: true, expectExecutorDelta: -amountBase, findAta,
})
console.log(JSON.stringify({
  simulatedOnMainnetState: true, sent: false, at: new Date().toISOString(), owner, usdcIn: amt, coingeckoSolUsd: spot.priceUsd,
  jupiterImpliedSolUsd: b.impliedPriceUsd, quotedOutLamports: b.outBase.toString(), minOutLamports: b.minOutBase.toString(),
  simulatedUserGainLamports: b.simulated.userGain.toString(), simulatedPayerUsdcDelta: b.simulated.executorUsdcDelta.toString(),
  unitsConsumed: String(b.simulated.unitsConsumed), wireBytes: Buffer.from(b.signed.wire, 'base64').length, logs: b.simulated.logs,
}, null, 2))
