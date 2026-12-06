// Local notifications, not push: nothing here uses FCM. The app (when opened, after "Run this week now", and from a
// periodic background task) asks the server for new decisions and posts one notification per buy or skip.
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { kv, type DecisionRow } from './api'
import { describeDecision } from './format'

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
})

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('decisions', { name: 'Buy and skip notices', importance: Notifications.AndroidImportance.DEFAULT })
  }
  const cur = await Notifications.getPermissionsAsync()
  if (cur.granted) return true
  return (await Notifications.requestPermissionsAsync()).granted
}

/** Posts a notification for every decision newer than the last one we told the user about. The first call only seeds the marker. */
export async function notifyNewDecisions(decisions: DecisionRow[]): Promise<number> {
  const top = decisions.reduce((m, d) => Math.max(m, d.id), 0)
  const seen = kv.getNumber('lastNotifiedDecision')
  if (seen === undefined) { kv.set('lastNotifiedDecision', top); return 0 }
  const fresh = decisions.filter((d) => d.id > seen).sort((a, b) => a.id - b.id)
  if (!fresh.length) return 0
  if (!(await ensureNotificationPermission())) { kv.set('lastNotifiedDecision', top); return 0 }
  for (const d of fresh) {
    const t = describeDecision(d)
    await Notifications.scheduleNotificationAsync({ content: { title: t.title, body: t.body }, trigger: Platform.OS === 'android' ? { channelId: 'decisions' } : null })
  }
  kv.set('lastNotifiedDecision', top)
  return fresh.length
}
