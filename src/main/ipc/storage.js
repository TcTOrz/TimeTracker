import { app, dialog } from 'electron'
import { store, dataDir, defaultDataDir, changeDataDir } from '../store/index.js'
import { getMainWindow } from '../windows.js'

export function register(ipcMain) {
  ipcMain.handle('storage:getInfo', () => {
    const current = dataDir()
    return { dataDir: current, isDefault: current === defaultDataDir() }
  })

  ipcMain.handle('storage:pickDirectory', async () => {
    const win = getMainWindow()
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
      title: '选择数据存储目录'
    })
    if (result.canceled || !result.filePaths.length) return null
    return result.filePaths[0]
  })

  ipcMain.handle('storage:changeDataDir', (_e, newDir) => {
    store.flushAll()
    changeDataDir(newDir)
    app.relaunch()
    app.exit(0)
  })

  ipcMain.handle('storage:resetDataDir', () => {
    store.flushAll()
    changeDataDir(defaultDataDir())
    app.relaunch()
    app.exit(0)
  })
}
