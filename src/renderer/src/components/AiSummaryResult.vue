<template>
  <div>
    <a-alert v-if="error" type="error" :message="error" show-icon class="ai-error" />
    <div v-if="text" class="ai-box" :class="divider ? 'ai-box-divider' : 'ai-box-card'">
      <div class="ai-label">
        <span>{{ label }}{{ cached ? '（缓存结果）' : '' }}</span>
        <a v-if="copyable" class="ai-copy" @click="copyText">复制</a>
      </div>
      <p class="ai-text" :class="{ 'ai-text-multiline': copyable }">{{ text }}</p>
      <a-collapse v-if="showPrompt && prompt" ghost class="ai-prompt-collapse">
        <a-collapse-panel key="prompt" header="本次使用的提示词">
          <div class="ai-prompt-subtitle">系统提示词</div>
          <pre class="ai-prompt-text">{{ systemPrompt }}</pre>
          <div class="ai-prompt-subtitle">用户提示词</div>
          <pre class="ai-prompt-text">{{ prompt }}</pre>
        </a-collapse-panel>
      </a-collapse>
    </div>
  </div>
</template>

<script setup>
import { message } from 'ant-design-vue'

const props = defineProps({
  text: { type: String, default: '' },
  label: { type: String, default: 'AI 复盘' },
  // 多行文本（如周报）：保留换行并提供一键复制
  copyable: Boolean,
  error: { type: String, default: '' },
  cached: Boolean,
  prompt: { type: String, default: '' },
  systemPrompt: { type: String, default: '' },
  showPrompt: Boolean,
  // 嵌在已有摘要下方时用虚线分隔；独立展示时用浅色卡片
  divider: Boolean
})

async function copyText() {
  try {
    await navigator.clipboard.writeText(props.text)
    message.success('已复制')
  } catch {
    message.error('复制失败，请手动选中文字复制')
  }
}
</script>

<style scoped>
.ai-error {
  margin-top: var(--space-sm);
}
.ai-box-divider {
  margin-top: var(--space-md);
  padding-top: var(--space-md);
  border-top: 1px dashed rgba(128, 128, 128, 0.3);
}
.ai-box-card {
  margin-bottom: var(--space-md);
  padding: var(--space-md) var(--space-lg);
  background: rgba(124, 58, 237, 0.06);
  border-radius: var(--radius-lg);
}
.ai-label {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-tertiary);
  margin-bottom: 4px;
}
.ai-text {
  margin: 0;
  line-height: 1.8;
  color: var(--text-secondary);
}
.ai-text-multiline {
  white-space: pre-wrap;
}
.ai-prompt-collapse {
  margin-top: var(--space-sm);
}
.ai-prompt-collapse :deep(.ant-collapse-header) {
  padding: 4px 0 !important;
  font-size: 12px;
  color: var(--text-tertiary);
}
.ai-prompt-collapse :deep(.ant-collapse-content-box) {
  padding: 8px 0 0 !important;
}
.ai-prompt-subtitle {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-tertiary);
  margin: 8px 0 4px;
}
.ai-prompt-text {
  margin: 0;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  background: rgba(128, 128, 128, 0.1);
  border-radius: 6px;
  color: var(--text-secondary);
}
</style>
