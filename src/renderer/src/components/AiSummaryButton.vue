<template>
  <span class="ai-summary-btn-wrap">
    <a-button
      class="ai-summary-btn"
      type="primary"
      :loading="loading"
      :disabled="disabled"
      @click="emit('click')"
    >
      {{ label || (regenerate ? '✨ 重新生成' : '✨ AI 复盘') }}
    </a-button>
    <span class="ai-badge">AI</span>
  </span>
</template>

<script setup>
defineProps({
  loading: Boolean,
  disabled: Boolean,
  regenerate: Boolean,
  label: { type: String, default: '' }
})
const emit = defineEmits(['click'])
</script>

<style scoped>
.ai-summary-btn-wrap {
  position: relative;
  display: inline-block;
}
.ai-summary-btn-wrap :deep(.ai-summary-btn) {
  height: 36px;
  padding: 0 18px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.3px;
  border: none;
  background: linear-gradient(135deg, #7c3aed, #ec4899);
  box-shadow: 0 3px 12px rgba(124, 58, 237, 0.45);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.ai-summary-btn-wrap :deep(.ai-summary-btn:hover:not(:disabled)) {
  background: linear-gradient(135deg, #8b5cf6, #f472b6);
  box-shadow: 0 5px 16px rgba(124, 58, 237, 0.6);
  transform: translateY(-1px);
}
.ai-summary-btn-wrap :deep(.ai-summary-btn:active:not(:disabled)) {
  transform: translateY(0);
}
.ai-summary-btn-wrap :deep(.ai-summary-btn:disabled) {
  opacity: 0.5;
  color: #fff;
  box-shadow: none;
}
.ai-badge {
  position: absolute;
  top: -10px;
  right: -10px;
  padding: 0 6px;
  height: 18px;
  line-height: 18px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  border-radius: 9px;
  background: linear-gradient(135deg, #f59e0b, #ef4444);
  box-shadow: 0 0 0 2px #fff, 0 2px 6px rgba(239, 68, 68, 0.5);
  pointer-events: none;
}
</style>
