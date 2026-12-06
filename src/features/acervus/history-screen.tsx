import * as Linking from 'expo-linking'
import { Text, View } from 'react-native'
import { Attrib, Body, Card, Chip, ConnectGate, Page, PlanPicker } from './ui'
import { useAcervus, usePlanQueries } from './use-acervus'
import { describeDecision, when } from './format'
import { explorer } from './heap-screen'

export function HistoryScreen() {
  const { wallet, owner, net, cluster } = useAcervus()
  const { history, plan, plans, selected, select } = usePlanQueries(owner)
  if (!owner) return <Page><ConnectGate connect={wallet.connect} /></Page>
  const rows = history.data?.decisions ?? []
  return (
    <Page>
      <PlanPicker plans={plans} selected={selected} onSelect={select} />
      {!plan.data ? <Body muted>No plan yet.</Body> : rows.length === 0 ? <Body muted>No decisions yet. The first one lands when the next scheduled run happens, or press “Run this period now” on Heap.</Body> : null}
      {rows.map((d) => {
        const t = describeDecision(d)
        return (
          <Card key={d.id}>
            <View className="flex-row items-center justify-between"><Chip kind={t.kind} /><Text className="text-xs text-neutral-500">{when(d.ts)}</Text></View>
            <Body>{d.action === 'SKIP' && d.price_usd != null && d.code === 'price_above_ceiling' ? `${d.token} was $${d.price_usd.toPrecision(4)}, your ceiling $${d.ceiling_usd.toPrecision(4)}` : t.body}</Body>
            {d.tx_signature ? <Text className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(explorer(d.tx_signature!, net, cluster.url))}>View transaction</Text> : null}
          </Card>
        )
      })}
      <Attrib a={history.data?.attribution} />
    </Page>
  )
}
