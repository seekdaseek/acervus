import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { TextInput } from 'react-native'
import { Attrib, Body, Btn, Card, Page } from './ui'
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
      <Card title="What is enforced where">
        <Body>On chain, by the Solana Subscriptions program: the weekly cap, the end date, and that only the acervus server can pull, never more than one weekly amount per period. Over-cap pulls are refused by the program (error 0x190).</Body>
        <Body>By our server, not the chain: the price gate. Each week it reads the CoinGecko price and pulls only if the price is under your ceiling. A skip is never an on-chain event.</Body>
        <Body>You can revoke any time from the Heap tab. Revoking clears the permission on chain.</Body>
      </Card>
      <Card title="One thing we do not hide">
        <Body>The program’s first setup step approves its authority for the maximum token amount (u64::MAX), which wallets may show as “Unlimited”. The real cap lives in the program’s record. The same transaction then lowers the token allowance to this plan’s lifetime total, and the app reads that number back from the chain after you sign.</Body>
      </Card>
      <Card title="Data">
        <Body>Prices and the 30-day average come from CoinGecko through our server, which holds the key. This app never has one.</Body>
        <Attrib />
      </Card>
      <Card title="Advanced">
        <Body muted>Server address (default {DEFAULT_API})</Body>
        <TextInput value={url} onChangeText={(s) => { setUrl(s); setSaved(false) }} autoCapitalize="none" autoCorrect={false}
          className="rounded-xl border border-neutral-300 px-3 py-2 text-base text-neutral-900 dark:border-neutral-700 dark:text-neutral-50" />
        <Btn label={saved ? 'Saved' : 'Save server address'} variant="outline" onPress={() => { setApiBase(url === DEFAULT_API ? '' : url); setSaved(true); void qc.invalidateQueries() }} />
        <Body muted>Solana RPC for the {cluster.id} cluster (the server must run on the same network)</Body>
        <TextInput value={rpc} onChangeText={(x) => { setRpc(x); setRpcSaved(false) }} autoCapitalize="none" autoCorrect={false}
          className="rounded-xl border border-neutral-300 px-3 py-2 text-base text-neutral-900 dark:border-neutral-700 dark:text-neutral-50" />
        <Btn label={rpcSaved ? 'Saved' : 'Save RPC address'} variant="outline" onPress={() => { updateClusterUrl(cluster.id, rpc.trim()); setRpcSaved(true) }} />
      </Card>
    </Page>
  )
}
