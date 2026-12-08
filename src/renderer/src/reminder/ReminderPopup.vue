<template>
  <div class="popup">
    <div class="header-row">
      <div class="header">
        <span class="header-icon">⏰</span>
        <span>过去一小时你在忙什么？</span>
      </div>
      <button class="close-btn" type="button" title="忽略" @click="respond({ action: 'dismiss' })">✕</button>
    </div>

    <div v-if="!customMode" class="actions">
      <a-button
        block
        type="primary"
        class="reuse-btn"
        :disabled="!lastProjectName"
        @click="respond({ action: 'reuse' })"
      >
        {{ reuseLabel }}
      </a-button>
      <div class="secondary-actions">
        <a-button class="secondary-btn" @click="respond({ action: 'break' })">☕ 休息/其他</a-button>
        <a-button class="secondary-btn" @click="respond({ action: 'leave' })">🏖 休假</a-button>
      </div>
      <a-button block type="text" class="custom-link" @click="customMode = true">✍️ 自定义填写</a-button>
    </div>

    <div v-else class="custom-form">
      <a-select
        v-model:value="projectId"
        :options="projectOptions"
        placeholder="选择项目"
        not-found-content="暂无数据"
        :list-height="140"
        style="width: 100%"
      />
      <a-select
        v-model:value="versionId"
        :options="versionOptions"
        placeholder="选择版本（可选）"
        allow-clear
        not-found-content="暂无数据"
        :disabled="!projectId"
        :list-height="140"
        style="width: 100%"
      />
      <a-select
        v-model:value="tagId"
        :options="tagOptions"
        placeholder="选择标签（可选）"
        allow-clear
        not-found-content="暂无数据"
        :list-height="140"
        style="width: 100%"
      />
      <div class="custom-form-actions">
        <a-button @click="customMode = false">返回</a-button>
        <a-button
          type="primary"
          :disabled="!projectId"
          @click="respond({ action: 'custom', projectId, tagId, versionId })"
        >
          确定
        </a-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import dayjs from 'dayjs'
import { sortVersionsInUseFirst } from '../utils/version.js'

const todayStr = dayjs().format('YYYY-MM-DD')

const lastProjectName = ref('')
const lastVersionName = ref('')
const customMode = ref(false)
const projectId = ref(null)
const tagId = ref(null)
const versionId = ref(null)
const projects = ref([])
const tags = ref([])
const versions = ref([])

const projectOptions = computed(() => projects.value.map((p) => ({ label: p.name, value: p.id })))
const tagOptions = computed(() => tags.value.map((t) => ({ label: t.name, value: t.id })))
const versionOptions = computed(() =>
  sortVersionsInUseFirst(
    versions.value.filter((v) => v.projectId === projectId.value && (!v.endDate || v.endDate >= todayStr)),
    todayStr
  ).map((v) => ({ label: v.name, value: v.id }))
)

const reuseLabel = computed(() => {
  if (!lastProjectName.value) return '沿用上一项目'
  const versionPart = lastVersionName.value ? `（${lastVersionName.value}）` : ''
  return `沿用上一项目：${lastProjectName.value}${versionPart}`
})

watch(projectId, () => {
  if (!versionOptions.value.some((o) => o.value === versionId.value)) {
    versionId.value = null
  }
})

async function respond(choice) {
  await window.api.reminder.respond(choice)
}

onMounted(async () => {
  const ctx = await window.api.reminder.getContext()
  lastProjectName.value = ctx.lastProjectName || ''
  lastVersionName.value = ctx.lastVersionName || ''
  projects.value = await window.api.projects.list()
  tags.value = await window.api.tags.list()
  versions.value = await window.api.versions.list()
})
</script>

<style scoped>
.popup {
  position: absolute;
  inset: 16px;
  padding: 18px;
  background: #ffffff;
  border-radius: 16px;
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.16),
    0 2px 8px rgba(0, 0, 0, 0.06);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 14px;
  -webkit-app-region: drag;
  user-select: none;
}
.header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: #1f2329;
}
.header-icon {
  font-size: 15px;
}
.close-btn {
  -webkit-app-region: no-drag;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  line-height: 20px;
  border: none;
  background: transparent;
  color: #8c8c8c;
  font-size: 13px;
  cursor: pointer;
  border-radius: 6px;
  padding: 0;
  transition: background-color 0.15s, color 0.15s;
}
.close-btn:hover {
  background: #f0f0f0;
  color: #595959;
}
.actions,
.custom-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.reuse-btn {
  height: auto;
  min-height: 38px;
  white-space: normal;
  line-height: 1.4;
  padding: 7px 14px;
  border-radius: 10px;
  font-weight: 500;
  box-shadow: 0 4px 12px rgba(22, 119, 255, 0.25);
}
.secondary-actions {
  display: flex;
  gap: 8px;
}
.secondary-btn {
  flex: 1;
  border-radius: 10px;
  border-color: #e8e8e8;
}
.custom-link {
  color: #8c8c8c;
  margin-top: 2px;
}
.custom-link:hover {
  color: #1677ff;
}
.custom-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
</style>
