import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { TextInput } from 'react-native'
import { Attrib, Body, Btn, Card, Collapsible, Page } from './ui'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { DEFAULT_API, getApiBase, setApiBase } from './api'

export function AboutScreen() {
  const [url, setUrl] = useState(getApiBase())
  const [saved, setSaved] = useState(false)
  const qc = useQueryClient()
  const { cluster, updateClusterUrl } = useAppCluster()
  const [rpc, setRpc] = useState(cluster.url)
  const [rpcSaved, setRpcSaved] = useState(false)
  return (
    <Page>
      <Card title="acervus">
        <Body>Approve a plan once with your wallet. The server buys for you only when the price is under your ceiling, and tells you why when it skips. Revoke any time from the Heap tab.</Body>
      </Card>
      <Collapsible title="How the cap is enforced">
        <Body>One signature. The cap is enforced twice: by the subscription program's record (amount per period, end date) and by the token allowance, which the same transaction lowers to the plan's lifetime total. After you sign, the app reads that allowance back from the chain (delegatedAmount).</Body>
        <Body>On chain, by the Solana Subscriptions program: the per-period cap, the end date, and that only the acervus server can pull, never more than one plan amount per period. Over-cap pulls are refused by the program (error 0x190).</Body>
        <Body>By our server, not the chain: the price gate. Each run it reads the CoinGecko price and pulls only if the price is under your ceiling. A skip is never an on-chain event.</Body>
        <Body>One thing we do not hide: the program's first setup step approves its authority for the maximum token amount (u64::MAX), which wallets may show as “Unlimited”. The real cap lives in the program's record, and the same transaction then lowers the token allowance to this plan's lifetime total.</Body>
        <Body>Revoking clears the permission on chain.</Body>
      </Collapsible>
      <Card title="Data">
        <Body>Prices and the 30-day average come from CoinGecko through our server, which holds the key. This app never has one.</Body>
        <Attrib />
      </Card>
      <Card title="Advanced">
        <Body muted>Server address (default {DEFAULT_API})</Body>
        <TextInput value={url} onChangeText={(s) => { setUrl(s); setSaved(false) }} autoCapitalize="none" autoCorrect={false}
          className="rounded-2xl bg-black/5 px-4 py-3 text-base text-neutral-900 dark:bg-white/10 dark:text-neutral-50" />
        <Btn label={saved ? 'Saved' : 'Save server address'} variant="outline" onPress={() => { setApiBase(url === DEFAULT_API ? '' : url); setSaved(true); void qc.invalidateQueries() }} />
        <Body muted>Solana RPC for the {cluster.id} cluster (the server must run on the same network)</Body>
        <TextInput value={rpc} onChangeText={(x) => { setRpc(x); setRpcSaved(false) }} autoCapitalize="none" autoCorrect={false}
          className="rounded-2xl bg-black/5 px-4 py-3 text-base text-neutral-900 dark:bg-white/10 dark:text-neutral-50" />
        <Btn label={rpcSaved ? 'Saved' : 'Save RPC address'} variant="outline" onPress={() => { updateClusterUrl(cluster.id, rpc.trim()); setRpcSaved(true) }} />
      </Card>
    </Page>
  )
}
