<template>
  <div class="titlebar" @dblclick="handleMaximizeToggle">
    <div class="titlebar-brand">
      <span class="titlebar-icon">⏱</span>
      <span class="titlebar-title">TimeTracker</span>
    </div>
    <div class="titlebar-controls">
      <button class="titlebar-btn" title="最小化" @click="handleMinimize">
        <minus-outlined />
      </button>
      <button class="titlebar-btn" :title="isMaximized ? '还原' : '最大化'" @click="handleMaximizeToggle">
        <block-outlined v-if="isMaximized" />
        <border-outlined v-else />
      </button>
      <button class="titlebar-btn titlebar-btn-close" title="关闭" @click="handleClose">
        <close-outlined />
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { MinusOutlined, BorderOutlined, BlockOutlined, CloseOutlined } from '@ant-design/icons-vue'

const isMaximized = ref(false)
let unsubscribe = null

function handleMinimize() {
  window.api.window.minimize()
}

async function handleMaximizeToggle() {
  isMaximized.value = await window.api.window.maximizeToggle()
}

function handleClose() {
  window.api.window.close()
}

onMounted(async () => {
  isMaximized.value = await window.api.window.isMaximized()
  unsubscribe = window.api.window.onMaximizedChange((val) => {
    isMaximized.value = val
  })
})
onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})
</script>

<style scoped>
.titlebar {
  -webkit-app-region: drag;
  height: var(--titlebar-height);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--titlebar-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur-strong));
  backdrop-filter: blur(var(--glass-blur-strong));
  border-bottom: 1px solid var(--titlebar-border);
  user-select: none;
}

.titlebar-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 12px;
  color: var(--primary-color);
  font-size: 13px;
  font-weight: 600;
}
.titlebar-icon {
  font-size: 14px;
}

.titlebar-controls {
  -webkit-app-region: no-drag;
  display: flex;
  align-items: stretch;
  height: 100%;
}
.titlebar-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 100%;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-size: 13px;
  cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-standard);
}
.titlebar-btn:hover {
  background: rgba(14, 116, 144, 0.1);
}
.titlebar-btn-close:hover {
  background: #e81123;
  color: #fff;
}
</style>
