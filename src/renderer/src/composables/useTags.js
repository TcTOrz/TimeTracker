import { computed } from 'vue'
import { createListResource } from './createListResource.js'

const { list: tags, fetchList: fetchTags } = createListResource(() =>
  window.api.tags.list({ includeArchived: true })
)
const activeTags = computed(() => tags.value.filter((t) => !t.archived))

export function useTags() {
  async function createTag(payload) {
    await window.api.tags.create(payload)
    await fetchTags({ force: true })
  }
  async function updateTag(id, patch) {
    await window.api.tags.update(id, patch)
    await fetchTags({ force: true })
  }
  async function removeTag(id) {
    const result = await window.api.tags.delete(id)
    await fetchTags({ force: true })
    return result
  }

  return { tags, activeTags, fetchTags, createTag, updateTag, removeTag }
}
