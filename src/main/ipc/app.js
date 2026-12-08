import { app } from 'electron'

export function register(ipcMain) {
  ipcMain.handle('app:getLoginItemSettings', () => app.getLoginItemSettings())
  ipcMain.handle('app:setLoginItemSettings', (_e, openAtLogin) => {
    app.setLoginItemSettings({ openAtLogin })
    return app.getLoginItemSettings()
  })
}
