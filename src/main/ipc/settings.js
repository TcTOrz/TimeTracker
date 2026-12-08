import { store } from '../store/index.js'

// aiSummary.apiKey 是密钥，返回给渲染层前替换成 hasApiKey 布尔值，渲染层无法再读回原始明文
function maskSettings(data) {
  const { aiSummary, ...rest } = data
  return {
    ...rest,
    aiSummary: {
      hasApiKey: Boolean(aiSummary && aiSummary.apiKey),
      configFilePath: aiSummary?.configFilePath || '',
      showPrompt: Boolean(aiSummary && aiSummary.showPrompt)
    }
  }
}

export function getSettings() {
  // 兼容升级前没有 restPeriods 字段的旧数据，自愈为空数组（不默认扣除任何时间）
  if (store.settings.data.restPeriods === undefined) {
    store.settings.data.restPeriods = []
    store.settings.scheduleFlush()
  }
  // 兼容升级前没有 globalShortcut 字段的旧数据，自愈为默认快捷键
  if (store.settings.data.globalShortcut === undefined) {
    store.settings.data.globalShortcut = 'CommandOrControl+Alt+S'
    store.settings.scheduleFlush()
  }
  // 兼容升级前没有 darkMode 字段的旧数据，自愈为浅色
  if (store.settings.data.darkMode === undefined) {
    store.settings.data.darkMode = false
    store.settings.scheduleFlush()
  }
  // 兼容升级前没有 idleDetection 字段的旧数据，自愈为默认开启 + 5 分钟阈值
  if (store.settings.data.idleDetection === undefined) {
    store.settings.data.idleDetection = { enabled: true, thresholdMinutes: 5 }
    store.settings.scheduleFlush()
  }
  // 兼容升级前没有 aiSummary 字段的旧数据，自愈为空 Key（功能默认关闭，不影响现有用户）
  if (store.settings.data.aiSummary === undefined) {
    store.settings.data.aiSummary = { apiKey: '', configFilePath: '', showPrompt: false }
    store.settings.scheduleFlush()
  } else {
    if (store.settings.data.aiSummary.configFilePath === undefined) {
      store.settings.data.aiSummary.configFilePath = ''
      store.settings.scheduleFlush()
    }
    if (store.settings.data.aiSummary.showPrompt === undefined) {
      store.settings.data.aiSummary.showPrompt = false
      store.settings.scheduleFlush()
    }
  }
  return maskSettings(store.settings.data)
}

export function updateSettings(patch) {
  const current = store.settings.data
  if (patch.reminder) {
    current.reminder = { ...current.reminder, ...patch.reminder }
  }
  if (patch.restPeriods) {
    current.restPeriods = patch.restPeriods
  }
  if (patch.lastExportMonth !== undefined) {
    current.lastExportMonth = patch.lastExportMonth
  }
  if (patch.darkMode !== undefined) {
    current.darkMode = !!patch.darkMode
  }
  if (patch.idleDetection) {
    current.idleDetection = { ...current.idleDetection, ...patch.idleDetection }
  }
  if (patch.aiSummary) {
    const next = { ...current.aiSummary }
    if (typeof patch.aiSummary.apiKey === 'string') {
      next.apiKey = patch.aiSummary.apiKey.trim()
    }
    if (typeof patch.aiSummary.configFilePath === 'string') {
      next.configFilePath = patch.aiSummary.configFilePath.trim()
    }
    if (typeof patch.aiSummary.showPrompt === 'boolean') {
      next.showPrompt = patch.aiSummary.showPrompt
    }
    current.aiSummary = next
  }
  store.settings.scheduleFlush()
  return maskSettings(current)
}

export function register(ipcMain, context = {}) {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', (_e, patch) => {
    const result = updateSettings(patch)
    if (context.onSettingsChanged) context.onSettingsChanged(result)
    return result
  })
}
