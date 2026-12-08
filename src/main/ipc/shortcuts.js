import { store } from '../store/index.js'
import { applyGlobalShortcut } from '../globalShortcuts.js'

export function updateGlobalShortcut(accelerator) {
  const previous = store.settings.data.globalShortcut
  const next = accelerator || null
  const ok = applyGlobalShortcut(next)
  if (ok) {
    store.settings.data.globalShortcut = next
    store.settings.scheduleFlush()
    return { success: true, accelerator: next }
  }
  // 新快捷键注册失败（通常是被其他程序占用），恢复旧快捷键的注册，避免旧配置被静默清空
  applyGlobalShortcut(previous)
  return { success: false, accelerator: previous }
}

export function register(ipcMain) {
  ipcMain.handle('shortcuts:update', (_e, accelerator) => updateGlobalShortcut(accelerator))
}
