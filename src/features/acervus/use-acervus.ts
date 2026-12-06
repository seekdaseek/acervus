import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { getHealth, getHeap, getHistory, getPlan, kv } from './api'
import { notifyNewDecisions } from './notify'
import { pushWidget } from './widget'

/** Wallet + cluster + the server's network, and whether they agree. */
export function useAcervus() {
  const wallet = useMobileWallet()
  const { client, cluster } = useAppCluster()
  const owner = wallet.account?.address ?? null
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, staleTime: 60_000 })
  const net = health.data?.network
  const clusterIsDevnet = /devnet/i.test(cluster.id) || /devnet|127\.0\.0\.1|localhost|10\.0\.2\.2/.test(cluster.url)
  const clusterIsMainnet = /mainnet/i.test(cluster.id) && !clusterIsDevnet
  const mismatch = net ? (net === 'devnet' ? !clusterIsDevnet : !clusterIsMainnet) : false
  useEffect(() => { if (owner) kv.set('owner', owner) }, [owner])
  return { wallet, client, cluster, owner, health, net, mismatch }
}

export function usePlanQueries(owner: string | null) {
  const plan = useQuery({ queryKey: ['plan', owner], queryFn: () => getPlan(owner!), enabled: !!owner })
  const hasPlan = !!plan.data
  const heap = useQuery({ queryKey: ['heap', owner], queryFn: () => getHeap(owner!), enabled: !!owner && hasPlan, refetchInterval: 60_000 })
  const history = useQuery({ queryKey: ['history', owner], queryFn: () => getHistory(owner!), enabled: !!owner && hasPlan, refetchInterval: 60_000 })
  // every time fresh data lands: refresh the widget, and tell the user about decisions they have not seen
  useEffect(() => { if (heap.data) pushWidget(heap.data) }, [heap.data])
  useEffect(() => { if (history.data) void notifyNewDecisions(history.data.decisions) }, [history.data])
  return { plan, heap, history }
}
