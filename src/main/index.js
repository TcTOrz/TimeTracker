import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import { store } from './store/index.js'
import { createMainWindow, setQuitting, getMainWindow, broadcast } from './windows.js'
import { createTray, updateTrayTooltip } from './tray.js'
import { ReminderScheduler } from './reminderScheduler.js'
import { ActivityMonitor } from './activityMonitor.js'
import { registerAllIpc } from './ipc/index.js'
import { getActiveEntry } from './ipc/entries.js'
import { getSettings } from './ipc/settings.js'
import { applyGlobalShortcut, unregisterGlobalShortcuts } from './globalShortcuts.js'

const gotLock = app.requestSingleInstanceLock()

if (!gotLock) {
  app.quit()
} else {
  let activityMonitor = null

  app.on('second-instance', () => {
    const win = getMainWindow()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    } else {
      createMainWindow()
    }
  })

  app.whenReady().then(() => {
    try {
      store.init()
    } catch (err) {
      // 数据文件无法读取（如权限问题），直接静默重置风险更大，宁可明确告知用户后退出
      dialog.showErrorBox('数据加载失败', `无法读取本地数据文件，应用将退出。\n\n${err.message}`)
      app.quit()
      return
    }

    const scheduler = new ReminderScheduler(() => store.settings.data.reminder)
    scheduler.start()

    registerAllIpc(ipcMain, {
      scheduler,
      onSettingsChanged: () => scheduler.recalculate()
    })

    // 若上次有未结束的打卡记录，直接保留现状，由渲染层通过 entries:getActive 恢复UI
    getActiveEntry()

    createMainWindow()
    applyGlobalShortcut(getSettings().globalShortcut)
    createTray({
      onOpen: () => createMainWindow(),
      onClockNow: () => createMainWindow(),
      onSnooze: () => scheduler.snooze(15),
      onQuit: () => {
        setQuitting(true)
        scheduler.stop()
        activityMonitor?.stop()
        unregisterGlobalShortcuts()
        app.quit()
      }
    })

    // 空闲检测复用主窗口：窗口关闭只是 hide()，渲染层仍存活，事件照常接收
    activityMonitor = new ActivityMonitor(getActiveEntry, {
      onTooltipUpdate: updateTrayTooltip,
      onIdleDetected: (ctx) => broadcast('idle:detected', ctx),
      getIdleConfig: () => store.settings.data.idleDetection
    })
    activityMonitor.start()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    // 应用常驻托盘，不随窗口关闭退出
  })

  app.on('before-quit', () => {
    // 防抖写入可能还没落盘（默认 300ms），退出前强制 flush，避免丢失最后一次改动
    store.flushAll()
    activityMonitor?.stop()
    // unregisterAll() 重复调用是安全空操作，双重保险避免遗漏注销路径
    unregisterGlobalShortcuts()
  })
}
