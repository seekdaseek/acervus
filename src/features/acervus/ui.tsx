import * as Linking from 'expo-linking'
import { Pressable, Text, View } from 'react-native'
import type { PropsWithChildren } from 'react'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import type { Attribution, Plan } from './api'

export function Card({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View className="gap-3 rounded-3xl bg-[#F4F1EA] p-5 dark:bg-[#14171C]">
      {title ? <Text className="text-xs font-semibold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">{title}</Text> : null}
      {children}
    </View>
  )
}
export const Body = ({ children, muted }: PropsWithChildren<{ muted?: boolean }>) => (
  <Text className={muted ? 'text-[15px] leading-snug text-neutral-500 dark:text-neutral-400' : 'text-[15px] leading-snug text-neutral-800 dark:text-neutral-200'}>{children}</Text>
)
export const Row = ({ k, v }: { k: string; v: string }) => (
  <View className="flex-row justify-between gap-4">
    <Text className="text-sm text-neutral-500 dark:text-neutral-400">{k}</Text>
    <Text className="flex-1 text-right text-sm font-medium text-neutral-900 dark:text-neutral-50">{v}</Text>
  </View>
)
/** The one hero number of a screen, in the heap amber. */
export const Big = ({ children }: PropsWithChildren) => <Text className="text-[40px] font-bold leading-tight text-[#C98A1B] dark:text-[#E0A33A]">{children}</Text>

export const COLORS = { heap: '#E0A33A', buy: '#3DBE8B', skip: '#8A97A6', pull: '#E0A33A' } as const

/** Heap as bars, one per period: filled = bought, hollow = skipped, faint = still to come. */
export function HeapBars({ bought, skipped, total }: { bought: number; skipped: number; total: number }) {
  const n = Math.max(total, bought + skipped, 1)
  const cells = Array.from({ length: Math.min(n, 52) }, (_, i) => (i < bought + skipped ? (i < bought ? 'bought' : 'skipped') : 'left'))
  // order: decisions are interleaved in time, but the bar shows counts, so bought first then skipped
  return (
    <View accessibilityLabel={`${bought} bought, ${skipped} skipped, ${Math.max(n - bought - skipped, 0)} to come`} className="flex-row flex-wrap items-end gap-1">
      {cells.map((c, i) => (
        <View key={i} style={{ width: 10, height: c === 'bought' ? 28 : 18, borderRadius: 4, borderWidth: c === 'skipped' ? 2 : 0, borderColor: COLORS.skip, backgroundColor: c === 'bought' ? COLORS.heap : c === 'left' ? 'rgba(138,151,166,0.25)' : 'transparent' }} />
      ))}
    </View>
  )
}

export function Chip({ kind }: { kind: 'buy' | 'pull' | 'skip' }) {
  const label = kind === 'buy' ? 'BUY' : kind === 'pull' ? 'PULL' : 'SKIP'
  const color = COLORS[kind]
  return (
    <View style={{ backgroundColor: color + '26', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ color, fontSize: 12, fontWeight: '700', letterSpacing: 1 }}>{label}</Text>
    </View>
  )
}

export function Attrib({ a }: { a?: Attribution }) {
  const x = a ?? { text: 'Data by CoinGecko', url: 'https://www.coingecko.com/en/api' }
  return (
    <Text accessibilityRole="link" className="text-xs text-blue-600 underline dark:text-blue-400" onPress={() => void Linking.openURL(x.url)}>
      {x.text}
    </Text>
  )
}

export function Notice({ tone, children }: PropsWithChildren<{ tone: 'warn' | 'error' | 'info' }>) {
  const c = tone === 'error' ? 'border-red-400 bg-red-50 dark:bg-red-950' : tone === 'warn' ? 'border-amber-400 bg-amber-50 dark:bg-amber-950' : 'border-blue-300 bg-blue-50 dark:bg-blue-950'
  return <View className={`rounded-2xl border p-4 ${c}`}><Text className="text-sm text-neutral-900 dark:text-neutral-100">{children}</Text></View>
}

export function ConnectGate({ connect }: { connect: () => Promise<unknown> }) {
  return (
    <View className="gap-4">
      <Body>Connect your Seeker wallet to start. Nothing moves until you approve a plan.</Body>
      <WalletUiConnectButton connect={connect} size="lg">Connect Wallet</WalletUiConnectButton>
    </View>
  )
}

export const Btn = (p: { label: string; onPress: () => void; busy?: boolean; variant?: 'primary' | 'outline' | 'danger'; disabled?: boolean }) => {
  const off = p.busy || p.disabled
  const v = p.variant ?? 'primary'
  const box = v === 'primary' ? 'bg-[#C98A1B] dark:bg-[#E0A33A]' : v === 'danger' ? 'bg-[#C0392B]/10' : 'bg-black/5 dark:bg-white/10'
  const txt = v === 'primary' ? 'text-white dark:text-black' : v === 'danger' ? 'text-[#C0392B] dark:text-[#FF7A6B]' : 'text-neutral-900 dark:text-neutral-50'
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off }} disabled={off} onPress={p.onPress} className={`min-h-[52px] items-center justify-center rounded-2xl px-5 ${box} ${off ? 'opacity-50' : ''}`}>
      <Text className={`text-base font-semibold ${txt}`}>{p.busy ? 'Working…' : p.label}</Text>
    </Pressable>
  )
}

import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** The four screens have no navigation header, so keep content clear of the status bar. */
export function Page({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView className="flex-1 bg-white dark:bg-[#0B0D10]" contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  )
}

/** Chips to switch between a wallet's plans; renders nothing for a single plan. */
export function PlanPicker({ plans, selected, onSelect }: { plans: Plan[]; selected: Plan | null; onSelect: (id: number) => void }) {
  if (plans.length < 2) return null
  return (
    <View className="flex-row gap-2">
      {plans.map((p, i) => {
        const on = p.id === selected?.id
        return (
          <Pressable key={p.id} accessibilityRole="button" onPress={() => onSelect(p.id)}
            className={`flex-1 rounded-2xl px-3 py-2 ${on ? 'bg-[#C98A1B] dark:bg-[#E0A33A]' : 'bg-black/5 dark:bg-white/10'}`}>
            <Text className={`text-center text-sm font-semibold ${on ? 'text-white dark:text-black' : 'text-neutral-700 dark:text-neutral-200'}`}>Plan {i + 1} · {p.token} {p.weeklyUsdc}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
