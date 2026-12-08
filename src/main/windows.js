import { BrowserWindow, screen, nativeImage } from 'electron'
import { join } from 'path'

let mainWindow = null
let reminderWindow = null
let quitting = false

const iconPath = join(__dirname, '../../resources/icon.png')

export function setQuitting(value) {
  quitting = value
}

export function getMainWindow() {
  return mainWindow
}

export function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show()
    mainWindow.focus()
    return mainWindow
  }

  mainWindow = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 860,
    minHeight: 600,
    show: false,
    frame: false,
    icon: nativeImage.createFromPath(iconPath),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.on('maximize', () => {
    if (!mainWindow.isDestroyed()) mainWindow.webContents.send('window:maximizedChange', true)
  })
  mainWindow.on('unmaximize', () => {
    if (!mainWindow.isDestroyed()) mainWindow.webContents.send('window:maximizedChange', false)
  })

  // 点关闭按钮只是隐藏到托盘，真正退出走托盘菜单的"退出"
  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      mainWindow.hide()
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

export function createReminderWindow() {
  if (reminderWindow && !reminderWindow.isDestroyed()) {
    reminderWindow.show()
    reminderWindow.focus()
    return reminderWindow
  }

  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize
  // 窗口比卡片本身大一圈，多出的透明边距用来放卡片的投影，避免卡片贴着屏幕边缘显得生硬
  const shadowMargin = 16
  const cardWidth = 340
  const cardHeight = 280
  const winWidth = cardWidth + shadowMargin * 2
  const winHeight = cardHeight + shadowMargin * 2

  reminderWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: screenWidth - winWidth - 8,
    y: screenHeight - winHeight - 8,
    frame: false,
    transparent: true,
    hasShadow: false,
    thickFrame: false,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    icon: nativeImage.createFromPath(iconPath),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  reminderWindow.on('ready-to-show', () => {
    reminderWindow.show()
    reminderWindow.focus()
  })

  reminderWindow.on('closed', () => {
    reminderWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    reminderWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}/reminder.html`)
  } else {
    reminderWindow.loadFile(join(__dirname, '../renderer/reminder.html'))
  }

  return reminderWindow
}

export function closeReminderWindow() {
  if (reminderWindow && !reminderWindow.isDestroyed()) {
    reminderWindow.close()
  }
}

export function isReminderWindowOpen() {
  return !!(reminderWindow && !reminderWindow.isDestroyed())
}

export function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload)
    }
  }
}
