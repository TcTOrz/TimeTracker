<template>
  <div>
    <div class="dash-header">
      <a-radio-group v-model:value="rangeMode" button-style="solid">
        <a-radio-button value="week">本周</a-radio-button>
        <a-radio-button value="month">本月</a-radio-button>
      </a-radio-group>
      <div class="stat-card">
        <span class="stat-bar"></span>
        <a-skeleton v-if="loading" active :paragraph="false" :title="{ width: 80 }" />
        <a-statistic v-else title="合计" :value="range?.totalHours || 0" :precision="1" suffix="小时" />
      </div>
    </div>

    <a-card title="本周期摘要" :bordered="false" style="margin-bottom: var(--space-lg)">
      <template #extra>
        <a-space :size="20">
          <AiSummaryButton
            :loading="ai.loading.value && aiKind === 'summary'"
            :disabled="ai.loading.value && aiKind === 'report'"
            :regenerate="!!ai.text.value && aiKind === 'summary'"
            @click="generateAiSummary"
          />
          <AiSummaryButton
            :label="reportButtonLabel"
            :loading="ai.loading.value && aiKind === 'report'"
            :disabled="ai.loading.value && aiKind === 'summary'"
            @click="generateReport"
          />
        </a-space>
      </template>
      <a-skeleton v-if="loading" active :paragraph="{ rows: 2 }" />
      <template v-else>
        <p class="summary-text">{{ summaryText }}</p>
        <AiSummaryResult
          divider
          :label="aiKind === 'report' ? reportName : 'AI 复盘'"
          :copyable="aiKind === 'report'"
          :text="ai.text.value"
          :error="ai.error.value"
          :cached="ai.cached.value"
          :prompt="ai.prompt.value"
          :system-prompt="ai.systemPrompt.value"
          :show-prompt="ai.showPrompt.value"
        />
      </template>
    </a-card>

    <a-card title="打卡热力图" :bordered="false" style="margin-bottom: var(--space-lg)">
      <template #extra>
        <span class="streak-text">当前连续打卡 <strong>{{ currentStreak }}</strong> 天</span>
      </template>
      <a-skeleton v-if="heatmapLoading" active :paragraph="{ rows: 4 }" />
      <CalendarHeatmap
        v-else
        :data="heatmapRange?.byDay || []"
        :range-start="heatmapStart"
        :range-end="heatmapEnd"
      />
    </a-card>

    <a-row :gutter="16">
      <a-col :span="12">
        <a-card title="项目时间占比" :bordered="false">
          <a-skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
          <PieByProject v-else :data="range?.byProject || []" />
        </a-card>
      </a-col>
      <a-col :span="12">
        <a-card title="每日时长趋势" :bordered="false">
          <a-skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
          <BarDailyTrend v-else :data="range?.byDay || []" />
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="16" style="margin-top: var(--space-lg)">
      <a-col :span="12">
        <a-card title="版本时间占比" :bordered="false">
          <a-skeleton v-if="loading" active :paragraph="{ rows: 4 }" />
          <PieByProject v-else :data="range?.byVersion || []" />
        </a-card>
      </a-col>
    </a-row>

    <a-card title="效率分析（标签占比）" :bordered="false" style="margin-top: var(--space-lg)">
      <a-skeleton v-if="loading" active :paragraph="{ rows: 2 }" />
      <template v-else>
        <a-row :gutter="16" v-if="range?.byTag?.length">
          <a-col :span="8" v-for="item in range.byTag" :key="item.name">
            <a-statistic :title="item.name" :value="item.hours" :precision="1" suffix="小时" />
          </a-col>
        </a-row>
        <a-empty v-else description="暂无标签数据" />
        <LineByTag
          v-if="range?.byTagTrend?.series?.length"
          :dates="range.byTagTrend.dates"
          :series="range.byTagTrend.series"
          style="margin-top: var(--space-lg)"
        />
      </template>
    </a-card>

    <a-card
      v-if="projectBudgetItems.length"
      title="项目预算执行情况（累计）"
      :bordered="false"
      style="margin-top: var(--space-lg)"
    >
      <div v-for="item in projectBudgetItems" :key="item.projectId" class="budget-row">
        <div class="budget-label">
          {{ item.name }}（{{ item.hours.toFixed(1) }} / {{ item.estimatedHours }} 小时）
        </div>
        <a-progress :percent="item.percent" :status="item.percent > 100 ? 'exception' : 'normal'" />
      </div>
    </a-card>

    <a-card
      v-if="versionBudgetItems.length"
      title="版本预算执行情况（累计）"
      :bordered="false"
      style="margin-top: var(--space-lg)"
    >
      <div v-for="item in versionBudgetItems" :key="item.versionId" class="budget-row">
        <div class="budget-label">
          {{ item.name }}（{{ item.hours.toFixed(1) }} / {{ item.estimatedHours }} 小时）
        </div>
        <a-progress :percent="item.percent" :status="item.percent > 100 ? 'exception' : 'normal'" />
      </div>
    </a-card>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import dayjs from 'dayjs'
import PieByProject from '../components/charts/PieByProject.vue'
import BarDailyTrend from '../components/charts/BarDailyTrend.vue'
import CalendarHeatmap from '../components/charts/CalendarHeatmap.vue'
import LineByTag from '../components/charts/LineByTag.vue'
import { useProjects } from '../composables/useProjects.js'
import { useVersions } from '../composables/useVersions.js'
import { buildSummary } from '../utils/summary.js'
import { useAiSummary } from '../composables/useAiSummary.js'
import AiSummaryButton from '../components/AiSummaryButton.vue'
import AiSummaryResult from '../components/AiSummaryResult.vue'

const rangeMode = ref('week')
const range = ref(null)
const loading = ref(true)
const summaryText = ref('')

const currentRangeDates = ref(null)
const previousRangeDates = ref(null)
const ai = useAiSummary()

// 复盘与周报/月报共用同一个结果区，aiKind 标明当前展示的是哪一种
const aiKind = ref('summary')
const reportName = computed(() => (rangeMode.value === 'month' ? 'AI 月报' : 'AI 周报'))
const reportButtonLabel = computed(() => {
  if (ai.text.value && aiKind.value === 'report') return '📝 重新生成'
  return rangeMode.value === 'month' ? '📝 生成月报' : '📝 生成周报'
})

function generateReport() {
  if (!currentRangeDates.value) return
  aiKind.value = 'report'
  ai.run(() => window.api.aiSummary.generateReport({ ...currentRangeDates.value, kind: rangeMode.value }))
}

// 已有结果时再次点击视为"重新生成"，跳过缓存；命中缓存时没有流式片段，结果会一次性填回
function generateAiSummary() {
  if (!currentRangeDates.value) return
  const force = !!ai.text.value && aiKind.value === 'summary'
  aiKind.value = 'summary'
  ai.run(() =>
    window.api.aiSummary.generate({
      ...currentRangeDates.value,
      rangeLabel: rangeMode.value === 'month' ? '本月' : '本周',
      previousStart: previousRangeDates.value?.start,
      previousEnd: previousRangeDates.value?.end,
      force
    })
  )
}

const { projects, fetchProjects } = useProjects()
const { versions, fetchVersions } = useVersions()
const budgetRange = ref(null)

const heatmapRange = ref(null)
const heatmapLoading = ref(true)
const heatmapStart = ref('')
const heatmapEnd = ref('')

async function loadHeatmapRange() {
  heatmapLoading.value = true
  try {
    heatmapEnd.value = dayjs().format('YYYY-MM-DD')
    heatmapStart.value = dayjs().subtract(179, 'day').format('YYYY-MM-DD')
    heatmapRange.value = await window.api.stats.getRange(heatmapStart.value, heatmapEnd.value)
  } finally {
    heatmapLoading.value = false
  }
}

// 若今天尚未打卡，从昨天开始倒数，避免当天还没打卡就提前把正在进行的连续记录清零
const currentStreak = computed(() => {
  if (!heatmapRange.value) return 0
  const daySet = new Set(heatmapRange.value.byDay.map((d) => d.date))
  let cursor = dayjs()
  if (!daySet.has(cursor.format('YYYY-MM-DD'))) {
    cursor = cursor.subtract(1, 'day')
  }
  let streak = 0
  while (daySet.has(cursor.format('YYYY-MM-DD'))) {
    streak++
    cursor = cursor.subtract(1, 'day')
  }
  return streak
})

async function loadBudgetRange() {
  budgetRange.value = await window.api.stats.getRange('1970-01-01', dayjs().format('YYYY-MM-DD'))
}

const projectBudgetItems = computed(() => {
  if (!budgetRange.value) return []
  return budgetRange.value.byProject
    .map((p) => {
      const proj = projects.value.find((x) => x.id === p.projectId)
      if (!proj?.estimatedHours) return null
      return {
        ...p,
        estimatedHours: proj.estimatedHours,
        percent: Math.round((p.hours / proj.estimatedHours) * 100)
      }
    })
    .filter(Boolean)
})

const versionBudgetItems = computed(() => {
  if (!budgetRange.value) return []
  return budgetRange.value.byVersion
    .map((v) => {
      const version = versions.value.find((x) => x.id === v.versionId)
      if (!version?.estimatedHours) return null
      return {
        ...v,
        estimatedHours: version.estimatedHours,
        percent: Math.round((v.hours / version.estimatedHours) * 100)
      }
    })
    .filter(Boolean)
})

function computeRange() {
  const now = dayjs()
  if (rangeMode.value === 'month') {
    return {
      start: now.startOf('month').format('YYYY-MM-DD'),
      end: now.endOf('month').format('YYYY-MM-DD')
    }
  }
  const dow = now.day()
  const diffToMonday = dow === 0 ? 6 : dow - 1
  const monday = now.subtract(diffToMonday, 'day')
  return { start: monday.format('YYYY-MM-DD'), end: monday.add(6, 'day').format('YYYY-MM-DD') }
}

// 上一周期：周模式往前推7天，月模式取上个自然月
function computePreviousRange() {
  const now = dayjs()
  if (rangeMode.value === 'month') {
    const prevMonth = now.subtract(1, 'month')
    return {
      start: prevMonth.startOf('month').format('YYYY-MM-DD'),
      end: prevMonth.endOf('month').format('YYYY-MM-DD')
    }
  }
  const dow = now.day()
  const diffToMonday = dow === 0 ? 6 : dow - 1
  const prevMonday = now.subtract(diffToMonday + 7, 'day')
  return { start: prevMonday.format('YYYY-MM-DD'), end: prevMonday.add(6, 'day').format('YYYY-MM-DD') }
}

async function load() {
  loading.value = true
  // 切换周期后旧的 AI 复盘内容已不适用于新周期，清空等待用户重新触发
  ai.reset()
  try {
    const { start, end } = computeRange()
    currentRangeDates.value = { start, end }
    range.value = await window.api.stats.getRange(start, end)
    const prev = computePreviousRange()
    previousRangeDates.value = prev
    const previousRange = await window.api.stats.getRange(prev.start, prev.end)
    summaryText.value = buildSummary(range.value, previousRange, rangeMode.value === 'month' ? '本月' : '本周')
  } finally {
    loading.value = false
  }
}

watch(rangeMode, load)

onMounted(() => {
  load()
  fetchProjects()
  fetchVersions()
  loadBudgetRange()
  loadHeatmapRange()
})
</script>

<style scoped>
.dash-header {
  display: flex;
  align-items: center;
  gap: var(--space-lg);
  margin-bottom: var(--space-lg);
}
.budget-row {
  margin-bottom: var(--space-md);
}
.budget-row:last-child {
  margin-bottom: 0;
}
.budget-label {
  margin-bottom: 4px;
  color: rgba(0, 0, 0, 0.75);
}
.summary-text {
  margin: 0;
  line-height: 1.8;
  color: rgba(0, 0, 0, 0.75);
}
.streak-text {
  color: rgba(0, 0, 0, 0.65);
}
.streak-text strong {
  color: #0e7490;
  font-size: 16px;
}
</style>
