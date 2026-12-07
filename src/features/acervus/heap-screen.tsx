import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import * as Linking from 'expo-linking'
import { useFocusEffect, useRouter } from 'expo-router'
import { Text, View } from 'react-native'
import { ApiError, getChart } from './api'
import { signAndSendServerTx } from './sign-and-send'
import { useAcervus, usePlanQueries } from './use-acervus'
import { Attrib, Big, Body, Btn, Card, Chip, ConnectGate, Notice, Page, PlanPicker, Row } from './ui'
import { PriceChart } from './chart'
import { amt, clock, dayLabel, describeDecision, runAt, usd } from './format'

export function explorer(sig: string, net?: string, cluster?: string) {
  const q = net === 'mainnet' ? '' : cluster && /127|localhost|10\.0\.2\.2/.test(cluster) ? '?cluster=custom&customUrl=' + encodeURIComponent(cluster) : '?cluster=devnet'
  return `https://explorer.solana.com/tx/${sig}${q}`
}

/** Home screen: what you have stacked, what it cost against now, and the 30-day picture with every decision on it. */
export function HeapScreen() {
  const { wallet, client, owner, net, cluster, health, post } = useAcervus()
  const router = useRouter()
  const { plan, plans, selected, select, heap, history } = usePlanQueries(owner)
  const qc = useQueryClient()
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  // a banner belongs to the action that made it: drop it when the user leaves this tab
  useFocusEffect(useCallback(() => () => setMsg(null), []))
  const [pick, setPick] = useState<number | null>(null)
  const token = selected?.token ?? 'SOL'
  const chart = useQuery({ queryKey: ['chart', token], queryFn: () => getChart(token), enabled: !!selected, staleTime: 300_000, retry: 1 })
  const decisions = history.data?.decisions ?? []
  // the latest decision is shown until the user taps a dot
  const shown = decisions.find((d) => d.id === pick) ?? decisions[0] ?? null
  useEffect(() => { setPick(null) }, [selected?.id])

  const run = useMutation({
    mutationFn: () => post<{ decision: { action: string; reason: string }; txSignature: string | null }>('/api/plan/run-now', { planId: selected?.id }),
    onSuccess: async (r) => { setMsg({ tone: 'info', text: `${r.decision.action === 'BUY' ? 'Bought' : 'Skipped'}: ${r.decision.reason}` }); setPick(null); await qc.invalidateQueries() },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : String(e) }),
  })
  const revoke = useMutation({
    mutationFn: async () => {
      const t = await post<{ transactionBase64: string }>('/api/plan/revoke-tx', { planId: selected?.id })
      await signAndSendServerTx({ base64: t.transactionBase64, signTransactions: wallet.signTransactions, client })
      return post('/api/plan/revoked', { planId: selected?.id })
    },
    onSuccess: async () => { setMsg({ tone: 'info', text: 'Revoked. The server can no longer buy from your wallet.' }); await qc.invalidateQueries() },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e) }),
  })

  if (!owner) return <Page><ConnectGate connect={wallet.connect} /></Page>
  if (!plan.data) {
    return (
      <Page>
        <Card title="Your heap">
          <Big>0 SOL</Big>
          <Body muted>Nothing stacked yet. Pick an amount and a price ceiling once; the server buys only when the price is under it.</Body>
          <Btn label="Make a plan" onPress={() => router.push('/plan')} />
        </Card>
      </Page>
    )
  }
  const h = heap.data
  const periodS = health.data?.periodS
  const label = health.data?.stable.symbol ?? 'USDC'
  const vs = h && h.avgCostUsd && h.currentPriceUsd ? ((h.currentPriceUsd - h.avgCostUsd) / h.avgCostUsd) * 100 : null
  const t = shown ? describeDecision(shown, label) : null

  return (
    <Page>
      <PlanPicker plans={plans} selected={selected} onSelect={select} />
      <Card>
        {h ? (
          <>
            <Text className="text-xs font-semibold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">Stacked</Text>
            <Big>{amt(h.stackedToken)} {h.token}</Big>
            <Body>
              Average cost <Text className="font-semibold">{usd(h.avgCostUsd)}</Text> · {h.token} now <Text className="font-semibold">{usd(h.currentPriceUsd)}</Text>
              {vs != null ? <Text className={vs <= 0 ? 'text-[#3DBE8B]' : 'text-neutral-500'}>{` (${vs > 0 ? '+' : ''}${vs.toFixed(1)}%)`}</Text> : null}
            </Body>
            {h.stackedIsSimulated ? <Body muted>Test run: {amt(h.pulledUsdc)} {label} set aside, nothing swapped. This is what it would have bought.</Body> : null}
          </>
        ) : <Body muted>Loading…</Body>}
      </Card>

      <Card title="Last 30 days">
        {chart.data ? (
          <PriceChart prices={chart.data.prices} ceiling={selected?.ceilingUsd ?? null} decisions={decisions} selectedId={shown?.id ?? null} onSelect={setPick} />
        ) : chart.isError ? <Body muted>No chart data right now. Try again in a minute.</Body> : <Body muted>Loading chart…</Body>}
        <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
          <Legend color="#3DBE8B" filled label="bought" />
          <Legend color="#8A97A6" label="skipped" />
          <Legend color="#E0A33A" dash label="your ceiling" />
        </View>
        {t && shown ? (
          <View className="gap-2 rounded-2xl bg-black/5 p-4 dark:bg-white/5">
            <View className="flex-row items-center gap-3">
              <Chip kind={t.kind} />
              <Text className="flex-1 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">{t.title}</Text>
            </View>
            <Body>{t.body}</Body>
            <Text className="text-xs text-neutral-500 dark:text-neutral-400">{dayLabel(shown.ts)}, {clock(shown.ts)}</Text>
            {shown.tx_signature ? <Text className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(explorer(shown.tx_signature!, net, cluster.url))}>View transaction</Text> : null}
          </View>
        ) : <Body muted>The first decision shows up here after the next run. Tap a dot on the chart to see why.</Body>}
        {t ? <Body muted>Tap a dot for the reason.</Body> : null}
        <Attrib a={chart.data?.attribution ?? h?.attribution} />
      </Card>

      {h ? (
        <Card>
          <Row k="Bought" v={String(h.weeksBought)} />
          <Row k="Skipped" v={String(h.weeksSkipped)} />
          <Row k="Next run" v={h.nextRunTs ? runAt(h.nextRunTs, periodS) : '—'} />
        </Card>
      ) : null}
      <Btn label="Run now" busy={run.isPending} onPress={() => run.mutate()} />
      <Btn label="Revoke" variant="danger" busy={revoke.isPending} onPress={() => revoke.mutate()} />
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
    </Page>
  )
}

function Legend({ color, filled, dash, label }: { color: string; filled?: boolean; dash?: boolean; label: string }) {
  return (
    <View className="flex-row items-center gap-2">
      {dash
        ? <View style={{ width: 16, height: 0, borderTopWidth: 2, borderColor: color, borderStyle: 'dashed' }} />
        : <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, borderColor: color, backgroundColor: filled ? color : 'transparent' }} />}
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">{label}</Text>
    </View>
  )
}
