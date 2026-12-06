import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import * as Linking from 'expo-linking'
import { Text } from 'react-native'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { api, ApiError } from './api'
import { signAndSendServerTx } from './sign-and-send'
import { useAcervus, usePlanQueries } from './use-acervus'
import { Attrib, Big, Body, Btn, Card, ConnectGate, Notice, Row } from './ui'
import { amt, day, describeDecision, usd } from './format'

export function explorer(sig: string, net?: string, cluster?: string) {
  const q = net === 'mainnet' ? '' : cluster && /127|localhost|10\.0\.2\.2/.test(cluster) ? '?cluster=custom&customUrl=' + encodeURIComponent(cluster) : '?cluster=devnet'
  return `https://explorer.solana.com/tx/${sig}${q}`
}

export function HeapScreen() {
  const { wallet, client, owner, net, cluster } = useAcervus()
  const { plan, heap } = usePlanQueries(owner)
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)

  const run = useMutation({
    mutationFn: () => api<{ decision: { action: string; reason: string }; txSignature: string | null }>('/api/plan/run-now', { method: 'POST', body: { owner } }),
    onSuccess: async (r) => { setMsg({ tone: 'info', text: `${r.decision.action}: ${r.decision.reason}` }); await qc.invalidateQueries() },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : String(e) }),
  })
  const revoke = useMutation({
    mutationFn: async () => {
      const t = await api<{ transactionBase64: string }>('/api/plan/revoke-tx', { method: 'POST', body: { owner } })
      await signAndSendServerTx({ base64: t.transactionBase64, signTransactions: wallet.signTransactions, client })
      return api('/api/plan/revoked', { method: 'POST', body: { owner } })
    },
    onSuccess: async () => { setMsg({ tone: 'info', text: 'Revoked. The server can no longer pull from your wallet.' }); await qc.invalidateQueries() },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e) }),
  })

  if (!owner) return <ShellUiPage><ConnectGate connect={wallet.connect} /></ShellUiPage>
  if (!plan.data) return <ShellUiPage><Body>No active plan yet. Start one on the Plan tab.</Body></ShellUiPage>
  const h = heap.data
  const last = h?.last ? describeDecision(h.last) : null

  return (
    <ShellUiPage>
      {h ? (
        <>
          <Card title="Your heap">
            {h.stackedIsSimulated ? <Notice tone="warn">{h.label}: nothing was swapped, so no {h.token} was bought. Figures below are what the pulls would have bought at each week's price.</Notice> : null}
            <Big>{h.network === 'devnet' ? `${amt(h.pulledUsdc)} test dollars pulled` : `${amt(h.stackedToken)} ${h.token}`}</Big>
            {h.network === 'devnet' ? <Body muted>Would-be stack: {amt(h.stackedToken)} {h.token}</Body> : null}
            <Row k="Average cost" v={usd(h.avgCostUsd)} />
            <Row k={`${h.token} now`} v={usd(h.currentPriceUsd)} />
            <Row k="Weeks bought" v={String(h.weeksBought)} />
            <Row k="Weeks skipped" v={String(h.weeksSkipped)} />
            <Row k="Next run" v={h.nextRunTs ? day(Math.floor(h.nextRunTs / 1000)) : '—'} />
            <Attrib a={h.attribution} />
          </Card>
          <Card title="Last decision">
            {last && h.last ? (
              <>
                <Text className="font-semibold text-neutral-900 dark:text-neutral-50">{last.title}</Text>
                <Body>{last.body}</Body>
                {h.last.tx_signature ? <Text className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(explorer(h.last!.tx_signature!, net, cluster.url))}>View transaction</Text> : null}
              </>
            ) : <Body muted>None yet. Press “Run this week now”.</Body>}
          </Card>
        </>
      ) : <Body muted>Loading…</Body>}
      <Btn label="Run this week now" busy={run.isPending} onPress={() => run.mutate()} />
      <Btn label="Revoke" variant="danger" busy={revoke.isPending} onPress={() => revoke.mutate()} />
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
    </ShellUiPage>
  )
}
