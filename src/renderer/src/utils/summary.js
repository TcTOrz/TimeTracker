export function buildSummary(current, previous, rangeLabel) {
  const lines = [`${rangeLabel}共记录 ${current.totalHours.toFixed(1)} 小时。`]
  if (current.byProject.length) {
    const top = current.byProject[0]
    const pct = current.totalHours > 0 ? ((top.hours / current.totalHours) * 100).toFixed(0) : 0
    lines.push(`其中主要投入在「${top.name}」，占比 ${pct}%（${top.hours.toFixed(1)} 小时）。`)
  }
  if (previous) {
    const diff = current.totalHours - previous.totalHours
    if (Math.abs(diff) < 0.1) {
      lines.push('总工时与上一周期基本持平。')
    } else {
      const trend = diff > 0 ? '增加' : '减少'
      const diffPct =
        previous.totalHours > 0 ? `（${trend} ${Math.abs((diff / previous.totalHours) * 100).toFixed(0)}%）` : ''
      lines.push(`总工时较上一周期${trend}了 ${Math.abs(diff).toFixed(1)} 小时${diffPct}。`)
    }
  }
  return lines.join('')
}
