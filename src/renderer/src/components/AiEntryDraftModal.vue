<template>
  <a-modal
    :open="open"
    title="✨ AI 补填"
    :width="480"
    ok-text="生成草稿"
    cancel-text="取消"
    :confirm-loading="loading"
    :ok-button-props="{ disabled: !query.trim() }"
    @ok="handleOk"
    @cancel="emit('update:open', false)"
  >
    <a-textarea
      v-model:value="query"
      :rows="4"
      :maxlength="500"
      :disabled="loading"
      placeholder="用一句话描述，如：昨天下午 2 点到 5 点在某项目做联调，修了登录的 bug"
    />
    <div v-if="error" class="draft-error">{{ error }}</div>
    <div v-else class="draft-hint">
      AI 只会生成一份草稿并打开补填窗口，核对无误、点击保存后才会写入记录。一次描述一条记录。
    </div>
  </a-modal>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({ open: Boolean })
const emit = defineEmits(['update:open', 'draft'])

const query = ref('')
const loading = ref(false)
const error = ref('')
// 弹窗关闭或重新打开后，丢弃仍在途的旧请求结果
let requestToken = 0

watch(
  () => props.open,
  (val) => {
    requestToken++
    loading.value = false
    error.value = ''
    if (val) query.value = ''
  }
)

async function handleOk() {
  const text = query.value.trim()
  if (!text || loading.value) return
  const token = ++requestToken
  loading.value = true
  error.value = ''
  try {
    const result = await window.api.aiSummary.parseEntryDraft({ query: text })
    if (token !== requestToken) return
    if (!result.success) {
      error.value = result.error
      return
    }
    emit('draft', { draft: result.draft, hasMore: result.hasMore })
    emit('update:open', false)
  } catch (err) {
    if (token === requestToken) error.value = `AI 补填失败：${err.message}`
  } finally {
    if (token === requestToken) loading.value = false
  }
}
</script>

<style scoped>
.draft-hint,
.draft-error {
  margin-top: var(--space-sm);
  font-size: 12px;
  line-height: 1.6;
}
.draft-hint {
  color: var(--text-tertiary);
}
.draft-error {
  color: #ff4d4f;
}
</style>
