/**
 * The mainnet buy leg. One atomic transaction, signed by the executor only:
 *   pull USDC from the user's account into the executor's USDC account (the program's weekly cap applies),
 *   swap that exact USDC through Jupiter, output straight into the USER's own wSOL account.
 * The executor's USDC account is empty before and after; if any step fails nothing moves.
 *
 * Jupiter's answer is data, not trust: the quote must match what we asked for, only known programs may appear in the
 * instructions, and the transaction is simulated first. The simulation must show the user's wSOL account gaining at least
 * the quote's minimum and the executor's USDC account back where it started, or the buy is refused.
 */
import {
  AccountRole,
  appendTransactionMessageInstructions,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  partiallySignTransactionMessageWithSigners,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type TransactionSigner,
} from '@solana/kit'
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, TOKEN_PROGRAM_ADDRESS, getCreateAssociatedTokenIdempotentInstructionAsync } from '@solana-program/token'
import { computeBudgetInstructions, latestBlockhash, type Rpc, type SignedTx } from './tx.js'

export const MAINNET_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const WSOL = 'So11111111111111111111111111111111111111112'
export const JUPITER_V6 = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const SYSTEM = '11111111111111111111111111111111'
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111'
export const JUPITER_API = 'https://lite-api.jup.ag/swap/v1'
export const SLIPPAGE_BPS = 50
/** the swap transaction's own compute budget: pull (~15k) + route (Jupiter's usual 100-300k), priced like the pulls */
export const SWAP_BUDGET = { unitLimit: 450_000, microLamportsPerUnit: 50_000 }

export class SwapRefused extends Error {
  constructor(public code: 'swap_quote_failed' | 'swap_quote_mismatch' | 'swap_impact_too_high' | 'swap_price_off' | 'swap_unexpected_program' | 'swap_sim_failed' | 'swap_sim_mismatch', message: string) {
    super(message)
  }
}

export interface JupQuote {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  slippageBps: number
  swapMode?: string
  priceImpactPct: string
  [k: string]: unknown
}
interface JupIx { programId: string; accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>; data: string }
export interface JupSwapIxs {
  setupInstructions?: JupIx[]
  swapInstruction: JupIx
  cleanupInstruction?: JupIx | null
  otherInstructions?: JupIx[]
  addressLookupTableAddresses?: string[]
}
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

async function jup<T>(f: Fetch, url: string, init?: Parameters<Fetch>[1]): Promise<T> {
  let r
  try { r = await f(url, { ...init, signal: AbortSignal.timeout(10_000) }) } catch { throw new SwapRefused('swap_quote_failed', 'Jupiter did not answer') }
  if (!r.ok) throw new SwapRefused('swap_quote_failed', `Jupiter answered ${r.status}`)
  return (await r.json()) as T
}

/** Ask for exactly `amountBase` USDC -> `outMint`. The answer is checked in checkQuote. */
export async function getQuote(f: Fetch, outMint: string, amountBase: bigint, base = JUPITER_API): Promise<JupQuote> {
  const q = new URLSearchParams({ inputMint: MAINNET_USDC, outputMint: outMint, amount: amountBase.toString(), slippageBps: String(SLIPPAGE_BPS), swapMode: 'ExactIn', restrictIntermediateTokens: 'true' })
  return jup<JupQuote>(f, `${base}/quote?${q}`)
}

/**
 * The quote must be the swap we asked for, priced near CoinGecko's number, with a small impact.
 * `cgPriceUsd` is the price the decision was made on; the quote's implied price may differ by at most `maxDeviationPct`.
 */
export function checkQuote(q: JupQuote, p: { outMint: string; outDecimals: number; amountBase: bigint; cgPriceUsd: number; maxImpactPct: number; maxDeviationPct: number }): { outBase: bigint; minOutBase: bigint; impliedPriceUsd: number } {
  const bad = (code: SwapRefused['code'], m: string) => { throw new SwapRefused(code, m) }
  if (q.inputMint !== MAINNET_USDC || q.outputMint !== p.outMint) bad('swap_quote_mismatch', 'the quote is for a different pair')
  if (q.swapMode !== undefined && q.swapMode !== 'ExactIn') bad('swap_quote_mismatch', 'the quote is not exact-in')
  if (q.inAmount !== p.amountBase.toString()) bad('swap_quote_mismatch', 'the quote is for a different amount')
  if (q.slippageBps !== SLIPPAGE_BPS) bad('swap_quote_mismatch', 'the quote has a different slippage')
  let out: bigint, min: bigint
  try { out = BigInt(q.outAmount); min = BigInt(q.otherAmountThreshold) } catch { return bad('swap_quote_mismatch', 'the quote has no amounts') }
  if (out <= 0n || min <= 0n || min > out) bad('swap_quote_mismatch', 'the quote amounts do not add up')
  const impact = Math.abs(Number(q.priceImpactPct) * 100)
  if (!Number.isFinite(impact) || impact > p.maxImpactPct) bad('swap_impact_too_high', `price impact ${impact.toFixed(3)}% is over ${p.maxImpactPct}%`)
  const implied = (Number(p.amountBase) / 1e6) / (Number(out) / 10 ** p.outDecimals)
  const dev = Math.abs(implied - p.cgPriceUsd) / p.cgPriceUsd * 100
  if (!Number.isFinite(dev) || dev > p.maxDeviationPct) bad('swap_price_off', `the route's price $${implied.toFixed(2)} is ${dev.toFixed(2)}% from CoinGecko's $${p.cgPriceUsd.toFixed(2)}`)
  return { outBase: out, minOutBase: min, impliedPriceUsd: implied }
}

const ALLOWED = new Set([JUPITER_V6, TOKEN_PROGRAM_ADDRESS as string, ASSOCIATED_TOKEN_PROGRAM_ADDRESS as string, SYSTEM, COMPUTE_BUDGET])

/** Only Jupiter and the plain token/system programs may appear; anything else in the answer is refused. */
export function toInstructions(s: JupSwapIxs): Instruction[] {
  const all = [...(s.setupInstructions ?? []), s.swapInstruction, ...(s.cleanupInstruction ? [s.cleanupInstruction] : []), ...(s.otherInstructions ?? [])]
  return all.map((i) => {
    if (!ALLOWED.has(i.programId)) throw new SwapRefused('swap_unexpected_program', `Jupiter's instructions use ${i.programId}, which is not on the list`)
    return {
      programAddress: i.programId as Address,
      accounts: i.accounts.map((a) => ({ address: a.pubkey as Address, role: a.isSigner ? (a.isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER) : a.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY })),
      data: Uint8Array.from(Buffer.from(i.data, 'base64')),
    }
  })
}

export async function getSwapInstructions(f: Fetch, quote: JupQuote, executor: string, destinationTokenAccount: string, base = JUPITER_API): Promise<JupSwapIxs> {
  const body = JSON.stringify({ quoteResponse: quote, userPublicKey: executor, destinationTokenAccount, wrapAndUnwrapSol: false, dynamicComputeUnitLimit: false })
  const s = await jup<JupSwapIxs & { error?: string }>(f, `${base}/swap-instructions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
  if (!s || !s.swapInstruction) throw new SwapRefused('swap_quote_failed', 'Jupiter returned no swap instruction')
  return s
}

/** token account amount (u64 at byte 64) from a base64 account, or 0 when the account does not exist */
export function tokenAmountOf(b64: string | undefined | null): bigint {
  if (!b64) return 0n
  const b = Buffer.from(b64, 'base64')
  return b.length >= 72 ? b.readBigUInt64LE(64) : 0n
}

export interface BuiltSwap {
  signed: SignedTx
  userOutAta: string
  executorUsdcAta: string
  outBase: bigint
  minOutBase: bigint
  impliedPriceUsd: number
  /** simulation: what the user's wSOL account gains, and the executor's USDC account's change */
  simulated: { userGain: bigint; executorUsdcDelta: bigint; unitsConsumed: bigint | null; logs: string[] }
}

/**
 * Build, simulate and sign the pull+swap transaction. `pullIx` is built by the caller (it is the program's instruction).
 * `payer` is the executor: it signs, pays the fee and rent, and is the Jupiter user. `ownerOfOut` is the user's wallet.
 */
export async function buildSwapBuy(deps: {
  rpc: Rpc
  fetch: Fetch
  payer: TransactionSigner
  owner: string
  outMint: string
  outDecimals: number
  amountBase: bigint
  cgPriceUsd: number
  maxImpactPct: number
  maxDeviationPct?: number
  /** receives the executor's USDC ATA address and returns the program's pull instruction into it */
  pullInto: ((executorUsdcAta: Address) => Promise<Instruction>) | null
  /** what the executor's USDC account must change by in the simulation: 0 with the pull in front (it ends where it began) */
  expectExecutorDelta?: bigint
  jupiterBase?: string
  /** simulation only: leave the payer's signature empty (it is a public account we hold no key for) */
  unsigned?: boolean
  findAta: (owner: Address, mint: Address) => Promise<Address>
}): Promise<BuiltSwap> {
  const payer = deps.payer.address
  const execUsdc = await deps.findAta(payer, MAINNET_USDC as Address)
  const userOut = await deps.findAta(deps.owner as Address, deps.outMint as Address)
  const quote = await getQuote(deps.fetch, deps.outMint, deps.amountBase, deps.jupiterBase)
  const q = checkQuote(quote, { outMint: deps.outMint, outDecimals: deps.outDecimals, amountBase: deps.amountBase, cgPriceUsd: deps.cgPriceUsd, maxImpactPct: deps.maxImpactPct, maxDeviationPct: deps.maxDeviationPct ?? 1.5 })
  const swapIxs = await getSwapInstructions(deps.fetch, quote, payer, userOut, deps.jupiterBase)
  const jupIxs = toInstructions(swapIxs)
  const ixs: Instruction[] = [
    ...computeBudgetInstructions(SWAP_BUDGET),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: deps.payer, mint: MAINNET_USDC as Address, owner: payer }),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: deps.payer, mint: deps.outMint as Address, owner: deps.owner as Address }),
    ...(deps.pullInto ? [await deps.pullInto(execUsdc)] : []),
    ...jupIxs,
  ]
  const alts = swapIxs.addressLookupTableAddresses ?? []
  const lookup = alts.length ? await fetchAddressesForLookupTables(alts as Address[], deps.rpc) : {}
  const bh = await latestBlockhash(deps.rpc)
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: bh.blockhash as never, lastValidBlockHeight: bh.lastValidBlockHeight }, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
    (m) => (alts.length ? compressTransactionMessageUsingAddressLookupTables(m, lookup) : m),
  )
  const tx = deps.unsigned ? await partiallySignTransactionMessageWithSigners(msg) : await signTransactionMessageWithSigners(msg)
  const wire = getBase64EncodedWireTransaction(tx)
  const sim = await simulateSwap(deps.rpc, wire, [userOut, execUsdc])
  if (sim.err) throw new SwapRefused('swap_sim_failed', `the swap did not simulate: ${sim.err}`)
  const userGain = sim.after[0]! - sim.before[0]!
  const execDelta = sim.after[1]! - sim.before[1]!
  if (userGain < q.minOutBase) throw new SwapRefused('swap_sim_mismatch', `simulation: the user's account gains ${userGain}, the quote's minimum is ${q.minOutBase}`)
  const want = deps.expectExecutorDelta ?? 0n
  if (execDelta !== want) throw new SwapRefused('swap_sim_mismatch', `simulation: the executor's USDC account changes by ${execDelta}, expected ${want}`)
  return {
    signed: { signature: deps.unsigned ? '' : getSignatureFromTransaction(tx as never), wire, lastValidBlockHeight: bh.lastValidBlockHeight },
    userOutAta: userOut, executorUsdcAta: execUsdc, outBase: q.outBase, minOutBase: q.minOutBase, impliedPriceUsd: q.impliedPriceUsd,
    simulated: { userGain, executorUsdcDelta: execDelta, unitsConsumed: sim.units, logs: sim.logs },
  }
}

/** Simulate wire bytes and read two token accounts before (from the chain) and after (from the simulation). */
export async function simulateSwap(rpc: Rpc, wire: string, accounts: [string, string]) {
  const before = await rpc.getMultipleAccounts(accounts as unknown as Address[], { encoding: 'base64' }).send()
  const { value } = await rpc
    .simulateTransaction(wire as never, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: accounts as unknown as Address[] } })
    .send()
  const amt = (a: { data: readonly [string, string] | string } | null | undefined) => (a ? tokenAmountOf(Array.isArray(a.data) ? (a.data as readonly string[])[0] : (a.data as string)) : 0n)
  return {
    err: value.err ? JSON.stringify(value.err, (_k, v: unknown) => (typeof v === 'bigint' ? Number(v) : v)) : null,
    before: before.value.map((a) => amt(a as never)) as bigint[],
    after: (value.accounts ?? []).map((a) => amt(a as never)) as bigint[],
    units: value.unitsConsumed ?? null,
    logs: (value.logs ?? []) as string[],
  }
}
