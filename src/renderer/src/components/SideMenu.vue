<template>
  <div class="side-menu" ref="menuWrapperRef">
    <div v-if="indicatorStyle" class="side-menu-indicator" :style="indicatorStyle"></div>
    <a-menu :selected-keys="[route.path]" mode="inline" class="app-menu" @click="onMenuClick">
      <a-menu-item key="/"><template #icon><field-time-outlined /></template>今日记录</a-menu-item>
      <a-menu-item key="/dashboard"><template #icon><pie-chart-outlined /></template>数据看板</a-menu-item>
      <a-menu-item key="/assistant"><template #icon><message-outlined /></template>AI 问答</a-menu-item>
      <a-menu-item key="/projects"><template #icon><tags-outlined /></template>项目/标签</a-menu-item>
      <a-menu-item key="/search"><template #icon><search-outlined /></template>历史搜索</a-menu-item>
      <a-menu-item key="/export"><template #icon><file-excel-outlined /></template>导出Excel</a-menu-item>
      <a-menu-item key="/settings"><template #icon><setting-outlined /></template>设置</a-menu-item>
    </a-menu>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  FieldTimeOutlined,
  PieChartOutlined,
  MessageOutlined,
  TagsOutlined,
  SearchOutlined,
  FileExcelOutlined,
  SettingOutlined
} from '@ant-design/icons-vue'

const route = useRoute()
const router = useRouter()
const menuWrapperRef = ref(null)
const indicatorStyle = ref(null)

function onMenuClick({ key }) {
  router.push(key)
}

async function updateIndicator() {
  await nextTick()
  const root = menuWrapperRef.value
  const activeItem = root?.querySelector('.ant-menu-item-selected')
  if (!activeItem) {
    indicatorStyle.value = null
    return
  }
  const itemRect = activeItem.getBoundingClientRect()
  const rootRect = root.getBoundingClientRect()
  indicatorStyle.value = {
    top: `${itemRect.top - rootRect.top + 6}px`,
    height: `${itemRect.height - 12}px`
  }
}

watch(() => route.path, updateIndicator)
onMounted(updateIndicator)
</script>

<style scoped>
.side-menu {
  position: relative;
}
.side-menu-indicator {
  position: absolute;
  left: 8px;
  width: 4px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--primary-color), var(--primary-color-light));
  transition:
    top var(--dur-base) var(--ease-emphasized),
    height var(--dur-base) var(--ease-emphasized);
}
.app-menu {
  background: transparent !important;
  border-inline-end: none !important;
}
.app-menu :deep(.ant-menu-item) {
  border-radius: 8px;
  margin-inline: 8px;
  color: var(--text-secondary);
  transition:
    background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard);
}
.app-menu :deep(.ant-menu-item:hover) {
  background: var(--sider-hover-bg) !important;
  color: var(--sider-active-text) !important;
}
.app-menu :deep(.ant-menu-item-selected) {
  background: var(--sider-active-bg) !important;
  color: var(--sider-active-text) !important;
  font-weight: 600;
}
</style>
