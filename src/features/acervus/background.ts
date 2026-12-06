// Periodic background check (WorkManager, at best every 15 min, whenever Android allows): fetch new decisions, notify, refresh the widget.
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { getHeap, getHistory, kv } from './api'
import { notifyNewDecisions } from './notify'
import { pushWidget } from './widget'

export const TASK = 'acervus-decisions'

TaskManager.defineTask(TASK, async () => {
  try {
    const owner = kv.getString('owner')
    if (!owner) return BackgroundTask.BackgroundTaskResult.Success
    await notifyNewDecisions((await getHistory(owner)).decisions)
    pushWidget(await getHeap(owner))
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function registerBackgroundCheck() {
  try {
    if (!(await TaskManager.isTaskRegisteredAsync(TASK))) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 })
  } catch { /* background tasks unavailable: the app still checks when opened */ }
}
