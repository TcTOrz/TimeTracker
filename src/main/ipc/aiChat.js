import dayjs from 'dayjs'
import { store } from '../store/index.js'
import { getMainWindow } from '../windows.js'
import { getRange } from './stats.js'
import { listEntries } from './entries.js'
import { listProjects } from './projects.js'
import { listTags } from './tags.js'
import { listVersions } from './versions.js'
import { effectiveDurationHours, resolveEffectiveEndAt } from '../utils/duration.js'
import {
  resolveAiConfig,
  callClaude,
  extractText,
  buildDateReference,
  normalizeDate,
  indexById,
  handle
} from './aiSummary.js'

const MAX_ROUNDS = 6
const MAX_TOKENS = 2048
const MAX_HISTORY_MESSAGES = 20
const MAX_MESSAGE_LENGTH = 2000
const MAX_QUESTION_LENGTH = 500
const MAX_RANGE_DAYS = 3660
const DAILY_DETAIL_MAX_DAYS = 45
const SEARCH_DEFAULT_LIMIT = 20
const SEARCH_MAX_LIMIT = 50
const NOTE_PREVIEW_LENGTH = 150
const LIST_TOP_N = 15
const PROMPT_NAME_LIST_MAX = 60

const round2 = (n) => Math.round(n * 100) / 100
const round1 = (n) => Math.round(n * 10) / 10

const DATE_FORMAT_HINT = '格式 YYYY-MM-DD'

const TOOLS = [
  {
    name: 'get_stats',
    description:
      '查询某个日期区间（含首尾两天）的工时统计：总工时 totalHours（与数据看板的"合计"一致，已扣除配置的休息时段）、' +
      '项目工时合计 workHours、有记录的天数 activeDays、日均工时、按项目/标签/版本的分布；区间不超过 45 天时还会附带每日工时。' +
      '休息、休假会作为独立条目出现在 byProject 里（没有项目归属）。',
    input_schema: {
      type: 'object',
      properties: {
        start: { type: 'string', description: `开始日期，${DATE_FORMAT_HINT}` },
        end: { type: 'string', description: `结束日期，${DATE_FORMAT_HINT}` }
      },
      required: ['start', 'end']
    }
  },
  {
    name: 'compare_periods',
    description:
      '对比两个日期区间 A 与 B 的工时：返回两个区间各自的总工时、天数，总差值（A−B）、变化百分比，以及各项目的工时和差值。' +
      '差值和百分比由程序算好，直接引用即可，不要自己计算。',
    input_schema: {
      type: 'object',
      properties: {
        a_start: { type: 'string', description: `区间 A 开始日期，${DATE_FORMAT_HINT}` },
        a_end: { type: 'string', description: `区间 A 结束日期，${DATE_FORMAT_HINT}` },
        b_start: { type: 'string', description: `区间 B 开始日期，${DATE_FORMAT_HINT}` },
        b_end: { type: 'string', description: `区间 B 结束日期，${DATE_FORMAT_HINT}` }
      },
      required: ['a_start', 'a_end', 'b_start', 'b_end']
    }
  },
  {
    name: 'search_entries',
    description:
      '按条件检索工时记录，返回匹配记录的总数、合计工时（已扣除休息时段，按记录开始日期归属到区间）、按项目的分布，' +
      '以及最近的若干条记录明细。keyword 会同时在备注、项目名、标签名、版本名里做不区分大小写的包含匹配；' +
      'project / tag / version 只匹配对应名称。适合回答"某件事花了多少时间""某天做了什么"。start/end 都省略表示不限日期。',
    input_schema: {
      type: 'object',
      properties: {
        start: { type: 'string', description: `开始日期，${DATE_FORMAT_HINT}，可省略` },
        end: { type: 'string', description: `结束日期，${DATE_FORMAT_HINT}，可省略` },
        keyword: { type: 'string', description: '关键词，同时匹配备注、项目名、标签名、版本名' },
        project: { type: 'string', description: '项目名称（包含匹配）' },
        tag: { type: 'string', description: '标签名称（包含匹配）' },
        version: { type: 'string', description: '版本名称（包含匹配）' },
        type: {
          type: 'string',
          enum: ['work', 'break', 'leave', 'all'],
          description: '记录类型，默认 work（工作）；all 表示不限类型'
        },
        limit: { type: 'integer', description: `返回的明细条数，默认 ${SEARCH_DEFAULT_LIMIT}，最多 ${SEARCH_MAX_LIMIT}` }
      }
    }
  }
]

function parseRange(start, end) {
  const s = normalizeDate(start)
  const e = normalizeDate(end)
  if (!s || !e) throw new Error('日期格式必须是 YYYY-MM-DD，且是真实存在的日期')
  if (s > e) throw new Error('开始日期不能晚于结束日期')
  if (dayjs(e).diff(dayjs(s), 'day') > MAX_RANGE_DAYS) throw new Error('查询的日期跨度过大')
  return { start: s, end: e }
}

function calendarDays(range) {
  return dayjs(range.end).diff(dayjs(range.start), 'day') + 1
}

function futureNote(range) {
  return range.end > dayjs().format('YYYY-MM-DD') ? '该区间尚未结束，统计只包含到今天为止的记录' : undefined
}

function topList(list, nameOf = (x) => x.name) {
  return list.slice(0, LIST_TOP_N).map((x) => ({ name: nameOf(x), hours: round2(x.hours) }))
}

function toolGetStats({ start, end }) {
  const range = parseRange(start, end)
  const stats = getRange(range.start, range.end)
  const activeDays = stats.byDay.length
  const workHours = stats.byProject.filter((p) => p.projectId).reduce((sum, p) => sum + p.hours, 0)
  const days = calendarDays(range)
  const result = {
    range,
    calendarDays: days,
    totalHours: round2(stats.totalHours),
    workHours: round2(workHours),
    activeDays,
    avgHoursPerActiveDay: activeDays ? round2(stats.totalHours / activeDays) : 0,
    byProject: topList(stats.byProject),
    byTag: topList(stats.byTag),
    byVersion: topList(stats.byVersion)
  }
  if (days <= DAILY_DETAIL_MAX_DAYS) {
    result.byDay = stats.byDay.map((d) => ({ date: d.date, hours: round2(d.hours) }))
  }
  const note = futureNote(range)
  if (note) result.note = note
  return result
}

function toolComparePeriods({ a_start, a_end, b_start, b_end }) {
  const a = parseRange(a_start, a_end)
  const b = parseRange(b_start, b_end)
  const statsA = getRange(a.start, a.end)
  const statsB = getRange(b.start, b.end)

  const merged = new Map()
  const collect = (list, side) => {
    for (const p of list) {
      const key = p.projectId || p.name
      const row = merged.get(key) || { name: p.name, a: 0, b: 0 }
      row[side] += p.hours
      merged.set(key, row)
    }
  }
  collect(statsA.byProject, 'a')
  collect(statsB.byProject, 'b')

  const totalDiff = statsA.totalHours - statsB.totalHours
  const result = {
    periodA: { ...a, calendarDays: calendarDays(a), activeDays: statsA.byDay.length, totalHours: round2(statsA.totalHours) },
    periodB: { ...b, calendarDays: calendarDays(b), activeDays: statsB.byDay.length, totalHours: round2(statsB.totalHours) },
    totalDiffAMinusB: round2(totalDiff),
    totalChangePercent: statsB.totalHours > 0 ? round1((totalDiff / statsB.totalHours) * 100) : null,
    byProject: [...merged.values()]
      .map((r) => ({ name: r.name, hoursA: round2(r.a), hoursB: round2(r.b), diffAMinusB: round2(r.a - r.b) }))
      .sort((x, y) => Math.abs(y.diffAMinusB) - Math.abs(x.diffAMinusB))
      .slice(0, LIST_TOP_N)
  }
  const notes = []
  if (calendarDays(a) !== calendarDays(b)) {
    notes.push('两个区间的天数不同，直接比较总量并不公平，回答时要说明，并参考日均或同期对比')
  }
  const futureA = futureNote(a)
  const futureB = futureNote(b)
  if (futureA) notes.push(`区间 A：${futureA}`)
  if (futureB) notes.push(`区间 B：${futureB}`)
  if (notes.length) result.notes = notes
  return result
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function toolSearchEntries({ start, end, keyword, project, tag, version, type, limit }) {
  const today = dayjs().format('YYYY-MM-DD')
  let range = null
  if (start || end) range = parseRange(start || '1970-01-01', end || today)

  const projects = indexById(listProjects({ includeArchived: true }))
  const tags = indexById(listTags({ includeArchived: true }))
  const versions = indexById(listVersions({ includeArchived: true }))
  const restPeriods = store.settings.data.restPeriods || []
  const activeEntryId = store.settings.data.activeEntryId

  const wantType = type === 'all' ? null : ['break', 'leave'].includes(type) ? type : 'work'
  const kw = cleanText(keyword)
  const projectFilter = cleanText(project)
  const tagFilter = cleanText(tag)
  const versionFilter = cleanText(version)
  const limitN = Math.min(Math.max(Number.isInteger(limit) ? limit : SEARCH_DEFAULT_LIMIT, 1), SEARCH_MAX_LIMIT)

  const entries = listEntries(
    range
      ? {
          startAt: dayjs(range.start).startOf('day').valueOf(),
          endAt: dayjs(range.end).endOf('day').valueOf() + 1
        }
      : {}
  )

  const matched = []
  for (const e of entries) {
    if (wantType && (e.type || 'work') !== wantType) continue
    const projectName = e.projectId ? projects[e.projectId]?.name || '未知项目' : ''
    const tagName = e.tagId ? tags[e.tagId]?.name || '' : ''
    const versionName = e.versionId ? versions[e.versionId]?.name || '' : ''
    const note = e.note || ''
    if (projectFilter && !projectName.toLowerCase().includes(projectFilter)) continue
    if (tagFilter && !tagName.toLowerCase().includes(tagFilter)) continue
    if (versionFilter && !versionName.toLowerCase().includes(versionFilter)) continue
    if (kw && ![note, projectName, tagName, versionName].some((s) => s.toLowerCase().includes(kw))) continue
    matched.push({
      entry: e,
      projectName,
      tagName,
      versionName,
      hours: effectiveDurationHours(e.startAt, resolveEffectiveEndAt(e, activeEntryId), restPeriods)
    })
  }

  const totalHours = matched.reduce((sum, m) => sum + m.hours, 0)
  const byProject = new Map()
  for (const m of matched) {
    const name = m.projectName || (m.entry.type === 'leave' ? '休假' : '休息')
    byProject.set(name, (byProject.get(name) || 0) + m.hours)
  }

  const details = matched
    .slice(-limitN)
    .reverse()
    .map(({ entry: e, projectName, tagName, versionName, hours }) => ({
      date: dayjs(e.startAt).format('YYYY-MM-DD'),
      time: `${dayjs(e.startAt).format('HH:mm')}-${e.endAt ? dayjs(e.endAt).format('HH:mm') : '进行中'}`,
      project: projectName || undefined,
      tag: tagName || undefined,
      version: versionName || undefined,
      hours: round2(hours),
      note: e.note?.trim() ? e.note.trim().slice(0, NOTE_PREVIEW_LENGTH) : undefined
    }))

  return {
    range,
    matchedCount: matched.length,
    totalHours: round2(totalHours),
    activeDays: new Set(matched.map((m) => dayjs(m.entry.startAt).format('YYYY-MM-DD'))).size,
    byProject: [...byProject.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, LIST_TOP_N)
      .map(([name, hours]) => ({ name, hours: round2(hours) })),
    entries: details,
    entriesTruncated: matched.length > details.length ? `仅显示最近 ${details.length} 条，合计与分布基于全部 ${matched.length} 条` : undefined
  }
}

const TOOL_HANDLERS = {
  get_stats: toolGetStats,
  compare_periods: toolComparePeriods,
  search_entries: toolSearchEntries
}

function toolLabel(name, input = {}) {
  const span = (s, e) => (s || e ? `${s || '最早'} 至 ${e || '今天'}` : '全部日期')
  if (name === 'get_stats') return `查询工时统计：${span(input.start, input.end)}`
  if (name === 'compare_periods') {
    return `对比工时：${span(input.a_start, input.a_end)} 与 ${span(input.b_start, input.b_end)}`
  }
  if (name === 'search_entries') {
    const conds = [input.keyword, input.project, input.tag, input.version].filter(Boolean).join('、')
    return `检索记录：${conds ? `「${conds}」，` : ''}${span(input.start, input.end)}`
  }
  return `调用工具：${name}`
}

function runTool(name, input) {
  const handler = TOOL_HANDLERS[name]
  if (!handler) return { content: `未知的工具：${name}`, isError: true }
  try {
    return { content: JSON.stringify(handler(input && typeof input === 'object' ? input : {})), isError: false }
  } catch (err) {
    return { content: err.message, isError: true }
  }
}

function nameList(list) {
  const names = list.slice(0, PROMPT_NAME_LIST_MAX).map((x) => x.name)
  if (!names.length) return '（无）'
  return names.join('、') + (list.length > names.length ? `……（共 ${list.length} 个）` : '')
}

function buildSystemPrompt() {
  const today = dayjs()
  const projects = listProjects({ includeArchived: true })
  const projectNameById = Object.fromEntries(projects.map((p) => [p.id, p.name]))
  const versions = listVersions({ includeArchived: true }).map((v) => ({
    name: `${projectNameById[v.projectId] || '未知项目'}-${v.name}`
  }))

  // 本周期通常还没结束，给出与之等长的"上期同期"区间，避免模型拿半个月去比整个月
  const fmt = (d) => d.format('YYYY-MM-DD')
  const lastMonth = today.subtract(1, 'month').startOf('month')
  const lastMonthSame = lastMonth.add(today.date() - 1, 'day')
  const dow = today.day()
  const monday = today.subtract(dow === 0 ? 6 : dow - 1, 'day')
  const lastMonday = monday.subtract(7, 'day')
  const sameRanges = [
    `本月截至今天：${fmt(today.startOf('month'))} 至 ${fmt(today)}`,
    `上个月同期：${fmt(lastMonth)} 至 ${fmt(lastMonthSame.isAfter(lastMonth.endOf('month')) ? lastMonth.endOf('month') : lastMonthSame)}`,
    `本周截至今天：${fmt(monday)} 至 ${fmt(today)}`,
    `上周同期：${fmt(lastMonday)} 至 ${fmt(lastMonday.add(today.diff(monday, 'day'), 'day'))}`
  ]

  return [
    '你是 TimeTracker 的工时数据问答助手，帮用户查询和分析自己的工时记录。',
    '规则：',
    '1. 数据必须通过工具查询，回答里的所有数字都必须来自工具返回的结果。不要凭记忆或估算作答，也不要自己做加减乘除；需要对比时用 compare_periods，它已经算好了差值和变化比例。',
    '2. 日期换算直接使用下面「日期参考」里现成的区间，不要自己推算。',
    '3. 「总工时」指 get_stats 返回的 totalHours（与数据看板的合计一致）；用户明确问"不含休息/休假"时用 workHours。',
    '4. 用户说的某件事可能对应标签、版本、项目或备注内容（如"联调"）。先用 search_entries 的 keyword 查（它同时匹配这四类），必要时再用 tag / project 精确查，并在回答里说明统计口径。',
    '5. 对比"本月与上月""本周与上周"时，本期通常还没结束：必须说明两个区间天数不同，并优先使用「同期」区间做公平对比，必要时一并给出完整区间的数字。',
    '6. 查不到数据或结果为 0 时如实说明，不要编造。你只能查询，不能修改、删除或新增任何记录。',
    '7. 用简体中文回答：先给结论和关键数字，再用不超过 5 条要点补充，要点以"- "开头；工时保留 1 位小数；不要使用 Markdown 标题、加粗等语法。',
    '',
    '日期参考（周一为一周的开始）：',
    buildDateReference(today),
    ...sameRanges,
    '',
    `项目：${nameList(projects)}`,
    `标签：${nameList(listTags({ includeArchived: true }))}`,
    `版本：${nameList(versions)}`
  ].join('\n')
}

// 渲染进程只传文字对话历史（工具调用的中间过程不跨轮保留），这里再做一次清洗，保证 user/assistant 交替且以用户提问结尾
function normalizeHistory(messages) {
  if (!Array.isArray(messages) || !messages.length) throw new Error('请输入要询问的问题')
  const lastRaw = messages[messages.length - 1]
  if (typeof lastRaw?.content === 'string' && lastRaw.content.trim().length > MAX_QUESTION_LENGTH) {
    throw new Error(`问题过长（超过 ${MAX_QUESTION_LENGTH} 字），请精简后再试`)
  }

  const cleaned = []
  for (const m of messages.slice(-MAX_HISTORY_MESSAGES)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') continue
    const content = m.content.trim().slice(0, MAX_MESSAGE_LENGTH)
    if (!content) continue
    const prev = cleaned[cleaned.length - 1]
    if (prev && prev.role === m.role) prev.content += `\n${content}`
    else cleaned.push({ role: m.role, content })
  }
  while (cleaned.length && cleaned[0].role !== 'user') cleaned.shift()
  if (!cleaned.length || cleaned[cleaned.length - 1].role !== 'user') throw new Error('请输入要询问的问题')
  return cleaned
}

// 回传给模型的 assistant 内容只保留 text / tool_use，去掉 SDK 附带的其他字段，兼容中转服务
function sanitizeAssistantBlocks(content) {
  const blocks = []
  for (const b of content) {
    if (b.type === 'text' && b.text?.trim()) blocks.push({ type: 'text', text: b.text })
    else if (b.type === 'tool_use') blocks.push({ type: 'tool_use', id: b.id, name: b.name, input: b.input ?? {} })
  }
  return blocks
}

export async function askChat({ messages } = {}) {
  const config = resolveAiConfig()
  const conversation = normalizeHistory(messages)
  const systemPrompt = buildSystemPrompt()
  const win = getMainWindow()
  const steps = []

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let response
    try {
      response = await callClaude(config, { systemPrompt, messages: conversation, tools: TOOLS, maxTokens: MAX_TOKENS })
    } catch (err) {
      if (/tool/i.test(err.message)) {
        err.message += '（AI 问答依赖工具调用能力，如果使用的中转服务或模型不支持，请更换）'
      }
      throw err
    }

    if (response.stop_reason === 'refusal') {
      throw new Error('Claude 拒绝处理这次请求，请调整问题后重试')
    }

    const toolUses = response.content.filter((b) => b.type === 'tool_use')
    if (response.stop_reason === 'tool_use' && toolUses.length) {
      conversation.push({ role: 'assistant', content: sanitizeAssistantBlocks(response.content) })
      const results = toolUses.map((block) => {
        const label = toolLabel(block.name, block.input)
        win?.webContents.send('ai-chat:progress', label)
        const { content, isError } = runTool(block.name, block.input)
        steps.push({ label, error: isError })
        return {
          type: 'tool_result',
          tool_use_id: block.id,
          content,
          ...(isError ? { is_error: true } : {})
        }
      })
      conversation.push({ role: 'user', content: results })
      continue
    }

    if (response.stop_reason === 'max_tokens') {
      throw new Error('回答太长被截断了，请换个更具体的问法')
    }
    const text = extractText(response)
    if (!text) {
      throw new Error('Claude 未返回有效内容，请重试')
    }
    return { text, steps }
  }
  throw new Error('这个问题需要的查询太多了，请拆成更具体的问题再问')
}

export function register(ipcMain) {
  handle(ipcMain, 'ai-chat:ask', askChat)
}
