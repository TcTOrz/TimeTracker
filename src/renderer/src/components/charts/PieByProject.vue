<template>
  <VChart v-if="data.length" :option="option" autoresize style="height: 300px" />
  <a-empty v-else description="暂无数据" style="padding: 60px 0" />
</template>

<script setup>
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { PieChart } from 'echarts/charts'
import { TooltipComponent, LegendComponent } from 'echarts/components'

use([CanvasRenderer, PieChart, TooltipComponent, LegendComponent])

const props = defineProps({ data: { type: Array, default: () => [] } })

const option = computed(() => ({
  tooltip: { trigger: 'item', formatter: '{b}: {c}h ({d}%)' },
  legend: { orient: 'vertical', left: 'left' },
  series: [
    {
      type: 'pie',
      radius: ['40%', '70%'],
      data: props.data.map((d) => ({
        name: d.name,
        value: Math.round(d.hours * 10) / 10,
        itemStyle: { color: d.color }
      }))
    }
  ]
}))
</script>
