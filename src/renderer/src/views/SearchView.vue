<template>
  <div>
    <PageHeader title="历史记录搜索" subtitle="跨日期按项目/标签/关键字查找记录" />

    <a-card :bordered="false" style="margin-bottom: var(--space-lg)">
      <div v-if="viewMode === 'normal'" class="nl-search">
        <div class="nl-search-row">
          <a-input
            v-model:value="nlQuery"
            class="nl-input"
            placeholder="用一句话描述要找的记录，如：上周在某项目里和联调有关的记录"
            allow-clear
            :disabled="nlLoading"
            @press-enter="handleNlSearch"
          />
          <AiSummaryButton
            label="✨ AI 查找"
            :loading="nlLoading"
            :disabled="!nlQuery.trim()"
            @click="handleNlSearch"
          />
        </div>
        <div v-if="nlError" class="nl-feedback nl-error">{{ nlError }}</div>
        <div v-else-if="nlAppliedVisible" class="nl-feedback">AI 已设置筛选：{{ nlApplied }}（可在下方继续调整）</div>
      </div>
      <div class="filter-bar">
        <a-radio-group v-model:value="viewMode" button-style="solid">
          <a-radio-button value="normal">正常记录</a-radio-button>
          <a-radio-button value="trash">回收站</a-radio-button>
        </a-radio-group>
        <a-range-picker v-model:value="dateRange" value-format="YYYY-MM-DD" allow-clear />
        <a-select
          v-model:value="filterProjectId"
          style="width: 160px"
          placeholder="全部项目"
          allow-clear
          :options="projectOptions"
        />
        <a-select
          v-model:value="filterTagId"
          style="width: 140px"
          placeholder="全部标签"
          allow-clear
          :options="tagOptions"
        />
        <a-input
          v-model:value="keyword"
          style="width: 220px"
          placeholder="搜索备注关键字"
          allow-clear
        />
      </div>
    </a-card>

    <a-card :bordered="false">
      <template #title>
        结果（{{ filteredEntries.length }} 条，合计 {{ filteredTotalHours.toFixed(1) }} 小时）
      </template>
      <template v-if="viewMode === 'normal'" #extra>
        <a-space :size="20">
          <AiSummaryButton
            :loading="ai.loading.value"
            :disabled="!filteredEntries.length"
            :regenerate="!!ai.text.value"
            @click="generateSearchSummary"
          />
          <a-button size="small" :disabled="!filteredEntries.length" @click="handleExportResults">
            导出结果
          </a-button>
        </a-space>
      </template>
      <div class="hint">时长为原始时长，未扣除休息时段，与看板统计口径不同</div>
      <AiSummaryResult
        v-if="viewMode === 'normal'"
        :text="ai.text.value"
        :error="ai.error.value"
        :cached="ai.cached.value"
        :prompt="ai.prompt.value"
        :system-prompt="ai.systemPrompt.value"
        :show-prompt="ai.showPrompt.value"
      />
      <div v-if="selectedRowKeys.length" class="batch-bar">
        <span>已选 {{ selectedRowKeys.length }} 条</span>
        <template v-if="viewMode === 'normal'">
          <a-popconfirm title="删除选中的记录？" @confirm="handleBatchDelete">
            <a-button size="small" danger>批量删除</a-button>
          </a-popconfirm>
          <a-button size="small" @click="handleExportSelected">导出选中</a-button>
        </template>
        <template v-else>
          <a-button size="small" @click="handleBatchRestore">批量恢复</a-button>
          <a-popconfirm
            title="彻底删除选中的记录？此操作不可恢复！"
            ok-text="彻底删除"
            ok-type="danger"
            @confirm="handleBatchPurge"
          >
            <a-button size="small" danger>批量彻底删除</a-button>
          </a-popconfirm>
        </template>
      </div>
      <a-table
        :data-source="filteredEntries"
        :columns="columns"
        row-key="id"
        :pagination="{ pageSize: 20 }"
        :loading="loading"
        :scroll="{ x: scrollX }"
        :row-selection="{ selectedRowKeys, onChange: onSelectionChange }"
        class="result-table"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'date'">
            <div class="cell-main">{{ dayjs(record.startAt).format('YYYY-MM-DD') }}</div>
            <div class="cell-sub">
              {{ dayjs(record.startAt).format('HH:mm') }} ~
              <span v-if="record.endAt">{{ dayjs(record.endAt).format('HH:mm') }}</span>
              <span v-else class="running">进行中</span>
            </div>
          </template>
          <template v-else-if="column.key === 'project'">
            <div class="cell-main project-name">
              <span
                class="swatch"
                :style="{ background: record.projectId ? projectColor(record.projectId) : '#bfbfbf' }"
              ></span>
              <span class="project-text">
                {{
                  record.projectId
                    ? projectName(record.projectId)
                    : record.type === 'leave'
                      ? '休假'
                      : '休息'
                }}
              </span>
            </div>
            <div v-if="tagName(record.tagId) || versionName(record.versionId)" class="cell-sub chips">
              <span v-if="tagName(record.tagId)" class="chip chip-tag">{{ tagName(record.tagId) }}</span>
              <span v-if="versionName(record.versionId)" class="chip chip-version">
                {{ versionName(record.versionId) }}
              </span>
            </div>
          </template>
          <template v-else-if="column.key === 'duration'">
            <span class="duration">
              <b>{{ durationHours(record).toFixed(1) }}</b>
              <span class="unit">小时</span>
            </span>
          </template>
          <template v-else-if="column.key === 'note'">
            <div v-if="record.note" class="note-clamp" :title="record.note">{{ record.note }}</div>
            <span v-else class="muted">-</span>
          </template>
          <template v-else-if="column.key === 'deletedAt'">
            <span class="nowrap">{{ dayjs(record.deletedAt).format('YYYY-MM-DD HH:mm') }}</span>
          </template>
          <template v-else-if="column.key === 'actions'">
            <template v-if="viewMode === 'normal'">
              <a @click="openEdit(record)">编辑</a>
              <a-divider type="vertical" />
              <a-popconfirm title="删除该记录？" @confirm="handleDelete(record.id)">
                <a class="danger-link">删除</a>
              </a-popconfirm>
            </template>
            <template v-else>
              <a @click="handleRestore(record.id)">恢复</a>
              <a-divider type="vertical" />
              <a-popconfirm
                title="彻底删除该记录？此操作不可恢复！"
                ok-text="彻底删除"
                ok-type="danger"
                @confirm="handlePurge(record.id)"
              >
                <a class="danger-link">彻底删除</a>
              </a-popconfirm>
            </template>
          </template>
        </template>
      </a-table>
    </a-card>

    <EntryEditModal
      v-model:open="modalOpen"
      :entry="editingEntry"
      :projects="projects"
      :tags="tags"
      :versions="versions"
      @submit="handleSubmit"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import PageHeader from '../components/PageHeader.vue'
import EntryEditModal from '../components/EntryEditModal.vue'
import AiSummaryButton from '../components/AiSummaryButton.vue'
import AiSummaryResult from '../components/AiSummaryResult.vue'
import { useProjects } from '../composables/useProjects.js'
import { useTags } from '../composables/useTags.js'
import { useVersions } from '../composables/useVersions.js'
import { useAiSummary } from '../composables/useAiSummary.js'

const { projects, fetchProjects } = useProjects()
const { tags, fetchTags } = useTags()
const { versions, fetchVersions } = useVersions()
const ai = useAiSummary()

const allEntries = ref([])
const loading = ref(true)
const viewMode = ref('normal')

const dateRange = ref(null)
const filterProjectId = ref(null)
const filterTagId = ref(null)
const keyword = ref('')

const selectedRowKeys = ref([])
function onSelectionChange(keys) {
  selectedRowKeys.value = keys
}

const projectOptions = computed(() => projects.value.map((p) => ({ label: p.name, value: p.id })))
const tagOptions = computed(() => tags.value.map((t) => ({ label: t.name, value: t.id })))

function projectName(id) {
  return projects.value.find((p) => p.id === id)?.name || '未知项目'
}
function projectColor(id) {
  return projects.value.find((p) => p.id === id)?.color || '#bfbfbf'
}
function tagName(id) {
  return id ? tags.value.find((t) => t.id === id)?.name : null
}
function versionName(id) {
  return id ? versions.value.find((v) => v.id === id)?.name : null
}
function durationHours(entry) {
  return ((entry.endAt || Date.now()) - entry.startAt) / 3600000
}

const columns = computed(() => {
  const base = [
    { title: '日期', key: 'date', width: 130 },
    { title: '项目', key: 'project', width: 210 },
    { title: '时长', key: 'duration', width: 90, align: 'right' },
    { title: '备注', key: 'note' }
  ]
  if (viewMode.value === 'trash') {
    base.push({ title: '删除时间', key: 'deletedAt', width: 160 })
  }
  base.push({ title: '操作', key: 'actions', width: viewMode.value === 'trash' ? 150 : 110 })
  return base
})

// 固定列宽之和 + 勾选列 + 备注列最小宽度；窗口更窄时横向滚动，而不是把备注挤成一字一行
const scrollX = computed(() => (viewMode.value === 'trash' ? 960 : 740))

const filteredEntries = computed(() => {
  let list = allEntries.value
  if (dateRange.value?.length === 2) {
    const [start, end] = dateRange.value
    list = list.filter((e) => {
      const d = dayjs(e.startAt).format('YYYY-MM-DD')
      return d >= start && d <= end
    })
  }
  if (filterProjectId.value) {
    list = list.filter((e) => e.projectId === filterProjectId.value)
  }
  if (filterTagId.value) {
    list = list.filter((e) => e.tagId === filterTagId.value)
  }
  if (keyword.value.trim()) {
    const kw = keyword.value.trim().toLowerCase()
    list = list.filter((e) => (e.note || '').toLowerCase().includes(kw))
  }
  return [...list].sort((a, b) => b.startAt - a.startAt)
})

const filteredTotalHours = computed(() =>
  filteredEntries.value.reduce((sum, e) => sum + durationHours(e), 0)
)

async function loadEntries() {
  loading.value = true
  try {
    allEntries.value =
      viewMode.value === 'trash'
        ? await window.api.entries.listDeleted()
        : await window.api.entries.list({})
  } finally {
    loading.value = false
  }
}

watch(viewMode, () => {
  selectedRowKeys.value = []
  loadEntries()
})

// 筛选条件变化后，旧的 AI 复盘不再对应当前结果，清空等待用户重新触发
watch([dateRange, filterProjectId, filterTagId, keyword, viewMode], () => ai.reset())

const modalOpen = ref(false)
const editingEntry = ref(null)

function openEdit(entry) {
  editingEntry.value = entry
  modalOpen.value = true
}

async function handleSubmit(payload) {
  await window.api.entries.update(editingEntry.value.id, payload)
  modalOpen.value = false
}

async function handleDelete(id) {
  await window.api.entries.delete(id)
  message.success('已删除，可在回收站中恢复')
}

async function handleRestore(id) {
  await window.api.entries.restore(id)
  message.success('已恢复')
  loadEntries()
}

async function handlePurge(id) {
  await window.api.entries.purge(id)
  message.success('已彻底删除')
  loadEntries()
}

async function handleBatchDelete() {
  await window.api.entries.batchDelete(selectedRowKeys.value)
  message.success('已删除，可在回收站中恢复')
  selectedRowKeys.value = []
}

async function handleBatchRestore() {
  await window.api.entries.batchRestore(selectedRowKeys.value)
  message.success('已恢复')
  selectedRowKeys.value = []
  loadEntries()
}

async function handleBatchPurge() {
  await window.api.entries.batchPurge(selectedRowKeys.value)
  message.success('已彻底删除')
  selectedRowKeys.value = []
  loadEntries()
}

function buildExportRows(entries) {
  return entries.map((e) => ({
    date: dayjs(e.startAt).format('YYYY-MM-DD'),
    project: e.projectId ? projectName(e.projectId) : e.type === 'leave' ? '休假' : '休息',
    tag: tagName(e.tagId) || '',
    version: versionName(e.versionId) || '',
    start: dayjs(e.startAt).format('HH:mm'),
    end: e.endAt ? dayjs(e.endAt).format('HH:mm') : '进行中',
    durationHours: Math.round(durationHours(e) * 100) / 100,
    note: e.note || ''
  }))
}

async function handleExportResults() {
  const rows = buildExportRows(filteredEntries.value)
  const result = await window.api.exportSearchResults(rows)
  if (result.success) message.success('导出成功')
}

async function handleExportSelected() {
  const rows = buildExportRows(
    filteredEntries.value.filter((e) => selectedRowKeys.value.includes(e.id))
  )
  const result = await window.api.exportSearchResults(rows)
  if (result.success) message.success('导出成功')
}

function describeFilters() {
  const parts = []
  if (dateRange.value?.length === 2) parts.push(`日期 ${dateRange.value[0]} 至 ${dateRange.value[1]}`)
  if (filterProjectId.value) parts.push(`项目「${projectName(filterProjectId.value)}」`)
  if (filterTagId.value) parts.push(`标签「${tagName(filterTagId.value)}」`)
  if (keyword.value.trim()) parts.push(`备注包含「${keyword.value.trim()}」`)
  return parts.join('；')
}

function generateSearchSummary() {
  const rows = buildExportRows(filteredEntries.value)
  const filterDesc = describeFilters()
  ai.run(() => window.api.aiSummary.generateSearch({ rows, filterDesc }))
}

const nlQuery = ref('')
const nlLoading = ref(false)
const nlError = ref('')
const nlApplied = ref('')
// 用户手动调整筛选后，AI 的识别说明不再对应当前条件，随之隐藏
const nlAppliedVisible = computed(() => !!nlApplied.value && nlApplied.value === describeFilters())

// 自然语言描述直接定义整套筛选条件：未提及的维度一律清空，避免旧条件悄悄叠加
async function handleNlSearch() {
  const query = nlQuery.value.trim()
  if (!query || nlLoading.value) return
  nlLoading.value = true
  nlError.value = ''
  try {
    const result = await window.api.aiSummary.parseSearchQuery({ query })
    if (!result.success) {
      nlError.value = result.error
      return
    }
    const { startDate, endDate, projectId, tagId, keyword: kw } = result.filters
    dateRange.value = startDate && endDate ? [startDate, endDate] : null
    filterProjectId.value = projectId || null
    filterTagId.value = tagId || null
    keyword.value = kw || ''
    nlApplied.value = describeFilters()
  } catch (err) {
    nlError.value = `AI 查找失败：${err.message}`
  } finally {
    nlLoading.value = false
  }
}

let unsubscribe = null
onMounted(() => {
  fetchProjects()
  fetchTags()
  fetchVersions()
  loadEntries()
  unsubscribe = window.api.entries.onChanged(loadEntries)
})
onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})
</script>

<style scoped>
.nl-search {
  margin-bottom: var(--space-lg);
}
.nl-search-row {
  display: flex;
  align-items: center;
  gap: var(--space-lg);
}
.nl-input {
  flex: 1;
}
.nl-feedback {
  margin-top: var(--space-sm);
  font-size: 12px;
  color: var(--text-secondary);
}
.nl-error {
  color: #ff4d4f;
}
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-md);
  align-items: center;
}
.hint {
  margin-bottom: var(--space-md);
  font-size: 12px;
  color: var(--text-tertiary);
}
.swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 8px;
}
.cell-main {
  color: inherit;
  white-space: nowrap;
  line-height: 20px;
}
.cell-sub {
  margin-top: 2px;
  font-size: 12px;
  line-height: 20px;
  white-space: nowrap;
  color: var(--text-tertiary);
}
.running {
  color: var(--sider-active-text);
  font-weight: 500;
}
.project-name {
  display: flex;
  align-items: center;
  font-weight: 500;
}
.project-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  white-space: normal;
}
.chip {
  display: inline-block;
  max-width: 100%;
  padding: 0 8px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chip-tag {
  background: var(--sider-active-bg);
  color: var(--sider-active-text);
}
.chip-version {
  background: rgba(140, 140, 140, 0.16);
  color: var(--text-secondary);
}
.duration {
  white-space: nowrap;
}
.duration b {
  font-size: 15px;
  font-weight: 600;
}
.unit {
  margin-left: 2px;
  font-size: 12px;
  color: var(--text-tertiary);
}
.note-clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-all;
  color: var(--text-secondary);
}
.muted {
  color: var(--text-tertiary);
}
.nowrap {
  white-space: nowrap;
}

.result-table :deep(.ant-table) {
  background: transparent;
}
.result-table :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  background: var(--sider-hover-bg) !important;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
  border-bottom: none;
}
.result-table :deep(.ant-table-thead > tr > th::before) {
  display: none;
}
.result-table :deep(.ant-table-thead > tr > th:first-child) {
  border-start-start-radius: 8px;
}
.result-table :deep(.ant-table-thead > tr > th:last-child) {
  border-start-end-radius: 8px;
}
.result-table :deep(.ant-table-tbody > tr > td) {
  padding: 10px 12px;
  vertical-align: middle;
  background: transparent;
  border-bottom: 1px solid var(--sider-hover-bg);
  transition: background-color var(--dur-fast) var(--ease-standard);
}
.result-table :deep(.ant-table-tbody > tr:last-child > td) {
  border-bottom: none;
}
.result-table :deep(.ant-table-tbody > tr:hover > td) {
  background: var(--sider-hover-bg) !important;
}
.result-table :deep(.ant-table-tbody > tr.ant-table-row-selected > td) {
  background: var(--sider-active-bg) !important;
}
.result-table :deep(.ant-table-tbody > tr > td:last-child) {
  white-space: nowrap;
}
.result-table :deep(.ant-table-selection-column) {
  padding-inline: 12px;
}
.batch-bar {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  margin-bottom: var(--space-md);
  padding: 8px 12px;
  background: var(--sider-active-bg);
  border-radius: var(--radius-lg);
}
</style>
