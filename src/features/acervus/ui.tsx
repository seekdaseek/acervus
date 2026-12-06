import { Button } from 'heroui-native/button'
import * as Linking from 'expo-linking'
import { Text, View } from 'react-native'
import type { PropsWithChildren } from 'react'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import type { Attribution } from './api'

export function Card({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View className="gap-2 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
      {title ? <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">{title}</Text> : null}
      {children}
    </View>
  )
}
export const Body = ({ children, muted }: PropsWithChildren<{ muted?: boolean }>) => (
  <Text className={muted ? 'text-sm text-neutral-500 dark:text-neutral-400' : 'text-sm text-neutral-800 dark:text-neutral-200'}>{children}</Text>
)
export const Row = ({ k, v }: { k: string; v: string }) => (
  <View className="flex-row justify-between gap-4">
    <Text className="text-sm text-neutral-500 dark:text-neutral-400">{k}</Text>
    <Text className="flex-1 text-right text-sm font-medium text-neutral-900 dark:text-neutral-50">{v}</Text>
  </View>
)
export const Big = ({ children }: PropsWithChildren) => <Text className="text-3xl font-bold text-neutral-900 dark:text-neutral-50">{children}</Text>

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
  return <View className={`rounded-xl border p-3 ${c}`}><Text className="text-sm text-neutral-900 dark:text-neutral-100">{children}</Text></View>
}

export function ConnectGate({ connect }: { connect: () => Promise<unknown> }) {
  return (
    <View className="gap-4">
      <Body>Connect your Seeker wallet to start. Nothing moves until you approve a plan.</Body>
      <WalletUiConnectButton connect={connect} size="lg">Connect Wallet</WalletUiConnectButton>
    </View>
  )
}

export const Btn = (p: { label: string; onPress: () => void; busy?: boolean; variant?: 'primary' | 'outline' | 'danger'; disabled?: boolean }) => (
  <Button variant={p.variant === 'outline' ? 'outline' : p.variant === 'danger' ? 'danger' : 'primary'} isDisabled={p.busy || p.disabled} onPress={p.onPress}>
    <Button.Label>{p.busy ? 'Working…' : p.label}</Button.Label>
  </Button>
)

import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** The four screens have no navigation header, so keep content clear of the status bar. */
export function Page({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView className="flex-1 bg-white dark:bg-black" contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  )
}
