import { Tray, Menu, nativeImage } from 'electron'
import { join } from 'path'

let tray = null
const DEFAULT_TOOLTIP = 'TimeTracker 工时记录助手'

export function createTray({ onOpen, onClockNow, onSnooze, onQuit }) {
  if (tray) return tray

  const iconPath = join(__dirname, '../../resources/icon.png')
  const icon = nativeImage.createFromPath(iconPath)
  const size = process.platform === 'darwin' ? 22 : 16
  tray = new Tray(icon.resize({ width: size, height: size }))
  tray.setToolTip(DEFAULT_TOOLTIP)

  const menu = Menu.buildFromTemplate([
    { label: '打开主面板', click: () => onOpen && onOpen() },
    { label: '立即打卡', click: () => onClockNow && onClockNow() },
    { label: '暂停提醒 15 分钟', click: () => onSnooze && onSnooze() },
    { type: 'separator' },
    { label: '退出', click: () => onQuit && onQuit() }
  ])
  tray.setContextMenu(menu)
  tray.on('click', () => onOpen && onOpen())

  return tray
}

// elapsedMs 为 null 表示当前没有进行中的打卡，恢复默认文案
export function updateTrayTooltip(elapsedMs) {
  if (!tray) return
  if (elapsedMs == null) {
    tray.setToolTip(DEFAULT_TOOLTIP)
    return
  }
  const totalMin = Math.floor(elapsedMs / 60000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  tray.setToolTip(`TimeTracker - 正在计时 ${h > 0 ? `${h}小时` : ''}${m}分钟`)
}
