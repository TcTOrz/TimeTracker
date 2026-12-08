import { ref } from 'vue'

// 模块级单例：同一渲染进程内所有调用方共享同一份数据和加载状态，
// 避免每次路由视图重新挂载都重新发 IPC 请求；写操作后用 { force: true } 强制刷新
export function createListResource(fetcher) {
  const list = ref([])
  let loaded = false
  let pending = null

  async function fetchList({ force = false } = {}) {
    if (loaded && !force) return
    if (pending) return pending
    pending = fetcher()
      .then((data) => {
        list.value = data
        loaded = true
      })
      .finally(() => {
        pending = null
      })
    return pending
  }

  return { list, fetchList }
}
