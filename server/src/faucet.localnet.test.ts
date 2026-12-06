// Real-chain proof of the faucet on a local validator (skipped without LOCALNET_RPC, like the other localnet tests).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSigner } from '@solana/kit'
import { getCreateAccountInstruction } from '@solana-program/system'
import { findAssociatedTokenPda, getInitializeMint2Instruction, getMintSize, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { signAndSend } from './chain/tx.js'
import { funded, requireLocal, skipLocalnet, tokenBalance } from './chain/test/localnet.js'
import { DevnetFaucetChain, Faucet, GRANT_LAMPORTS, GRANT_TUSD, TUSD } from './faucet.js'
import { Store } from './db.js'

test('faucet mints 25 tUSD (6 dec) and sends 0.02 SOL to a fresh wallet in one tx', { skip: skipLocalnet }, async () => {
  const rpc = requireLocal()
  const authority = await funded(rpc, 5)
  const mint = await generateKeyPairSigner()
  const space = BigInt(getMintSize())
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send()
  const m = await signAndSend(rpc, authority, [
    getCreateAccountInstruction({ payer: authority, newAccount: mint, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
    getInitializeMint2Instruction({ mint: mint.address, decimals: TUSD.decimals, mintAuthority: authority.address }),
  ])
  assert.equal(m.err, null)

  const wallet = await generateKeyPairSigner() // never funded by anyone else: the faucet creates its token account
  const faucet = new Faucet(new Store(':memory:'), new DevnetFaucetChain(rpc, authority, mint.address))
  const r = await faucet.claim(wallet.address, '127.0.0.1')
  assert.equal(r.ok, true)
  const [ata] = await findAssociatedTokenPda({ mint: mint.address, owner: wallet.address, tokenProgram: TOKEN_PROGRAM_ADDRESS })
  assert.equal(await tokenBalance(rpc, ata), GRANT_TUSD)
  assert.equal((await rpc.getBalance(wallet.address).send()).value, GRANT_LAMPORTS)
  const again = await faucet.claim(wallet.address, '127.0.0.1')
  assert.equal(!again.ok && again.code, 'wallet_cooldown')
  console.log('faucet tx', r.ok && r.signature)
})
