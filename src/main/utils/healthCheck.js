import { store } from '../store/index.js'
import { nonDeletedEntries } from '../ipc/entries.js'

// 与渲染进程 utils/constants.js 保持一致但各自独立定义（主进程/渲染进程不共享模块）
export const MAX_REASONABLE_SESSION_HOURS = 16

export function checkDataHealth() {
  const activeEntryId = store.settings.data.activeEntryId
  const orphaned = []
  const tooLong = []
  for (const e of nonDeletedEntries()) {
    if (e.endAt == null) {
      // 真孤儿：直接查原始字段，不能用 resolveEffectiveEndAt 的计算结果判断
      if (e.id !== activeEntryId) orphaned.push(e)
      continue
    }
    if ((e.endAt - e.startAt) / 3600000 > MAX_REASONABLE_SESSION_HOURS) tooLong.push(e)
  }
  return { orphaned, tooLong }
}
