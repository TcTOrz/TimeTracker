import dayjs from 'dayjs'
import { listProjects } from './projects.js'
import { listTags } from './tags.js'
import { listVersions } from './versions.js'
import { nonDeletedEntries } from './entries.js'
import {
  resolveAiConfig,
  requestShortText,
  parseJsonObject,
  normalizeDate,
  normalizeTime,
  indexById,
  handle
} from './aiSummary.js'
import { MAX_REASONABLE_SESSION_HOURS } from '../utils/healthCheck.js'
import { findHealthIssue, getEndLimit, validateFix, describeFix, FIX_ACTIONS } from '../utils/healthFix.js'

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六']
const NOTE_PREVIEW_LENGTH = 100
const NEIGHBORS_BEFORE = 3
const NEIGHBORS_AFTER = 4
const HABIT_DAYS = 7

const SYSTEM_PROMPT =
  '你是工时记录修复助手。用户有一条被检测为异常的记录（忘记结束打卡，或时长超过 ' +
  `${MAX_REASONABLE_SESSION_HOURS} 小时），请根据备注、前后相邻的记录和近期作息，给出最可能的修复方案。` +
  '只输出一个 JSON 对象，不要任何其他文字、解释或代码块标记：\n' +
  '{"action":"set_end"|"split"|"none","endTime":"YYYY-MM-DD HH:mm"|null,"resumeTime":"YYYY-MM-DD HH:mm"|null,"reason":"一句话说明依据，不超过 60 字"}\n' +
  '- set_end：把这条记录的结束时间改为 endTime，resumeTime 填 null。\n' +
  '- split：仅用于时长异常，且能看出中间有一段明显的空档（如过夜、中途离开）。' +
  '保留「开始时间 → endTime」作为第一段，另建「resumeTime → 原结束时间」作为第二段，中间的空档不计工时。\n' +
  '- none：依据不足、无法可靠判断时使用，endTime 与 resumeTime 填 null，reason 说明缺少什么信息。\n' +
  '规则：endTime 必须满足「结束时间约束」；优先采用备注和相邻记录里能直接支撑的时间点，其次参考近期的收工时间；' +
  '不要编造备注里没有的事实；宁可返回 none，也不要瞎猜。'

function parseDateTime(value) {
  if (typeof value !== 'string') return null
  const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})$/)
  if (!m) return null
  const date = normalizeDate(m[1])
  const time = normalizeTime(m[2])
  if (!date || !time) return null
  return dayjs(`${date} ${time}`).valueOf()
}

function fmt(ts) {
  return dayjs(ts).format('YYYY-MM-DD HH:mm')
}

function buildPrompt(issue, now) {
  const { entry, kind } = issue
  const projects = indexById(listProjects({ includeArchived: true }))
  const tags = indexById(listTags({ includeArchived: true }))
  const versions = indexById(listVersions({ includeArchived: true }))

  const label = (e) => {
    if (!e.projectId) return e.type === 'leave' ? '休假' : '休息'
    return [projects[e.projectId]?.name || '未知项目', tags[e.tagId]?.name, versions[e.versionId]?.name]
      .filter(Boolean)
      .join('/')
  }
  const line = (e, mark = '') => {
    const note = e.note?.trim() ? `：${e.note.trim().slice(0, NOTE_PREVIEW_LENGTH)}` : ''
    return `- ${mark}${fmt(e.startAt)} 至 ${e.endAt ? fmt(e.endAt) : '（没有结束时间）'} ${label(e)}${note}`
  }

  const others = nonDeletedEntries()
    .filter((e) => e.id !== entry.id)
    .sort((a, b) => a.startAt - b.startAt)
  const before = others.filter((e) => e.startAt <= entry.startAt).slice(-NEIGHBORS_BEFORE)
  const after = others.filter((e) => e.startAt > entry.startAt).slice(0, NEIGHBORS_AFTER)

  const entryDay = dayjs(entry.startAt).startOf('day').valueOf()
  const normalDays = new Map()
  for (const e of others) {
    if (e.startAt >= entryDay || e.endAt == null) continue
    if ((e.endAt - e.startAt) / 3600000 > MAX_REASONABLE_SESSION_HOURS) continue
    const key = dayjs(e.startAt).format('YYYY-MM-DD')
    const day = normalDays.get(key) || { first: e.startAt, last: e.endAt }
    day.first = Math.min(day.first, e.startAt)
    day.last = Math.max(day.last, e.endAt)
    normalDays.set(key, day)
  }
  const habits = [...normalDays.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, HABIT_DAYS)
    .map(([date, d]) => {
      const dow = WEEKDAY_LABELS[dayjs(date).day()]
      return `- ${date}（星期${dow}）${dayjs(d.first).format('HH:mm')} 开始，${dayjs(d.last).format('HH:mm')} 结束`
    })

  const { latest } = getEndLimit(issue, now)
  const limitText =
    kind === 'tooLong'
      ? `endTime 必须晚于 ${fmt(entry.startAt)}，且早于原结束时间 ${fmt(entry.endAt)}；修复后每一段时长都不能超过 ${MAX_REASONABLE_SESSION_HOURS} 小时。`
      : `endTime 必须晚于 ${fmt(entry.startAt)}，且不晚于 ${fmt(latest)}（当前时间与下一条记录开始时间中较早的一个）；时长不能超过 ${MAX_REASONABLE_SESSION_HOURS} 小时。`

  return [
    `当前时间：${fmt(now)}（星期${WEEKDAY_LABELS[dayjs(now).day()]}）`,
    kind === 'tooLong'
      ? `异常类型：时长异常，共 ${((entry.endAt - entry.startAt) / 3600000).toFixed(1)} 小时，超过合理上限 ${MAX_REASONABLE_SESSION_HOURS} 小时，可能是忘记结束打卡后很久才补结束`
      : '异常类型：忘记结束打卡（这条记录没有结束时间，而且并不是当前正在进行的打卡）',
    `结束时间约束：${limitText}`,
    '',
    '附近的记录（带 ★ 的是异常记录）：',
    ...before.map((e) => line(e)),
    line(entry, '★ '),
    ...after.map((e) => line(e)),
    '',
    `近期正常日子的起止时间（参考收工习惯）：`,
    ...(habits.length ? habits : ['（没有可参考的历史记录）'])
  ].join('\n')
}

// 只产出建议，不会修改任何记录；真正写入由用户点击"应用"后经 health:applyFix 完成，并会重新校验
export async function suggestHealthFix({ entryId } = {}) {
  const config = resolveAiConfig()
  const issue = findHealthIssue(entryId)
  if (!issue) {
    throw new Error('这条记录当前没有被判定为异常，无需修复')
  }
  const now = Date.now()
  const { entry, kind } = issue
  if (kind === 'orphaned' && getEndLimit(issue, now).latest <= entry.startAt) {
    throw new Error('这条记录之后紧接着就有新的记录，没有可补的结束时间，请手动编辑或删除')
  }

  const text = await requestShortText(config, SYSTEM_PROMPT, buildPrompt(issue, now), 600)
  const parsed = parseJsonObject(text, '修复建议')
  const reason = typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 120) : ''

  if (parsed.action === 'none') {
    return { suggestion: { action: 'none', reason: reason || '依据不足，无法可靠判断' } }
  }
  if (!FIX_ACTIONS.includes(parsed.action)) {
    throw new Error('AI 返回了无法识别的修复方式，请重试')
  }

  let fix
  try {
    fix = validateFix(
      issue,
      { action: parsed.action, endAt: parseDateTime(parsed.endTime), resumeAt: parseDateTime(parsed.resumeTime) },
      now
    )
  } catch (err) {
    throw new Error(`AI 给出的建议不合理（${err.message}），请手动编辑`)
  }
  return {
    suggestion: {
      action: fix.action,
      endAt: fix.endAt,
      resumeAt: fix.resumeAt ?? null,
      reason,
      preview: describeFix(issue, fix)
    }
  }
}

export function register(ipcMain) {
  handle(ipcMain, 'ai-summary:suggestHealthFix', suggestHealthFix)
}
