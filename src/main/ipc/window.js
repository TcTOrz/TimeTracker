import { getMainWindow } from '../windows.js'

export function register(ipcMain) {
  ipcMain.handle('window:minimize', () => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) win.minimize()
  })

  ipcMain.handle('window:maximizeToggle', () => {
    const win = getMainWindow()
    if (!win || win.isDestroyed()) return false
    if (win.isMaximized()) {
      win.unmaximize()
    } else {
      win.maximize()
    }
    return win.isMaximized()
  })

  ipcMain.handle('window:close', () => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) win.close()
  })

  ipcMain.handle('window:isMaximized', () => {
    const win = getMainWindow()
    return !!(win && !win.isDestroyed() && win.isMaximized())
  })
}
