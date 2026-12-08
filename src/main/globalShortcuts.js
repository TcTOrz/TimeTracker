import { globalShortcut, Notification } from 'electron'
import { clockStart, clockStop, getActiveEntry, getLastWorkEntry } from './ipc/entries.js'

function notify(body) {
  new Notification({ title: 'TimeTracker', body }).show()
}

function handleToggle() {
  const active = getActiveEntry()
  if (active) {
    clockStop()
    notify('已结束打卡')
    return
  }
  const last = getLastWorkEntry()
  if (!last) {
    notify('没有可沿用的历史项目，请先打开应用选择项目打卡')
    return
  }
  clockStart({ projectId: last.projectId, tagId: last.tagId, versionId: last.versionId, type: 'work' })
  notify('已开始打卡（沿用上次项目）')
}

// 应用（可能来自用户在设置里自定义的）快捷键：先清空旧注册，再注册新的。accelerator 为空表示关闭快捷键。
// 返回是否成功，便于设置页在注册失败（通常是被其他程序占用）时提示用户并回退显示。
export function applyGlobalShortcut(accelerator) {
  globalShortcut.unregisterAll()
  if (!accelerator) return true
  const ok = globalShortcut.register(accelerator, handleToggle)
  if (!ok) console.warn(`全局快捷键 ${accelerator} 注册失败，可能已被其他程序占用`)
  return ok
}

export function unregisterGlobalShortcuts() {
  globalShortcut.unregisterAll()
}
