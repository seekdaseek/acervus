// "Get test funds" for the devnet judge path. Judges must not need real money, and the Circle devnet USDC
// faucet is rate-limited, so on devnet the app uses its own token: "acervus test dollar" (tUSD, 6 decimals).
// The server keypair is the mint authority. It is read from server/.env only and never logged or returned.
// Mainnet never has a faucet: it uses real USDC with a 5 USDC/week cap in code (config.ts).
import { createHash } from 'node:crypto'
import {
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  isAddress,
  type Address,
  type KeyPairSigner,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getMintToCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token'
import type { Config } from './config.js'
import type { Store } from './db.js'
import { signAndSend, type Rpc } from './chain/tx.js'

export const TUSD = { name: 'acervus test dollar', symbol: 'tUSD', decimals: 6, label: 'devnet test token' } as const
export const GRANT_TUSD = 25n * 10n ** 6n // 25 tUSD
export const GRANT_LAMPORTS = 20_000_000n // 0.02 devnet SOL
export const WALLET_COOLDOWN_MS = 24 * 3600_000
export const IP_WINDOW_MS = 24 * 3600_000
export const IP_MAX_CLAIMS = 5

/** What the faucet needs from the chain: one transaction that mints tUSD and sends devnet SOL. */
export interface FaucetChain {
  fund(owner: string): Promise<string> // returns the transaction signature
}

export type ClaimResult =
  | { ok: true; signature: string; tusd: number; sol: number; label: typeof TUSD.label; token: typeof TUSD.symbol }
  | { ok: false; code: 'bad_wallet' | 'wallet_cooldown' | 'ip_limit' | 'send_failed' | 'disabled'; retryAfterS?: number; error: string }

export class Faucet {
  constructor(
    private store: Store,
    private chain: FaucetChain | null,
    private now: () => number = Date.now,
  ) {}

  async claim(wallet: unknown, ip: string): Promise<ClaimResult> {
    if (!this.chain) return { ok: false, code: 'disabled', error: 'faucet is off (devnet only, needs TUSD_MINT and FAUCET_KEYPAIR)' }
    if (typeof wallet !== 'string' || !isAddress(wallet)) return { ok: false, code: 'bad_wallet', error: 'wallet must be a Solana address' }
    const t = this.now()
    const last = this.store.lastClaimTs(wallet)
    if (last !== null && t - last < WALLET_COOLDOWN_MS) {
      return { ok: false, code: 'wallet_cooldown', retryAfterS: Math.ceil((WALLET_COOLDOWN_MS - (t - last)) / 1000), error: 'this wallet already got test funds in the last 24 h' }
    }
    const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 16)
    if (this.store.ipClaimsSince(ipHash, t - IP_WINDOW_MS) >= IP_MAX_CLAIMS) {
      return { ok: false, code: 'ip_limit', retryAfterS: IP_WINDOW_MS / 1000, error: 'too many test-fund claims from this network, try later' }
    }
    // Record first so two parallel requests cannot both pass the cooldown; undo if the send fails.
    const id = this.store.addClaim(t, wallet, ipHash)
    try {
      const signature = await this.chain.fund(wallet)
      this.store.setClaimSignature(id, signature)
      return { ok: true, signature, tusd: Number(GRANT_TUSD) / 10 ** TUSD.decimals, sol: Number(GRANT_LAMPORTS) / 1e9, label: TUSD.label, token: TUSD.symbol }
    } catch {
      this.store.deleteClaim(id)
      return { ok: false, code: 'send_failed', error: 'could not send test funds, try again' }
    }
  }
}

/** Real chain: one transaction, fee payer = mint authority = the faucet keypair. */
export class DevnetFaucetChain implements FaucetChain {
  constructor(private rpc: Rpc, private authority: KeyPairSigner, private mint: Address) {}
  async fund(owner: string): Promise<string> {
    const ownerAddr = owner as Address
    const [ata] = await findAssociatedTokenPda({ mint: this.mint, owner: ownerAddr, tokenProgram: TOKEN_PROGRAM_ADDRESS })
    const landed = await signAndSend(this.rpc, this.authority, [
      await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: this.authority, mint: this.mint, owner: ownerAddr }),
      getMintToCheckedInstruction({ mint: this.mint, token: ata, mintAuthority: this.authority, amount: GRANT_TUSD, decimals: TUSD.decimals }),
      getTransferSolInstruction({ source: this.authority, destination: ownerAddr, amount: GRANT_LAMPORTS }),
    ])
    if (landed.err) throw new Error('faucet tx failed')
    return landed.signature
  }
}

/** Builds the faucet from config; null chain (disabled) on mainnet or when the env is not filled in. */
export async function buildFaucet(cfg: Config, store: Store): Promise<Faucet> {
  if (cfg.network !== 'devnet' || !cfg.tusdMint || !cfg.faucetKeypair || !isAddress(cfg.tusdMint)) return new Faucet(store, null)
  const bytes = Uint8Array.from(JSON.parse(cfg.faucetKeypair) as number[])
  const authority = await createKeyPairSignerFromBytes(bytes)
  return new Faucet(store, new DevnetFaucetChain(createSolanaRpc(cfg.rpcUrl), authority, cfg.tusdMint as Address))
}
