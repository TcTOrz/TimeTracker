import { ref, onMounted, onUnmounted } from 'vue'

// 状态放在模块级：切换页面不会丢失对话，进行中的请求也能把结果写回；只存内存，应用重启即清空
const messages = ref([])
const loading = ref(false)
const progress = ref([])
const error = ref('')
let nextId = 1

// 渲染进程只带文字历史，工具调用的中间过程不跨轮保留；返回 false 表示失败（问题已从对话里撤回）
async function ask(question) {
  const text = question.trim()
  if (!text || loading.value) return false

  const userMessage = { id: nextId++, role: 'user', content: text }
  messages.value.push(userMessage)
  loading.value = true
  error.value = ''
  progress.value = []

  const withdraw = () => {
    messages.value = messages.value.filter((m) => m.id !== userMessage.id)
  }

  try {
    const history = messages.value.map(({ role, content }) => ({ role, content }))
    const result = await window.api.aiChat.ask({ messages: history })
    if (!result.success) {
      withdraw()
      error.value = result.error || 'AI 问答失败'
      return false
    }
    messages.value.push({ id: nextId++, role: 'assistant', content: result.text, steps: result.steps || [] })
    return true
  } catch (err) {
    withdraw()
    error.value = err.message || 'AI 问答失败'
    return false
  } finally {
    loading.value = false
    progress.value = []
  }
}

function clear() {
  if (loading.value) return
  messages.value = []
  error.value = ''
}

export function useAiChat() {
  let offProgress = null
  onMounted(() => {
    offProgress = window.api.aiChat.onProgress((label) => {
      if (loading.value) progress.value = [...progress.value, label]
    })
  })
  onUnmounted(() => offProgress?.())

  return { messages, loading, progress, error, ask, clear }
}
