import * as Linking from 'expo-linking'
import { Text, View } from 'react-native'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { Attrib, Body, Card, ConnectGate } from './ui'
import { useAcervus, usePlanQueries } from './use-acervus'
import { describeDecision, when } from './format'
import { explorer } from './heap-screen'

export function HistoryScreen() {
  const { wallet, owner, net, cluster } = useAcervus()
  const { history, plan } = usePlanQueries(owner)
  if (!owner) return <ShellUiPage><ConnectGate connect={wallet.connect} /></ShellUiPage>
  const rows = history.data?.decisions ?? []
  return (
    <ShellUiPage>
      {!plan.data ? <Body muted>No plan yet.</Body> : rows.length === 0 ? <Body muted>No decisions yet. The first one lands when the week's run happens, or press “Run this week now” on Heap.</Body> : null}
      {rows.map((d) => {
        const t = describeDecision(d)
        const tag = t.kind === 'buy' ? 'BUY' : t.kind === 'pull' ? 'PULL ONLY (devnet, no swap)' : 'SKIP'
        return (
          <Card key={d.id}>
            <View className="flex-row justify-between"><Text className="font-semibold text-neutral-900 dark:text-neutral-50">{tag}</Text><Text className="text-xs text-neutral-500">{when(d.ts)}</Text></View>
            <Body>{d.action === 'SKIP' && d.price_usd != null && d.code === 'price_above_ceiling' ? `${d.token} was $${d.price_usd.toPrecision(4)}, your ceiling $${d.ceiling_usd.toPrecision(4)}` : t.body}</Body>
            {d.tx_signature ? <Text className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(explorer(d.tx_signature!, net, cluster.url))}>View transaction</Text> : null}
          </Card>
        )
      })}
      <Attrib a={history.data?.attribution} />
    </ShellUiPage>
  )
}
