import { app } from 'electron'
import path from 'path'
import fs from 'fs'
import { v4 as uuidv4 } from 'uuid'
import { JsonFile } from './jsonStore.js'

const DEFAULT_PROJECTS = {
  version: 1,
  list: [
    { id: uuidv4(), name: '金赛项目', color: '#1677ff', archived: false, estimatedHours: null, createdAt: Date.now() },
    { id: uuidv4(), name: '诺和诺德', color: '#faad14', archived: false, estimatedHours: null, createdAt: Date.now() }
  ]
}

const DEFAULT_TAGS = {
  version: 1,
  list: [
    { id: uuidv4(), name: '开发', color: '#52c41a', isBuiltin: true, archived: false },
    { id: uuidv4(), name: '开会', color: '#fa8c16', isBuiltin: true, archived: false },
    { id: uuidv4(), name: '测试', color: '#722ed1', isBuiltin: true, archived: false },
    { id: uuidv4(), name: '摸鱼', color: '#8c8c8c', isBuiltin: true, archived: false },
    { id: uuidv4(), name: '休假', color: '#13c2c2', isBuiltin: true, archived: false }
  ]
}

const DEFAULT_VERSIONS = {
  version: 1,
  list: []
}

const DEFAULT_ENTRIES = {
  version: 1,
  list: []
}

// AI 复盘摘要的生成结果缓存，key 为 `${start}_${end}`，避免同一周期重复调用 API 产生额外费用
const DEFAULT_AI_SUMMARIES = {
  version: 1,
  byKey: {}
}

const DEFAULT_SETTINGS = {
  version: 1,
  reminder: {
    enabled: true,
    mode: 'interval', // 'interval' | 'fixedTimes'
    intervalMinutes: 60,
    fixedTimes: ['10:00', '14:00', '17:00'],
    quietHours: [
      { start: '12:00', end: '13:30' },
      { start: '18:00', end: '23:59' }
    ]
  },
  // 休息时间段：与提醒的免打扰时段是两套独立配置，这里配置的时间会从工时统计/导出中自动扣除
  restPeriods: [{ start: '12:00', end: '13:30' }],
  activeEntryId: null,
  lastExportMonth: null,
  lastExportRange: null,
  // 全局打卡快捷键（Electron accelerator 格式），为 null 表示关闭
  globalShortcut: 'CommandOrControl+Alt+S',
  darkMode: false,
  // 空闲检测：计时中若无操作超过 thresholdMinutes，弹窗提示扣除空闲时间或结束打卡
  idleDetection: {
    enabled: true,
    thresholdMinutes: 5
  },
  // AI 复盘摘要功能的 Claude API Key；只在主进程读取使用，返回给渲染层时会被 settings.js 脱敏
  aiSummary: {
    apiKey: '',
    // 外部 JSON 配置文件路径（可选）：文件里可放 { "apiKey": "...", "baseURL": "..." }，
    // 留空 apiKey 时会从这个文件读取，便于复用已有的密钥文件而不必把明文 Key 存进本应用
    configFilePath: '',
    // 开启后，首页会把本次发给 Claude 的完整提示词展示出来，便于核对/调试
    showPrompt: false
  }
}

// 自定义数据目录的指针文件：必须放在固定不变的 userData 根目录下（而不是可被改到别处的 data 目录里），
// 否则下次启动时无从得知该去哪里找这个指针本身
function storageConfigPath() {
  return path.join(app.getPath('userData'), 'storage-config.json')
}

function readStorageConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(storageConfigPath(), 'utf-8'))
    return parsed && typeof parsed.dataDir === 'string' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStorageConfig(config) {
  fs.writeFileSync(storageConfigPath(), JSON.stringify(config, null, 2), 'utf-8')
}

function defaultDataDir() {
  return path.join(app.getPath('userData'), 'data')
}

function dataDir() {
  return readStorageConfig().dataDir || defaultDataDir()
}

const DATA_FILE_NAMES = ['projects.json', 'tags.json', 'versions.json', 'entries.json', 'settings.json']

// 把现有数据文件迁移到新目录（目标目录下已存在的同名文件视为已有数据，不覆盖），并把新目录地址
// 持久化下来，下次启动（调用方负责触发重启）时 dataDir() 会读取到新位置
function changeDataDir(newDir) {
  const oldDir = dataDir()
  const resolvedNew = path.resolve(newDir)
  if (resolvedNew === path.resolve(oldDir)) return
  fs.mkdirSync(resolvedNew, { recursive: true })
  for (const name of DATA_FILE_NAMES) {
    const src = path.join(oldDir, name)
    const dest = path.join(resolvedNew, name)
    if (fs.existsSync(src) && !fs.existsSync(dest)) {
      fs.copyFileSync(src, dest)
    }
  }
  writeStorageConfig({ dataDir: resolvedNew })
}

export const store = {
  projects: null,
  tags: null,
  versions: null,
  entries: null,
  settings: null,
  aiSummaries: null,
  init() {
    const dir = dataDir()
    this.projects = new JsonFile(path.join(dir, 'projects.json'), DEFAULT_PROJECTS)
    this.tags = new JsonFile(path.join(dir, 'tags.json'), DEFAULT_TAGS)
    this.versions = new JsonFile(path.join(dir, 'versions.json'), DEFAULT_VERSIONS)
    this.entries = new JsonFile(path.join(dir, 'entries.json'), DEFAULT_ENTRIES)
    this.settings = new JsonFile(path.join(dir, 'settings.json'), DEFAULT_SETTINGS)
    // 缓存文件，不纳入 DATA_FILE_NAMES/备份范围：丢失了直接重新生成即可，不是需要保护的用户数据
    this.aiSummaries = new JsonFile(path.join(dir, 'aiSummaries.json'), DEFAULT_AI_SUMMARIES)
  },
  // 立即落盘所有防抖中的写入，退出前调用以避免最后一次改动丢失
  flushAll() {
    for (const file of [this.projects, this.tags, this.versions, this.entries, this.settings, this.aiSummaries]) {
      file?.flushNow()
    }
  }
}

export { dataDir, defaultDataDir, changeDataDir }
