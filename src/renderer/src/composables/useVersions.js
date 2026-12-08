import { createListResource } from './createListResource.js'

const { list: versions, fetchList: fetchVersions } = createListResource(() =>
  window.api.versions.list({ includeArchived: true })
)

export function useVersions() {
  async function createVersion(payload) {
    await window.api.versions.create(payload)
    await fetchVersions({ force: true })
  }
  async function updateVersion(id, patch) {
    await window.api.versions.update(id, patch)
    await fetchVersions({ force: true })
  }
  async function removeVersion(id) {
    const result = await window.api.versions.delete(id)
    await fetchVersions({ force: true })
    return result
  }

  return { versions, fetchVersions, createVersion, updateVersion, removeVersion }
}
