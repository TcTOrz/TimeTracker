<template>
  <div>
    <TopStatsBar :today-hours="todayHours" :week-hours="weekHours" :active-label="activeLabel" />

    <a-card class="clock-card" :bordered="false" v-if="isToday">
      <div class="clock-bar">
        <div class="clock-selectors">
          <a-select
            v-model:value="selectedProjectId"
            style="width: 180px"
            placeholder="选择项目"
            :options="projectOptions"
          />
          <a-select
            v-model:value="selectedTagId"
            style="width: 140px"
            placeholder="选择标签"
            allow-clear
            :options="tagOptions"
          />
          <a-select
            v-model:value="selectedVersionId"
            style="width: 140px"
            placeholder="选择版本"
            allow-clear
            :options="versionOptions"
          />
        </div>
        <a-divider type="vertical" class="clock-divider" />
        <div class="clock-actions">
          <a-button type="primary" @click="handleClockStart">
            {{ active ? '切换项目' : '开始工作' }}
          </a-button>
          <a-button danger v-if="active" @click="handleClockStop">结束打卡</a-button>
          <a-button @click="openManualModal()">+ 补填记录</a-button>
        </div>
      </div>
    </a-card>
    <a-alert
      v-else
      class="clock-card"
      type="info"
      show-icon
      message="正在查看历史日期，仅可补填/编辑该日的记录，打卡请回到今天"
    />

    <a-card :bordered="false" class="timeline-card">
      <template #title>
        <a-space>
          <a-button size="small" @click="shiftDate(-1)">‹ 前一天</a-button>
          <a-date-picker
            v-model:value="selectedDate"
            value-format="YYYY-MM-DD"
            :allow-clear="false"
            :disabled-date="disabledDate"
          />
          <a-button size="small" :disabled="isToday" @click="shiftDate(1)">后一天 ›</a-button>
          <a-button size="small" v-if="!isToday" @click="goToday">回到今天</a-button>
        </a-space>
      </template>
      <template #extra>
        <a-space :size="20">
          <AiSummaryButton label="✨ AI 补填" @click="aiDraftOpen = true" />
          <AiSummaryButton
            :loading="ai.loading.value"
            :disabled="!entries.length"
            :regenerate="!!ai.text.value"
            @click="generateDaySummary"
          />
          <a-button v-if="!isToday" @click="openManualModal()">+ 补填这一天</a-button>
          <span v-else class="total-hours">合计 {{ totalHours.toFixed(1) }} 小时</span>
        </a-space>
      </template>
      <AiSummaryResult
        :text="ai.text.value"
        :error="ai.error.value"
        :cached="ai.cached.value"
        :prompt="ai.prompt.value"
        :system-prompt="ai.systemPrompt.value"
        :show-prompt="ai.showPrompt.value"
      />
      <TimelineList :entries="entries" @edit="openManualModal" @delete="handleDelete" />
    </a-card>

    <AiEntryDraftModal v-model:open="aiDraftOpen" @draft="handleAiDraft" />

    <EntryEditModal
      v-model:open="modalOpen"
      :entry="editingEntry"
      :draft="entryDraft"
      :default-date="selectedDate"
      :projects="activeProjects"
      :tags="activeTags"
      :versions="versions"
      @submit="handleManualSubmit"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { useRoute } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
import TopStatsBar from '../components/TopStatsBar.vue'
import TimelineList from '../components/TimelineList.vue'
import EntryEditModal from '../components/EntryEditModal.vue'
import AiEntryDraftModal from '../components/AiEntryDraftModal.vue'
import AiSummaryButton from '../components/AiSummaryButton.vue'
import AiSummaryResult from '../components/AiSummaryResult.vue'
import { useAiSummary } from '../composables/useAiSummary.js'
import { useProjects } from '../composables/useProjects.js'
import { useTags } from '../composables/useTags.js'
import { useVersions } from '../composables/useVersions.js'
import { sortVersionsInUseFirst } from '../utils/version.js'
import { useEntries } from '../composables/useEntries.js'
import { MAX_REASONABLE_SESSION_HOURS } from '../utils/constants.js'

const route = useRoute()
const todayStr = dayjs().format('YYYY-MM-DD')
const selectedDate = ref(todayStr)
const isToday = computed(() => selectedDate.value === todayStr)

const { projects, activeProjects, fetchProjects } = useProjects()
const { tags, activeTags, fetchTags } = useTags()
const { versions, fetchVersions } = useVersions()
const {
  entries,
  totalHours,
  active,
  clockStart,
  clockStop,
  createManualEntry,
  updateManualEntry,
  deleteManualEntry
} = useEntries(selectedDate)

const ai = useAiSummary()
// 切换日期后旧的 AI 复盘不再对应当前这一天，清空等待用户重新触发
watch(selectedDate, () => ai.reset())

function generateDaySummary() {
  const date = selectedDate.value
  ai.run(() => window.api.aiSummary.generateDay({ date }))
}

const selectedProjectId = ref(null)
const selectedTagId = ref(null)
const selectedVersionId = ref(null)
const weekHours = ref(0)
// 查看"今天"时与 useEntries 的 totalHours 是同一份数据，直接复用，避免重复请求 stats:getDaily
const todayHoursFetched = ref(0)
const todayHours = computed(() => (isToday.value ? totalHours.value : todayHoursFetched.value))

const projectOptions = computed(() => activeProjects.value.map((p) => ({ label: p.name, value: p.id })))
const tagOptions = computed(() => activeTags.value.map((t) => ({ label: t.name, value: t.id })))
const versionOptions = computed(() =>
  sortVersionsInUseFirst(
    versions.value.filter(
      (v) => v.projectId === selectedProjectId.value && !v.archived && (!v.endDate || v.endDate >= todayStr)
    ),
    todayStr
  ).map((v) => ({ label: v.name, value: v.id }))
)

watch(selectedProjectId, () => {
  selectedVersionId.value = null
})
const activeLabel = computed(() => {
  if (!active.value) return ''
  const p = projects.value.find((item) => item.id === active.value.projectId)
  if (p) return p.name
  if (active.value.type === 'break') return '休息'
  if (active.value.type === 'leave') return '休假'
  return '工作中'
})

function disabledDate(current) {
  return !!current && current > dayjs().endOf('day')
}

function shiftDate(delta) {
  selectedDate.value = dayjs(selectedDate.value).add(delta, 'day').format('YYYY-MM-DD')
}

function goToday() {
  selectedDate.value = todayStr
}

function thisWeekRange() {
  const now = dayjs()
  const dow = now.day()
  const diffToMonday = dow === 0 ? 6 : dow - 1
  const monday = now.subtract(diffToMonday, 'day')
  return { start: monday.format('YYYY-MM-DD'), end: monday.add(6, 'day').format('YYYY-MM-DD') }
}

async function loadWeekHours() {
  const { start, end } = thisWeekRange()
  const range = await window.api.stats.getRange(start, end)
  weekHours.value = range.totalHours
}

async function loadTodayHours() {
  if (isToday.value) return
  const daily = await window.api.stats.getDaily(todayStr)
  todayHoursFetched.value = daily.totalHours
}

watch(isToday, (val) => {
  if (!val) loadTodayHours()
})

// 当前这条进行中的记录是否已经持续异常长的时间（很可能是忘记结束打卡）
function activeSessionTooLong() {
  return active.value && dayjs().diff(dayjs(active.value.startAt), 'hour', true) > MAX_REASONABLE_SESSION_HOURS
}

function confirmLongActiveSession(onOk) {
  Modal.confirm({
    title: '检测到异常长时间的打卡记录',
    content: `当前记录从 ${dayjs(active.value.startAt).format('MM-DD HH:mm')} 开始，已经持续超过 ${MAX_REASONABLE_SESSION_HOURS} 小时，很可能是忘记结束打卡。建议先去"编辑"修正真实的下班时间，再继续。`,
    okText: '仍然继续',
    cancelText: '取消，去编辑',
    onOk
  })
}

async function doClockStart() {
  await clockStart({
    projectId: selectedProjectId.value,
    tagId: selectedTagId.value,
    versionId: selectedVersionId.value,
    type: 'work'
  })
  message.success('已开始记录')
}

async function handleClockStart() {
  if (!selectedProjectId.value) {
    message.warning('请先选择项目')
    return
  }
  if (activeSessionTooLong()) {
    confirmLongActiveSession(doClockStart)
    return
  }
  await doClockStart()
}

async function doClockStop() {
  await clockStop()
  message.success('已结束打卡')
}

async function handleClockStop() {
  if (activeSessionTooLong()) {
    confirmLongActiveSession(doClockStop)
    return
  }
  await doClockStop()
}

const modalOpen = ref(false)
const editingEntry = ref(null)
const entryDraft = ref(null)
const aiDraftOpen = ref(false)

function openManualModal(entry) {
  editingEntry.value = entry || null
  entryDraft.value = null
  modalOpen.value = true
}

// AI 只给出草稿：打开补填弹窗预填，用户核对并保存后才会真正写入
function handleAiDraft({ draft, hasMore }) {
  editingEntry.value = null
  entryDraft.value = draft
  modalOpen.value = true
  if (hasMore) message.info('描述里包含多条记录，目前只整理了第一条，保存后可再次描述其余的')
}

async function handleManualSubmit(payload) {
  if (editingEntry.value) {
    // 聚合编辑：组内第一条记录承载编辑后的值，组内其余记录一并删除，合并为一条
    const [keepId, ...restIds] = editingEntry.value.mergedIds || [editingEntry.value.id]
    await updateManualEntry(keepId, payload)
    for (const id of restIds) {
      await deleteManualEntry(id)
    }
  } else {
    await createManualEntry({ ...payload, source: 'manual' })
    // AI 草稿常常指向其他日期（如"昨天"），保存后跳到那一天，否则当前页面看不到刚存的记录
    const entryDate = dayjs(payload.startAt).format('YYYY-MM-DD')
    if (entryDraft.value && entryDate !== selectedDate.value) selectedDate.value = entryDate
  }
  modalOpen.value = false
}

async function handleDelete(ids) {
  for (const id of ids) {
    await deleteManualEntry(id)
  }
  message.success('已删除')
}

// 从数据健康检查弹窗"去编辑"跳转过来时，定位到目标日期并直接打开编辑框（只处理一次，避免每次 entries 刷新都重新弹窗）
function tryOpenFromRouteQuery() {
  const editId = route.query.editId
  const target = entries.value.find((e) => e.id === editId)
  if (!target) return false
  openManualModal({ ...target, mergedIds: [target.id] })
  return true
}

let unsubscribe = null
onMounted(() => {
  fetchProjects()
  fetchTags()
  fetchVersions()
  loadWeekHours()
  loadTodayHours()
  unsubscribe = window.api.entries.onChanged(() => {
    loadWeekHours()
    loadTodayHours()
  })
  if (route.query.date) selectedDate.value = route.query.date
  if (route.query.editId) {
    const stopWatch = watch(
      entries,
      () => {
        if (tryOpenFromRouteQuery()) stopWatch()
      },
      { immediate: true }
    )
  }
})
onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})
</script>

<style scoped>
.clock-card,
.timeline-card {
  margin-top: var(--space-xl);
}
.total-hours {
  color: var(--primary-color);
  font-weight: 600;
}
.clock-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-md);
}
.clock-selectors,
.clock-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-md);
}
.clock-divider {
  height: 24px;
  margin: 0;
}
@media (max-width: 720px) {
  .clock-divider {
    display: none;
  }
}
</style>
