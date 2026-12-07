import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Auth, NONCE_TTL_S } from './auth.js'
import { newWallet } from './auth-testkit.js'

const mk = (t: { v: number }, ttl = 3600) => new Auth({ domain: 'acervus.ochinimus.app', chain: 'devnet', secret: 's3cret', sessionTtlS: ttl, now: () => t.v })

test('Auth: a nonce expires, a token expires, a token from another secret is refused', () => {
  const t = { v: 1_000_000 }; const a = mk(t, 60); const w = newWallet()
  const n = a.issueNonce(w.address)
  t.v += NONCE_TTL_S * 1000 + 1
  assert.throws(() => a.verifySignature(w.address, n.nonce, w.sign(n.message)), /expired/)
  const n2 = a.issueNonce(w.address); const { token } = a.verifySignature(w.address, n2.nonce, w.sign(n2.message))
  assert.equal(a.require(`Bearer ${token}`, w.address), w.address)
  assert.throws(() => new Auth({ domain: 'x', chain: 'devnet', secret: 'other', now: () => t.v }).ownerOf(`Bearer ${token}`), /sign in/)
  t.v += 61_000
  assert.throws(() => a.ownerOf(`Bearer ${token}`), /expired/)
})

test('Auth: the signed text names the domain, the wallet, the chain and a nonce', () => {
  const t = { v: 1_000_000 }; const w = newWallet(); const m = mk(t).issueNonce(w.address).message
  for (const part of ['acervus.ochinimus.app wants you to sign in', w.address, 'Chain ID: devnet', 'Nonce: ', 'Expiration Time: ']) assert.ok(m.includes(part), part)
})
