<template>
  <a-modal
    :open="open"
    title="✨ AI 新建"
    :width="step === 'input' ? 520 : 800"
    :mask-closable="step === 'input'"
    @cancel="close"
  >
    <template v-if="step === 'input'">
      <a-textarea
        v-model:value="query"
        :rows="5"
        :maxlength="500"
        :disabled="loading"
        placeholder="用一段话描述要新建的内容，如：新建项目「官网改版」，带两个版本：v1.0（下个月 1 号到月底）和 v1.1；再加一个红色的标签「联调」"
      />
      <div v-if="error" class="draft-error">{{ error }}</div>
      <div v-else class="draft-hint">
        可以同时描述项目、标签和版本。AI 只会生成一份草稿，你核对并确认后才会真正创建。
      </div>
    </template>

    <template v-else>
      <div class="draft-hint draft-intro">
        以下是 AI 整理的草稿，可以直接修改名称、颜色、日期等，也可以移除不需要的项；点击「创建」后才会写入。
      </div>
      <a-alert
        v-if="notices.length"
        type="warning"
        show-icon
        class="draft-notices"
        message="部分内容已被忽略或调整"
      >
        <template #description>
          <div v-for="(n, i) in notices" :key="i">{{ n }}</div>
        </template>
      </a-alert>

      <div v-if="draftProjects.length" class="draft-section">
        <div class="draft-section-title">项目（{{ draftProjects.length }}）</div>
        <div v-for="p in draftProjects" :key="p.key" class="draft-item">
          <div class="draft-row">
            <input v-model="p.color" type="color" class="draft-color" />
            <a-input v-model:value="p.name" class="draft-name" :maxlength="50" placeholder="项目名称" />
            <a-input-number
              v-model:value="p.estimatedHours"
              :min="0"
              class="draft-hours"
              placeholder="预计工时（小时）"
            />
            <a class="danger-link" @click="removeProject(p.key)">移除</a>
          </div>
          <div v-if="projectProblems[p.key]" class="draft-problem">{{ projectProblems[p.key] }}</div>
        </div>
      </div>

      <div v-if="draftTags.length" class="draft-section">
        <div class="draft-section-title">标签（{{ draftTags.length }}）</div>
        <div v-for="t in draftTags" :key="t.key" class="draft-item">
          <div class="draft-row">
            <input v-model="t.color" type="color" class="draft-color" />
            <a-input v-model:value="t.name" class="draft-name" :maxlength="50" placeholder="标签名称" />
            <a class="danger-link" @click="draftTags = draftTags.filter((x) => x.key !== t.key)">移除</a>
          </div>
          <div v-if="tagProblems[t.key]" class="draft-problem">{{ tagProblems[t.key] }}</div>
        </div>
      </div>

      <div v-if="draftVersions.length" class="draft-section">
        <div class="draft-section-title">版本（{{ draftVersions.length }}）</div>
        <div v-for="v in draftVersions" :key="v.key" class="draft-item">
          <div class="draft-row">
            <input v-model="v.color" type="color" class="draft-color" />
            <a-select
              v-model:value="v.projectRef"
              :options="versionProjectOptions"
              class="draft-project"
              placeholder="所属项目"
            />
            <a-input v-model:value="v.name" class="draft-name" :maxlength="50" placeholder="版本名称" />
            <a class="danger-link" @click="draftVersions = draftVersions.filter((x) => x.key !== v.key)">移除</a>
          </div>
          <div class="draft-row draft-row-sub">
            <a-range-picker
              v-model:value="v.range"
              value-format="YYYY-MM-DD"
              class="draft-range"
              allow-clear
              :allow-empty="[false, true]"
              :placeholder="['开始日期', '结束日期（可留空）']"
            />
            <a-input-number
              v-model:value="v.estimatedHours"
              :min="0"
              class="draft-hours"
              placeholder="预计工时（小时）"
            />
          </div>
          <div v-if="versionProblems[v.key]" class="draft-problem">{{ versionProblems[v.key] }}</div>
        </div>
      </div>

      <div v-if="error" class="draft-error">{{ error }}</div>
    </template>

    <template #footer>
      <template v-if="step === 'input'">
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :loading="loading" :disabled="!query.trim()" @click="generate">生成草稿</a-button>
      </template>
      <template v-else>
        <a-button :disabled="creating" @click="backToInput">返回修改描述</a-button>
        <a-button type="primary" :loading="creating" :disabled="!canCreate" @click="create">
          创建 {{ totalCount }} 项
        </a-button>
      </template>
    </template>
  </a-modal>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useProjects } from '../composables/useProjects.js'
import { useTags } from '../composables/useTags.js'
import { useVersions } from '../composables/useVersions.js'

const NAME_MAX_LENGTH = 50

const props = defineProps({ open: Boolean })
const emit = defineEmits(['update:open', 'created'])

const { projects, activeProjects, fetchProjects } = useProjects()
const { tags, fetchTags } = useTags()
const { versions, fetchVersions } = useVersions()

const step = ref('input')
const query = ref('')
const loading = ref(false)
const creating = ref(false)
const error = ref('')
const notices = ref([])
const draftProjects = ref([])
const draftTags = ref([])
const draftVersions = ref([])
// 弹窗关闭或重新打开后，丢弃仍在途的旧请求结果
let requestToken = 0

watch(
  () => props.open,
  (val) => {
    requestToken++
    loading.value = false
    creating.value = false
    error.value = ''
    step.value = 'input'
    notices.value = []
    draftProjects.value = []
    draftTags.value = []
    draftVersions.value = []
    if (val) {
      query.value = ''
      fetchProjects()
      fetchTags()
      fetchVersions()
    }
  }
)

function close() {
  if (creating.value) return
  emit('update:open', false)
}

function backToInput() {
  if (creating.value) return
  error.value = ''
  step.value = 'input'
}

function loadDraft(result) {
  const { draft } = result
  draftProjects.value = draft.projects.map((p) => ({ ...p }))
  draftTags.value = draft.tags.map((t) => ({ ...t }))
  draftVersions.value = draft.versions.map((v) => ({
    key: v.key,
    projectRef: v.projectKey ? `key:${v.projectKey}` : v.projectId ? `id:${v.projectId}` : null,
    name: v.name,
    color: v.color,
    range: v.startDate ? [v.startDate, v.endDate || null] : null,
    estimatedHours: v.estimatedHours
  }))
  notices.value = result.notices || []
}

async function generate() {
  const text = query.value.trim()
  if (!text || loading.value) return
  const token = ++requestToken
  loading.value = true
  error.value = ''
  try {
    const result = await window.api.aiCatalog.parseDraft({ query: text })
    if (token !== requestToken) return
    if (!result.success) {
      error.value = result.error
      return
    }
    loadDraft(result)
    step.value = 'review'
  } catch (err) {
    if (token === requestToken) error.value = `AI 新建失败：${err.message}`
  } finally {
    if (token === requestToken) loading.value = false
  }
}

function removeProject(key) {
  draftProjects.value = draftProjects.value.filter((p) => p.key !== key)
  for (const v of draftVersions.value) {
    if (v.projectRef === `key:${key}`) v.projectRef = null
  }
}

const versionProjectOptions = computed(() => [
  ...draftProjects.value.map((p) => ({ label: `${p.name.trim() || '（未命名）'}（新建）`, value: `key:${p.key}` })),
  ...activeProjects.value.map((p) => ({ label: p.name, value: `id:${p.id}` }))
])

function lower(value) {
  return String(value ?? '').trim().toLowerCase()
}

function namedProblems(rows, existingNames) {
  const seen = new Set()
  const out = {}
  for (const row of rows) {
    const k = lower(row.name)
    if (!k) out[row.key] = '名称不能为空'
    else if (k.length > NAME_MAX_LENGTH) out[row.key] = `名称不能超过 ${NAME_MAX_LENGTH} 字`
    else if (existingNames.has(k)) out[row.key] = '已存在同名项'
    else if (seen.has(k)) out[row.key] = '与本次草稿中的另一项重名'
    if (k) seen.add(k)
  }
  return out
}

const projectProblems = computed(() =>
  namedProblems(draftProjects.value, new Set(projects.value.map((p) => lower(p.name))))
)
const tagProblems = computed(() =>
  namedProblems(draftTags.value, new Set(tags.value.map((t) => lower(t.name))))
)
const versionProblems = computed(() => {
  const seen = new Set()
  const out = {}
  for (const v of draftVersions.value) {
    const k = lower(v.name)
    const dupKey = `${v.projectRef}|${k}`
    if (!k) out[v.key] = '名称不能为空'
    else if (k.length > NAME_MAX_LENGTH) out[v.key] = `名称不能超过 ${NAME_MAX_LENGTH} 字`
    else if (!v.projectRef) out[v.key] = '请选择所属项目'
    else if (
      v.projectRef.startsWith('id:') &&
      versions.value.some((x) => x.projectId === v.projectRef.slice(3) && lower(x.name) === k)
    ) {
      out[v.key] = '该项目下已存在同名版本'
    } else if (seen.has(dupKey)) out[v.key] = '与本次草稿中的另一项重名'
    if (k) seen.add(dupKey)
  }
  return out
})

const totalCount = computed(() => draftProjects.value.length + draftTags.value.length + draftVersions.value.length)
const canCreate = computed(
  () =>
    totalCount.value > 0 &&
    !Object.keys(projectProblems.value).length &&
    !Object.keys(tagProblems.value).length &&
    !Object.keys(versionProblems.value).length
)

// 提交前转成纯对象：Vue 响应式代理无法通过 IPC 传递
function buildPayload() {
  return {
    projects: draftProjects.value.map((p) => ({
      key: p.key,
      name: p.name,
      color: p.color,
      estimatedHours: p.estimatedHours ?? null
    })),
    tags: draftTags.value.map((t) => ({ key: t.key, name: t.name, color: t.color })),
    versions: draftVersions.value.map((v) => ({
      key: v.key,
      projectKey: v.projectRef?.startsWith('key:') ? v.projectRef.slice(4) : null,
      projectId: v.projectRef?.startsWith('id:') ? v.projectRef.slice(3) : null,
      name: v.name,
      color: v.color,
      startDate: v.range?.[0] || null,
      endDate: v.range?.[1] || null,
      estimatedHours: v.estimatedHours ?? null
    }))
  }
}

async function create() {
  if (!canCreate.value || creating.value) return
  creating.value = true
  error.value = ''
  try {
    const result = await window.api.aiCatalog.applyDraft({ draft: buildPayload() })
    if (!result.success) {
      error.value = result.error
      return
    }
    await Promise.all([fetchProjects({ force: true }), fetchTags({ force: true }), fetchVersions({ force: true })])
    emit('created', result)
    emit('update:open', false)
  } catch (err) {
    error.value = `创建失败：${err.message}`
  } finally {
    creating.value = false
  }
}
</script>

<style scoped>
.draft-hint,
.draft-error,
.draft-problem {
  margin-top: var(--space-sm);
  font-size: 12px;
  line-height: 1.6;
}
.draft-hint {
  color: var(--text-tertiary);
}
.draft-intro {
  margin-top: 0;
  margin-bottom: var(--space-md);
}
.draft-error,
.draft-problem {
  color: #ff4d4f;
}
.draft-notices {
  margin-bottom: var(--space-md);
}
.draft-section {
  margin-bottom: var(--space-md);
}
.draft-section-title {
  margin-bottom: var(--space-sm);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
}
.draft-item {
  margin-bottom: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  border: 1px solid rgba(128, 128, 128, 0.2);
  border-radius: var(--radius-lg);
  background: rgba(124, 58, 237, 0.06);
}
.draft-row {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}
.draft-row-sub {
  margin-top: var(--space-sm);
}
.draft-color {
  flex: none;
  width: 32px;
  height: 28px;
  padding: 0;
  cursor: pointer;
}
.draft-name {
  flex: 1;
  min-width: 0;
}
.draft-project {
  flex: none;
  width: 180px;
}
.draft-range {
  flex: 1;
  min-width: 0;
}
.draft-hours {
  flex: none;
  width: 170px;
}
</style>
