// Test helpers: a throwaway ed25519 wallet and the Sign In With Solana round trip over HTTP. Not used by the server.
import { generateKeyPairSync, sign } from 'node:crypto'
import { getAddressDecoder } from '@solana/kit'

export interface TestWallet { address: string; sign(message: string): string }
export function newWallet(): TestWallet {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  return { address: getAddressDecoder().decode(raw), sign: (m) => sign(null, Buffer.from(m, 'utf8'), privateKey).toString('base64') }
}
export async function signIn(base: string, w: TestWallet): Promise<string> {
  const n = (await (await fetch(`${base}/api/auth/nonce`, { method: 'POST', body: JSON.stringify({ owner: w.address }) })).json()) as { nonce: string; message: string }
  const v = await fetch(`${base}/api/auth/verify`, { method: 'POST', body: JSON.stringify({ owner: w.address, nonce: n.nonce, signature: w.sign(n.message) }) })
  if (!v.ok) throw new Error(`sign-in failed ${v.status}`)
  return ((await v.json()) as { token: string }).token
}
