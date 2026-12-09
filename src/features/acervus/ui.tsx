import * as Linking from 'expo-linking'
import { Pressable, Text, View } from 'react-native'
import type { PropsWithChildren } from 'react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Attribution, Plan } from './api'
import { getHealth } from './api'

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

export function Chip({ kind }: { kind: 'buy' | 'pull' | 'skip' }) {
  const label = kind === 'buy' ? 'BUY' : kind === 'pull' ? 'TEST BUY' : 'SKIP'
  const color = COLORS[kind]
  return (
    <View style={{ backgroundColor: color + '26', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ color, fontSize: 12, fontWeight: '700', letterSpacing: 1 }}>{label}</Text>
    </View>
  )
}

export function Attrib({ a }: { a?: Attribution }) {
  const x = a ?? { text: 'Data provided by CoinGecko', url: 'https://www.coingecko.com' }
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
      <Btn label="Connect wallet" onPress={() => { void connect().catch(() => undefined) }} />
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

/** Slim top line: the wordmark, and on devnet a small tappable chip instead of a warning card. */
export function Header() {
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, staleTime: 60_000 })
  const [open, setOpen] = useState(false)
  const devnet = health.data?.network === 'devnet'
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold tracking-wide text-neutral-900 dark:text-neutral-50">acervus</Text>
        {devnet ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Devnet: test network" onPress={() => setOpen((x) => !x)}
            className="rounded-full border border-[#C98A1B] px-3 py-1 dark:border-[#E0A33A]">
            <Text className="text-xs font-bold tracking-widest text-[#C98A1B] dark:text-[#E0A33A]">DEVNET</Text>
          </Pressable>
        ) : null}
      </View>
      {devnet && open ? <Body muted>Test network, test token ({health.data?.stable.symbol}), no real money. Buys move the test token into a stash account; nothing is swapped.</Body> : null}
    </View>
  )
}

/** A card whose body opens on tap. */
export function Collapsible({ title, children }: PropsWithChildren<{ title: string }>) {
  const [open, setOpen] = useState(false)
  return (
    <View className="gap-3 rounded-3xl bg-[#F4F1EA] p-5 dark:bg-[#14171C]">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((x) => !x)} className="flex-row items-center justify-between">
        <Text className="flex-1 text-base font-semibold text-neutral-900 dark:text-neutral-50">{title}</Text>
        <Text className="text-lg text-neutral-500 dark:text-neutral-400">{open ? '–' : '+'}</Text>
      </Pressable>
      {open ? <View className="gap-3">{children}</View> : null}
    </View>
  )
}

/** The screens have no navigation header, so keep content clear of the status bar. */
export function Page({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView className="flex-1 bg-white dark:bg-[#0B0D10]" contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
      <Header />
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
