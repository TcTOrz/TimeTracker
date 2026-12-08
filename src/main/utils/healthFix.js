import dayjs from 'dayjs'
import { nonDeletedEntries, updateEntry, createEntry } from '../ipc/entries.js'
import { checkDataHealth, MAX_REASONABLE_SESSION_HOURS } from './healthCheck.js'

const HOUR_MS = 3600000
export const FIX_ACTIONS = ['set_end', 'split']

export function findHealthIssue(entryId) {
  const { orphaned, tooLong } = checkDataHealth()
  const orphan = orphaned.find((e) => e.id === entryId)
  if (orphan) return { kind: 'orphaned', entry: orphan }
  const long = tooLong.find((e) => e.id === entryId)
  if (long) return { kind: 'tooLong', entry: long }
  return null
}

function nextEntryStart(entry) {
  let next = null
  for (const e of nonDeletedEntries()) {
    if (e.id === entry.id || e.startAt <= entry.startAt) continue
    if (next == null || e.startAt < next) next = e.startAt
  }
  return next
}

// 新结束时间的上限：未结束的记录不能晚于现在和下一条记录的开始（可相等）；时长异常的记录只能比原结束时间更早（不可相等）
export function getEndLimit(issue, now = Date.now()) {
  const { entry, kind } = issue
  if (kind === 'tooLong') return { latest: entry.endAt, inclusive: false }
  const next = nextEntryStart(entry)
  return { latest: next == null ? now : Math.min(next, now), inclusive: true }
}

// AI 给出的方案和用户点击"应用"时提交的方案都走这里：时间戳必须自洽，且修复后不能仍被判为异常
export function validateFix(issue, fix, now = Date.now()) {
  const { entry, kind } = issue
  const maxMs = MAX_REASONABLE_SESSION_HOURS * HOUR_MS
  if (!fix || !FIX_ACTIONS.includes(fix.action)) throw new Error('不支持的修复方式')

  const endAt = fix.endAt
  if (!Number.isFinite(endAt)) throw new Error('缺少有效的结束时间')
  if (endAt <= entry.startAt) throw new Error('结束时间必须晚于开始时间')
  if (endAt - entry.startAt > maxMs) throw new Error('修复后的时长仍然过长')

  const { latest, inclusive } = getEndLimit(issue, now)
  if (inclusive ? endAt > latest : endAt >= latest) {
    throw new Error(
      kind === 'tooLong' ? '结束时间必须早于原来的结束时间' : '结束时间不能晚于当前时间或下一条记录的开始时间'
    )
  }

  if (fix.action === 'set_end') return { action: 'set_end', endAt }

  if (kind !== 'tooLong') throw new Error('未结束的记录只能补上结束时间，不能拆分')
  const resumeAt = fix.resumeAt
  if (!Number.isFinite(resumeAt) || resumeAt <= endAt || resumeAt >= entry.endAt) {
    throw new Error('拆分出的第二段时间范围不合理')
  }
  if (entry.endAt - resumeAt > maxMs) throw new Error('拆分后的第二段时长仍然过长')
  return { action: 'split', endAt, resumeAt }
}

export function describeFix(issue, fix) {
  const { entry } = issue
  const fmt = (ts) => dayjs(ts).format('MM-DD HH:mm')
  const hours = (from, to) => ((to - from) / HOUR_MS).toFixed(1)
  if (fix.action === 'set_end') {
    return `把结束时间改为 ${fmt(fix.endAt)}（时长 ${hours(entry.startAt, fix.endAt)} 小时）`
  }
  return (
    `拆成两段：${fmt(entry.startAt)} – ${fmt(fix.endAt)}（${hours(entry.startAt, fix.endAt)} 小时）` +
    `和 ${fmt(fix.resumeAt)} – ${fmt(entry.endAt)}（${hours(fix.resumeAt, entry.endAt)} 小时），` +
    `中间 ${fmt(fix.endAt)} – ${fmt(fix.resumeAt)} 不计入工时，两段沿用原项目、标签和备注`
  )
}

// 以最新数据重新判定并校验，避免界面上的旧建议落到已被改动过的记录上
export function applyHealthFix({ entryId, action, endAt, resumeAt } = {}) {
  const issue = findHealthIssue(entryId)
  if (!issue) throw new Error('这条记录已经不再异常，无需修复')
  const fix = validateFix(issue, { action, endAt, resumeAt })
  const { entry } = issue
  const originalEndAt = entry.endAt

  updateEntry(entry.id, { endAt: fix.endAt })
  if (fix.action === 'split') {
    createEntry({
      projectId: entry.projectId,
      tagId: entry.tagId,
      versionId: entry.versionId,
      type: entry.type || 'work',
      startAt: fix.resumeAt,
      endAt: originalEndAt,
      note: entry.note,
      source: 'manual'
    })
  }
}
