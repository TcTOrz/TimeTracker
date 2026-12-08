<template>
  <div v-if="form">
    <PageHeader title="设置" subtitle="配置提醒规则与自动扣除的休息时间" />
    <a-card title="提醒设置" :bordered="false">
      <a-form layout="vertical" style="max-width: 480px">
        <a-form-item label="启用提醒">
          <a-switch v-model:checked="form.enabled" />
        </a-form-item>
        <a-form-item label="提醒方式">
          <a-radio-group v-model:value="form.mode">
            <a-radio-button value="interval">每隔固定时长</a-radio-button>
            <a-radio-button value="fixedTimes">固定时间点</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <transition name="field-fade" mode="out-in">
          <a-form-item v-if="form.mode === 'interval'" key="interval" label="提醒间隔（分钟）">
            <a-input-number v-model:value="form.intervalMinutes" :min="5" :max="480" style="width: 100%" />
          </a-form-item>
          <a-form-item v-else key="fixedTimes" label="固定提醒时间点">
            <a-space direction="vertical" style="width: 100%">
              <transition-group name="list-item" tag="div">
                <a-space v-for="(time, idx) in form.fixedTimes" :key="idx" class="list-item-row">
                  <a-time-picker :value="toDayjs(time)" format="HH:mm" @change="(v) => setFixedTime(idx, v)" />
                  <a-button danger size="small" @click="removeFixedTime(idx)">删除</a-button>
                </a-space>
              </transition-group>
              <a-button size="small" @click="addFixedTime">+ 添加时间点</a-button>
            </a-space>
          </a-form-item>
        </transition>
        <a-form-item label="免打扰时段（该时段内不弹提醒）">
          <a-space direction="vertical" style="width: 100%">
            <transition-group name="list-item" tag="div">
              <a-space v-for="(range, idx) in form.quietHours" :key="idx" class="list-item-row">
                <a-time-picker :value="toDayjs(range.start)" format="HH:mm" @change="(v) => setQuietHour(idx, 'start', v)" />
                <span>至</span>
                <a-time-picker :value="toDayjs(range.end)" format="HH:mm" @change="(v) => setQuietHour(idx, 'end', v)" />
                <a-button danger size="small" @click="removeQuietHour(idx)">删除</a-button>
              </a-space>
            </transition-group>
            <a-button size="small" @click="addQuietHour">+ 添加免打扰时段</a-button>
          </a-space>
        </a-form-item>
      </a-form>
    </a-card>

    <a-card title="休息时间" :bordered="false" style="margin-top: var(--space-lg)">
      <a-typography-paragraph type="secondary">
        配置后，这段时间会自动从每日/每周/每月统计和导出的工时里扣除（比如忘记在午休时切换打卡，系统也会帮你刨掉这段时长）。
      </a-typography-paragraph>
      <a-space direction="vertical" style="width: 100%; max-width: 480px">
        <transition-group name="list-item" tag="div">
          <a-space v-for="(range, idx) in restPeriods" :key="idx" class="list-item-row">
            <a-time-picker :value="toDayjs(range.start)" format="HH:mm" @change="(v) => setRestPeriod(idx, 'start', v)" />
            <span>至</span>
            <a-time-picker :value="toDayjs(range.end)" format="HH:mm" @change="(v) => setRestPeriod(idx, 'end', v)" />
            <a-button danger size="small" @click="removeRestPeriod(idx)">删除</a-button>
          </a-space>
        </transition-group>
        <a-empty v-if="!restPeriods.length" description="还没有配置休息时间" />
        <a-button size="small" @click="addRestPeriod">+ 添加休息时间段</a-button>
      </a-space>
    </a-card>

    <a-card title="全局快捷键" :bordered="false" style="margin-top: var(--space-lg)">
      <a-typography-paragraph type="secondary">
        设置后，无需切换到窗口即可用该组合键开始/结束打卡（沿用上次选择的项目/标签/版本）。
      </a-typography-paragraph>
      <a-space>
        <a-input
          :value="capturing ? '请按下组合键…（Esc 取消）' : shortcutDisplay"
          readonly
          :disabled="shortcutSaving"
          style="width: 240px"
          @focus="capturing = true"
          @blur="capturing = false"
          @keydown="onCaptureKeydown"
        />
        <a-button danger :disabled="!shortcutAccelerator" :loading="shortcutSaving" @click="clearShortcut">
          关闭快捷键
        </a-button>
      </a-space>
    </a-card>

    <a-card title="通用设置" :bordered="false" style="margin-top: var(--space-lg)">
      <div class="setting-rows">
        <div class="setting-row">
          <div>
            <div>开机自启动</div>
            <div class="setting-hint">登录系统后自动启动 TimeTracker，常驻托盘。</div>
          </div>
          <a-switch :checked="autoLaunch" :loading="autoLaunchSaving" @change="toggleAutoLaunch" />
        </div>
        <div class="setting-row">
          <div>
            <div>空闲检测</div>
            <div class="setting-hint">打卡计时中若长时间无操作，会弹窗提示扣除空闲时间或结束打卡。</div>
          </div>
          <a-switch :checked="idleEnabled" :loading="idleSaving" @change="toggleIdleEnabled" />
        </div>
        <div v-if="idleEnabled" class="setting-row">
          <div>
            <div>空闲阈值</div>
            <div class="setting-hint">无操作超过该时长后触发提示。</div>
          </div>
          <a-input-number
            :value="idleThresholdMinutes"
            :min="1"
            :max="180"
            :disabled="idleSaving"
            addon-after="分钟"
            @change="changeIdleThreshold"
          />
        </div>
      </div>
    </a-card>

    <a-card title="外观" :bordered="false" style="margin-top: var(--space-lg)">
      <div class="setting-row">
        <div>
          <div>深色模式</div>
          <div class="setting-hint">界面切换为深色配色，夜间使用更护眼。</div>
        </div>
        <a-switch v-model:checked="isDark" @change="setDark" />
      </div>
    </a-card>

    <a-card title="AI 复盘摘要" :bordered="false" style="margin-top: var(--space-lg)">
      <a-typography-paragraph type="secondary">
        配置 Claude API Key 后，可在首页"本周期摘要"卡片点击"AI 复盘"生成基于工时数据和工作备注的智能总结。
        启用后，该周期的统计数据和备注文字会发送给 Anthropic 的 Claude API，请留意备注中是否包含不宜外发的信息。
      </a-typography-paragraph>
      <a-space direction="vertical" style="width: 100%; max-width: 480px">
        <a-input-password
          v-model:value="aiApiKeyInput"
          :placeholder="aiHasKey ? '已配置（输入新 Key 可替换）' : '输入 Claude API Key'"
        />
        <a-space>
          <a-button type="primary" :loading="aiKeySaving" :disabled="!aiApiKeyInput" @click="saveAiApiKey">
            保存 Key
          </a-button>
          <a-button v-if="aiHasKey" danger :loading="aiKeySaving" @click="clearAiApiKey">清除 Key</a-button>
        </a-space>
        <a-divider style="margin: var(--space-sm) 0" />
        <div class="setting-hint">
          也可以不在此处填写，改为指定一个本地 JSON 配置文件，内容形如
          <a-typography-text code>{ "apiKey": "...", "baseURL": "...", "model": "..." }</a-typography-text>
          （字段均可省略）；上方的 Key 为空时会从该文件读取，baseURL 可用于接入中转/代理服务，
          model 可用于指定中转服务实际支持的模型（不填默认用 claude-opus-4-8）。
        </div>
        <a-space>
          <a-input :value="aiConfigFilePath" placeholder="未指定配置文件" readonly style="width: 320px" />
          <a-button :loading="aiConfigFileSaving" @click="chooseAiConfigFile">选择文件…</a-button>
          <a-button v-if="aiConfigFilePath" danger :loading="aiConfigFileSaving" @click="clearAiConfigFile">
            清除
          </a-button>
        </a-space>
        <a-divider style="margin: var(--space-sm) 0" />
        <div class="setting-row">
          <div>
            <div>显示本次使用的提示词</div>
            <div class="setting-hint">开启后，首页"AI 复盘"结果下方会展示本次发给 Claude 的完整提示词，便于核对数据和调试。</div>
          </div>
          <a-switch v-model:checked="aiShowPrompt" :loading="aiShowPromptSaving" @change="toggleAiShowPrompt" />
        </div>
      </a-space>
    </a-card>

    <a-card title="数据存储位置" :bordered="false" style="margin-top: var(--space-lg)">
      <a-typography-paragraph type="secondary">
        更改位置会把现有数据文件复制到新目录，并自动重启应用以生效。
      </a-typography-paragraph>
      <a-space direction="vertical" style="width: 100%">
        <a-typography-text v-if="storageInfo" code copyable>{{ storageInfo.dataDir }}</a-typography-text>
        <a-space>
          <a-button :loading="storageBusy" @click="chooseStorageDir">更改位置…</a-button>
          <a-button v-if="storageInfo && !storageInfo.isDefault" :loading="storageBusy" @click="resetStorageDir">
            恢复默认位置
          </a-button>
        </a-space>
      </a-space>
    </a-card>

    <a-card title="数据备份与恢复" :bordered="false" style="margin-top: var(--space-lg)">
      <a-typography-paragraph type="secondary">
        导出包含全部项目/标签/版本/打卡记录/设置的完整备份文件；导入会用备份覆盖当前全部数据（导入前会自动为当前数据创建快照）。
      </a-typography-paragraph>
      <a-space>
        <a-button :loading="backupExporting" @click="handleExportBackup">导出备份…</a-button>
        <a-button :loading="backupImporting" @click="handleImportBackup">导入备份…</a-button>
      </a-space>
    </a-card>

    <a-button type="primary" :loading="saving" class="save-btn" @click="save">保存设置</a-button>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import dayjs from 'dayjs'
import { message, Modal } from 'ant-design-vue'
import PageHeader from '../components/PageHeader.vue'
import { useTheme } from '../composables/useTheme.js'

const { isDark, setDark } = useTheme()

const form = ref(null)
const restPeriods = ref([])
const saving = ref(false)

const shortcutAccelerator = ref(null)
const capturing = ref(false)
const shortcutSaving = ref(false)
const shortcutDisplay = computed(() =>
  shortcutAccelerator.value
    ? shortcutAccelerator.value.replace('CommandOrControl', 'Ctrl').split('+').join(' + ')
    : '未设置（点击此处录制）'
)

const autoLaunch = ref(false)
const autoLaunchSaving = ref(false)

async function loadLoginItem() {
  const info = await window.api.app.getLoginItemSettings()
  autoLaunch.value = !!info.openAtLogin
}

async function toggleAutoLaunch(value) {
  autoLaunchSaving.value = true
  try {
    const info = await window.api.app.setLoginItemSettings(value)
    autoLaunch.value = !!info.openAtLogin
    message.success(autoLaunch.value ? '已设置开机自启动' : '已关闭开机自启动')
  } finally {
    autoLaunchSaving.value = false
  }
}

const idleEnabled = ref(true)
const idleThresholdMinutes = ref(5)
const idleSaving = ref(false)

async function updateIdleConfig(patch) {
  idleSaving.value = true
  try {
    const result = await window.api.settings.update({ idleDetection: patch })
    idleEnabled.value = result.idleDetection.enabled
    idleThresholdMinutes.value = result.idleDetection.thresholdMinutes
  } finally {
    idleSaving.value = false
  }
}

function toggleIdleEnabled(value) {
  updateIdleConfig({ enabled: value }).then(() =>
    message.success(value ? '已开启空闲检测' : '已关闭空闲检测')
  )
}

function changeIdleThreshold(value) {
  if (!value || value < 1) return
  updateIdleConfig({ thresholdMinutes: value })
}

const aiApiKeyInput = ref('')
const aiHasKey = ref(false)
const aiKeySaving = ref(false)

async function saveAiApiKey() {
  const value = aiApiKeyInput.value.trim()
  if (!value) return
  aiKeySaving.value = true
  try {
    const result = await window.api.settings.update({ aiSummary: { apiKey: value } })
    aiHasKey.value = result.aiSummary.hasApiKey
    aiApiKeyInput.value = ''
    message.success('API Key 已保存')
  } finally {
    aiKeySaving.value = false
  }
}

async function clearAiApiKey() {
  aiKeySaving.value = true
  try {
    const result = await window.api.settings.update({ aiSummary: { apiKey: '' } })
    aiHasKey.value = result.aiSummary.hasApiKey
    message.success('已清除 API Key')
  } finally {
    aiKeySaving.value = false
  }
}

const aiConfigFilePath = ref('')
const aiConfigFileSaving = ref(false)

async function chooseAiConfigFile() {
  const filePath = await window.api.aiSummary.pickConfigFile()
  if (!filePath) return
  aiConfigFileSaving.value = true
  try {
    const result = await window.api.settings.update({ aiSummary: { configFilePath: filePath } })
    aiConfigFilePath.value = result.aiSummary.configFilePath
    message.success('已设置配置文件')
  } finally {
    aiConfigFileSaving.value = false
  }
}

async function clearAiConfigFile() {
  aiConfigFileSaving.value = true
  try {
    const result = await window.api.settings.update({ aiSummary: { configFilePath: '' } })
    aiConfigFilePath.value = result.aiSummary.configFilePath
    message.success('已清除配置文件')
  } finally {
    aiConfigFileSaving.value = false
  }
}

const aiShowPrompt = ref(false)
const aiShowPromptSaving = ref(false)

async function toggleAiShowPrompt(value) {
  aiShowPromptSaving.value = true
  try {
    const result = await window.api.settings.update({ aiSummary: { showPrompt: value } })
    aiShowPrompt.value = result.aiSummary.showPrompt
    message.success(value ? '已开启提示词展示' : '已关闭提示词展示')
  } finally {
    aiShowPromptSaving.value = false
  }
}

const storageInfo = ref(null)
const storageBusy = ref(false)

async function loadStorageInfo() {
  storageInfo.value = await window.api.storage.getInfo()
}

async function chooseStorageDir() {
  const dir = await window.api.storage.pickDirectory()
  if (!dir) return
  Modal.confirm({
    title: '确认更改数据存储位置？',
    content: `将把现有数据迁移至：${dir}，应用会自动重启以生效。`,
    okText: '确认并重启',
    cancelText: '取消',
    onOk: async () => {
      storageBusy.value = true
      await window.api.storage.changeDataDir(dir)
    }
  })
}

function resetStorageDir() {
  Modal.confirm({
    title: '恢复默认数据存储位置？',
    content: '将把现有数据迁移回默认目录，并自动重启应用。',
    okText: '确认并重启',
    cancelText: '取消',
    onOk: async () => {
      storageBusy.value = true
      await window.api.storage.resetDataDir()
    }
  })
}

const backupExporting = ref(false)
const backupImporting = ref(false)

async function handleExportBackup() {
  backupExporting.value = true
  try {
    const result = await window.api.backup.export()
    if (result.success) message.success('备份已导出到：' + result.path)
  } finally {
    backupExporting.value = false
  }
}

async function handleImportBackup() {
  const filePath = await window.api.backup.pickFile()
  if (!filePath) return
  Modal.confirm({
    title: '确认导入备份？',
    content:
      '导入将用备份文件覆盖当前全部数据（项目/标签/版本/打卡记录/设置），导入前会自动为当前数据创建快照备份。应用会自动重启以生效。',
    okText: '确认并重启',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      backupImporting.value = true
      const result = await window.api.backup.import(filePath)
      if (result && !result.success) {
        backupImporting.value = false
        message.error(result.error || '导入失败')
      }
      // 成功时应用即将重启，无需复位 loading 状态
    }
  })
}

function toDayjs(hhmm) {
  if (!hhmm) return null
  const [h, m] = hhmm.split(':').map(Number)
  return dayjs().hour(h).minute(m)
}

function fromDayjs(d) {
  return d ? d.format('HH:mm') : null
}

function setFixedTime(idx, value) {
  form.value.fixedTimes[idx] = fromDayjs(value)
}
function addFixedTime() {
  form.value.fixedTimes.push('09:00')
}
function removeFixedTime(idx) {
  form.value.fixedTimes.splice(idx, 1)
}
function setQuietHour(idx, key, value) {
  form.value.quietHours[idx][key] = fromDayjs(value)
}
function addQuietHour() {
  form.value.quietHours.push({ start: '12:00', end: '13:00' })
}
function removeQuietHour(idx) {
  form.value.quietHours.splice(idx, 1)
}

function setRestPeriod(idx, key, value) {
  restPeriods.value[idx][key] = fromDayjs(value)
}
function addRestPeriod() {
  restPeriods.value.push({ start: '12:00', end: '13:00' })
}
function removeRestPeriod(idx) {
  restPeriods.value.splice(idx, 1)
}

const MODIFIER_KEYS = ['Control', 'Alt', 'Shift', 'Meta']
const KEY_NAME_MAP = {
  ' ': 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Escape: 'Esc',
  Enter: 'Return'
}
function normalizeKey(key) {
  if (KEY_NAME_MAP[key]) return KEY_NAME_MAP[key]
  if (key.length === 1) return key.toUpperCase()
  return key
}

async function onCaptureKeydown(e) {
  e.preventDefault()
  if (e.repeat) return
  if (e.key === 'Escape') {
    e.target.blur()
    return
  }
  if (MODIFIER_KEYS.includes(e.key)) return // 还只按下了修饰键，继续等待主键
  if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    message.warning('组合键必须包含 Ctrl / Alt / Cmd')
    return
  }
  const parts = []
  if (e.ctrlKey || e.metaKey) parts.push('CommandOrControl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  parts.push(normalizeKey(e.key))
  const accelerator = parts.join('+')

  e.target.blur()
  shortcutSaving.value = true
  try {
    const result = await window.api.shortcuts.update(accelerator)
    shortcutAccelerator.value = result.accelerator
    if (result.success) {
      message.success('快捷键已更新为 ' + shortcutDisplay.value)
    } else {
      message.error('该组合键注册失败，可能已被其他程序占用，已恢复原快捷键')
    }
  } finally {
    shortcutSaving.value = false
  }
}

async function clearShortcut() {
  shortcutSaving.value = true
  try {
    const result = await window.api.shortcuts.update(null)
    shortcutAccelerator.value = result.accelerator
    message.success('已关闭全局快捷键')
  } finally {
    shortcutSaving.value = false
  }
}

async function load() {
  const settings = await window.api.settings.get()
  form.value = JSON.parse(JSON.stringify(settings.reminder))
  restPeriods.value = JSON.parse(JSON.stringify(settings.restPeriods || []))
  shortcutAccelerator.value = settings.globalShortcut || null
  idleEnabled.value = settings.idleDetection?.enabled ?? true
  idleThresholdMinutes.value = settings.idleDetection?.thresholdMinutes ?? 5
  aiHasKey.value = settings.aiSummary?.hasApiKey ?? false
  aiConfigFilePath.value = settings.aiSummary?.configFilePath || ''
  aiShowPrompt.value = settings.aiSummary?.showPrompt ?? false
}

async function save() {
  saving.value = true
  try {
    // form/restPeriods 是 Vue 响应式对象，经 IPC 发到主进程前先转成纯对象，避免 Proxy 影响序列化
    const payload = {
      reminder: JSON.parse(JSON.stringify(form.value)),
      restPeriods: JSON.parse(JSON.stringify(restPeriods.value))
    }
    const result = await window.api.settings.update(payload)
    if (!result || !result.restPeriods) {
      message.error('保存失败，请重试')
      return
    }
    message.success('设置已保存')
  } catch (err) {
    message.error('保存失败：' + err.message)
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  load()
  loadStorageInfo()
  loadLoginItem()
})
</script>

<style scoped>
.save-btn {
  margin-top: var(--space-lg);
}
/* transition-group 用 <div> 包裹所有行，破坏了外层 a-space 对直接子节点的自动间距，这里手动补回行间距 */
.list-item-row {
  margin-bottom: var(--space-sm);
}
.list-item-row:last-child {
  margin-bottom: 0;
}
.setting-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-lg);
}
.setting-hint {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-tertiary);
}
</style>
