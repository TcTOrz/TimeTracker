import { checkDataHealth } from '../utils/healthCheck.js'
import { applyHealthFix } from '../utils/healthFix.js'

export function register(ipcMain) {
  ipcMain.handle('health:check', () => checkDataHealth())
  ipcMain.handle('health:applyFix', (_e, payload) => {
    try {
      applyHealthFix(payload)
      return { success: true }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })
}
