import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { api, ApiError, getQuote, type GrantTx, type Plan } from './api'
import { signAndSendServerTx } from './sign-and-send'
import { usePlanQueries, useAcervus } from './use-acervus'
import { Attrib, Big, Body, Btn, Card, ConnectGate, Notice, Row } from './ui'
import { baseToUi, day, usd } from './format'
import { ensureNotificationPermission } from './notify'
import { registerBackgroundCheck } from './background'

const GRANT_SENTENCE = (dec: number, delegated: string | null, lifetime: string) =>
  `One signature. The cap is enforced twice: by the subscription program's record (weekly amount, end date) and by the token allowance, which this same transaction lowers to the plan's lifetime total (${baseToUi(lifetime, dec)}).` +
  (delegated ? ` Read back from chain after signing: delegatedAmount = ${baseToUi(delegated, dec)}.` : '')

export function PlanScreen() {
  const { wallet, client, owner, health, mismatch, cluster } = useAcervus()
  const { plan } = usePlanQueries(owner)
  const qc = useQueryClient()
  const [token, setToken] = useState<'SOL' | 'SKR'>('SOL')
  const [weekly, setWeekly] = useState('5')
  const [weeks, setWeeks] = useState('8')
  const [ceiling, setCeiling] = useState('')
  const quote = useQuery({ queryKey: ['quote', token], queryFn: () => getQuote(token), staleTime: 60_000 })
  const [readBack, setReadBack] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const maxWeekly = health.data?.maxWeeklyUsdc ?? 5
  const dec = health.data?.stable.decimals ?? 6
  const label = health.data?.stable.symbol ?? 'USDC'

  useEffect(() => { setCeiling('') }, [token])
  const defaultCeiling = quote.data?.avg30dUsd ?? null
  const ceilingNum = ceiling.trim() ? Number(ceiling) : defaultCeiling
  const weeklyNum = Number(weekly)
  const weeksNum = Number(weeks)
  const valid = Number.isFinite(weeklyNum) && weeklyNum > 0 && weeklyNum <= maxWeekly && Number.isInteger(weeksNum) && weeksNum >= 1 && weeksNum <= 52 && ceilingNum != null && ceilingNum > 0

  const faucet = useMutation({
    mutationFn: () => api<{ ok: boolean; signature: string }>('/api/faucet', { method: 'POST', body: { wallet: owner } }),
    onSuccess: () => setMsg({ tone: 'info', text: 'Sent 25 tUSD (a devnet test token, not USDC) and 0.02 devnet SOL to your wallet.' }),
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : String(e) }),
  })

  const grant = useMutation({
    mutationFn: async () => {
      setMsg(null); setReadBack(null)
      const body = { owner, token, weeklyUsdc: weeklyNum, weeks: weeksNum, ceilingUsd: ceilingNum }
      const g = await api<GrantTx>('/api/plan/grant-tx', { method: 'POST', body })
      const signature = await signAndSendServerTx({ base64: g.transactionBase64, signTransactions: wallet.signTransactions, client })
      const reg = await api<{ planId: number; delegatedAmountBase: string }>('/api/plan/register', {
        method: 'POST', body: { ...body, nonce: g.nonce, delegationPda: g.delegationPda, expiryTs: g.expiryTs, signature },
      })
      return { g, reg, signature }
    },
    onSuccess: async ({ g, reg }) => {
      setReadBack(GRANT_SENTENCE(dec, reg.delegatedAmountBase, g.lifetimeTotalBase))
      await qc.invalidateQueries()
      void ensureNotificationPermission().then(registerBackgroundCheck)
    },
    onError: (e) => setMsg({ tone: 'error', text: e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e) }),
  })

  if (!owner) return <ShellUiPage><ConnectGate connect={wallet.connect} /></ShellUiPage>
  const active: Plan | null | undefined = plan.data

  return (
    <ShellUiPage>
      {mismatch ? <Notice tone="warn">The server runs on {health.data?.network} but the wallet cluster is {cluster.id}. Switch it under Settings, Cluster.</Notice> : null}
      {health.data?.network === 'devnet' ? <Notice tone="info">Devnet mode: no real money. The stable token here is “{health.data.stable.name}”, a devnet test token, never USDC. Buys are pull-only, with no swap.</Notice> : null}
      {health.isError ? <Notice tone="error">Cannot reach the acervus server. Check the server address under About.</Notice> : null}

      {active ? (
        <Card title="Your plan is active">
          <Row k="Token" v={active.token} />
          <Row k="Weekly" v={`${active.weeklyUsdc} ${label}`} />
          <Row k="Ceiling" v={usd(active.ceilingUsd)} />
          <Row k="Next run" v={active.nextRunTs ? day(Math.floor(active.nextRunTs / 1000)) : '—'} />
          <Row k="Ends" v={day(active.expiryTs)} />
          <Body muted>See Heap to run this week now or revoke.</Body>
        </Card>
      ) : (
        <>
          {health.data?.faucet ? (
            <Card title="Test funds">
              <Body muted>25 tUSD and 0.02 devnet SOL, once per wallet every 24 hours. tUSD is “acervus test dollar”, a devnet test token, not USDC.</Body>
              <Btn label="Get test funds" busy={faucet.isPending} onPress={() => faucet.mutate()} variant="outline" />
            </Card>
          ) : null}

          <Card title="Stack what?">
            <View className="flex-row gap-3">
              {(['SOL', 'SKR'] as const).map((t) => (
                <Pressable key={t} accessibilityRole="button" onPress={() => setToken(t)}
                  className={`flex-1 items-center rounded-xl border p-3 ${token === t ? 'border-blue-500 bg-blue-50 dark:bg-blue-950' : 'border-neutral-300 dark:border-neutral-700'}`}>
                  <Text className="font-semibold text-neutral-900 dark:text-neutral-50">{t}</Text>
                </Pressable>
              ))}
            </View>
            <Body muted>{quote.data ? `${token} now ${usd(quote.data.priceUsd)} · 30-day average ${usd(quote.data.avg30dUsd)}` : quote.isError ? 'No fresh price right now.' : 'Loading price…'}</Body>
            <Attrib a={quote.data?.attribution} />
          </Card>

          <Card title="How much, how long">
            <Field label={`Weekly amount (${label}, max ${maxWeekly})`} value={weekly} onChange={setWeekly} />
            <Field label="Weeks (1 to 52)" value={weeks} onChange={setWeeks} />
            <Field label={`Price ceiling (USD)${defaultCeiling ? `, blank = 30-day average ${usd(defaultCeiling)}` : ''}`} value={ceiling} onChange={setCeiling} placeholder={defaultCeiling ? String(defaultCeiling.toPrecision(4)) : ''} />
            <Body muted>Each week the server buys only if {token} is under the ceiling. Otherwise it skips and tells you why.</Body>
          </Card>

          <Card title="One approval">
            <Body>{GRANT_SENTENCE(dec, null, String(Math.round((valid ? weeklyNum * weeksNum : 0) * 10 ** dec)))}</Body>
            <Btn label="Approve once" busy={grant.isPending} disabled={!valid || mismatch} onPress={() => grant.mutate()} />
          </Card>
        </>
      )}

      {readBack ? <Notice tone="info">{readBack}</Notice> : null}
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <Attrib a={quote.data?.attribution} />
    </ShellUiPage>
  )
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (s: string) => void; placeholder?: string }) {
  return (
    <View className="gap-1">
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} keyboardType="decimal-pad"
        className="rounded-xl border border-neutral-300 px-3 py-2 text-base text-neutral-900 dark:border-neutral-700 dark:text-neutral-50" />
    </View>
  )
}
export const _unused = Linking
