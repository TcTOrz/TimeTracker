<template>
  <a-row :gutter="12" class="top-stats">
    <a-col>
      <div class="stat-card">
        <span class="stat-bar bar-today"></span>
        <a-statistic title="今日已记录" :value="todayHours" :precision="1" suffix="小时" />
      </div>
    </a-col>
    <a-col>
      <div class="stat-card">
        <span class="stat-bar bar-week"></span>
        <a-statistic title="本周已记录" :value="weekHours" :precision="1" suffix="小时" />
      </div>
    </a-col>
    <a-col v-if="activeLabel" class="active-col">
      <a-tag color="green" class="active-tag"
        ><span class="dot">●</span> 正在记录：{{ activeLabel }}</a-tag
      >
    </a-col>
  </a-row>
</template>

<script setup>
defineProps({
  todayHours: { type: Number, default: 0 },
  weekHours: { type: Number, default: 0 },
  activeLabel: { type: String, default: '' }
})
</script>

<style scoped>
.top-stats {
  margin-bottom: var(--space-sm);
}
.top-stats .ant-col {
  animation: card-enter var(--dur-slow) var(--ease-standard) both;
}
.top-stats .ant-col:nth-child(1) {
  animation-delay: 0ms;
}
.top-stats .ant-col:nth-child(2) {
  animation-delay: 60ms;
}
.top-stats .ant-col:nth-child(3) {
  animation-delay: 120ms;
}
.bar-week {
  background: var(--primary-color-light);
}
.active-col {
  display: flex;
  align-items: center;
}
.active-tag {
  font-size: 13px;
  padding: 4px 10px;
  animation: pulse-glow 2s infinite;
}
.dot {
  display: inline-block;
  animation: dot-blink 1.4s infinite;
}

@keyframes card-enter {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes pulse-glow {
  0% {
    box-shadow: 0 0 0 0 rgba(82, 196, 26, 0.35);
  }
  70% {
    box-shadow: 0 0 0 6px rgba(82, 196, 26, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(82, 196, 26, 0);
  }
}
@keyframes dot-blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.25;
  }
}
</style>
