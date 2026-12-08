<template>
  <VChart v-if="data.length" :option="option" autoresize style="height: 300px" />
  <a-empty v-else description="暂无数据" style="padding: 60px 0" />
</template>

<script setup>
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart } from 'echarts/charts'
import { TooltipComponent, GridComponent } from 'echarts/components'
import dayjs from 'dayjs'

use([CanvasRenderer, BarChart, TooltipComponent, GridComponent])

const props = defineProps({ data: { type: Array, default: () => [] } })

const option = computed(() => ({
  tooltip: { trigger: 'axis' },
  grid: { left: 40, right: 16, top: 24, bottom: 32 },
  xAxis: {
    type: 'category',
    data: props.data.map((d) => dayjs(d.date).format('MM-DD'))
  },
  yAxis: { type: 'value', name: '小时' },
  series: [
    {
      type: 'bar',
      data: props.data.map((d) => Math.round(d.hours * 10) / 10),
      itemStyle: { color: '#0e7490' }
    }
  ]
}))
</script>
