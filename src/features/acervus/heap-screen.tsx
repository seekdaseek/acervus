import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import * as Linking from 'expo-linking'
import { Text, View } from 'react-native'
import { api, ApiError } from './api'
import { signAndSendServerTx } from './sign-and-send'
import { useAcervus, usePlanQueries } from './use-acervus'
import { Attrib, Big, Body, Btn, Card, Chip, ConnectGate, HeapBars, Notice, Page, PlanPicker, Row } from './ui'
import { amt, describeDecision, unitOf, usd, runAt } from './format'

export function explorer(sig: string, net?: string, cluster?: string) {
  const q = net === 'mainnet' ? '' : cluster && /127|localhost|10\.0\.2\.2/.test(cluster) ? '?cluster=custom&customUrl=' + encodeURIComponent(cluster) : '?cluster=devnet'
  return `https://explorer.solana.com/tx/${sig}${q}`
}

export function HeapScreen() {
  const { wallet, client, owner, net, cluster, health } = useAcervus()
  const u = unitOf(health.data?.periodS)
  const { plan, plans, selected, select, heap } = usePlanQueries(owner)
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)

  const run = useMutation({
    mutationFn: () => api<{ decision: { action: string; reason: string }; txSignature: string | null }>('/api/plan/run-now', { method: 'POST', body: { owner, planId: selected?.id } }),
    onSuccess: async (r) => { setMsg({ tone: 'info', text: `${r.decision.action}: ${r.decision.reason}` }); await qc.invalidateQueries() },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : String(e) }),
  })
  const revoke = useMutation({
    mutationFn: async () => {
      const t = await api<{ transactionBase64: string }>('/api/plan/revoke-tx', { method: 'POST', body: { owner, planId: selected?.id } })
      await signAndSendServerTx({ base64: t.transactionBase64, signTransactions: wallet.signTransactions, client })
      return api('/api/plan/revoked', { method: 'POST', body: { owner, planId: selected?.id } })
    },
    onSuccess: async () => { setMsg({ tone: 'info', text: 'Revoked. The server can no longer pull from your wallet.' }); await qc.invalidateQueries() },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e) }),
  })

  if (!owner) return <Page><ConnectGate connect={wallet.connect} /></Page>
  if (!plan.data) return <Page><Body>No active plan yet. Start one on the Plan tab.</Body></Page>
  const h = heap.data
  const last = h?.last ? describeDecision(h.last) : null

  return (
    <Page>
      <PlanPicker plans={plans} selected={selected} onSelect={select} />
      {h ? (
        <>
          <Card title="Your heap">
            {h.stackedIsSimulated ? <Notice tone="warn">{h.label}. No {h.token} was bought; figures show what each pull would have bought at that run's price.</Notice> : null}
            <Big>{h.network === 'devnet' ? `${amt(h.pulledUsdc)} tUSD` : `${amt(h.stackedToken)} ${h.token}`}</Big>
            <Body muted>{h.network === 'devnet' ? `pulled · would-be stack ${amt(h.stackedToken)} ${h.token}` : `stacked so far`}</Body>
            <HeapBars bought={h.weeksBought} skipped={h.weeksSkipped} total={plan.data.weeks} />
            <Row k="Average cost" v={usd(h.avgCostUsd)} />
            <Row k={`${h.token} now`} v={usd(h.currentPriceUsd)} />
            <Row k={`${u.Weeks} bought`} v={String(h.weeksBought)} />
            <Row k={`${u.Weeks} skipped`} v={String(h.weeksSkipped)} />
            <Row k="Next run" v={h.nextRunTs ? runAt(h.nextRunTs, health.data?.periodS) : '—'} />
            <Attrib a={h.attribution} />
          </Card>
          <Card title="Last decision">
            {last && h.last ? (
              <>
                <View className="flex-row items-center gap-3"><Chip kind={last.kind} /><Text className="flex-1 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">{last.title}</Text></View>
                <Body>{last.body}</Body>
                {h.last.tx_signature ? <Text className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(explorer(h.last!.tx_signature!, net, cluster.url))}>View transaction</Text> : null}
              </>
            ) : <Body muted>None yet. Press “Run {u.thisOne} now”.</Body>}
          </Card>
        </>
      ) : <Body muted>Loading…</Body>}
      <Btn label={`Run ${u.thisOne} now`} busy={run.isPending} onPress={() => run.mutate()} />
      <Btn label="Revoke" variant="danger" busy={revoke.isPending} onPress={() => revoke.mutate()} />
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
    </Page>
  )
}
