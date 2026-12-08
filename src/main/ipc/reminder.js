import { clockStart, getLastWorkEntry } from './entries.js'
import { listProjects } from './projects.js'
import { listVersions } from './versions.js'
import { closeReminderWindow } from '../windows.js'

// choice: { action: 'reuse' | 'break' | 'leave' | 'custom' | 'dismiss', projectId, tagId, versionId, note, type }
export function register(ipcMain, context = {}) {
  ipcMain.handle('reminder:getContext', () => {
    const lastWorkEntry = getLastWorkEntry()
    let lastProjectName = null
    let lastVersionName = null
    if (lastWorkEntry) {
      const project = listProjects({ includeArchived: true }).find((p) => p.id === lastWorkEntry.projectId)
      lastProjectName = project ? project.name : null
      if (lastWorkEntry.versionId) {
        const version = listVersions({ includeArchived: true }).find((v) => v.id === lastWorkEntry.versionId)
        lastVersionName = version ? version.name : null
      }
    }
    return { lastWorkEntry, lastProjectName, lastVersionName }
  })

  ipcMain.handle('reminder:respond', (_e, choice) => {
    let result = null
    if (choice.action === 'reuse') {
      const last = getLastWorkEntry()
      if (last) {
        result = clockStart({ projectId: last.projectId, tagId: last.tagId, versionId: last.versionId, type: 'work' })
      }
    } else if (choice.action === 'break') {
      result = clockStart({ type: 'break' })
    } else if (choice.action === 'leave') {
      result = clockStart({ type: 'leave' })
    } else if (choice.action === 'custom') {
      result = clockStart({
        projectId: choice.projectId,
        tagId: choice.tagId,
        versionId: choice.versionId,
        note: choice.note,
        type: choice.type || 'work'
      })
    }

    if (context.scheduler) context.scheduler.clearAutoDismiss()
    closeReminderWindow()
    return result
  })
}
