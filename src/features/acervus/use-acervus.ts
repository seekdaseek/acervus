import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { getHealth, getHeap, getHistory, getPlans, kv } from './api'
import { notifyNewDecisions } from './notify'
import { pushWidget } from './widget'
import { authedPost, ensureSession } from './session'

/** Wallet + cluster + the server's network, and whether they agree. */
export function useAcervus() {
  const wallet = useMobileWallet()
  const { client, cluster, clusters, setCluster, updateClusterUrl } = useAppCluster()
  const owner = wallet.account?.address ?? null
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, staleTime: 60_000 })
  const net = health.data?.network
  const clusterIsDevnet = /devnet/i.test(cluster.id) || /devnet|127\.0\.0\.1|localhost|10\.0\.2\.2/.test(cluster.url)
  const clusterIsMainnet = /mainnet/i.test(cluster.id) && !clusterIsDevnet
  const mismatch = net ? (net === 'devnet' ? !clusterIsDevnet : !clusterIsMainnet) : false
  useEffect(() => { if (owner) kv.set('owner', owner) }, [owner])
  // one Sign In With Solana right after connecting; a refusal is not fatal, the first action asks again
  useEffect(() => { if (owner) void ensureSession(owner, wallet.signMessages).catch(() => undefined) }, [owner]) // eslint-disable-line react-hooks/exhaustive-deps
  /** POST to a route that needs the wallet's sign-in (grant, register, run now, revoke) */
  const post = <T,>(path: string, body: Record<string, unknown>) => authedPost<T>(owner as string, wallet.signMessages, path, body)
  // The cluster follows the server: the server says which network its plans live on, so the app switches to it by itself.
  // A local validator cluster (emulator testing) is left alone.
  useEffect(() => {
    if (!net || !mismatch || /127\.0\.0\.1|localhost|10\.0\.2\.2/.test(cluster.url)) return
    const want = `solana:${net}` as typeof cluster.id
    const target = clusters.find((c) => c.id === want)
    if (!target) return
    if (!target.isEnabled && net === 'mainnet') updateClusterUrl(want, 'https://api.mainnet-beta.solana.com')
    setCluster(want)
  }, [net, mismatch, cluster.url, clusters, setCluster, updateClusterUrl])
  return { wallet, client, cluster, owner, health, net, mismatch, post }
}

/** All of the wallet's active plans (one, or two for a Seeker Genesis Token holder) and the one on screen. */
export function usePlanQueries(owner: string | null) {
  const plans = useQuery({ queryKey: ['plans', owner], queryFn: () => getPlans(owner!), enabled: !!owner })
  const list = plans.data?.plans ?? []
  const [picked, setPicked] = useState<number | null>(() => (kv.getNumber('selPlan') ?? null))
  const selected = list.find((p) => p.id === picked) ?? list[list.length - 1] ?? null
  const select = (id: number) => { setPicked(id); kv.set('selPlan', id) }
  const hasPlan = !!selected
  const planId = selected?.id ?? null
  const plan = { data: selected, isLoading: plans.isLoading }
  const heap = useQuery({ queryKey: ['heap', owner, planId], queryFn: () => getHeap(owner!, planId), enabled: !!owner && hasPlan, refetchInterval: 60_000 })
  const history = useQuery({ queryKey: ['history', owner, planId], queryFn: () => getHistory(owner!, planId), enabled: !!owner && hasPlan, refetchInterval: 60_000 })
  // every time fresh data lands: refresh the widget, and tell the user about decisions they have not seen
  useEffect(() => { if (heap.data) pushWidget(heap.data) }, [heap.data])
  useEffect(() => { if (history.data) void notifyNewDecisions(history.data.decisions) }, [history.data])
  return { plan, plans: list, meta: plans.data ?? null, selected, select, heap, history }
}
