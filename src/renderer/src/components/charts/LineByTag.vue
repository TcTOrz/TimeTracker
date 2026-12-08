<template>
  <VChart v-if="series.length" :option="option" autoresize style="height: 300px" />
  <a-empty v-else description="暂无数据" style="padding: 60px 0" />
</template>

<script setup>
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart } from 'echarts/charts'
import { TooltipComponent, GridComponent, LegendComponent } from 'echarts/components'
import dayjs from 'dayjs'

use([CanvasRenderer, LineChart, TooltipComponent, GridComponent, LegendComponent])

const props = defineProps({
  dates: { type: Array, default: () => [] },
  series: { type: Array, default: () => [] }
})

const option = computed(() => ({
  tooltip: { trigger: 'axis' },
  legend: { data: props.series.map((s) => s.name), bottom: 0 },
  grid: { left: 40, right: 16, top: 24, bottom: 48 },
  xAxis: {
    type: 'category',
    data: props.dates.map((d) => dayjs(d).format('MM-DD'))
  },
  yAxis: { type: 'value', name: '小时' },
  series: props.series.map((s) => ({
    name: s.name,
    type: 'line',
    smooth: true,
    color: s.color,
    data: s.data
  }))
}))
</script>
