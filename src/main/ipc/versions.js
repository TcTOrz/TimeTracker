import { v4 as uuidv4 } from 'uuid'
import { store } from '../store/index.js'

export function listVersions(filter = {}) {
  let list = store.versions.data.list
  if (!filter.includeArchived) list = list.filter((v) => !v.archived)
  if (filter.projectId) list = list.filter((v) => v.projectId === filter.projectId)
  return list
}

export function createVersion({ projectId, name, color, startDate, endDate, estimatedHours } = {}) {
  if (!projectId) throw new Error('版本必须归属一个项目')
  const trimmedName = (name || '').trim()
  if (!trimmedName) throw new Error('版本名称不能为空')
  const version = {
    id: uuidv4(),
    projectId,
    name: trimmedName,
    color: color || '#595959',
    startDate: startDate || null,
    endDate: endDate || null,
    archived: false,
    estimatedHours: estimatedHours != null ? Number(estimatedHours) : null,
    createdAt: Date.now()
  }
  store.versions.data.list.push(version)
  store.versions.scheduleFlush()
  return version
}

export function updateVersion(id, patch) {
  const version = store.versions.data.list.find((v) => v.id === id)
  if (!version) throw new Error('版本不存在')
  if (patch && patch.name !== undefined && !patch.name.trim()) {
    throw new Error('版本名称不能为空')
  }
  Object.assign(version, patch)
  store.versions.scheduleFlush()
  return version
}

export function deleteVersion(id) {
  const version = store.versions.data.list.find((v) => v.id === id)
  if (!version) return { deleted: false, archived: false, version: null }

  const referenced = store.entries.data.list.some((e) => e.versionId === id)
  if (referenced) {
    const updated = updateVersion(id, { archived: true })
    return { deleted: false, archived: true, version: updated }
  }
  const idx = store.versions.data.list.findIndex((v) => v.id === id)
  const [removed] = store.versions.data.list.splice(idx, 1)
  store.versions.scheduleFlush()
  return { deleted: true, archived: false, version: removed }
}

export function register(ipcMain) {
  ipcMain.handle('versions:list', (_e, filter) => listVersions(filter))
  ipcMain.handle('versions:create', (_e, payload) => createVersion(payload))
  ipcMain.handle('versions:update', (_e, { id, patch }) => updateVersion(id, patch))
  ipcMain.handle('versions:delete', (_e, id) => deleteVersion(id))
}
