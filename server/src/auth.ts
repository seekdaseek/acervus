// Sign In With Solana, the small version: the wallet signs one server-written message, the server checks the ed25519
// signature against the wallet's own public key and hands back a short-lived token bound to that wallet.
// Tokens are stateless (an HMAC over wallet + expiry), so a token for wallet A can never be used for wallet B.
import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto'
import { getAddressEncoder, isAddress, type Address } from '@solana/kit'
import { HttpError } from './planner.js'

const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')
export const NONCE_TTL_S = 300

export interface AuthOpts {
  domain: string
  chain: string
  /** HMAC key for session tokens; random per process when not given (a restart then asks the app to sign in again) */
  secret?: string
  sessionTtlS?: number
  now?: () => number
}

export class Auth {
  private nonces = new Map<string, { owner: string; message: string; exp: number }>()
  private secret: Buffer
  private ttl: number
  private now: () => number
  constructor(private o: AuthOpts) {
    this.secret = o.secret ? Buffer.from(o.secret) : randomBytes(32)
    this.ttl = o.sessionTtlS ?? 4 * 3600
    this.now = o.now ?? Date.now
  }

  /** The message the wallet signs. Plain text, readable in the wallet's own sheet. */
  issueNonce(ownerIn: unknown): { nonce: string; message: string; expiresAt: number } {
    if (typeof ownerIn !== 'string' || !isAddress(ownerIn)) throw new HttpError(400, 'owner must be a Solana address')
    const t = this.now()
    for (const [k, v] of this.nonces) if (v.exp < t) this.nonces.delete(k)
    if (this.nonces.size > 5000) throw new HttpError(429, 'too many sign-in requests, try again in a minute')
    const nonce = randomBytes(16).toString('hex')
    const exp = t + NONCE_TTL_S * 1000
    const message =
      `${this.o.domain} wants you to sign in with your Solana account:\n${ownerIn}\n\n` +
      `Sign in to acervus. This moves no funds and costs nothing.\n\n` +
      `URI: https://${this.o.domain}\nVersion: 1\nChain ID: ${this.o.chain}\nNonce: ${nonce}\n` +
      `Issued At: ${new Date(t).toISOString()}\nExpiration Time: ${new Date(exp).toISOString()}`
    this.nonces.set(nonce, { owner: ownerIn, message, exp })
    return { nonce, message, expiresAt: exp }
  }

  /** Check the signature over the message we issued for this wallet; the nonce works once. */
  verifySignature(ownerIn: unknown, nonce: unknown, signatureB64: unknown): { token: string; expiresAt: number } {
    if (typeof ownerIn !== 'string' || !isAddress(ownerIn)) throw new HttpError(400, 'owner must be a Solana address')
    if (typeof nonce !== 'string' || typeof signatureB64 !== 'string') throw new HttpError(400, 'nonce and signature required')
    const rec = this.nonces.get(nonce)
    this.nonces.delete(nonce) // single use, also when the signature is wrong
    if (!rec || rec.exp < this.now() || rec.owner !== ownerIn) throw new HttpError(401, 'sign-in expired, try again')
    const sig = Buffer.from(signatureB64, 'base64')
    if (sig.length !== 64) throw new HttpError(401, 'signature is not valid')
    const pub = Buffer.from(getAddressEncoder().encode(ownerIn as Address))
    let ok = false
    try { ok = verify(null, Buffer.from(rec.message, 'utf8'), createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, pub]), format: 'der', type: 'spki' }), sig) } catch { ok = false }
    if (!ok) throw new HttpError(401, 'signature is not valid')
    const expiresAt = this.now() + this.ttl * 1000
    return { token: this.mint(ownerIn, expiresAt), expiresAt }
  }

  private mac(payload: string) { return createHmac('sha256', this.secret).update(payload).digest('base64url') }
  private mint(owner: string, expMs: number) {
    const payload = Buffer.from(JSON.stringify({ o: owner, e: expMs })).toString('base64url')
    return `${payload}.${this.mac(payload)}`
  }

  /** The wallet a token belongs to, or a 401. */
  ownerOf(authHeader: string | undefined): string {
    const m = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(authHeader ?? '')
    if (!m || !m[1] || !m[2]) throw new HttpError(401, 'sign in with your wallet first')
    const want = Buffer.from(this.mac(m[1])); const got = Buffer.from(m[2])
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw new HttpError(401, 'sign in with your wallet first')
    let p: { o?: unknown; e?: unknown }
    try { p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')) as { o?: unknown; e?: unknown } } catch { throw new HttpError(401, 'sign in with your wallet first') }
    if (typeof p.o !== 'string' || typeof p.e !== 'number' || p.e < this.now()) throw new HttpError(401, 'your sign-in expired, sign in again')
    return p.o
  }

  /** The token must belong to `owner` (the wallet the request names). */
  require(authHeader: string | undefined, owner: unknown): string {
    const who = this.ownerOf(authHeader)
    if (typeof owner !== 'string' || owner !== who) throw new HttpError(403, 'this sign-in belongs to a different wallet')
    return who
  }
}
