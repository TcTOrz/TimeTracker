import dayjs from 'dayjs'

function combineTime(dayStart, hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return dayStart.hour(h).minute(m).second(0).millisecond(0).valueOf()
}

// 返回扣除配置的休息时间段重叠部分后的有效时长（毫秒）。按 entry 当天的日期解析休息时间段。
export function effectiveDurationMs(startAt, endAt, restPeriods) {
  let duration = endAt - startAt
  if (duration <= 0) return 0
  if (!restPeriods || restPeriods.length === 0) return duration

  const dayStart = dayjs(startAt).startOf('day')
  for (const { start, end } of restPeriods) {
    const restStart = combineTime(dayStart, start)
    const restEnd = combineTime(dayStart, end)
    const overlapStart = Math.max(startAt, restStart)
    const overlapEnd = Math.min(endAt, restEnd)
    if (overlapEnd > overlapStart) {
      duration -= overlapEnd - overlapStart
    }
  }
  return Math.max(0, duration)
}

export function effectiveDurationHours(startAt, endAt, restPeriods) {
  return effectiveDurationMs(startAt, endAt, restPeriods) / 3600000
}

// 把一段时间按自然日切分，每段分别扣减当天的休息时段，避免跨天记录把全部时长压到起始那一天
export function splitDurationByDay(startAt, endAt, restPeriods) {
  if (!endAt || endAt <= startAt) return []
  const segments = []
  let cursor = startAt
  while (cursor < endAt) {
    const dayStart = dayjs(cursor).startOf('day')
    const dayEndExclusive = dayStart.add(1, 'day').valueOf()
    const segmentEnd = Math.min(endAt, dayEndExclusive)
    const ms = effectiveDurationMs(cursor, segmentEnd, restPeriods)
    if (ms > 0) segments.push({ date: dayStart.format('YYYY-MM-DD'), ms })
    cursor = segmentEnd
  }
  return segments
}

export function splitDurationHoursByDay(startAt, endAt, restPeriods) {
  return splitDurationByDay(startAt, endAt, restPeriods).map((s) => ({ date: s.date, hours: s.ms / 3600000 }))
}

// 只有当前真正打卡中的记录（id 与 activeEntryId 一致）才用"现在"兜底持续计时；
// 其余因异常退出等原因残留的 endAt=null 孤儿记录不应被当作"仍在进行中、算到现在"，
// 否则会把损坏数据的时长无限放大到每一天的统计里，改用 updatedAt 兜底把影响范围限制住
export function resolveEffectiveEndAt(entry, activeEntryId) {
  if (entry.endAt != null) return entry.endAt
  if (entry.id === activeEntryId) return Date.now()
  return entry.updatedAt ?? entry.createdAt ?? entry.startAt
}
