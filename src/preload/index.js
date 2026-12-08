import { contextBridge, ipcRenderer } from 'electron'

const api = {
  entries: {
    list: (filter) => ipcRenderer.invoke('entries:list', filter),
    create: (payload) => ipcRenderer.invoke('entries:create', payload),
    update: (id, patch) => ipcRenderer.invoke('entries:update', { id, patch }),
    delete: (id) => ipcRenderer.invoke('entries:delete', id),
    restore: (id) => ipcRenderer.invoke('entries:restore', id),
    purge: (id) => ipcRenderer.invoke('entries:purge', id),
    batchDelete: (ids) => ipcRenderer.invoke('entries:batchDelete', ids),
    batchRestore: (ids) => ipcRenderer.invoke('entries:batchRestore', ids),
    batchPurge: (ids) => ipcRenderer.invoke('entries:batchPurge', ids),
    listDeleted: () => ipcRenderer.invoke('entries:listDeleted'),
    clockStart: (payload) => ipcRenderer.invoke('entries:clockStart', payload),
    clockSwitch: (payload) => ipcRenderer.invoke('entries:clockSwitch', payload),
    clockStop: (opts) => ipcRenderer.invoke('entries:clockStop', opts),
    deductIdle: (idleStartAt) => ipcRenderer.invoke('entries:deductIdle', idleStartAt),
    getActive: () => ipcRenderer.invoke('entries:getActive'),
    getLast: () => ipcRenderer.invoke('entries:getLast'),
    onChanged: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('entries:changed', listener)
      return () => ipcRenderer.removeListener('entries:changed', listener)
    }
  },
  projects: {
    list: (filter) => ipcRenderer.invoke('projects:list', filter),
    create: (payload) => ipcRenderer.invoke('projects:create', payload),
    update: (id, patch) => ipcRenderer.invoke('projects:update', { id, patch }),
    delete: (id) => ipcRenderer.invoke('projects:delete', id)
  },
  tags: {
    list: (filter) => ipcRenderer.invoke('tags:list', filter),
    create: (payload) => ipcRenderer.invoke('tags:create', payload),
    update: (id, patch) => ipcRenderer.invoke('tags:update', { id, patch }),
    delete: (id) => ipcRenderer.invoke('tags:delete', id)
  },
  versions: {
    list: (filter) => ipcRenderer.invoke('versions:list', filter),
    create: (payload) => ipcRenderer.invoke('versions:create', payload),
    update: (id, patch) => ipcRenderer.invoke('versions:update', { id, patch }),
    delete: (id) => ipcRenderer.invoke('versions:delete', id)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch)
  },
  aiSummary: {
    generate: (payload) => ipcRenderer.invoke('ai-summary:generate', payload),
    generateSearch: (payload) => ipcRenderer.invoke('ai-summary:generateSearch', payload),
    generateDay: (payload) => ipcRenderer.invoke('ai-summary:generateDay', payload),
    generateReport: (payload) => ipcRenderer.invoke('ai-summary:generateReport', payload),
    polishNote: (payload) => ipcRenderer.invoke('ai-summary:polishNote', payload),
    parseSearchQuery: (payload) => ipcRenderer.invoke('ai-summary:parseSearchQuery', payload),
    parseEntryDraft: (payload) => ipcRenderer.invoke('ai-summary:parseEntryDraft', payload),
    suggestHealthFix: (payload) => ipcRenderer.invoke('ai-summary:suggestHealthFix', payload),
    pickConfigFile: () => ipcRenderer.invoke('ai-summary:pickConfigFile'),
    onChunk: (callback) => {
      const listener = (_e, text) => callback(text)
      ipcRenderer.on('ai-summary:chunk', listener)
      return () => ipcRenderer.removeListener('ai-summary:chunk', listener)
    }
  },
  aiChat: {
    ask: (payload) => ipcRenderer.invoke('ai-chat:ask', payload),
    onProgress: (callback) => {
      const listener = (_e, label) => callback(label)
      ipcRenderer.on('ai-chat:progress', listener)
      return () => ipcRenderer.removeListener('ai-chat:progress', listener)
    }
  },
  aiCatalog: {
    parseDraft: (payload) => ipcRenderer.invoke('ai-catalog:parseDraft', payload),
    applyDraft: (payload) => ipcRenderer.invoke('ai-catalog:applyDraft', payload)
  },
  stats: {
    getDaily: (date) => ipcRenderer.invoke('stats:getDaily', date),
    getRange: (start, end) => ipcRenderer.invoke('stats:getRange', { start, end })
  },
  reminder: {
    respond: (choice) => ipcRenderer.invoke('reminder:respond', choice),
    getContext: () => ipcRenderer.invoke('reminder:getContext')
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('window:maximizeToggle'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onMaximizedChange: (callback) => {
      const listener = (_e, isMax) => callback(isMax)
      ipcRenderer.on('window:maximizedChange', listener)
      return () => ipcRenderer.removeListener('window:maximizedChange', listener)
    }
  },
  exportToExcel: (payload) => ipcRenderer.invoke('export:toExcel', payload),
  exportSearchResults: (rows) => ipcRenderer.invoke('export:searchResults', rows),
  health: {
    check: () => ipcRenderer.invoke('health:check'),
    applyFix: (payload) => ipcRenderer.invoke('health:applyFix', payload)
  },
  shortcuts: {
    update: (accelerator) => ipcRenderer.invoke('shortcuts:update', accelerator)
  },
  storage: {
    getInfo: () => ipcRenderer.invoke('storage:getInfo'),
    pickDirectory: () => ipcRenderer.invoke('storage:pickDirectory'),
    changeDataDir: (dir) => ipcRenderer.invoke('storage:changeDataDir', dir),
    resetDataDir: () => ipcRenderer.invoke('storage:resetDataDir')
  },
  backup: {
    export: () => ipcRenderer.invoke('backup:export'),
    pickFile: () => ipcRenderer.invoke('backup:pickFile'),
    import: (filePath) => ipcRenderer.invoke('backup:import', filePath)
  },
  app: {
    getLoginItemSettings: () => ipcRenderer.invoke('app:getLoginItemSettings'),
    setLoginItemSettings: (openAtLogin) => ipcRenderer.invoke('app:setLoginItemSettings', openAtLogin)
  },
  idle: {
    onDetected: (callback) => {
      const listener = (_e, ctx) => callback(ctx)
      ipcRenderer.on('idle:detected', listener)
      return () => ipcRenderer.removeListener('idle:detected', listener)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
