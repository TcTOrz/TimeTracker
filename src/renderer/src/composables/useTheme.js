import { ref } from 'vue'

// 模块级单例：App.vue 与设置页共享同一份状态
const isDark = ref(false)
let loaded = false

async function initTheme() {
  if (loaded) return
  const settings = await window.api.settings.get()
  isDark.value = !!settings.darkMode
  loaded = true
}

async function setDark(value) {
  isDark.value = !!value
  await window.api.settings.update({ darkMode: isDark.value })
}

export function useTheme() {
  return { isDark, initTheme, setDark }
}
