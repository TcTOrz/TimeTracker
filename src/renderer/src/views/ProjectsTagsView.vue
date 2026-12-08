<template>
  <div>
    <PageHeader title="项目 / 标签 / 版本管理" subtitle="管理用于打卡记录的项目、标签与版本信息">
      <template #extra>
        <AiSummaryButton label="✨ AI 新建" @click="aiCatalogOpen = true" />
      </template>
    </PageHeader>
    <a-card :bordered="false">
      <a-tabs v-model:active-key="activeTab">
        <a-tab-pane key="projects" tab="项目">
        <a-button type="primary" style="margin-bottom: var(--space-md)" @click="openProjectModal()">+ 新建项目</a-button>
        <a-table :data-source="projects" :columns="projectColumns" row-key="id" :pagination="false">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'color'">
              <span class="swatch" :style="{ background: record.color }"></span>
            </template>
            <template v-else-if="column.key === 'archived'">
              <a-tag :color="record.archived ? 'default' : 'green'">
                {{ record.archived ? '已归档' : '使用中' }}
              </a-tag>
            </template>
            <template v-else-if="column.key === 'actions'">
              <a @click="openProjectModal(record)">编辑</a>
              <a-divider type="vertical" />
              <a-popconfirm title="删除该项目？若已有记录引用将自动归档" @confirm="handleDeleteProject(record.id)">
                <a class="danger-link">删除</a>
              </a-popconfirm>
            </template>
          </template>
        </a-table>
      </a-tab-pane>
      <a-tab-pane key="tags" tab="标签">
        <a-button type="primary" style="margin-bottom: var(--space-md)" @click="openTagModal()">+ 新建标签</a-button>
        <a-table :data-source="tags" :columns="tagColumns" row-key="id" :pagination="false">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'color'">
              <span class="swatch" :style="{ background: record.color }"></span>
            </template>
            <template v-else-if="column.key === 'isBuiltin'">
              <a-tag v-if="record.isBuiltin" color="blue">内置</a-tag>
            </template>
            <template v-else-if="column.key === 'actions'">
              <a @click="openTagModal(record)">编辑</a>
              <a-divider type="vertical" />
              <a-popconfirm
                v-if="!record.isBuiltin"
                title="删除该标签？若已有记录引用将自动归档"
                @confirm="handleDeleteTag(record.id)"
              >
                <a class="danger-link">删除</a>
              </a-popconfirm>
            </template>
          </template>
        </a-table>
      </a-tab-pane>
      <a-tab-pane key="versions" tab="版本">
        <a-button type="primary" style="margin-bottom: var(--space-md)" @click="openVersionModal()">+ 新建版本</a-button>
        <a-table :data-source="sortedVersions" :columns="versionColumns" row-key="id" :pagination="false">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'color'">
              <span class="swatch" :style="{ background: record.color }"></span>
            </template>
            <template v-else-if="column.key === 'projectName'">
              {{ projectNameOf(record.projectId) }}
            </template>
            <template v-else-if="column.key === 'span'">
              {{ versionSpanLabel(record) }}
            </template>
            <template v-else-if="column.key === 'archived'">
              <a-tag :color="versionStatus(record).color">{{ versionStatus(record).text }}</a-tag>
            </template>
            <template v-else-if="column.key === 'actions'">
              <a @click="openVersionModal(record)">编辑</a>
              <a-divider type="vertical" />
              <a @click="handleToggleVersionArchived(record)">{{ record.archived ? '启用' : '停用' }}</a>
              <a-divider type="vertical" />
              <a-popconfirm title="删除该版本？若已有记录引用将自动归档" @confirm="handleDeleteVersion(record.id)">
                <a class="danger-link">删除</a>
              </a-popconfirm>
            </template>
          </template>
        </a-table>
      </a-tab-pane>
      </a-tabs>
    </a-card>

    <AiCatalogDraftModal v-model:open="aiCatalogOpen" @created="onCatalogCreated" />

    <a-modal v-model:open="projectModalOpen" :title="editingProject ? '编辑项目' : '新建项目'" @ok="submitProject">
      <a-form layout="vertical">
        <a-form-item label="项目名称">
          <a-input v-model:value="projectForm.name" />
        </a-form-item>
        <a-form-item label="颜色">
          <input type="color" v-model="projectForm.color" />
        </a-form-item>
        <a-form-item label="预计工时（小时，留空表示不设置）">
          <a-input-number v-model:value="projectForm.estimatedHours" :min="0" style="width: 100%" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="tagModalOpen" :title="editingTag ? '编辑标签' : '新建标签'" @ok="submitTag">
      <a-form layout="vertical">
        <a-form-item label="标签名称">
          <a-input v-model:value="tagForm.name" />
        </a-form-item>
        <a-form-item label="颜色">
          <input type="color" v-model="tagForm.color" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="versionModalOpen" :title="editingVersion ? '编辑版本' : '新建版本'" @ok="submitVersion">
      <a-form layout="vertical">
        <a-form-item label="所属项目">
          <a-select v-model:value="versionForm.projectId" :options="projectSelectOptions" placeholder="选择项目" />
        </a-form-item>
        <a-form-item label="版本名称">
          <a-input v-model:value="versionForm.name" placeholder="如 v2.1" />
        </a-form-item>
        <a-form-item label="项目跨度时间">
          <a-range-picker
            v-model:value="versionRange"
            value-format="YYYY-MM-DD"
            style="width: 100%"
            allow-clear
            :allow-empty="[false, true]"
            :placeholder="['开始日期', '结束日期（可留空）']"
          />
        </a-form-item>
        <a-form-item label="颜色">
          <input type="color" v-model="versionForm.color" />
        </a-form-item>
        <a-form-item label="预计工时（小时，留空表示不设置）">
          <a-input-number v-model:value="versionForm.estimatedHours" :min="0" style="width: 100%" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import { useProjects } from '../composables/useProjects.js'
import { useTags } from '../composables/useTags.js'
import { useVersions } from '../composables/useVersions.js'
import PageHeader from '../components/PageHeader.vue'
import AiSummaryButton from '../components/AiSummaryButton.vue'
import AiCatalogDraftModal from '../components/AiCatalogDraftModal.vue'

const activeTab = ref('projects')
const aiCatalogOpen = ref(false)
const { projects, fetchProjects, createProject, updateProject, removeProject } = useProjects()
const { tags, fetchTags, createTag, updateTag, removeTag } = useTags()
const { versions, fetchVersions, createVersion, updateVersion, removeVersion } = useVersions()

const projectColumns = [
  { title: '颜色', key: 'color', width: 60 },
  { title: '名称', dataIndex: 'name' },
  { title: '状态', key: 'archived', width: 100 },
  { title: '操作', key: 'actions', width: 120 }
]
const tagColumns = [
  { title: '颜色', key: 'color', width: 60 },
  { title: '名称', dataIndex: 'name' },
  { title: '', key: 'isBuiltin', width: 80 },
  { title: '操作', key: 'actions', width: 120 }
]
const versionColumns = [
  { title: '颜色', key: 'color', width: 60 },
  { title: '名称', dataIndex: 'name' },
  { title: '所属项目', key: 'projectName', width: 160 },
  { title: '项目跨度时间', key: 'span', width: 200 },
  { title: '状态', key: 'archived', width: 100 },
  { title: '操作', key: 'actions', width: 160 }
]

function versionSpanLabel(record) {
  if (!record.startDate && !record.endDate) return '-'
  if (record.startDate && !record.endDate) return `${record.startDate} 起`
  return `${record.startDate || '?'} ~ ${record.endDate}`
}

const todayStr = dayjs().format('YYYY-MM-DD')
function versionStatus(record) {
  if (record.archived) return { text: '已停用', color: 'default' }
  if (record.endDate && record.endDate < todayStr) return { text: '历史版本', color: 'orange' }
  return { text: '使用中', color: 'green' }
}
const sortedVersions = computed(() =>
  [...versions.value].sort(
    (a, b) => Number(versionStatus(b).text === '使用中') - Number(versionStatus(a).text === '使用中')
  )
)
const projectSelectOptions = computed(() => projects.value.map((p) => ({ label: p.name, value: p.id })))

function projectNameOf(projectId) {
  return projects.value.find((p) => p.id === projectId)?.name || '未知项目'
}

const projectModalOpen = ref(false)
const editingProject = ref(null)
const projectForm = reactive({ name: '', color: '#1677ff', estimatedHours: null })

function openProjectModal(project) {
  editingProject.value = project || null
  projectForm.name = project ? project.name : ''
  projectForm.color = project ? project.color : '#1677ff'
  projectForm.estimatedHours = project ? (project.estimatedHours ?? null) : null
  projectModalOpen.value = true
}

async function submitProject() {
  if (!projectForm.name.trim()) {
    message.warning('请填写项目名称')
    return
  }
  const payload = { name: projectForm.name, color: projectForm.color, estimatedHours: projectForm.estimatedHours }
  if (editingProject.value) {
    await updateProject(editingProject.value.id, payload)
  } else {
    await createProject(payload)
  }
  projectModalOpen.value = false
}

async function handleDeleteProject(id) {
  const result = await removeProject(id)
  message.success(result.archived ? '已归档（仍有记录引用）' : '已删除')
}

const tagModalOpen = ref(false)
const editingTag = ref(null)
const tagForm = reactive({ name: '', color: '#595959' })

function openTagModal(tag) {
  editingTag.value = tag || null
  tagForm.name = tag ? tag.name : ''
  tagForm.color = tag ? tag.color : '#595959'
  tagModalOpen.value = true
}

async function submitTag() {
  if (!tagForm.name.trim()) {
    message.warning('请填写标签名称')
    return
  }
  if (editingTag.value) {
    await updateTag(editingTag.value.id, { name: tagForm.name, color: tagForm.color })
  } else {
    await createTag({ name: tagForm.name, color: tagForm.color })
  }
  tagModalOpen.value = false
}

async function handleDeleteTag(id) {
  const result = await removeTag(id)
  message.success(result.archived ? '已归档（仍有记录引用）' : '已删除')
}

const versionModalOpen = ref(false)
const editingVersion = ref(null)
const versionForm = reactive({ projectId: null, name: '', color: '#595959', estimatedHours: null })
const versionRange = ref(null)

function openVersionModal(version) {
  editingVersion.value = version || null
  versionForm.projectId = version ? version.projectId : null
  versionForm.name = version ? version.name : ''
  versionForm.color = version ? version.color : '#595959'
  versionForm.estimatedHours = version ? (version.estimatedHours ?? null) : null
  versionRange.value = version?.startDate ? [version.startDate, version.endDate || null] : null
  versionModalOpen.value = true
}

async function submitVersion() {
  if (!versionForm.projectId) {
    message.warning('请选择所属项目')
    return
  }
  if (!versionForm.name.trim()) {
    message.warning('请填写版本名称')
    return
  }
  const [startDate, endDate] = versionRange.value || [null, null]
  const payload = {
    projectId: versionForm.projectId,
    name: versionForm.name,
    color: versionForm.color,
    startDate: startDate || null,
    endDate: endDate || null,
    estimatedHours: versionForm.estimatedHours
  }
  if (editingVersion.value) {
    await updateVersion(editingVersion.value.id, payload)
  } else {
    await createVersion(payload)
  }
  versionModalOpen.value = false
}

async function handleDeleteVersion(id) {
  const result = await removeVersion(id)
  message.success(result.archived ? '已归档（仍有记录引用）' : '已删除')
}

async function handleToggleVersionArchived(record) {
  const next = !record.archived
  await updateVersion(record.id, { archived: next })
  message.success(next ? '已停用' : '已启用')
}

function onCatalogCreated({ created, notices }) {
  const parts = [
    created.projects && `${created.projects} 个项目`,
    created.tags && `${created.tags} 个标签`,
    created.versions && `${created.versions} 个版本`
  ].filter(Boolean)
  message.success(`已创建 ${parts.join('、')}`)
  if (notices?.length) message.warning(notices.join('；'), 6)
  if (!created[activeTab.value]) {
    activeTab.value = ['projects', 'tags', 'versions'].find((k) => created[k]) || activeTab.value
  }
}

onMounted(() => {
  fetchProjects()
  fetchTags()
  fetchVersions()
})
</script>

<style scoped>
.swatch {
  display: inline-block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid #d9d9d9;
  transition:
    transform var(--dur-fast) var(--ease-standard),
    box-shadow var(--dur-fast) var(--ease-standard);
}
.swatch:hover {
  transform: scale(1.15);
  box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.06);
}
:deep(.ant-table-tbody > tr > td) {
  transition: background-color var(--dur-fast) var(--ease-standard);
}
:deep(.ant-table-tbody > tr:hover > td) {
  background: rgba(14, 116, 144, 0.08) !important;
}
</style>
