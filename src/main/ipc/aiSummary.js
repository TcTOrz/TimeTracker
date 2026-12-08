import fs from 'fs'
import Anthropic from '@anthropic-ai/sdk'
import dayjs from 'dayjs'
import { dialog } from 'electron'
import { store } from '../store/index.js'
import { getMainWindow } from '../windows.js'
import { getRange, getDaily } from './stats.js'
import { listEntries } from './entries.js'
import { listProjects } from './projects.js'
import { listTags } from './tags.js'
import { listVersions } from './versions.js'

const MODEL = 'claude-opus-4-8'
const MAX_NOTES = 40
const NOTE_PREVIEW_LENGTH = 150

const SYSTEM_PROMPT =
  '你是一个帮用户做工时复盘的助手。只根据用户提供的统计数据和工作备注进行总结，不要编造任何数据。' +
  '输出 2~4 句连贯的中文段落，像是写给自己看的简短复盘：先概括本周期的投入情况，' +
  '再指出值得关注的异常或模式（如某个项目占比持续偏高、备注中反复出现的问题），' +
  '最后给一条具体可执行的建议。不要使用列表符号，不要输出标题，全文控制在200字以内。'

// 同一个 Key 复用 client 实例，避免每次调用都重新建连接
let cachedClient = null
let cachedKey = null

function getClient(apiKey, baseURL) {
  const cacheKey = `${apiKey}::${baseURL || ''}`
  if (cachedClient && cachedKey === cacheKey) return cachedClient
  cachedClient = new Anthropic(baseURL ? { apiKey, baseURL } : { apiKey })
  cachedKey = cacheKey
  return cachedClient
}

// 外部 JSON 配置文件（可选），可放 { "apiKey": "...", "baseURL": "...", "model": "..." }，字段均可省略
function readExternalConfig(configFilePath) {
  if (!configFilePath) return null
  let raw
  try {
    raw = fs.readFileSync(configFilePath, 'utf-8')
  } catch (err) {
    throw new Error(`读取配置文件失败：${err.message}`)
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`配置文件不是合法的 JSON：${err.message}`)
  }
}

export async function pickConfigFile() {
  const win = getMainWindow()
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '选择 Claude 配置文件（JSON）',
    properties: ['openFile'],
    filters: [{ name: 'JSON 文件', extensions: ['json'] }]
  })
  if (canceled || !filePaths.length) return null
  return filePaths[0]
}

export function indexById(list) {
  const map = {}
  for (const item of list) map[item.id] = item
  return map
}

function collectNotes(start, end) {
  const startAt = dayjs(start, 'YYYY-MM-DD').startOf('day').valueOf()
  const endAt = dayjs(end, 'YYYY-MM-DD').endOf('day').valueOf()
  const projects = indexById(listProjects({ includeArchived: true }))
  const tags = indexById(listTags({ includeArchived: true }))

  return listEntries({ startAt, endAt: endAt + 1 })
    .filter((e) => e.note && e.note.trim())
    .slice(-MAX_NOTES)
    .map((e) => {
      const projectName = e.projectId ? projects[e.projectId]?.name || '未知项目' : null
      const tagName = e.tagId ? tags[e.tagId]?.name || null : null
      const label = [projectName, tagName].filter(Boolean).join('/')
      const note = e.note.trim().slice(0, NOTE_PREVIEW_LENGTH)
      return label ? `[${label}] ${note}` : note
    })
}

function buildPrompt({ rangeLabel, start, end, stats, previousStats, notes }) {
  const lines = [`周期：${rangeLabel}（${start} 至 ${end}）`, `总工时：${stats.totalHours.toFixed(1)} 小时`]

  if (stats.byProject.length) {
    lines.push('按项目分布：')
    for (const p of stats.byProject.slice(0, 8)) {
      lines.push(`- ${p.name}：${p.hours.toFixed(1)} 小时`)
    }
  }
  if (stats.byTag.length) {
    lines.push('按标签分布：')
    for (const t of stats.byTag.slice(0, 8)) {
      lines.push(`- ${t.name}：${t.hours.toFixed(1)} 小时`)
    }
  }
  if (previousStats) {
    lines.push(`上一周期总工时：${previousStats.totalHours.toFixed(1)} 小时`)
  }
  if (notes.length) {
    lines.push('工作备注摘录：')
    for (const n of notes) lines.push(`- ${n}`)
  } else {
    lines.push('本周期没有任何文字备注。')
  }
  return lines.join('\n')
}

export function resolveAiConfig() {
  const aiSettings = store.settings.data.aiSummary || {}
  const externalConfig = readExternalConfig(aiSettings.configFilePath)
  const apiKey = aiSettings.apiKey || externalConfig?.apiKey || process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error('尚未配置 Claude API Key，请在设置页填写、指定配置文件，或设置 ANTHROPIC_API_KEY 环境变量')
  }
  return { apiKey, baseURL: externalConfig?.baseURL || undefined, model: externalConfig?.model || MODEL }
}

// messages / tools 仅多轮工具调用（对话问答）使用；其余场景只传单条 prompt
export async function callClaude(
  { apiKey, baseURL, model },
  { systemPrompt, prompt, messages, tools, maxTokens, thinking = false, onText }
) {
  const client = getClient(apiKey, baseURL)
  const requestBody = {
    model,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: messages || [{ role: 'user', content: prompt }]
  }
  if (tools) requestBody.tools = tools
  // 自定义模型可能是较旧的版本或由中转服务代理，不确定是否支持 adaptive thinking，仅默认模型才开启
  if (thinking && model === MODEL) {
    requestBody.thinking = { type: 'adaptive' }
  }

  try {
    const stream = client.messages.stream(requestBody)
    if (onText) stream.on('text', onText)
    return await stream.finalMessage()
  } catch (err) {
    throw new Error(`调用 Claude API 失败：${err.message}`)
  }
}

export function extractText(response) {
  return response.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim()
}

async function requestSummaryText(config, systemPrompt, prompt, maxTokens = 1024) {
  const win = getMainWindow()
  const response = await callClaude(config, {
    systemPrompt,
    prompt,
    maxTokens,
    thinking: true,
    // 增量文本推给渲染层做打字效果；最终结果仍以 finalMessage() 为准
    onText: (text) => win?.webContents.send('ai-summary:chunk', text)
  })
  const text = extractText(response)
  if (!text) {
    throw new Error('Claude 未返回有效内容，请重试')
  }
  return text
}

// 短输出的轻量调用：不推送增量、不开 thinking；回复被截断或被拒绝时直接报错，避免把残缺结果交给调用方
export async function requestShortText(config, systemPrompt, prompt, maxTokens) {
  const response = await callClaude(config, { systemPrompt, prompt, maxTokens })
  if (response.stop_reason === 'refusal') {
    throw new Error('Claude 拒绝处理这次请求，请调整内容后重试')
  }
  const text = extractText(response)
  if (!text) {
    throw new Error('Claude 未返回有效内容，请重试')
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error('Claude 的回复被截断，请缩短输入后重试')
  }
  return text
}

export async function generateAiSummary({
  start,
  end,
  rangeLabel,
  previousStart,
  previousEnd,
  force = false
} = {}) {
  const config = resolveAiConfig()
  if (!start || !end) {
    throw new Error('缺少统计周期')
  }

  const cacheKey = `${start}_${end}`
  const cached = store.aiSummaries.data.byKey[cacheKey]
  if (cached && !force) {
    return { ...cached, cached: true }
  }

  const stats = getRange(start, end)
  const previousStats = previousStart && previousEnd ? getRange(previousStart, previousEnd) : null
  const notes = collectNotes(start, end)
  const prompt = buildPrompt({ rangeLabel: rangeLabel || '本周期', start, end, stats, previousStats, notes })

  const text = await requestSummaryText(config, SYSTEM_PROMPT, prompt)

  const result = { text, generatedAt: Date.now(), prompt, systemPrompt: SYSTEM_PROMPT }
  store.aiSummaries.data.byKey[cacheKey] = result
  store.aiSummaries.scheduleFlush()
  return { ...result, cached: false }
}

const SEARCH_SYSTEM_PROMPT =
  '你是一个帮用户分析工时记录的助手。用户会提供按筛选条件查出的一批工时记录的统计和备注摘录，这只是全部记录中的一个子集。' +
  '只根据所给内容总结，不要编造数据，也不要推断筛选范围之外的情况。' +
  '输出 2~4 句连贯的中文段落：先概括这批记录的投入情况，再指出值得关注的模式' +
  '（如时间集中在某些日期或项目、备注中反复出现的问题），最后给一条具体可执行的建议。' +
  '不要使用列表符号，不要输出标题，全文控制在200字以内。'

function sumHoursBy(rows, field) {
  const map = new Map()
  for (const r of rows) {
    if (!r[field]) continue
    map.set(r[field], (map.get(r[field]) || 0) + r.durationHours)
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
}

function buildSearchPrompt({ filterDesc, rows }) {
  const totalHours = rows.reduce((sum, r) => sum + r.durationHours, 0)
  const dayCount = new Set(rows.map((r) => r.date)).size
  const lines = [
    `筛选条件：${filterDesc || '无（全部记录）'}`,
    `记录数：${rows.length} 条，涉及 ${dayCount} 天`,
    `总工时：${totalHours.toFixed(1)} 小时（原始时长，未扣除休息时段）`
  ]

  for (const [title, field] of [
    ['按项目分布：', 'project'],
    ['按标签分布：', 'tag'],
    ['按版本分布：', 'version']
  ]) {
    const items = sumHoursBy(rows, field)
    if (!items.length) continue
    lines.push(title)
    for (const [name, hours] of items) lines.push(`- ${name}：${hours.toFixed(1)} 小时`)
  }

  const notes = rows
    .filter((r) => r.note && r.note.trim())
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`))
    .slice(-MAX_NOTES)
    .map((r) => {
      const label = [r.project, r.tag].filter(Boolean).join('/')
      return `${r.date} [${label}] ${r.note.trim().slice(0, NOTE_PREVIEW_LENGTH)}`
    })
  if (notes.length) {
    lines.push('工作备注摘录：')
    for (const n of notes) lines.push(`- ${n}`)
  } else {
    lines.push('这批记录没有任何文字备注。')
  }
  return lines.join('\n')
}

// 搜索结果是任意筛选组合，无法稳定命中缓存，每次都重新生成
export async function generateSearchSummary({ rows, filterDesc } = {}) {
  const config = resolveAiConfig()
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error('没有可供复盘的记录')
  }
  const prompt = buildSearchPrompt({ filterDesc, rows })
  const text = await requestSummaryText(config, SEARCH_SYSTEM_PROMPT, prompt)
  return { text, generatedAt: Date.now(), prompt, systemPrompt: SEARCH_SYSTEM_PROMPT, cached: false }
}

const DAY_SYSTEM_PROMPT =
  '你是一个帮用户做每日工作复盘的助手。只根据用户提供的当天工作记录进行总结，不要编造任何内容。' +
  '输出 2~4 句连贯的中文段落，像是写给自己看的简短日报：先概括这一天做了什么、时间主要投入在哪，' +
  '再指出值得关注的点（如任务切换是否频繁、某项工作耗时偏长、休息是否过少、仍在进行中的记录），' +
  '最后给一条明天可以执行的具体建议。不要使用列表符号，不要输出标题，全文控制在200字以内。'

function buildDayPrompt({ date, totalHours, entries }) {
  const isToday = date === dayjs().format('YYYY-MM-DD')
  const lines = [
    isToday ? `日期：${date}（今天，当前时间 ${dayjs().format('HH:mm')}）` : `日期：${date}`,
    `记录数：${entries.length} 条`,
    `总工时：${totalHours.toFixed(1)} 小时（已扣除休息时段）`,
    '记录明细（按时间顺序）：'
  ]
  for (const e of entries) {
    const label = e.projectName
      ? [e.projectName, e.tagName, e.versionName].filter(Boolean).join('/')
      : e.type === 'leave'
        ? '休假'
        : '休息'
    const time = `${dayjs(e.startAt).format('HH:mm')}-${e.endAt ? dayjs(e.endAt).format('HH:mm') : '进行中'}`
    const note = e.note?.trim() ? `：${e.note.trim().slice(0, NOTE_PREVIEW_LENGTH)}` : ''
    lines.push(`- ${time} ${label}（${e.durationHours.toFixed(1)} 小时）${note}`)
  }
  return lines.join('\n')
}

// 当天记录随时可能变化，不做缓存，每次都重新生成
export async function generateDaySummary({ date } = {}) {
  const config = resolveAiConfig()
  if (!date) {
    throw new Error('缺少日期')
  }
  const daily = getDaily(date)
  if (!daily.entries.length) {
    throw new Error('这一天没有记录，无法复盘')
  }
  const prompt = buildDayPrompt(daily)
  const text = await requestSummaryText(config, DAY_SYSTEM_PROMPT, prompt)
  return { text, generatedAt: Date.now(), prompt, systemPrompt: DAY_SYSTEM_PROMPT, cached: false }
}

const REPORT_KINDS = {
  week: { name: '周报', period: '本周' },
  month: { name: '月报', period: '本月' }
}
const REPORT_MAX_PROJECTS = 10
const REPORT_MAX_NOTES_PER_PROJECT = 15

function buildReportSystemPrompt({ name, period }) {
  return (
    `你是帮用户写工作${name}的助手。只根据所给的工时统计和备注撰写，严禁编造任何成果、数据、进度或计划。` +
    '输出可以直接粘贴到文档里的中文纯文本，不要使用 Markdown 标记（如 #、**、-）。格式固定为：\n' +
    `第一行「${period}工作内容」，随后按项目逐条列出，项目按工时从高到低，每条形如"1. 项目名（X.X 小时）：……"；` +
    '把该项目的备注归纳成 1~2 句话，合并重复的内容，不要逐条罗列日期；' +
    '没有任何备注的项目只写"1. 项目名（X.X 小时）：投入 X.X 小时"，不要臆测具体做了什么。\n' +
    '然后空一行，写「工时概览」，用一两句话说明总工时和主要投入方向。\n' +
    '不要写下期计划、问题与风险，除非备注里明确提到。全文控制在 500 字以内。'
  )
}

function buildReportPrompt({ period, start, end, totalHours, workProjects, notesByProject }) {
  const lines = [`周期：${period}（${start} 至 ${end}）`, `总工时：${totalHours.toFixed(1)} 小时`, '各项目投入与备注：']
  const projects = workProjects.slice(0, REPORT_MAX_PROJECTS)
  for (const p of projects) {
    lines.push(`【${p.name}】${p.hours.toFixed(1)} 小时`)
    const { notes, omitted } = notesByProject[p.projectId] || { notes: [], omitted: 0 }
    if (!notes.length) {
      lines.push('  （该项目没有任何文字备注）')
      continue
    }
    for (const n of notes) lines.push(`  - ${n}`)
    if (omitted) lines.push(`  （另有 ${omitted} 条较早的备注未列出）`)
  }
  if (workProjects.length > projects.length) {
    lines.push(`（另有 ${workProjects.length - projects.length} 个工时较少的项目未列出）`)
  }
  return lines.join('\n')
}

function collectReportNotes(start, end) {
  const startAt = dayjs(start, 'YYYY-MM-DD').startOf('day').valueOf()
  const endAt = dayjs(end, 'YYYY-MM-DD').endOf('day').valueOf()
  const tags = indexById(listTags({ includeArchived: true }))
  const versions = indexById(listVersions({ includeArchived: true }))

  const grouped = {}
  for (const e of listEntries({ startAt, endAt: endAt + 1 })) {
    if ((e.type || 'work') !== 'work' || !e.projectId || !e.note?.trim()) continue
    const label = [tags[e.tagId]?.name, versions[e.versionId]?.name].filter(Boolean).join('/')
    const note = e.note.trim().slice(0, NOTE_PREVIEW_LENGTH)
    const line = `${dayjs(e.startAt).format('MM-DD')}${label ? ` [${label}]` : ''} ${note}`
    const bucket = (grouped[e.projectId] ||= { seen: new Set(), all: [] })
    // 同一天同样的备注（如聚合编辑前的拆分记录）只保留一条
    if (bucket.seen.has(line)) continue
    bucket.seen.add(line)
    bucket.all.push(line)
  }

  const result = {}
  for (const [projectId, { all }] of Object.entries(grouped)) {
    result[projectId] = {
      notes: all.slice(-REPORT_MAX_NOTES_PER_PROJECT),
      omitted: Math.max(0, all.length - REPORT_MAX_NOTES_PER_PROJECT)
    }
  }
  return result
}

// 周报/月报文案不做缓存：用户常会重新生成来换一种归纳方式，结果也不应与复盘缓存混用
export async function generateReport({ start, end, kind } = {}) {
  const config = resolveAiConfig()
  const reportKind = REPORT_KINDS[kind]
  if (!reportKind) {
    throw new Error('不支持的报告类型')
  }
  if (!start || !end) {
    throw new Error('缺少统计周期')
  }
  const stats = getRange(start, end)
  // byProject 里还混有休息/休假（没有 projectId），报告只写项目工作
  const workProjects = stats.byProject.filter((p) => p.projectId)
  if (!workProjects.length) {
    throw new Error(`${reportKind.period}没有项目工时记录，无法生成${reportKind.name}`)
  }
  const prompt = buildReportPrompt({
    period: reportKind.period,
    start,
    end,
    totalHours: workProjects.reduce((sum, p) => sum + p.hours, 0),
    workProjects,
    notesByProject: collectReportNotes(start, end)
  })
  const systemPrompt = buildReportSystemPrompt(reportKind)
  const text = await requestSummaryText(config, systemPrompt, prompt, 2048)
  return { text, generatedAt: Date.now(), prompt, systemPrompt, cached: false }
}

const POLISH_MAX_NOTE_LENGTH = 1000
const POLISH_SYSTEM_PROMPT =
  '你是工时记录的备注润色助手。把用户给出的备注改写得更通顺、简洁、专业，适合写进日报或工时表。' +
  '严格遵守：保留原意；不增加原文没有的事实、数字、人名或结论；不删除关键信息；保持原文的语言。' +
  '长度与原文相当，不超过原文的 1.5 倍，且不超过 200 字。' +
  '记录类型、项目、标签、版本只是背景参考，不要硬塞进备注。' +
  '只输出润色后的备注本身，不要加引号、标题、前后缀或任何解释。'

function stripWrapping(text) {
  return text
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/\s*```$/, '')
    .replace(/^["“'‘「]+|["”'’」]+$/g, '')
    .trim()
}

// 润色结果只返回给界面供用户确认，不会自动写入记录
export async function polishNote({ note, type, projectName, tagName, versionName } = {}) {
  const config = resolveAiConfig()
  const original = typeof note === 'string' ? note.trim() : ''
  if (!original) {
    throw new Error('备注为空，无需润色')
  }
  if (original.length > POLISH_MAX_NOTE_LENGTH) {
    throw new Error(`备注过长（超过 ${POLISH_MAX_NOTE_LENGTH} 字），请精简后再润色`)
  }

  const typeLabel = { work: '工作', break: '休息', leave: '休假' }[type] || '工作'
  const context = [`记录类型：${typeLabel}`]
  if (projectName) context.push(`项目：${projectName}`)
  if (tagName) context.push(`标签：${tagName}`)
  if (versionName) context.push(`版本：${versionName}`)
  const prompt = `${context.join('\n')}\n\n待润色的备注：\n<note>\n${original}\n</note>`

  const text = stripWrapping(await requestShortText(config, POLISH_SYSTEM_PROMPT, prompt, 800))
  if (!text) {
    throw new Error('Claude 未返回有效内容，请重试')
  }
  return { text }
}

const SEARCH_QUERY_MAX_LENGTH = 200
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六']
const PARSE_SYSTEM_PROMPT =
  '你是工时记录搜索助手，负责把用户的自然语言查询转换成筛选条件。只输出一个 JSON 对象，不要任何其他文字、解释或代码块标记。' +
  'JSON 字段如下，每个字段都可以是 null，用户没有表达对应意图时填 null，不要猜测：\n' +
  '- startDate / endDate：日期范围，格式 YYYY-MM-DD，必须同时给出或同时为 null。' +
  '优先直接使用「日期参考」里现成的区间；"3月"这类月份按今年整月换算，若该月晚于本月则按去年。\n' +
  '- projectId：从「项目列表」里选最匹配的一个 id；没有明显对应项就填 null，不要编造 id。\n' +
  '- tagId：从「标签列表」里选最匹配的一个 id，规则同上。\n' +
  '- keyword：要在备注里搜索的关键词，只取一个最核心的短词（不超过 10 个字）。' +
  '已经被识别为日期、项目或标签的内容不要再放进 keyword。\n' +
  '输出格式示例：{"startDate":null,"endDate":null,"projectId":null,"tagId":null,"keyword":null}'

// 日期换算交给代码而不是模型，避免"上周""上个月"这类相对说法算错
export function buildDateReference(today) {
  const fmt = (d) => d.format('YYYY-MM-DD')
  const dow = today.day()
  const monday = today.subtract(dow === 0 ? 6 : dow - 1, 'day')
  const lastMonday = monday.subtract(7, 'day')
  const lastMonth = today.subtract(1, 'month')
  return [
    `今天：${fmt(today)}（星期${WEEKDAY_LABELS[dow]}）`,
    `昨天：${fmt(today.subtract(1, 'day'))}`,
    `本周（周一至周日）：${fmt(monday)} 至 ${fmt(monday.add(6, 'day'))}`,
    `上周：${fmt(lastMonday)} 至 ${fmt(lastMonday.add(6, 'day'))}`,
    `本月：${fmt(today.startOf('month'))} 至 ${fmt(today.endOf('month'))}`,
    `上个月：${fmt(lastMonth.startOf('month'))} 至 ${fmt(lastMonth.endOf('month'))}`,
    `最近 7 天：${fmt(today.subtract(6, 'day'))} 至 ${fmt(today)}`,
    `最近 30 天：${fmt(today.subtract(29, 'day'))} 至 ${fmt(today)}`,
    `今年：${today.year()}-01-01 至 ${fmt(today)}`
  ].join('\n')
}

export function parseJsonObject(text, what = '筛选条件') {
  const cleaned = text.replace(/```(?:json)?/gi, '')
  const first = cleaned.indexOf('{')
  const last = cleaned.lastIndexOf('}')
  if (first !== -1 && last > first) {
    try {
      const obj = JSON.parse(cleaned.slice(first, last + 1))
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
    } catch {
      // 落到下面统一报错
    }
  }
  throw new Error(`无法解析 AI 返回的${what}，请重试`)
}

export function normalizeDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  // 2026-02-30 这类不存在的日期会被 dayjs 顺延成别的日子，格式化后与原值不一致即视为非法
  return dayjs(value).format('YYYY-MM-DD') === value ? value : null
}

// 只返回模型识别出的筛选条件，由界面决定如何应用；所有 id 都与真实列表核对，防止模型编造
export async function parseSearchQuery({ query } = {}) {
  const config = resolveAiConfig()
  const text = typeof query === 'string' ? query.trim() : ''
  if (!text) {
    throw new Error('请输入要查找的内容')
  }
  if (text.length > SEARCH_QUERY_MAX_LENGTH) {
    throw new Error(`描述过长（超过 ${SEARCH_QUERY_MAX_LENGTH} 字），请精简后再试`)
  }

  const projects = listProjects({ includeArchived: true })
  const tags = listTags({ includeArchived: true })
  const prompt = [
    '日期参考：',
    buildDateReference(dayjs()),
    '',
    '项目列表（id | 名称）：',
    ...(projects.length ? projects.map((p) => `${p.id} | ${p.name}`) : ['（无）']),
    '',
    '标签列表（id | 名称）：',
    ...(tags.length ? tags.map((t) => `${t.id} | ${t.name}`) : ['（无）']),
    '',
    `用户查询：${text}`
  ].join('\n')

  const parsed = parseJsonObject(await requestShortText(config, PARSE_SYSTEM_PROMPT, prompt, 600))

  let startDate = normalizeDate(parsed.startDate)
  let endDate = normalizeDate(parsed.endDate)
  if (!startDate || !endDate) {
    startDate = null
    endDate = null
  } else if (startDate > endDate) {
    ;[startDate, endDate] = [endDate, startDate]
  }
  const projectId = projects.some((p) => p.id === parsed.projectId) ? parsed.projectId : null
  const tagId = tags.some((t) => t.id === parsed.tagId) ? parsed.tagId : null
  const keyword = typeof parsed.keyword === 'string' ? parsed.keyword.trim().slice(0, 50) || null : null

  if (!startDate && !projectId && !tagId && !keyword) {
    throw new Error('没能从描述中识别出筛选条件，请换个说法再试')
  }
  return { filters: { startDate, endDate, projectId, tagId, keyword } }
}

const DRAFT_QUERY_MAX_LENGTH = 500
const DRAFT_TYPES = ['work', 'break', 'leave']
const DRAFT_SYSTEM_PROMPT =
  '你是工时记录助手，负责把用户口语化的描述整理成一条工时记录草稿。只输出一个 JSON 对象，不要任何其他文字、解释或代码块标记。' +
  'JSON 字段如下，每个字段都可以是 null，用户没有提到的一律填 null，不要猜测：\n' +
  '- date：记录所属日期，格式 YYYY-MM-DD。用「日期参考」换算"昨天""上周五"等说法。\n' +
  '- startTime / endTime：24 小时制 HH:mm，例如"下午 2 点"为 14:00。只给了时长（如"做了 2 小时"）且有开始时间时，由你算出结束时间。\n' +
  '- type："work"（工作）、"break"（休息）、"leave"（休假）三选一。描述的是具体工作内容时为 "work"。\n' +
  '- projectId / tagId / versionId：从对应列表里选 id，没有明显对应项就填 null，不要编造 id；versionId 必须属于所选项目。\n' +
  '- note：把工作内容整理成简洁通顺的一句备注，只使用用户提到的信息，不添加任何新事实；没有具体内容则填 null。\n' +
  '- hasMore：描述里包含不止一条记录（如"上午做 A，下午做 B"）时为 true，此时只整理第一条；否则为 false。\n' +
  '输出格式示例：{"date":null,"startTime":null,"endTime":null,"type":null,"projectId":null,"tagId":null,"versionId":null,"note":null,"hasMore":false}'

function buildRecentDaysReference(today) {
  const lines = []
  for (let i = 0; i < 14; i++) {
    const d = today.subtract(i, 'day')
    const suffix = i === 0 ? '，今天' : i === 1 ? '，昨天' : i === 2 ? '，前天' : ''
    lines.push(`${d.format('YYYY-MM-DD')}（星期${WEEKDAY_LABELS[d.day()]}${suffix}）`)
  }
  return lines.join('\n')
}

export function normalizeTime(value) {
  if (typeof value !== 'string') return null
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const hour = Number(m[1])
  const minute = Number(m[2])
  if (hour > 23 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${m[2]}`
}

// 只产出供用户核对的草稿，不写入任何记录；所有 id 都与当前未归档的真实列表核对
export async function parseEntryDraft({ query } = {}) {
  const config = resolveAiConfig()
  const text = typeof query === 'string' ? query.trim() : ''
  if (!text) {
    throw new Error('请输入要补填的内容')
  }
  if (text.length > DRAFT_QUERY_MAX_LENGTH) {
    throw new Error(`描述过长（超过 ${DRAFT_QUERY_MAX_LENGTH} 字），请精简后再试`)
  }

  const today = dayjs()
  const projects = listProjects()
  const tags = listTags()
  const versions = listVersions()
  const projectNameById = Object.fromEntries(projects.map((p) => [p.id, p.name]))
  const prompt = [
    '日期参考（最近 14 天）：',
    buildRecentDaysReference(today),
    '',
    '项目列表（id | 名称）：',
    ...(projects.length ? projects.map((p) => `${p.id} | ${p.name}`) : ['（无）']),
    '',
    '标签列表（id | 名称）：',
    ...(tags.length ? tags.map((t) => `${t.id} | ${t.name}`) : ['（无）']),
    '',
    '版本列表（id | 名称 | 所属项目）：',
    ...(versions.length
      ? versions.map((v) => `${v.id} | ${v.name} | ${projectNameById[v.projectId] || '未知项目'}`)
      : ['（无）']),
    '',
    `用户描述：${text}`
  ].join('\n')

  const parsed = parseJsonObject(await requestShortText(config, DRAFT_SYSTEM_PROMPT, prompt, 800))

  const todayStr = today.format('YYYY-MM-DD')
  let date = normalizeDate(parsed.date)
  if (date && date > todayStr) date = null
  const startTime = normalizeTime(parsed.startTime)
  let endTime = normalizeTime(parsed.endTime)
  if (endTime && startTime && endTime <= startTime) endTime = null

  const type = DRAFT_TYPES.includes(parsed.type) ? parsed.type : 'work'
  const isWork = type === 'work'
  const projectId = isWork && projects.some((p) => p.id === parsed.projectId) ? parsed.projectId : null
  const tagId = tags.some((t) => t.id === parsed.tagId) ? parsed.tagId : null
  const version = isWork && projectId ? versions.find((v) => v.id === parsed.versionId) : null
  const versionId =
    version && version.projectId === projectId && (!version.endDate || version.endDate >= (date || todayStr))
      ? version.id
      : null
  const note = typeof parsed.note === 'string' ? parsed.note.trim().slice(0, 500) || null : null

  if (!startTime && !endTime && !projectId && !tagId && !note && isWork) {
    throw new Error('没能从描述中识别出记录内容，请换个说法再试')
  }
  return {
    draft: { date, startTime, endTime, type, projectId, tagId, versionId, note },
    hasMore: parsed.hasMore === true
  }
}

export function handle(ipcMain, channel, fn) {
  ipcMain.handle(channel, async (_e, payload) => {
    try {
      return { success: true, ...(await fn(payload)) }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })
}

export function register(ipcMain) {
  handle(ipcMain, 'ai-summary:generate', generateAiSummary)
  handle(ipcMain, 'ai-summary:generateSearch', generateSearchSummary)
  handle(ipcMain, 'ai-summary:generateDay', generateDaySummary)
  handle(ipcMain, 'ai-summary:generateReport', generateReport)
  handle(ipcMain, 'ai-summary:polishNote', polishNote)
  handle(ipcMain, 'ai-summary:parseSearchQuery', parseSearchQuery)
  handle(ipcMain, 'ai-summary:parseEntryDraft', parseEntryDraft)
  ipcMain.handle('ai-summary:pickConfigFile', () => pickConfigFile())
}
