import { v4 as uuidv4 } from 'uuid'
import { store } from '../store/index.js'

export function listTags(filter = {}) {
  const list = store.tags.data.list
  return filter.includeArchived ? list : list.filter((t) => !t.archived)
}

export function createTag({ name, color } = {}) {
  const trimmedName = (name || '').trim()
  if (!trimmedName) throw new Error('标签名称不能为空')
  const tag = {
    id: uuidv4(),
    name: trimmedName,
    color: color || '#595959',
    isBuiltin: false,
    archived: false
  }
  store.tags.data.list.push(tag)
  store.tags.scheduleFlush()
  return tag
}

export function updateTag(id, patch) {
  const tag = store.tags.data.list.find((t) => t.id === id)
  if (!tag) throw new Error('标签不存在')
  if (patch && patch.name !== undefined && !patch.name.trim()) {
    throw new Error('标签名称不能为空')
  }
  Object.assign(tag, patch)
  store.tags.scheduleFlush()
  return tag
}

export function deleteTag(id) {
  const tag = store.tags.data.list.find((t) => t.id === id)
  if (!tag) return { deleted: false, archived: false, tag: null }
  if (tag.isBuiltin) throw new Error('内置标签不可删除')

  const referenced = store.entries.data.list.some((e) => e.tagId === id)
  if (referenced) {
    const updated = updateTag(id, { archived: true })
    return { deleted: false, archived: true, tag: updated }
  }
  const idx = store.tags.data.list.findIndex((t) => t.id === id)
  const [removed] = store.tags.data.list.splice(idx, 1)
  store.tags.scheduleFlush()
  return { deleted: true, archived: false, tag: removed }
}

export function register(ipcMain) {
  ipcMain.handle('tags:list', (_e, filter) => listTags(filter))
  ipcMain.handle('tags:create', (_e, payload) => createTag(payload))
  ipcMain.handle('tags:update', (_e, { id, patch }) => updateTag(id, patch))
  ipcMain.handle('tags:delete', (_e, id) => deleteTag(id))
}
