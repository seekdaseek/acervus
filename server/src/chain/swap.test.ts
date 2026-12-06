import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSigner, address, type Address } from '@solana/kit'
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { buildSwapBuy, checkQuote, MAINNET_USDC, SwapRefused, tokenAmountOf, toInstructions, WSOL, type Fetch, type JupQuote } from './swap.js'

const AMT = 5_000_000n
const quote = (o: Partial<JupQuote> = {}): JupQuote => ({ inputMint: MAINNET_USDC, outputMint: WSOL, inAmount: '5000000', outAmount: '80000000', otherAmountThreshold: '79600000', slippageBps: 50, swapMode: 'ExactIn', priceImpactPct: '0.0001', ...o })
const ok = { outMint: WSOL, outDecimals: 9, amountBase: AMT, cgPriceUsd: 62.5, maxImpactPct: 1, maxDeviationPct: 1.5 }
const refused = (fn: () => unknown, code: string) => assert.throws(fn, (e) => e instanceof SwapRefused && e.code === code, code)

test('checkQuote accepts the quote we asked for and returns the implied price', () => {
  const r = checkQuote(quote(), ok)
  assert.equal(r.outBase, 80_000_000n); assert.equal(r.minOutBase, 79_600_000n); assert.equal(Math.round(r.impliedPriceUsd * 100) / 100, 62.5)
})

test('checkQuote refuses: wrong pair, amount, slippage, mode, nonsense amounts, big impact, price off CoinGecko', () => {
  refused(() => checkQuote(quote({ outputMint: 'So11111111111111111111111111111111111111113' }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ inputMint: WSOL }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ inAmount: '5000001' }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ slippageBps: 300 }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ swapMode: 'ExactOut' }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ outAmount: 'x' }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ otherAmountThreshold: '90000000' }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ outAmount: '0' }), ok), 'swap_quote_mismatch')
  refused(() => checkQuote(quote({ priceImpactPct: '0.02' }), ok), 'swap_impact_too_high') // 2%
  refused(() => checkQuote(quote({ priceImpactPct: 'NaN' }), ok), 'swap_impact_too_high')
  refused(() => checkQuote(quote({ outAmount: '70000000', otherAmountThreshold: '69650000' }), ok), 'swap_price_off') // 71.4 vs 62.5
})

test('toInstructions: only Jupiter, token, ATA, system and compute-budget programs pass; anything else is refused', () => {
  const ix = (programId: string) => ({ programId, accounts: [{ pubkey: WSOL, isSigner: false, isWritable: true }], data: 'AQ==' })
  const out = toInstructions({ setupInstructions: [ix('11111111111111111111111111111111')], swapInstruction: ix('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4') })
  assert.equal(out.length, 2)
  refused(() => toInstructions({ swapInstruction: ix('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'), cleanupInstruction: ix('Stake11111111111111111111111111111111111111') }), 'swap_unexpected_program')
  refused(() => toInstructions({ swapInstruction: ix('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'), otherInstructions: [ix(WSOL)] }), 'swap_unexpected_program')
})

test('tokenAmountOf reads the u64 at byte 64, 0 for a missing account', () => {
  const b = Buffer.alloc(165); b.writeBigUInt64LE(123456789n, 64)
  assert.equal(tokenAmountOf(b.toString('base64')), 123456789n); assert.equal(tokenAmountOf(null), 0n); assert.equal(tokenAmountOf(''), 0n)
})

// ---- buildSwapBuy with a fake RPC and a fake Jupiter ----
const acct = (n: bigint) => { const b = Buffer.alloc(165); b.writeBigUInt64LE(n, 64); return { data: [b.toString('base64'), 'base64'] as const } }
function fakeRpc(sim: { err?: unknown; user: bigint; exec: bigint }, before = { user: 0n, exec: 0n }) {
  const send = <T,>(v: T) => ({ send: async () => v })
  return {
    getLatestBlockhash: () => send({ value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 100n } }),
    getMultipleAccounts: () => send({ value: [acct(before.user), acct(before.exec)] }),
    simulateTransaction: () => send({ value: { err: sim.err ?? null, accounts: [acct(sim.user), acct(sim.exec)], unitsConsumed: 5n, logs: [] } }),
  } as never
}
const jupFetch = (q: JupQuote, swapProgram = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'): Fetch => async (url) => ({
  ok: true, status: 200,
  json: async () => (url.includes('/quote') ? q : { swapInstruction: { programId: swapProgram, accounts: [], data: 'AQ==' }, setupInstructions: [], addressLookupTableAddresses: [] }),
})
async function run(sim: Parameters<typeof fakeRpc>[0], f: Fetch = jupFetch(quote())) {
  const payer = await generateKeyPairSigner()
  const owner = (await generateKeyPairSigner()).address
  const findAta = async (o: Address, m: Address) => (await findAssociatedTokenPda({ owner: o, mint: m, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]
  return buildSwapBuy({ rpc: fakeRpc(sim), fetch: f, payer, owner, outMint: WSOL, outDecimals: 9, amountBase: AMT, cgPriceUsd: 62.5, maxImpactPct: 1, pullInto: null, expectExecutorDelta: 0n, findAta })
}

test('buildSwapBuy: a simulation that shows the promised output and an untouched executor account passes and is signed', async () => {
  const b = await run({ user: 80_000_000n, exec: 0n })
  assert.equal(b.simulated.userGain, 80_000_000n); assert.ok(b.signed.signature.length > 40)
})
test('buildSwapBuy refuses: simulation error, output below the quote minimum, executor USDC left changed', async () => {
  await assert.rejects(run({ err: { InstructionError: [4, { Custom: 400 }] }, user: 0n, exec: 0n }), (e) => e instanceof SwapRefused && e.code === 'swap_sim_failed' && /"Custom":400/.test(e.message))
  await assert.rejects(run({ user: 79_000_000n, exec: 0n }), (e) => e instanceof SwapRefused && e.code === 'swap_sim_mismatch')
  await assert.rejects(run({ user: 80_000_000n, exec: 1n }), (e) => e instanceof SwapRefused && e.code === 'swap_sim_mismatch')
})
test('buildSwapBuy refuses a Jupiter answer with an unexpected program, and an HTTP failure from Jupiter', async () => {
  await assert.rejects(run({ user: 80_000_000n, exec: 0n }, jupFetch(quote(), 'Stake11111111111111111111111111111111111111')), (e) => e instanceof SwapRefused && e.code === 'swap_unexpected_program')
  await assert.rejects(run({ user: 80_000_000n, exec: 0n }, async () => ({ ok: false, status: 503, json: async () => ({}) })), (e) => e instanceof SwapRefused && e.code === 'swap_quote_failed')
  await assert.rejects(run({ user: 80_000_000n, exec: 0n }, async () => { throw new Error('down') }), (e) => e instanceof SwapRefused && e.code === 'swap_quote_failed')
})
void address
