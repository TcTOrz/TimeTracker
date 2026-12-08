import { ref, onMounted, onUnmounted } from 'vue'

// 每个页面各自持有一份状态；路由切换会卸载页面，因此同一时刻只有一个监听者在接收流式片段
export function useAiSummary() {
  const text = ref('')
  const error = ref('')
  const loading = ref(false)
  const cached = ref(false)
  const prompt = ref('')
  const systemPrompt = ref('')
  const showPrompt = ref(false)

  // reset() 递增 generation，使仍在进行的请求作废，避免旧结果或流式片段写进已切换的上下文
  let generation = 0
  let inflight = -1

  function reset() {
    generation++
    text.value = ''
    error.value = ''
    prompt.value = ''
    systemPrompt.value = ''
    cached.value = false
  }

  // invoke 返回主进程的 { success, text, cached, prompt, systemPrompt, error }
  async function run(invoke) {
    reset()
    const mine = generation
    inflight = mine
    loading.value = true
    try {
      const result = await invoke()
      if (mine !== generation) return
      if (!result.success) {
        error.value = result.error || 'AI 复盘生成失败'
        return
      }
      text.value = result.text
      cached.value = result.cached
      prompt.value = result.prompt || ''
      systemPrompt.value = result.systemPrompt || ''
    } catch (err) {
      if (mine === generation) error.value = err.message || 'AI 复盘生成失败'
    } finally {
      loading.value = false
    }
  }

  let offChunk = null
  onMounted(() => {
    window.api.settings.get().then((settings) => {
      showPrompt.value = settings.aiSummary?.showPrompt ?? false
    })
    offChunk = window.api.aiSummary.onChunk((chunk) => {
      if (loading.value && inflight === generation) text.value += chunk
    })
  })
  onUnmounted(() => offChunk?.())

  return { text, error, loading, cached, prompt, systemPrompt, showPrompt, run, reset }
}
