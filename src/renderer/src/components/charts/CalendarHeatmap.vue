<template>
  <VChart v-if="data.length" :option="option" autoresize style="height: 200px" />
  <a-empty v-else description="暂无数据" style="padding: 60px 0" />
</template>

<script setup>
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { HeatmapChart } from 'echarts/charts'
import { CalendarComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'

use([CanvasRenderer, HeatmapChart, CalendarComponent, TooltipComponent, VisualMapComponent])

const props = defineProps({
  data: { type: Array, default: () => [] },
  rangeStart: { type: String, required: true },
  rangeEnd: { type: String, required: true }
})

const option = computed(() => ({
  tooltip: {
    formatter: (params) => `${params.value[0]}<br/>${params.value[1].toFixed(1)} 小时`
  },
  visualMap: {
    show: true,
    type: 'piecewise',
    orient: 'horizontal',
    left: 'center',
    bottom: 0,
    pieces: [
      { min: 0.0001, max: 2, label: '0-2h', color: '#9be9a8' },
      { min: 2, max: 4, label: '2-4h', color: '#40c463' },
      { min: 4, max: 6, label: '4-6h', color: '#30a14e' },
      { min: 6, label: '6h+', color: '#216e39' }
    ]
  },
  calendar: {
    top: 30,
    left: 30,
    right: 16,
    cellSize: ['auto', 16],
    range: [props.rangeStart, props.rangeEnd],
    itemStyle: { borderWidth: 2, borderColor: '#fff', color: '#ebedf0' },
    yearLabel: { show: false },
    dayLabel: { nameMap: 'cn' },
    monthLabel: { nameMap: 'cn' }
  },
  series: {
    type: 'heatmap',
    coordinateSystem: 'calendar',
    data: props.data.map((d) => [d.date, Math.round(d.hours * 10) / 10])
  }
}))
</script>
