<template>
  <!-- borderRadius 需与 style.css 的 --radius-lg 手动保持同步，CSS 变量和 antd 主题 token 是两套独立体系 -->
  <a-config-provider
    :theme="{
      algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
      token: { colorPrimary: '#0E7490', borderRadius: 10 }
    }"
    :locale="zhCN"
  >
    <div class="app-shell">
      <TitleBar />
      <a-layout class="app-body">
        <a-layout-sider :width="188" class="app-sider">
          <div class="logo">⏱ TimeTracker</div>
          <SideMenu />
        </a-layout-sider>
        <a-layout>
          <a-layout-content class="content">
            <router-view v-slot="{ Component, route: r }">
              <transition name="route-fade" mode="out-in">
                <component :is="Component" :key="r.path" />
              </transition>
            </router-view>
          </a-layout-content>
        </a-layout>
      </a-layout>
    </div>

    <a-modal
      v-model:open="healthModalOpen"
      title="检测到以下异常记录"
      :footer="null"
    >
      <p class="health-intro">以下记录可能是忘记结束打卡或误操作导致的异常数据，建议逐条检查并修正。</p>
      <HealthIssueItem
        v-for="item in healthIssues"
        :key="item.entry.id"
        :item="item"
        :project-name="projectName(item.entry.projectId)"
        @edit="goEdit"
        @resolved="onHealthResolved"
      />
    </a-modal>

    <a-modal v-model:open="idleModalOpen" title="检测到你可能离开了" :footer="null">
      <p class="health-intro">
        已空闲 {{ idleMinutes }} 分钟，但当前打卡还在计时。这段时间要如何处理？
      </p>
      <div class="idle-actions">
        <a-button type="primary" @click="deductIdle">扣除空闲时间，继续计时</a-button>
        <a-button @click="endClockIn">结束打卡</a-button>
        <a-button type="text" @click="ignoreIdle">忽略，我还在工作</a-button>
      </div>
    </a-modal>
  </a-config-provider>
</template>
<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { message, theme } from 'ant-design-vue'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import TitleBar from './components/TitleBar.vue'
import SideMenu from './components/SideMenu.vue'
import HealthIssueItem from './components/HealthIssueItem.vue'
import { useProjects } from './composables/useProjects.js'
import { useTheme } from './composables/useTheme.js'

const router = useRouter()
const { projects, fetchProjects } = useProjects()
const { isDark, initTheme } = useTheme()

watch(
  isDark,
  (v) => document.documentElement.setAttribute('data-theme', v ? 'dark' : 'light'),
  { immediate: true }
)

const healthModalOpen = ref(false)
const orphaned = ref([])
const tooLong = ref([])
const healthIssues = computed(() => [
  ...orphaned.value.map((entry) => ({ kind: 'orphaned', entry })),
  ...tooLong.value.map((entry) => ({ kind: 'tooLong', entry }))
])

function projectName(projectId) {
  if (!projectId) return '休息/休假'
  return projects.value.find((p) => p.id === projectId)?.name || '未知项目'
}

function goEdit(entry) {
  healthModalOpen.value = false
  router.push({ path: '/', query: { editId: entry.id, date: dayjs(entry.startAt).format('YYYY-MM-DD') } })
}

function onHealthResolved(entryId) {
  orphaned.value = orphaned.value.filter((e) => e.id !== entryId)
  tooLong.value = tooLong.value.filter((e) => e.id !== entryId)
  if (!healthIssues.value.length) healthModalOpen.value = false
}

const idleModalOpen = ref(false)
const idleContext = ref(null)
const idleMinutes = computed(() =>
  idleContext.value ? Math.max(1, Math.round(idleContext.value.idleSeconds / 60)) : 0
)

async function deductIdle() {
  const ctx = idleContext.value
  idleModalOpen.value = false
  if (!ctx) return
  await window.api.entries.deductIdle(ctx.idleStartAt)
  message.success('已扣除空闲时间，继续计时')
}

async function endClockIn() {
  const ctx = idleContext.value
  idleModalOpen.value = false
  if (!ctx) return
  await window.api.entries.clockStop({ endAt: ctx.idleStartAt })
  message.success('已结束打卡')
}

function ignoreIdle() {
  idleModalOpen.value = false
}

let unsubscribeIdle = null
onMounted(async () => {
  unsubscribeIdle = window.api.idle.onDetected((ctx) => {
    idleContext.value = ctx
    idleModalOpen.value = true
  })
  await initTheme()
  await fetchProjects()
  const result = await window.api.health.check()
  orphaned.value = result.orphaned
  tooLong.value = result.tooLong
  if (healthIssues.value.length) healthModalOpen.value = true
})
onUnmounted(() => {
  if (unsubscribeIdle) unsubscribeIdle()
})
</script>
<style scoped>
.app-shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.app-body {
  flex: 1;
  min-height: 0;
}
.app-sider {
  background: var(--sider-glass-bg) !important;
  -webkit-backdrop-filter: blur(var(--glass-blur));
  backdrop-filter: blur(var(--glass-blur));
  border-right: 1px solid var(--sider-glass-border);
}
.logo {
  padding: 18px 16px;
  font-weight: 600;
  font-size: 16px;
  color: var(--primary-color);
  letter-spacing: 0.3px;
}
.content {
  position: relative;
  isolation: isolate;
  overflow-x: hidden;
  padding: var(--space-xl);
  overflow-y: auto;
  height: 100%;
  box-sizing: border-box;
  background: var(--page-gradient);
}
.content::before,
.content::after {
  content: '';
  position: fixed;
  border-radius: 50%;
  filter: blur(var(--blob-blur));
  z-index: -1;
  pointer-events: none;
}
.content::before {
  width: 360px;
  height: 360px;
  top: -120px;
  right: 10%;
  background: var(--blob-color-1);
}
.content::after {
  width: 320px;
  height: 320px;
  bottom: -100px;
  left: 20%;
  background: var(--blob-color-2);
}
@media (max-width: 960px) {
  .content::before,
  .content::after {
    display: none;
  }
}
.health-intro {
  color: var(--text-tertiary);
  margin-bottom: var(--space-md);
}
.idle-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin-top: var(--space-lg);
}
</style>
