import fs from 'fs'
import path from 'path'
import dayjs from 'dayjs'
import { app, dialog } from 'electron'
import { store, dataDir } from '../store/index.js'
import { getMainWindow } from '../windows.js'

const BACKUP_VERSION = 1
const DATA_FILES = {
  projects: 'projects.json',
  tags: 'tags.json',
  versions: 'versions.json',
  entries: 'entries.json',
  settings: 'settings.json'
}

function buildBackupPayload() {
  return {
    backupVersion: BACKUP_VERSION,
    exportedAt: dayjs().format('YYYY-MM-DD HH:mm:ss'),
    projects: store.projects.data,
    tags: store.tags.data,
    versions: store.versions.data,
    entries: store.entries.data,
    settings: store.settings.data
  }
}

function isValidBackup(payload) {
  if (!payload || typeof payload !== 'object') return false
  if (typeof payload.backupVersion !== 'number') return false
  for (const key of ['projects', 'tags', 'versions', 'entries']) {
    if (!Array.isArray(payload[key]?.list)) return false
  }
  return Boolean(payload.settings && typeof payload.settings === 'object')
}

export async function exportBackup() {
  store.flushAll()
  const payload = buildBackupPayload()

  const win = getMainWindow()
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '导出数据备份',
    defaultPath: `timetracker-备份-${dayjs().format('YYYYMMDD-HHmmss')}.json`,
    filters: [{ name: 'JSON 文件', extensions: ['json'] }]
  })
  if (canceled || !filePath) return { success: false, canceled: true }

  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8')
  return { success: true, path: filePath }
}

export async function pickBackupFile() {
  const win = getMainWindow()
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '选择备份文件',
    properties: ['openFile'],
    filters: [{ name: 'JSON 文件', extensions: ['json'] }]
  })
  if (canceled || !filePaths.length) return null
  return filePaths[0]
}

export async function importBackup(filePath) {
  let payload
  try {
    payload = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  } catch {
    return { success: false, error: '无法读取或解析该文件，请确认是有效的备份JSON文件' }
  }
  if (!isValidBackup(payload)) {
    return { success: false, error: '备份文件格式不正确或已损坏' }
  }

  store.flushAll()

  // 导入前对当前数据做一次快照，防止备份文件有问题导致数据不可挽回
  const dir = dataDir()
  const snapshotDir = path.join(dir, `pre-import-backup-${dayjs().format('YYYYMMDD-HHmmss')}`)
  fs.mkdirSync(snapshotDir, { recursive: true })
  for (const name of Object.values(DATA_FILES)) {
    const src = path.join(dir, name)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(snapshotDir, name))
  }

  for (const [key, name] of Object.entries(DATA_FILES)) {
    fs.writeFileSync(path.join(dir, name), JSON.stringify(payload[key], null, 2), 'utf-8')
  }

  app.relaunch()
  app.exit(0)
}

export function register(ipcMain) {
  ipcMain.handle('backup:export', () => exportBackup())
  ipcMain.handle('backup:pickFile', () => pickBackupFile())
  ipcMain.handle('backup:import', (_e, filePath) => importBackup(filePath))
}
