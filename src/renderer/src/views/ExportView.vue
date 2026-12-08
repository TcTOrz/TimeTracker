<template>
  <div>
    <PageHeader title="导出Excel" subtitle="导出公司标准格式的月度工时统计表" />
    <a-card :bordered="false">
      <a-space direction="vertical" size="middle" style="width: 100%">
        <a-radio-group v-model:value="exportMode" button-style="solid">
          <a-radio-button value="month">按月导出</a-radio-button>
          <a-radio-button value="range">按区间导出</a-radio-button>
        </a-radio-group>
        <a-form layout="inline">
          <a-form-item v-if="exportMode === 'month'" label="选择月份">
            <a-date-picker v-model:value="month" picker="month" value-format="YYYY-MM" />
          </a-form-item>
          <a-form-item v-else label="选择区间">
            <a-range-picker v-model:value="customRange" value-format="YYYY-MM-DD" />
          </a-form-item>
          <a-form-item>
            <a-button type="primary" :loading="exporting" @click="handleExport">
              <template #icon><file-excel-outlined /></template>
              生成并导出Excel
            </a-button>
          </a-form-item>
        </a-form>
        <a-alert
          v-if="lastResult"
          :type="lastResult.success ? 'success' : 'warning'"
          :message="lastResult.success ? `已导出到：${lastResult.path}` : '已取消导出'"
          show-icon
        />
        <div class="export-hint">
          <info-circle-outlined />
          <span>导出格式：行=项目，列=所选区间内每一天，单元格=当天该项目的累计工时（小时），末行/末列为合计。</span>
        </div>
      </a-space>
    </a-card>

    <a-card title="AI 复盘" :bordered="false" style="margin-top: var(--space-lg)">
      <template #extra>
        <AiSummaryButton :loading="ai.loading.value" :regenerate="!!ai.text.value" @click="generateAiSummary" />
      </template>
      <AiSummaryResult
        :text="ai.text.value"
        :error="ai.error.value"
        :cached="ai.cached.value"
        :prompt="ai.prompt.value"
        :system-prompt="ai.systemPrompt.value"
        :show-prompt="ai.showPrompt.value"
      />
      <div v-if="!ai.text.value && !ai.error.value && !ai.loading.value" class="export-hint">
        <info-circle-outlined />
        <span>基于上方所选的月份或区间生成 AI 复盘，与导出 Excel 相互独立，导出前可先看一眼要交的这段时间有什么问题。</span>
      </div>
    </a-card>
  </div>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import { FileExcelOutlined, InfoCircleOutlined } from '@ant-design/icons-vue'
import PageHeader from '../components/PageHeader.vue'
import AiSummaryButton from '../components/AiSummaryButton.vue'
import AiSummaryResult from '../components/AiSummaryResult.vue'
import { useAiSummary } from '../composables/useAiSummary.js'

const exportMode = ref('month')
const month = ref(dayjs().format('YYYY-MM'))
const customRange = ref(null)
const exporting = ref(false)
const lastResult = ref(null)
const ai = useAiSummary()

// 所选范围变化后，旧的 AI 复盘不再对应当前范围，清空等待用户重新触发
watch([exportMode, month, customRange], () => ai.reset())

const DATE_FORMAT = 'YYYY-MM-DD'

// 上一周期：月模式取上个自然月，区间模式取紧邻其前、天数相同的一段
function resolveSummaryRange() {
  if (exportMode.value === 'range') {
    if (customRange.value?.length !== 2) {
      message.warning('请选择完整的日期区间')
      return null
    }
    const [start, end] = customRange.value
    const days = dayjs(end).diff(dayjs(start), 'day') + 1
    return {
      start,
      end,
      rangeLabel: `${start} 至 ${end}`,
      previousStart: dayjs(start).subtract(days, 'day').format(DATE_FORMAT),
      previousEnd: dayjs(start).subtract(1, 'day').format(DATE_FORMAT)
    }
  }
  if (!month.value) {
    message.warning('请选择月份')
    return null
  }
  const first = dayjs(`${month.value}-01`)
  const prev = first.subtract(1, 'month')
  return {
    start: first.format(DATE_FORMAT),
    end: first.endOf('month').format(DATE_FORMAT),
    rangeLabel: first.format('YYYY年M月'),
    previousStart: prev.format(DATE_FORMAT),
    previousEnd: prev.endOf('month').format(DATE_FORMAT)
  }
}

function generateAiSummary() {
  const payload = resolveSummaryRange()
  if (!payload) return
  const force = !!ai.text.value
  ai.run(() => window.api.aiSummary.generate({ ...payload, force }))
}

async function handleExport() {
  let payload
  if (exportMode.value === 'range') {
    if (customRange.value?.length !== 2) {
      message.warning('请选择完整的日期区间')
      return
    }
    payload = { mode: 'range', start: customRange.value[0], end: customRange.value[1] }
  } else {
    payload = { mode: 'month', month: month.value }
  }

  exporting.value = true
  try {
    const result = await window.api.exportToExcel(payload)
    lastResult.value = result
    if (result.success) message.success('导出成功')
  } finally {
    exporting.value = false
  }
}

onMounted(async () => {
  const settings = await window.api.settings.get()
  if (settings.lastExportMonth) month.value = settings.lastExportMonth
  if (settings.lastExportRange) {
    customRange.value = [settings.lastExportRange.start, settings.lastExportRange.end]
  }
})
</script>

<style scoped>
.export-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--text-tertiary);
  font-size: 13px;
  line-height: 1.6;
}
</style>
