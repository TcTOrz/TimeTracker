import { computed } from 'vue'
import { createListResource } from './createListResource.js'

const { list: projects, fetchList: fetchProjects } = createListResource(() =>
  window.api.projects.list({ includeArchived: true })
)
const activeProjects = computed(() => projects.value.filter((p) => !p.archived))

export function useProjects() {
  async function createProject(payload) {
    await window.api.projects.create(payload)
    await fetchProjects({ force: true })
  }
  async function updateProject(id, patch) {
    await window.api.projects.update(id, patch)
    await fetchProjects({ force: true })
  }
  async function removeProject(id) {
    const result = await window.api.projects.delete(id)
    await fetchProjects({ force: true })
    return result
  }

  return { projects, activeProjects, fetchProjects, createProject, updateProject, removeProject }
}
