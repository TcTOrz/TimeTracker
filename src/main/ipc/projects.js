import { v4 as uuidv4 } from 'uuid'
import { store } from '../store/index.js'

export function listProjects(filter = {}) {
  const list = store.projects.data.list
  return filter.includeArchived ? list : list.filter((p) => !p.archived)
}

export function createProject({ name, color, estimatedHours } = {}) {
  const trimmedName = (name || '').trim()
  if (!trimmedName) throw new Error('项目名称不能为空')
  const project = {
    id: uuidv4(),
    name: trimmedName,
    color: color || '#1677ff',
    archived: false,
    estimatedHours: estimatedHours != null ? Number(estimatedHours) : null,
    createdAt: Date.now()
  }
  store.projects.data.list.push(project)
  store.projects.scheduleFlush()
  return project
}

export function updateProject(id, patch) {
  const project = store.projects.data.list.find((p) => p.id === id)
  if (!project) throw new Error('项目不存在')
  if (patch && patch.name !== undefined && !patch.name.trim()) {
    throw new Error('项目名称不能为空')
  }
  Object.assign(project, patch)
  store.projects.scheduleFlush()
  return project
}

// 被记录引用的项目只软删除（归档），未被引用的才真正移除
export function deleteProject(id) {
  const referenced = store.entries.data.list.some((e) => e.projectId === id)
  if (referenced) {
    const project = updateProject(id, { archived: true })
    return { deleted: false, archived: true, project }
  }
  const idx = store.projects.data.list.findIndex((p) => p.id === id)
  if (idx === -1) return { deleted: false, archived: false, project: null }
  const [project] = store.projects.data.list.splice(idx, 1)
  store.projects.scheduleFlush()
  // 项目被真正删除时，同步清理其下的版本，避免遗留孤儿数据
  store.versions.data.list = store.versions.data.list.filter((v) => v.projectId !== id)
  store.versions.scheduleFlush()
  return { deleted: true, archived: false, project }
}

export function register(ipcMain) {
  ipcMain.handle('projects:list', (_e, filter) => listProjects(filter))
  ipcMain.handle('projects:create', (_e, payload) => createProject(payload))
  ipcMain.handle('projects:update', (_e, { id, patch }) => updateProject(id, patch))
  ipcMain.handle('projects:delete', (_e, id) => deleteProject(id))
}
