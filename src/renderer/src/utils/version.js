// 判断版本相对于给定日期是否"使用中"（已开始且未结束，未归档）
export function isVersionInUse(version, refDateStr) {
  if (version.archived) return false
  if (version.startDate && version.startDate > refDateStr) return false
  if (version.endDate && version.endDate < refDateStr) return false
  return true
}

// 使用中的版本排在前面，组内保持原有顺序
export function sortVersionsInUseFirst(list, refDateStr) {
  return [...list].sort((a, b) => Number(isVersionInUse(b, refDateStr)) - Number(isVersionInUse(a, refDateStr)))
}
