// One-time devnet setup for the test token. Run by hand; prints PUBLIC addresses only, never a secret.
//   node dist/tools/faucet-init.js keygen <path>       writes a new keypair JSON (mode 600), refuses to overwrite
//   node dist/tools/faucet-init.js create-mint         needs FAUCET_KEYPAIR + SOLANA_RPC_URL (devnet) in the env, and devnet SOL
import { existsSync, writeFileSync } from 'node:fs'
import { createKeyPairSignerFromBytes, createSolanaRpc, generateKeyPairSigner, getBase58Decoder } from '@solana/kit'
import { getCreateAccountInstruction } from '@solana-program/system'
import { getInitializeMint2Instruction, getMintSize, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { signAndSend } from '../chain/tx.js'
import { TUSD } from '../faucet.js'

const [cmd, arg] = process.argv.slice(2)
if (cmd === 'keygen') {
  if (!arg) throw new Error('usage: keygen <path>')
  if (existsSync(arg)) throw new Error(`${arg} exists, refusing to overwrite`)
  // extractable keypair so the 64 bytes can be written once to the file the user then copies into .env by hand
  const kp = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const secret = pkcs8.slice(-32)
  const bytes = new Uint8Array(64); bytes.set(secret, 0); bytes.set(pub, 32)
  writeFileSync(arg, JSON.stringify(Array.from(bytes)), { mode: 0o600 })
  console.log('wrote keypair to', arg, 'public address:', getBase58Decoder().decode(pub))
} else if (cmd === 'create-mint') {
  const url = process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'
  if (!url.includes('devnet') && !/^https?:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('create-mint only runs against devnet or a local validator')
  if (!process.env.FAUCET_KEYPAIR) throw new Error('FAUCET_KEYPAIR not set')
  const authority = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(process.env.FAUCET_KEYPAIR) as number[]))
  const rpc = createSolanaRpc(url)
  const mint = await generateKeyPairSigner()
  const space = BigInt(getMintSize())
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send()
  const landed = await signAndSend(rpc, authority, [
    getCreateAccountInstruction({ payer: authority, newAccount: mint, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
    getInitializeMint2Instruction({ mint: mint.address, decimals: TUSD.decimals, mintAuthority: authority.address }),
  ])
  if (landed.err) throw new Error(`create-mint failed: ${landed.err}`)
  console.log(`${TUSD.name} (${TUSD.symbol}) mint: ${mint.address}\nauthority (public): ${authority.address}\nsignature: ${landed.signature}\nset TUSD_MINT=${mint.address} in server/.env`)
} else {
  console.log('usage: keygen <path> | create-mint')
}
