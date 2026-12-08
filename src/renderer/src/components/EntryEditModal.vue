<template>
  <a-modal
    :open="open"
    :title="entry ? '编辑记录' : draft ? '补填记录（AI 草稿，请核对后保存）' : '补填记录'"
    :width="480"
    @ok="handleOk"
    @cancel="handleCancel"
    @update:open="(v) => emit('update:open', v)"
  >
    <a-form layout="vertical">
      <a-form-item label="日期">
        <a-date-picker
          v-model:value="date"
          value-format="YYYY-MM-DD"
          :allow-clear="false"
          :disabled-date="disabledDate"
          style="width: 100%"
        />
      </a-form-item>
      <a-form-item label="类型">
        <a-radio-group v-model:value="form.type">
          <a-radio-button value="work">工作</a-radio-button>
          <a-radio-button value="break">休息</a-radio-button>
          <a-radio-button value="leave">休假</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <transition name="field-fade">
        <a-form-item v-if="form.type === 'work'" label="项目">
          <a-select v-model:value="form.projectId" :options="projectOptions" placeholder="选择项目" />
        </a-form-item>
      </transition>
      <a-form-item label="标签">
        <a-select v-model:value="form.tagId" :options="tagOptions" allow-clear placeholder="选择标签（可选）" />
      </a-form-item>
      <transition name="field-fade">
        <a-form-item v-if="form.type === 'work'" label="版本">
          <a-select v-model:value="form.versionId" :options="versionOptions" allow-clear placeholder="选择版本（可选）" />
        </a-form-item>
      </transition>
      <a-row :gutter="12">
        <a-col :span="12">
          <a-form-item label="开始时间">
            <a-time-picker v-model:value="startTime" format="HH:mm" value-format="HH:mm" style="width: 100%" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="结束时间">
            <a-time-picker
              v-model:value="endTime"
              format="HH:mm"
              value-format="HH:mm"
              style="width: 100%"
              allow-clear
            />
          </a-form-item>
        </a-col>
      </a-row>
      <a-form-item label="备注">
        <a-textarea v-model:value="form.note" :rows="2" placeholder="可选" />
        <div class="note-ai-bar">
          <a-button
            class="polish-btn"
            size="small"
            :loading="polishing"
            :disabled="!form.note || !form.note.trim()"
            @click="handlePolish"
          >
            ✨ AI 润色
          </a-button>
          <a v-if="canUndoPolish" @click="undoPolish">撤销润色</a>
          <span v-else class="note-ai-hint">润色结果会直接替换备注，点击确定后才会保存</span>
        </div>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup>
import { reactive, ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { message } from 'ant-design-vue'
import { sortVersionsInUseFirst } from '../utils/version.js'
import { MAX_REASONABLE_SESSION_HOURS } from '../utils/constants.js'

const props = defineProps({
  open: Boolean,
  entry: { type: Object, default: null },
  draft: { type: Object, default: null },
  defaultDate: { type: String, default: null },
  projects: { type: Array, default: () => [] },
  tags: { type: Array, default: () => [] },
  versions: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:open', 'submit'])

const MAX_REASONABLE_DURATION_MS = MAX_REASONABLE_SESSION_HOURS * 3600000

const form = reactive({ type: 'work', projectId: null, tagId: null, versionId: null, note: '' })
const date = ref(null)
const startTime = ref(null)
const endTime = ref(null)

const projectOptions = computed(() => props.projects.map((p) => ({ label: p.name, value: p.id })))
const tagOptions = computed(() => props.tags.map((t) => ({ label: t.name, value: t.id })))
const versionOptions = computed(() => {
  const refDateStr = date.value || dayjs().format('YYYY-MM-DD')
  const filtered = props.versions.filter((v) => {
    if (v.projectId !== form.projectId) return false
    if (v.id === form.versionId) return true
    if (v.archived) return false
    if (v.endDate && date.value && v.endDate < date.value) return false
    return true
  })
  return sortVersionsInUseFirst(filtered, refDateStr).map((v) => ({ label: v.name, value: v.id }))
})

watch(
  () => form.projectId,
  () => {
    if (!versionOptions.value.some((o) => o.value === form.versionId)) {
      form.versionId = null
    }
  }
)

function disabledDate(current) {
  return !!current && current > dayjs().endOf('day')
}

const polishing = ref(false)
const polishUndo = ref(null)
// 每次打开/关闭弹窗或发起新的润色都会递增，用来丢弃已过期请求的返回结果
let polishToken = 0

const canUndoPolish = computed(() => !!polishUndo.value && form.note === polishUndo.value.polished)

async function handlePolish() {
  const sentNote = form.note
  if (!sentNote || !sentNote.trim()) return
  const token = ++polishToken
  polishing.value = true
  try {
    const result = await window.api.aiSummary.polishNote({
      note: sentNote,
      type: form.type,
      projectName: props.projects.find((p) => p.id === form.projectId)?.name,
      tagName: props.tags.find((t) => t.id === form.tagId)?.name,
      versionName: props.versions.find((v) => v.id === form.versionId)?.name
    })
    if (token !== polishToken) return
    if (!result.success) {
      message.error(result.error)
      return
    }
    if (form.note !== sentNote) {
      message.info('备注在润色过程中被修改，已忽略本次润色结果')
      return
    }
    if (result.text === sentNote.trim()) {
      message.info('备注已经很通顺，无需修改')
      return
    }
    polishUndo.value = { original: sentNote, polished: result.text }
    form.note = result.text
  } catch (err) {
    if (token === polishToken) message.error(`润色失败：${err.message}`)
  } finally {
    if (token === polishToken) polishing.value = false
  }
}

function undoPolish() {
  if (!canUndoPolish.value) return
  form.note = polishUndo.value.original
  polishUndo.value = null
}

watch(
  () => props.open,
  (val) => {
    polishToken++
    polishing.value = false
    polishUndo.value = null
    if (!val) return
    if (props.entry) {
      form.type = props.entry.type || 'work'
      form.projectId = props.entry.projectId || null
      form.tagId = props.entry.tagId || null
      form.versionId = props.entry.versionId || null
      form.note = props.entry.note || ''
      date.value = dayjs(props.entry.startAt).format('YYYY-MM-DD')
      startTime.value = dayjs(props.entry.startAt).format('HH:mm')
      endTime.value = props.entry.endAt ? dayjs(props.entry.endAt).format('HH:mm') : null
    } else {
      const draft = props.draft
      form.type = draft?.type || 'work'
      form.projectId = draft?.projectId || null
      form.tagId = draft?.tagId || null
      form.versionId = draft?.versionId || null
      form.note = draft?.note || ''
      date.value = draft?.date || props.defaultDate || dayjs().format('YYYY-MM-DD')
      startTime.value = draft?.startTime || dayjs().format('HH:mm')
      endTime.value = draft?.endTime || null
    }
  }
)

function combineDateTime(hhmm) {
  if (!hhmm || !date.value) return null
  const [h, m] = hhmm.split(':').map(Number)
  return dayjs(date.value).hour(h).minute(m).second(0).millisecond(0).valueOf()
}

function handleOk() {
  if (form.type === 'work' && !form.projectId) {
    message.warning('请选择项目')
    return
  }
  if (!date.value) {
    message.warning('请选择日期')
    return
  }
  const startAt = combineDateTime(startTime.value)
  const endAt = endTime.value ? combineDateTime(endTime.value) : null
  if (!startAt) {
    message.warning('请填写开始时间')
    return
  }
  if (endAt && endAt <= startAt) {
    message.warning('结束时间需晚于开始时间')
    return
  }
  if (endAt && endAt - startAt > MAX_REASONABLE_DURATION_MS) {
    message.warning('单条记录时长超过16小时，请检查开始/结束时间是否正确')
    return
  }
  emit('submit', {
    type: form.type,
    projectId: form.type === 'work' ? form.projectId : null,
    tagId: form.tagId,
    versionId: form.type === 'work' ? form.versionId : null,
    note: form.note,
    startAt,
    endAt
  })
}

function handleCancel() {
  emit('update:open', false)
}
</script>

<style scoped>
.note-ai-bar {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  margin-top: 6px;
}
.polish-btn {
  color: #7c3aed;
  border-color: #c4b5fd;
}
.polish-btn:hover:not(:disabled) {
  color: #8b5cf6;
  border-color: #8b5cf6;
}
.note-ai-hint {
  font-size: 12px;
  color: var(--text-tertiary);
}
</style>
