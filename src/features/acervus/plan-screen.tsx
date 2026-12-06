import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { api, ApiError, getQuote, type GrantTx } from './api'
import { signAndSendServerTx } from './sign-and-send'
import { usePlanQueries, useAcervus } from './use-acervus'
import { Attrib, Big, Body, Btn, Card, ConnectGate, Notice, Page, Row } from './ui'
import { baseToUi, runAt, unitOf, usd } from './format'
import { ensureNotificationPermission } from './notify'
import { registerBackgroundCheck } from './background'

const GRANT_SENTENCE = (dec: number, delegated: string | null, lifetime: string) =>
  `One signature. The cap is enforced twice: by the subscription program's record (amount per period, end date) and by the token allowance, which this same transaction lowers to the plan's lifetime total (${baseToUi(lifetime, dec)}).` +
  (delegated ? ` Read back from chain after signing: delegatedAmount = ${baseToUi(delegated, dec)}.` : '')

export function PlanScreen() {
  const { wallet, client, owner, health, mismatch, cluster } = useAcervus()
  const { plans, meta } = usePlanQueries(owner)
  const qc = useQueryClient()
  const [token, setToken] = useState<'SOL' | 'SKR'>('SOL')
  const [weekly, setWeekly] = useState('5')
  const [weeks, setWeeks] = useState('8')
  const [ceiling, setCeiling] = useState('')
  const quote = useQuery({ queryKey: ['quote', token], queryFn: () => getQuote(token), staleTime: 60_000 })
  const [readBack, setReadBack] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const maxWeekly = health.data?.maxWeeklyUsdc ?? 5
  const u = unitOf(health.data?.periodS)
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

  if (!owner) return <Page><ConnectGate connect={wallet.connect} /></Page>
  const canAdd = meta ? meta.canAdd : plans.length === 0

  return (
    <Page>
      {mismatch ? <Notice tone="warn">The server runs on {health.data?.network} but the app is on {cluster.id}. Switching to match the server.</Notice> : null}
      {health.data?.network === 'devnet' ? <Notice tone="info">Devnet mode: no real money. The stable token here is “{health.data.stable.name}”, a devnet test token, never USDC. Buys are pull-only, with no swap.</Notice> : null}
      {health.isError ? <Notice tone="error">Cannot reach the acervus server. Check the server address under About.</Notice> : null}

      {plans.map((active, i) => (
        <Card key={active.id} title={plans.length > 1 ? `Plan ${i + 1} is active` : 'Your plan is active'}>
          <Row k="Token" v={active.token} />
          <Row k={u.Weekly} v={`${active.weeklyUsdc} ${label}`} />
          <Row k="Ceiling" v={usd(active.ceilingUsd)} />
          <Row k="Next run" v={active.nextRunTs ? runAt(active.nextRunTs, health.data?.periodS) : '—'} />
          <Row k="Ends" v={runAt(active.expiryTs, health.data?.periodS)} />
          <Body muted>See Heap to run {u.thisOne} now or revoke.</Body>
        </Card>
      ))}
      {meta?.sgt ? <Notice tone="info">Seeker Genesis Token found: this wallet can run two plans at once.</Notice> : null}
      {meta && !meta.sgt && plans.length === 1 ? <Body muted>One plan per wallet. A wallet holding a Seeker Genesis Token can run a second plan.</Body> : null}
      {canAdd ? (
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
                  className={`flex-1 items-center rounded-2xl border-2 p-4 ${token === t ? 'border-[#C98A1B] bg-[#C98A1B]/15 dark:border-[#E0A33A] dark:bg-[#E0A33A]/15' : 'border-transparent bg-black/5 dark:bg-white/10'}`}>
                  <Text className="font-semibold text-neutral-900 dark:text-neutral-50">{t}</Text>
                </Pressable>
              ))}
            </View>
            <Body muted>{quote.data ? `${token} now ${usd(quote.data.priceUsd)} · 30-day average ${usd(quote.data.avg30dUsd)}` : quote.isError ? 'No fresh price right now.' : 'Loading price…'}</Body>
            <Attrib a={quote.data?.attribution} />
          </Card>

          <Card title="How much, how long">
            <Field label={`${u.Weekly} amount (${label}, max ${maxWeekly})`} value={weekly} onChange={setWeekly} />
            <Field label={`${u.Weeks} (1 to 52)`} value={weeks} onChange={setWeeks} />
            <Field label={`Price ceiling (USD)${defaultCeiling ? `, blank = 30-day average ${usd(defaultCeiling)}` : ''}`} value={ceiling} onChange={setCeiling} placeholder={defaultCeiling ? String(defaultCeiling.toPrecision(4)) : ''} />
            <Body muted>{u.every} the server buys only if {token} is under the ceiling. Otherwise it skips and tells you why.</Body>
          </Card>

          <Card title="One approval">
            <Body>{GRANT_SENTENCE(dec, null, String(Math.round((valid ? weeklyNum * weeksNum : 0) * 10 ** dec)))}</Body>
            <Btn label="Approve once" busy={grant.isPending} disabled={!valid || mismatch} onPress={() => grant.mutate()} />
          </Card>
        </>
      ) : null}

      {readBack ? <Notice tone="info">{readBack}</Notice> : null}
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
      <Attrib a={quote.data?.attribution} />
    </Page>
  )
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (s: string) => void; placeholder?: string }) {
  return (
    <View className="gap-1">
      <Text className="text-xs text-neutral-500 dark:text-neutral-400">{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} keyboardType="decimal-pad"
        className="rounded-2xl bg-black/5 px-4 py-3 text-base text-neutral-900 dark:bg-white/10 dark:text-neutral-50" />
    </View>
  )
}
export const _unused = Linking
