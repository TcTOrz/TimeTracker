import { ref, watch, onMounted, onUnmounted } from 'vue'
import dayjs from 'dayjs'

// dateRef 为可选的 ref<string>('YYYY-MM-DD')，缺省时始终查询"今天"
export function useEntries(dateRef) {
  const entries = ref([])
  const totalHours = ref(0)
  const active = ref(null)

  async function refresh() {
    const dateStr = dateRef?.value || dayjs().format('YYYY-MM-DD')
    const daily = await window.api.stats.getDaily(dateStr)
    entries.value = daily.entries
    totalHours.value = daily.totalHours
    active.value = await window.api.entries.getActive()
  }

  async function clockStart(payload) {
    await window.api.entries.clockStart(payload)
  }
  async function clockStop() {
    await window.api.entries.clockStop()
  }
  async function createManualEntry(payload) {
    await window.api.entries.create(payload)
  }
  async function updateManualEntry(id, patch) {
    await window.api.entries.update(id, patch)
  }
  async function deleteManualEntry(id) {
    await window.api.entries.delete(id)
  }

  let unsubscribe = null
  onMounted(() => {
    refresh()
    unsubscribe = window.api.entries.onChanged(() => refresh())
  })
  onUnmounted(() => {
    if (unsubscribe) unsubscribe()
  })
  if (dateRef) watch(dateRef, refresh)

  return {
    entries,
    totalHours,
    active,
    refresh,
    clockStart,
    clockStop,
    createManualEntry,
    updateManualEntry,
    deleteManualEntry
  }
}
