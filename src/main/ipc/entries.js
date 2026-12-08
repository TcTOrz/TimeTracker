import { v4 as uuidv4 } from 'uuid'
import { store } from '../store/index.js'
import { broadcast } from '../windows.js'

function notifyChanged() {
  broadcast('entries:changed')
}

// 排除已被软删除（回收站中）的记录——所有统计/导出/查询都应基于这份列表，只有回收站视图本身例外
export function nonDeletedEntries() {
  return store.entries.data.list.filter((e) => e.deletedAt == null)
}

export function listEntries(filter = {}) {
  let list = nonDeletedEntries()
  if (filter.startAt != null) list = list.filter((e) => e.startAt >= filter.startAt)
  if (filter.endAt != null) list = list.filter((e) => e.startAt < filter.endAt)
  return [...list].sort((a, b) => a.startAt - b.startAt)
}

export function listDeletedEntries() {
  return store.entries.data.list
    .filter((e) => e.deletedAt != null)
    .sort((a, b) => b.deletedAt - a.deletedAt)
}

export function getActiveEntry() {
  const id = store.settings.data.activeEntryId
  if (!id) return null
  const entry = store.entries.data.list.find((e) => e.id === id)
  if (!entry || entry.endAt != null) {
    if (store.settings.data.activeEntryId) {
      store.settings.data.activeEntryId = null
      store.settings.scheduleFlush()
    }
    return null
  }
  return entry
}

export function getLastEntry() {
  const list = nonDeletedEntries()
  if (list.length === 0) return null
  return [...list].sort((a, b) => b.startAt - a.startAt)[0]
}

// 最近一条有项目归属的工作记录，用于提醒弹窗"沿用上一项目"
export function getLastWorkEntry() {
  const list = nonDeletedEntries().filter((e) => e.type === 'work' && e.projectId)
  if (list.length === 0) return null
  return [...list].sort((a, b) => b.startAt - a.startAt)[0]
}

function assertValidTimeRange(startAt, endAt) {
  if (typeof startAt !== 'number' || !Number.isFinite(startAt)) {
    throw new Error('startAt 必须是有效的时间戳')
  }
  if (endAt != null && (typeof endAt !== 'number' || !Number.isFinite(endAt) || endAt <= startAt)) {
    throw new Error('结束时间必须晚于开始时间')
  }
}

export function createEntry(payload) {
  if (!payload) throw new Error('缺少记录数据')
  assertValidTimeRange(payload.startAt, payload.endAt ?? null)
  const now = Date.now()
  const entry = {
    id: uuidv4(),
    projectId: payload.projectId || null,
    tagId: payload.tagId || null,
    versionId: payload.versionId || null,
    type: payload.type || 'work',
    startAt: payload.startAt,
    endAt: payload.endAt ?? null,
    note: payload.note || '',
    source: payload.source || 'manual',
    createdAt: now,
    updatedAt: now
  }
  store.entries.data.list.push(entry)
  store.entries.scheduleFlush()
  notifyChanged()
  return entry
}

export function updateEntry(id, patch) {
  const entry = store.entries.data.list.find((e) => e.id === id)
  if (!entry) throw new Error('记录不存在')
  if (patch && (patch.startAt !== undefined || patch.endAt !== undefined)) {
    const nextStartAt = patch.startAt !== undefined ? patch.startAt : entry.startAt
    const nextEndAt = patch.endAt !== undefined ? patch.endAt : entry.endAt
    assertValidTimeRange(nextStartAt, nextEndAt)
  }
  Object.assign(entry, patch, { updatedAt: Date.now() })
  store.entries.scheduleFlush()
  notifyChanged()
  return entry
}

// 软删除：只打上 deletedAt 标记，不物理移除，可在回收站里恢复；真正的物理删除见 purgeEntry
function _deleteOne(id) {
  const entry = store.entries.data.list.find((e) => e.id === id)
  if (!entry) return false
  entry.deletedAt = Date.now()
  entry.updatedAt = entry.deletedAt
  if (store.settings.data.activeEntryId === id) {
    store.settings.data.activeEntryId = null
  }
  return true
}

export function deleteEntry(id) {
  const ok = _deleteOne(id)
  if (ok) {
    store.entries.scheduleFlush()
    store.settings.scheduleFlush()
    notifyChanged()
  }
  return ok
}

export function batchDeleteEntries(ids) {
  const results = ids.map((id) => ({ id, ok: _deleteOne(id) }))
  store.entries.scheduleFlush()
  store.settings.scheduleFlush()
  notifyChanged()
  return {
    succeeded: results.filter((r) => r.ok).map((r) => r.id),
    failed: results.filter((r) => !r.ok).map((r) => r.id)
  }
}

function _restoreOne(id) {
  const entry = store.entries.data.list.find((e) => e.id === id)
  if (!entry || entry.deletedAt == null) return false
  entry.deletedAt = null
  entry.updatedAt = Date.now()
  return true
}

export function restoreEntry(id) {
  const entry = store.entries.data.list.find((e) => e.id === id)
  if (!entry || entry.deletedAt == null) throw new Error('记录不存在或未被删除')
  entry.deletedAt = null
  entry.updatedAt = Date.now()
  store.entries.scheduleFlush()
  notifyChanged()
  return entry
}

export function batchRestoreEntries(ids) {
  const results = ids.map((id) => ({ id, ok: _restoreOne(id) }))
  store.entries.scheduleFlush()
  notifyChanged()
  return {
    succeeded: results.filter((r) => r.ok).map((r) => r.id),
    failed: results.filter((r) => !r.ok).map((r) => r.id)
  }
}

function _purgeOne(id) {
  const idx = store.entries.data.list.findIndex((e) => e.id === id)
  if (idx === -1) return false
  store.entries.data.list.splice(idx, 1)
  return true
}

// 彻底删除（物理移除），仅用于回收站里的"彻底删除"操作，不可恢复
export function purgeEntry(id) {
  const ok = _purgeOne(id)
  if (ok) {
    store.entries.scheduleFlush()
    notifyChanged()
  }
  return ok
}

export function batchPurgeEntries(ids) {
  const results = ids.map((id) => ({ id, ok: _purgeOne(id) }))
  store.entries.scheduleFlush()
  notifyChanged()
  return {
    succeeded: results.filter((r) => r.ok).map((r) => r.id),
    failed: results.filter((r) => !r.ok).map((r) => r.id)
  }
}

// 打卡：结束当前进行中的记录（如果有），原子地开始一条新记录
export function clockStart({ projectId, tagId, versionId, note, type } = {}) {
  const now = Date.now()
  const active = getActiveEntry()
  if (active) {
    active.endAt = now
    active.updatedAt = now
  }
  const entry = {
    id: uuidv4(),
    projectId: projectId || null,
    tagId: tagId || null,
    versionId: versionId || null,
    type: type || 'work',
    startAt: now,
    endAt: null,
    note: note || '',
    source: 'clock',
    createdAt: now,
    updatedAt: now
  }
  store.entries.data.list.push(entry)
  store.settings.data.activeEntryId = entry.id
  store.entries.scheduleFlush()
  store.settings.scheduleFlush()
  notifyChanged()
  return entry
}

export const clockSwitch = clockStart

// endAt 可选：空闲提示里"结束打卡"需要把结束时间定格在空闲开始时刻，而不是点击按钮的当下
export function clockStop({ endAt } = {}) {
  const active = getActiveEntry()
  if (!active) return null
  const now = Date.now()
  active.endAt =
    typeof endAt === 'number' && Number.isFinite(endAt) ? Math.max(endAt, active.startAt) : now
  active.updatedAt = now
  store.settings.data.activeEntryId = null
  store.entries.scheduleFlush()
  store.settings.scheduleFlush()
  notifyChanged()
  return active
}

// 空闲扣除：在空闲开始时刻截断当前记录，再用相同项目/标签/版本立即新开一条，衔接空闲后的工作
export function deductIdleAndResume(idleStartAt) {
  const active = getActiveEntry()
  if (!active) return null
  const { projectId, tagId, versionId, type } = active
  clockStop({ endAt: idleStartAt })
  return clockStart({ projectId, tagId, versionId, type })
}

export function register(ipcMain) {
  ipcMain.handle('entries:list', (_e, filter) => listEntries(filter))
  ipcMain.handle('entries:create', (_e, payload) => createEntry(payload))
  ipcMain.handle('entries:update', (_e, { id, patch }) => updateEntry(id, patch))
  ipcMain.handle('entries:delete', (_e, id) => deleteEntry(id))
  ipcMain.handle('entries:restore', (_e, id) => restoreEntry(id))
  ipcMain.handle('entries:purge', (_e, id) => purgeEntry(id))
  ipcMain.handle('entries:batchDelete', (_e, ids) => batchDeleteEntries(ids))
  ipcMain.handle('entries:batchRestore', (_e, ids) => batchRestoreEntries(ids))
  ipcMain.handle('entries:batchPurge', (_e, ids) => batchPurgeEntries(ids))
  ipcMain.handle('entries:listDeleted', () => listDeletedEntries())
  ipcMain.handle('entries:clockStart', (_e, payload) => clockStart(payload))
  ipcMain.handle('entries:clockSwitch', (_e, payload) => clockSwitch(payload))
  ipcMain.handle('entries:clockStop', (_e, opts) => clockStop(opts))
  ipcMain.handle('entries:deductIdle', (_e, idleStartAt) => deductIdleAndResume(idleStartAt))
  ipcMain.handle('entries:getActive', () => getActiveEntry())
  ipcMain.handle('entries:getLast', () => getLastEntry())
}
