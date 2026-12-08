import * as projectsIpc from './projects.js'
import * as tagsIpc from './tags.js'
import * as versionsIpc from './versions.js'
import * as entriesIpc from './entries.js'
import * as settingsIpc from './settings.js'
import * as statsIpc from './stats.js'
import * as exportIpc from './export.js'
import * as reminderIpc from './reminder.js'
import * as windowIpc from './window.js'
import * as healthIpc from './health.js'
import * as shortcutsIpc from './shortcuts.js'
import * as storageIpc from './storage.js'
import * as backupIpc from './backup.js'
import * as appIpc from './app.js'
import * as aiSummaryIpc from './aiSummary.js'
import * as aiHealthFixIpc from './aiHealthFix.js'
import * as aiChatIpc from './aiChat.js'
import * as aiCatalogIpc from './aiCatalog.js'

export function registerAllIpc(ipcMain, context = {}) {
  projectsIpc.register(ipcMain)
  tagsIpc.register(ipcMain)
  versionsIpc.register(ipcMain)
  entriesIpc.register(ipcMain)
  settingsIpc.register(ipcMain, context)
  statsIpc.register(ipcMain)
  exportIpc.register(ipcMain)
  reminderIpc.register(ipcMain, context)
  windowIpc.register(ipcMain)
  healthIpc.register(ipcMain)
  shortcutsIpc.register(ipcMain)
  storageIpc.register(ipcMain)
  backupIpc.register(ipcMain)
  appIpc.register(ipcMain)
  aiSummaryIpc.register(ipcMain)
  aiHealthFixIpc.register(ipcMain)
  aiChatIpc.register(ipcMain)
  aiCatalogIpc.register(ipcMain)
}
