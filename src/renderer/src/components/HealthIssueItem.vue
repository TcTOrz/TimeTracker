<template>
  <div class="health-item">
    <div class="health-item-head">
      <div class="health-item-info">
        <a-tag :color="item.kind === 'orphaned' ? 'orange' : 'red'">
          {{ item.kind === 'orphaned' ? '未结束' : '时长异常' }}
        </a-tag>
        <span>{{ dayjs(item.entry.startAt).format('YYYY-MM-DD HH:mm') }}</span>
        <span>{{ projectName }}</span>
        <span v-if="item.kind === 'tooLong'">
          {{ ((item.entry.endAt - item.entry.startAt) / 3600000).toFixed(1) }} 小时
        </span>
      </div>
      <div class="health-item-actions">
        <a-button size="small" :loading="suggesting" :disabled="applying" @click="requestSuggestion">
          ✨ AI 建议
        </a-button>
        <a-button size="small" :disabled="applying" @click="emit('edit', item.entry)">去编辑</a-button>
      </div>
    </div>

    <div v-if="error" class="health-error">{{ error }}</div>

    <div v-if="suggestion" class="health-suggestion">
      <template v-if="suggestion.action === 'none'">
        <div class="suggestion-title">AI 无法可靠判断</div>
        <div class="suggestion-reason">{{ suggestion.reason }}，请手动编辑。</div>
      </template>
      <template v-else>
        <div class="suggestion-title">{{ suggestion.preview }}</div>
        <div v-if="suggestion.reason" class="suggestion-reason">依据：{{ suggestion.reason }}</div>
        <div class="suggestion-actions">
          <a-button size="small" type="primary" :loading="applying" @click="applySuggestion">应用</a-button>
          <a-button size="small" :disabled="applying" @click="suggestion = null">放弃</a-button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'

const props = defineProps({
  item: { type: Object, required: true },
  projectName: { type: String, default: '' }
})
const emit = defineEmits(['edit', 'resolved'])

const suggesting = ref(false)
const applying = ref(false)
const suggestion = ref(null)
const error = ref('')
// 弹窗关闭或组件卸载后，丢弃仍在途的旧请求结果
let requestToken = 0

onUnmounted(() => {
  requestToken++
})

async function requestSuggestion() {
  if (suggesting.value || applying.value) return
  const token = ++requestToken
  suggesting.value = true
  error.value = ''
  suggestion.value = null
  try {
    const result = await window.api.aiSummary.suggestHealthFix({ entryId: props.item.entry.id })
    if (token !== requestToken) return
    if (!result.success) {
      error.value = result.error
      return
    }
    suggestion.value = result.suggestion
  } catch (err) {
    if (token === requestToken) error.value = `AI 建议失败：${err.message}`
  } finally {
    if (token === requestToken) suggesting.value = false
  }
}

async function applySuggestion() {
  const s = suggestion.value
  if (!s || s.action === 'none' || applying.value) return
  const token = ++requestToken
  applying.value = true
  error.value = ''
  try {
    const result = await window.api.health.applyFix({
      entryId: props.item.entry.id,
      action: s.action,
      endAt: s.endAt,
      resumeAt: s.resumeAt
    })
    if (token !== requestToken) return
    if (!result.success) {
      error.value = result.error
      suggestion.value = null
      return
    }
    message.success('已应用修复')
    emit('resolved', props.item.entry.id)
  } catch (err) {
    if (token === requestToken) error.value = `应用失败：${err.message}`
  } finally {
    if (token === requestToken) applying.value = false
  }
}
</script>

<style scoped>
.health-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: 8px 0;
  border-bottom: 1px solid rgba(128, 128, 128, 0.2);
}
.health-item:last-child {
  border-bottom: none;
}
.health-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
}
.health-item-info {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  flex-wrap: wrap;
}
.health-item-actions {
  display: flex;
  gap: var(--space-sm);
  flex-shrink: 0;
}
.health-error {
  font-size: 12px;
  line-height: 1.6;
  color: #ff4d4f;
}
.health-suggestion {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-lg);
  background: rgba(124, 58, 237, 0.06);
  font-size: 13px;
  line-height: 1.6;
}
.suggestion-title {
  font-weight: 600;
}
.suggestion-reason {
  margin-top: 2px;
  color: var(--text-secondary);
  font-size: 12px;
}
.suggestion-actions {
  display: flex;
  gap: var(--space-sm);
  margin-top: var(--space-sm);
}
</style>
