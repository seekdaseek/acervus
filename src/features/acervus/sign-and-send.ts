// The server builds the transaction (owner is fee payer and only signer); the Seed Vault signs it through MWA,
// and the app sends it. The server never holds a user key.
import {
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  getTransactionCodec,
  getTransactionDecoder,
} from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'

export async function signAndSendServerTx(p: {
  base64: string
  signTransactions: ReturnType<typeof useMobileWallet>['signTransactions']
  client: SolanaClient
}): Promise<string> {
  const unsigned = getTransactionDecoder().decode(getBase64Encoder().encode(p.base64))
  const result = await p.signTransactions(unsigned as never)
  const codec = getTransactionCodec()
  const signed = codec.decode(codec.encode(result as never))
  const signature = getSignatureFromTransaction(signed)
  await p.client.rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
  for (let i = 0; i < 60; i++) {
    const { value } = await p.client.rpc.getSignatureStatuses([signature]).send()
    const s = value[0]
    if (s?.err) throw new Error('The transaction was rejected on chain.')
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return signature
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('The transaction was sent but not confirmed in time. Check History in a minute.')
}
