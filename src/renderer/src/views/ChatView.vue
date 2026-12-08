<template>
  <div>
    <PageHeader title="AI 问答" subtitle="用自然语言查询工时，回答中的数字都由程序从你的记录里统计得出">
      <template #extra>
        <a-button :disabled="loading || !messages.length" @click="clear">清空对话</a-button>
      </template>
    </PageHeader>

    <a-card :bordered="false" class="chat-card">
      <div ref="listRef" class="chat-list">
        <div v-if="!messages.length && !loading" class="chat-empty">
          <div class="chat-empty-title">可以这样问</div>
          <div class="chat-suggestions">
            <a v-for="q in suggestions" :key="q" class="chat-suggestion" @click="send(q)">{{ q }}</a>
          </div>
        </div>

        <div v-for="m in messages" :key="m.id" class="chat-row" :class="`chat-row-${m.role}`">
          <div class="chat-bubble" :class="`chat-bubble-${m.role}`">
            <div class="chat-text">{{ m.content }}</div>
            <div v-if="m.steps?.length" class="chat-steps">
              <div v-for="(s, i) in m.steps" :key="i" :class="{ 'chat-step-error': s.error }">
                {{ s.error ? '查询失败：' : '' }}{{ s.label }}
              </div>
            </div>
          </div>
        </div>

        <div v-if="loading" class="chat-row chat-row-assistant">
          <div class="chat-bubble chat-bubble-assistant chat-pending">
            <a-spin size="small" />
            <span>{{ progress.length ? progress[progress.length - 1] : '思考中…' }}</span>
          </div>
        </div>
      </div>

      <a-alert v-if="error" type="error" :message="error" show-icon closable class="chat-error" @close="error = ''" />

      <div class="chat-input">
        <a-textarea
          v-model:value="input"
          :rows="2"
          :maxlength="500"
          :disabled="loading"
          placeholder="例如：这个月联调花了多少小时，比上月多吗？（Enter 发送，Shift+Enter 换行）"
          @keydown.enter.exact="onEnter"
        />
        <a-button type="primary" :loading="loading" :disabled="!input.trim()" @click="send()">发送</a-button>
      </div>
      <div class="chat-hint">
        AI 只能查询、不会修改任何记录。对话仅保存在本次运行的内存中，重启应用后清空。
      </div>
    </a-card>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, onMounted } from 'vue'
import PageHeader from '../components/PageHeader.vue'
import { useAiChat } from '../composables/useAiChat.js'

const { messages, loading, progress, error, ask, clear } = useAiChat()

const input = ref('')
const listRef = ref(null)

const suggestions = [
  '这个月一共工作了多少小时？',
  '本月和上个月同期相比，工时多了还是少了？',
  '上周哪个项目花的时间最多？',
  '这个月在联调上花了多少小时，比上月多吗？'
]

async function send(text) {
  const question = (text ?? input.value).trim()
  if (!question || loading.value) return
  input.value = ''
  const ok = await ask(question)
  // 失败时把问题放回输入框，方便直接重试
  if (!ok && !input.value) input.value = question
}

// 输入法选词时的 Enter 不能当成发送
function onEnter(e) {
  if (e.isComposing) return
  e.preventDefault()
  send()
}

function scrollToBottom() {
  nextTick(() => {
    const el = listRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch(() => [messages.value.length, loading.value, progress.value.length], scrollToBottom)
onMounted(scrollToBottom)
</script>

<style scoped>
.chat-list {
  height: calc(100vh - 360px);
  min-height: 300px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding-right: var(--space-sm);
}
.chat-empty {
  margin: auto;
  max-width: 460px;
  text-align: center;
}
.chat-empty-title {
  color: var(--text-tertiary);
  font-size: 13px;
  margin-bottom: var(--space-md);
}
.chat-suggestions {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}
.chat-suggestion {
  padding: 8px 14px;
  border-radius: var(--radius-lg);
  background: rgba(124, 58, 237, 0.06);
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.chat-suggestion:hover {
  background: rgba(124, 58, 237, 0.14);
}
.chat-row {
  display: flex;
}
.chat-row-user {
  justify-content: flex-end;
}
.chat-bubble {
  max-width: 82%;
  padding: 10px 14px;
  border-radius: var(--radius-lg);
  line-height: 1.8;
}
.chat-bubble-user {
  background: var(--primary-color);
  color: #fff;
}
.chat-bubble-assistant {
  background: rgba(124, 58, 237, 0.06);
  color: var(--text-secondary);
}
.chat-text {
  white-space: pre-wrap;
  word-break: break-word;
}
.chat-steps {
  margin-top: var(--space-sm);
  padding-top: var(--space-sm);
  border-top: 1px dashed rgba(128, 128, 128, 0.3);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-tertiary);
}
.chat-step-error {
  color: #ff4d4f;
}
.chat-pending {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  color: var(--text-tertiary);
}
.chat-error {
  margin-top: var(--space-md);
}
.chat-input {
  display: flex;
  align-items: flex-end;
  gap: var(--space-sm);
  margin-top: var(--space-md);
}
.chat-hint {
  margin-top: var(--space-sm);
  font-size: 12px;
  color: var(--text-tertiary);
}
</style>
