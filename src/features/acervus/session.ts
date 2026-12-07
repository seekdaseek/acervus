// Sign In With Solana, once per session: the wallet signs a message the server wrote (domain, wallet, nonce, expiry),
// the server checks the signature and answers with a short-lived token for that wallet. Every call that changes
// anything (grant, register, run now, revoke) carries it. The token never leaves this app and is bound to one wallet.
import { getBase64Decoder } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { api, ApiError, kv } from './api'

type SignMessages = ReturnType<typeof useMobileWallet>['signMessages']
interface Session { owner: string; token: string; expiresAt: number }

const read = (): Session | null => {
  try { const s = JSON.parse(kv.getString('session') ?? 'null') as Session | null; return s && typeof s.token === 'string' ? s : null } catch { return null }
}
export const sessionFor = (owner: string): Session | null => {
  const s = read()
  return s && s.owner === owner && s.expiresAt - 60_000 > Date.now() ? s : null
}
export const clearSession = () => kv.remove('session')

let inflight: Promise<Session> | null = null

/** The wallet's signature from what MWA returns: the 64 bytes, or the message with the 64 signature bytes appended. */
export function signatureOf(signed: Uint8Array, message: Uint8Array): Uint8Array {
  if (signed.length === 64) return signed
  if (signed.length === message.length + 64) return signed.slice(message.length)
  throw new Error('The wallet returned a signature in a format acervus does not know.')
}

export async function ensureSession(owner: string, signMessages: SignMessages): Promise<Session> {
  const have = sessionFor(owner)
  if (have) return have
  if (inflight) return inflight
  inflight = (async () => {
    const n = await api<{ nonce: string; message: string }>('/api/auth/nonce', { method: 'POST', body: { owner } })
    const bytes = new TextEncoder().encode(n.message)
    const signed = await signMessages(bytes)
    if (!signed) throw new Error('The wallet did not sign the sign-in message.')
    const signature = getBase64Decoder().decode(signatureOf(signed as Uint8Array, bytes))
    const v = await api<{ token: string; expiresAt: number }>('/api/auth/verify', { method: 'POST', body: { owner, nonce: n.nonce, signature } })
    const s = { owner, token: v.token, expiresAt: v.expiresAt }
    kv.set('session', JSON.stringify(s))
    return s
  })().finally(() => { inflight = null })
  return inflight
}

/** POST to a route that needs the wallet's sign-in; signs in first if there is no live session, and once more if the server says it expired. */
export async function authedPost<T>(owner: string, signMessages: SignMessages, path: string, body: Record<string, unknown>): Promise<T> {
  const go = async () => {
    const s = await ensureSession(owner, signMessages)
    return api<T>(path, { method: 'POST', body: { ...body, owner }, token: s.token })
  }
  try { return await go() } catch (e) {
    if (e instanceof ApiError && e.status === 401) { clearSession(); return go() }
    throw e
  }
}
