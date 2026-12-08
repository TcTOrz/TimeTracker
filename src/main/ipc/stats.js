import dayjs from 'dayjs'
import { store } from '../store/index.js'
import { listProjects } from './projects.js'
import { listTags } from './tags.js'
import { listVersions } from './versions.js'
import { nonDeletedEntries } from './entries.js'
import { effectiveDurationHours, splitDurationHoursByDay, resolveEffectiveEndAt } from '../utils/duration.js'

function indexById(list) {
  const map = {}
  for (const item of list) map[item.id] = item
  return map
}

function restPeriods() {
  return store.settings.data.restPeriods || []
}

export function getDaily(dateStr) {
  const day = dayjs(dateStr, 'YYYY-MM-DD')
  const dayStart = day.startOf('day').valueOf()
  const dayEnd = day.endOf('day').valueOf()
  const projects = indexById(listProjects({ includeArchived: true }))
  const tags = indexById(listTags({ includeArchived: true }))
  const versions = indexById(listVersions({ includeArchived: true }))
  const rest = restPeriods()
  const activeEntryId = store.settings.data.activeEntryId

  const entries = nonDeletedEntries()
    .filter((e) => e.startAt >= dayStart && e.startAt <= dayEnd)
    .map((e) => ({
      ...e,
      durationHours: effectiveDurationHours(e.startAt, resolveEffectiveEndAt(e, activeEntryId), rest),
      projectName: e.projectId ? projects[e.projectId]?.name || '未知项目' : null,
      projectColor: e.projectId ? projects[e.projectId]?.color || '#bfbfbf' : null,
      tagName: e.tagId ? tags[e.tagId]?.name || null : null,
      versionName: e.versionId ? versions[e.versionId]?.name || null : null
    }))
    .sort((a, b) => a.startAt - b.startAt)

  // 合计只取每条记录落在 dateStr 当天的那一段时长，避免跨天记录把全部时长压到起始那一天
  const totalHours = entries.reduce((sum, e) => {
    const segments = splitDurationHoursByDay(e.startAt, resolveEffectiveEndAt(e, activeEntryId), rest)
    const dayPortion = segments.find((s) => s.date === dateStr)?.hours || 0
    return sum + dayPortion
  }, 0)
  return { date: dateStr, entries, totalHours }
}

export function getRange(startStr, endStr) {
  const start = dayjs(startStr, 'YYYY-MM-DD').startOf('day').valueOf()
  const end = dayjs(endStr, 'YYYY-MM-DD').endOf('day').valueOf()
  const projects = indexById(listProjects({ includeArchived: true }))
  const tags = indexById(listTags({ includeArchived: true }))
  const versions = indexById(listVersions({ includeArchived: true }))
  const rest = restPeriods()
  const activeEntryId = store.settings.data.activeEntryId
  // 与范围有重叠即纳入，而不是只看 startAt 是否落在范围内——跨天记录才能被正确裁剪
  const entries = nonDeletedEntries().filter(
    (e) => e.startAt <= end && resolveEffectiveEndAt(e, activeEntryId) >= start
  )

  const byProjectMap = new Map()
  const byDayMap = new Map()
  const byTagMap = new Map()
  const byDayTagMap = new Map()
  const byVersionMap = new Map()
  let totalHours = 0

  for (const e of entries) {
    // 按自然日切分后，只保留落在 [startStr, endStr] 范围内的分段，跨出范围的部分不计入
    const segments = splitDurationHoursByDay(e.startAt, resolveEffectiveEndAt(e, activeEntryId), rest).filter(
      (s) => s.date >= startStr && s.date <= endStr
    )
    const hours = segments.reduce((sum, s) => sum + s.hours, 0)
    if (hours <= 0) continue
    totalHours += hours

    const projKey = e.projectId || (e.type === 'leave' ? '__leave__' : '__break__')
    const projLabel = e.projectId
      ? projects[e.projectId]?.name || '未知项目'
      : e.type === 'leave'
        ? '休假'
        : '休息'
    const projColor = e.projectId ? projects[e.projectId]?.color || '#bfbfbf' : e.type === 'leave' ? '#13c2c2' : '#bfbfbf'
    const prevProj = byProjectMap.get(projKey) || {
      projectId: e.projectId,
      name: projLabel,
      color: projColor,
      hours: 0
    }
    prevProj.hours += hours
    byProjectMap.set(projKey, prevProj)

    for (const s of segments) {
      byDayMap.set(s.date, (byDayMap.get(s.date) || 0) + s.hours)
    }

    if (e.tagId) {
      const tagLabel = tags[e.tagId]?.name || '未知标签'
      byTagMap.set(tagLabel, (byTagMap.get(tagLabel) || 0) + hours)
      for (const s of segments) {
        if (!byDayTagMap.has(s.date)) byDayTagMap.set(s.date, new Map())
        const dayMap = byDayTagMap.get(s.date)
        dayMap.set(tagLabel, (dayMap.get(tagLabel) || 0) + s.hours)
      }
    }

    if (e.versionId) {
      const version = versions[e.versionId]
      const versionLabel = version
        ? `${projects[version.projectId]?.name || '未知项目'}-${version.name}`
        : '未知版本'
      const prevVersion = byVersionMap.get(e.versionId) || {
        versionId: e.versionId,
        name: versionLabel,
        color: version?.color || '#bfbfbf',
        hours: 0
      }
      prevVersion.hours += hours
      byVersionMap.set(e.versionId, prevVersion)
    }
  }

  const TAG_PALETTE = ['#0e7490', '#13c2c2', '#faad14', '#eb5a46', '#9254de', '#52c41a', '#f5222d', '#2f54eb']
  const sortedTagNames = [...byTagMap.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  const sortedDates = [...byDayMap.keys()].sort((a, b) => a.localeCompare(b))
  const byTagTrend = {
    dates: sortedDates,
    series: sortedTagNames.map((name, i) => ({
      name,
      color: TAG_PALETTE[i % TAG_PALETTE.length],
      data: sortedDates.map((d) => Math.round((byDayTagMap.get(d)?.get(name) || 0) * 10) / 10)
    }))
  }

  return {
    totalHours,
    byProject: [...byProjectMap.values()].sort((a, b) => b.hours - a.hours),
    byDay: [...byDayMap.entries()]
      .map(([date, hours]) => ({ date, hours }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    byTag: [...byTagMap.entries()]
      .map(([name, hours]) => ({ name, hours }))
      .sort((a, b) => b.hours - a.hours),
    byTagTrend,
    byVersion: [...byVersionMap.values()].sort((a, b) => b.hours - a.hours)
  }
}

export function register(ipcMain) {
  ipcMain.handle('stats:getDaily', (_e, dateStr) => getDaily(dateStr))
  ipcMain.handle('stats:getRange', (_e, { start, end }) => getRange(start, end))
}
