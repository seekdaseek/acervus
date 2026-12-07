// Periodic background check (WorkManager, at best every 15 min, whenever Android allows): fetch new decisions, notify, refresh the widget.
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { getHeap, getHistory, kv } from './api'
import { notifyNewDecisions } from './notify'
import { pushWidget } from './widget'

export const TASK = 'acervus-decisions'

// Defined at module load, and this module is imported from index.js: the headless run that WorkManager starts
// loads only the entry file, so a task defined inside a screen would not exist there.
TaskManager.defineTask(TASK, async () => {
  console.log('acervus-bg start')
  try {
    const owner = kv.getString('owner')
    if (!owner) { console.log('acervus-bg no owner stored, nothing to do'); return BackgroundTask.BackgroundTaskResult.Success }
    const fresh = await notifyNewDecisions((await getHistory(owner)).decisions)
    const widget = pushWidget(await getHeap(owner))
    console.log(`acervus-bg done notified=${fresh} widgetUpdated=${widget}`)
    return BackgroundTask.BackgroundTaskResult.Success
  } catch (e) {
    console.log(`acervus-bg failed ${e instanceof Error ? e.message : String(e)}`)
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function registerBackgroundCheck() {
  try {
    if (!(await TaskManager.isTaskRegisteredAsync(TASK))) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 })
    console.log('acervus-bg registered')
  } catch (e) { console.log(`acervus-bg register failed ${e instanceof Error ? e.message : String(e)}`) /* the app still checks when opened */ }
}
