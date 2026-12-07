import * as Linking from 'expo-linking'
import { Text, View } from 'react-native'
import { Attrib, Body, Card, Chip, ConnectGate, Page, PlanPicker } from './ui'
import { useAcervus, usePlanQueries } from './use-acervus'
import { amt, clock, dayLabel, describeDecision, runAt } from './format'
import { explorer } from './heap-screen'
import type { DecisionRow } from './api'

export function HistoryScreen() {
  const { wallet, owner, net, cluster, health } = useAcervus()
  const { history, heap, plan, plans, selected, select } = usePlanQueries(owner)
  if (!owner) return <Page><ConnectGate connect={wallet.connect} /></Page>
  const rows = history.data?.decisions ?? []
  const h = heap.data
  const label = health.data?.stable.symbol ?? 'USDC'
  const groups: Array<{ day: string; rows: DecisionRow[] }> = []
  for (const d of rows) {
    const day = dayLabel(d.ts)
    const g = groups[groups.length - 1]
    if (g && g.day === day) g.rows.push(d); else groups.push({ day, rows: [d] })
  }
  return (
    <Page>
      <PlanPicker plans={plans} selected={selected} onSelect={select} />
      {h ? (
        <View className="flex-row gap-3">
          <Stat k="Bought" v={String(h.weeksBought)} />
          <Stat k="Skipped" v={String(h.weeksSkipped)} />
          <Stat k="Spent" v={`${amt(h.pulledUsdc, 2)} ${label}`} />
          <Stat k="Stacked" v={`${amt(h.stackedToken)} ${h.token}`} />
        </View>
      ) : null}
      {!plan.data ? (
        <Card title="Nothing yet"><Body muted>Make a plan on the Plan tab. Every run after that is listed here, with the reason.</Body></Card>
      ) : rows.length === 0 ? (
        <Card title="Nothing yet">
          <Body>Each run adds one line here: a buy when the price is under your ceiling, a skip when it is not, always with the reason.</Body>
          <Body muted>{h?.nextRunTs ? `The first run is ${runAt(h.nextRunTs, health.data?.periodS)}.` : 'The first run comes when the first period is up.'}</Body>
        </Card>
      ) : null}
      {groups.map((g) => (
        <View key={g.day} className="gap-2">
          <Text className="px-1 text-xs font-semibold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">{g.day}</Text>
          <Card>
            {g.rows.map((d, i) => {
              const t = describeDecision(d, label)
              return (
                <View key={d.id} className={`gap-1 ${i > 0 ? 'border-t border-black/10 pt-3 dark:border-white/10' : ''}`}>
                  <View className="flex-row items-center gap-3">
                    <Chip kind={t.kind} />
                    <Text className="flex-1 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">{t.title}</Text>
                    <Text className="text-xs text-neutral-500 dark:text-neutral-400">{clock(d.ts)}</Text>
                  </View>
                  <Body muted>{t.body}</Body>
                  {d.tx_signature ? <Text className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(explorer(d.tx_signature!, net, cluster.url))}>View transaction</Text> : null}
                </View>
              )
            })}
          </Card>
        </View>
      ))}
      <Attrib a={history.data?.attribution} />
    </Page>
  )
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <View className="flex-1 gap-1 rounded-2xl bg-[#F4F1EA] px-3 py-3 dark:bg-[#14171C]">
      <Text className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">{k}</Text>
      <Text className="text-[15px] font-bold text-[#C98A1B] dark:text-[#E0A33A]" numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
    </View>
  )
}
