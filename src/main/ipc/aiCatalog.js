import dayjs from 'dayjs'
import { listProjects, createProject } from './projects.js'
import { listTags, createTag } from './tags.js'
import { listVersions, createVersion } from './versions.js'
import {
  resolveAiConfig,
  requestShortText,
  parseJsonObject,
  normalizeDate,
  buildDateReference,
  handle
} from './aiSummary.js'

const QUERY_MAX_LENGTH = 500
const NAME_MAX_LENGTH = 50
const MAX_ESTIMATED_HOURS = 100000
const MAX_LISTED = 200
const LIMITS = { projects: 10, tags: 20, versions: 20 }
const DEFAULT_COLORS = { projects: '#1677ff', tags: '#595959', versions: '#595959' }
const KIND_LABELS = { projects: '项目', tags: '标签', versions: '版本' }

const SYSTEM_PROMPT =
  '你是工时管理助手，负责把用户口语化的描述整理成"要新建的项目、标签、版本"草稿。只输出一个 JSON 对象，不要任何其他文字、解释或代码块标记。\n' +
  'JSON 结构：{"projects":[{"name":"","color":null,"estimatedHours":null}],"tags":[{"name":"","color":null}],' +
  '"versions":[{"project":"","name":"","startDate":null,"endDate":null,"estimatedHours":null,"color":null}]}\n' +
  '规则：\n' +
  '1. 只整理用户明确要求新建的内容，不要自行扩展、补充或猜测；名称沿用用户的原话，不要改写、不要加后缀。没有对应内容的类别输出空数组。\n' +
  '2. 下方列表里已有的项目、标签、版本不要重复列出。给已有项目新增版本时，只在 versions 里列出新版本。\n' +
  '3. versions[].project 填该版本所属项目的名称：可以是已有项目列表里的名称，也可以是本次 projects 里新建的项目名称；' +
  '用户没说明、也无法从已有项目中明确判断时填 null，不要猜测。\n' +
  '4. color：只有用户明确说了颜色时才填，使用 #RRGGBB 格式（如"红色"为 #f5222d），否则填 null。\n' +
  '5. startDate / endDate：格式 YYYY-MM-DD，用「日期参考」换算"本月底""下个月初"等说法；没提到填 null。\n' +
  '6. estimatedHours：只有用户明确给出小时数时才填数字（单位：小时）；说"人天""人月"等一律不换算，填 null。'

function asItems(value) {
  return Array.isArray(value) ? value.filter((i) => i && typeof i === 'object' && !Array.isArray(i)) : []
}

function normalizeName(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function nameKey(value) {
  return String(value ?? '').trim().toLowerCase()
}

function normalizeColor(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toLowerCase() : fallback
}

function normalizeHours(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n > MAX_ESTIMATED_HOURS) return null
  return Math.round(n * 100) / 100
}

function makeKey(prefix, item, used) {
  const given = typeof item.key === 'string' ? item.key.trim() : ''
  let key = given && !used.has(given) ? given : ''
  for (let n = used.size + 1; !key; n++) {
    if (!used.has(`${prefix}${n}`)) key = `${prefix}${n}`
  }
  used.add(key)
  return key
}

function resolveVersionProject(item, draftProjects, activeProjects) {
  if (typeof item.projectKey === 'string' && item.projectKey) {
    const draftProject = draftProjects.find((p) => p.key === item.projectKey)
    if (draftProject) return { projectKey: draftProject.key }
  }
  if (typeof item.projectId === 'string' && item.projectId) {
    const project = activeProjects.find((p) => p.id === item.projectId)
    if (project) return { projectId: project.id }
  }
  if (typeof item.projectName === 'string' && item.projectName.trim()) {
    const key = nameKey(item.projectName)
    const draftProject = draftProjects.find((p) => nameKey(p.name) === key)
    if (draftProject) return { projectKey: draftProject.key }
    const project = activeProjects.find((p) => nameKey(p.name) === key)
    if (project) return { projectId: project.id }
  }
  return {}
}

// AI 草稿（mode='draft'）和用户核对后提交的草稿（mode='apply'）共用同一套校验：
// 名称、重名、颜色、日期、数量上限都以代码为准，不信任模型或界面传来的任何值。
// draft 模式下，没找到所属项目的版本会保留，交给用户在界面里补选；apply 模式下直接跳过。
export function normalizeCatalogDraft(raw, { mode }) {
  const existingProjects = listProjects({ includeArchived: true })
  const activeProjects = existingProjects.filter((p) => !p.archived)
  const existingTags = listTags({ includeArchived: true })
  const existingVersions = listVersions({ includeArchived: true })
  const notices = []
  const notice = (kind, name, reason) => notices.push(`${KIND_LABELS[kind]}「${name}」${reason}`)

  function collectNamed(kind, prefix, items, existing, extra) {
    const taken = new Set(existing.map((x) => nameKey(x.name)))
    const usedKeys = new Set()
    const out = []
    for (const item of items) {
      const name = normalizeName(item.name)
      if (!name) continue
      if (name.length > NAME_MAX_LENGTH) {
        notice(kind, `${name.slice(0, 10)}…`, `名称超过 ${NAME_MAX_LENGTH} 字，已跳过`)
        continue
      }
      if (taken.has(nameKey(name))) {
        notice(kind, name, '已存在或重复，已跳过')
        continue
      }
      if (out.length >= LIMITS[kind]) {
        notice(kind, name, `超出一次最多 ${LIMITS[kind]} 个的限制，已跳过`)
        continue
      }
      taken.add(nameKey(name))
      out.push({
        key: makeKey(prefix, item, usedKeys),
        name,
        color: normalizeColor(item.color, DEFAULT_COLORS[kind]),
        ...extra(item)
      })
    }
    return out
  }

  const projects = collectNamed('projects', 'p', asItems(raw?.projects), existingProjects, (item) => ({
    estimatedHours: normalizeHours(item.estimatedHours)
  }))
  const tags = collectNamed('tags', 't', asItems(raw?.tags), existingTags, () => ({}))

  const versions = []
  const takenVersions = new Set()
  const usedVersionKeys = new Set()
  for (const item of asItems(raw?.versions)) {
    const name = normalizeName(item.name)
    if (!name) continue
    if (name.length > NAME_MAX_LENGTH) {
      notice('versions', `${name.slice(0, 10)}…`, `名称超过 ${NAME_MAX_LENGTH} 字，已跳过`)
      continue
    }

    const ref = resolveVersionProject(item, projects, activeProjects)
    const owner = ref.projectKey ? `k:${ref.projectKey}` : ref.projectId ? `i:${ref.projectId}` : null
    if (!owner && mode === 'apply') {
      notice('versions', name, '未找到所属项目（可能已被删除或归档），已跳过')
      continue
    }
    const dupKey = `${owner || '?'}|${nameKey(name)}`
    const duplicatesExisting =
      ref.projectId && existingVersions.some((v) => v.projectId === ref.projectId && nameKey(v.name) === nameKey(name))
    if (takenVersions.has(dupKey) || duplicatesExisting) {
      notice('versions', name, '在该项目下已存在或重复，已跳过')
      continue
    }
    if (versions.length >= LIMITS.versions) {
      notice('versions', name, `超出一次最多 ${LIMITS.versions} 个的限制，已跳过`)
      continue
    }

    let startDate = normalizeDate(item.startDate)
    let endDate = normalizeDate(item.endDate)
    if (endDate && !startDate) {
      notice('versions', name, '只有结束日期，已忽略（设置跨度需要同时有开始日期）')
      endDate = null
    }
    if (startDate && endDate && startDate > endDate) {
      if (mode === 'apply') {
        notice('versions', name, '开始日期晚于结束日期，已跳过')
        continue
      }
      ;[startDate, endDate] = [endDate, startDate]
    }

    takenVersions.add(dupKey)
    versions.push({
      key: makeKey('v', item, usedVersionKeys),
      projectId: ref.projectId || null,
      projectKey: ref.projectKey || null,
      name,
      color: normalizeColor(item.color, DEFAULT_COLORS.versions),
      startDate,
      endDate,
      estimatedHours: normalizeHours(item.estimatedHours)
    })
  }

  return { draft: { projects, tags, versions }, notices }
}

function listLines(items, format) {
  if (!items.length) return ['（无）']
  const lines = items.slice(0, MAX_LISTED).map(format)
  if (items.length > MAX_LISTED) lines.push(`……（另有 ${items.length - MAX_LISTED} 项未列出）`)
  return lines
}

// 只产出供用户核对的草稿，不写入任何数据
export async function parseCatalogDraft({ query } = {}) {
  const config = resolveAiConfig()
  const text = typeof query === 'string' ? query.trim() : ''
  if (!text) {
    throw new Error('请输入要新建的内容')
  }
  if (text.length > QUERY_MAX_LENGTH) {
    throw new Error(`描述过长（超过 ${QUERY_MAX_LENGTH} 字），请精简后再试`)
  }

  const projects = listProjects({ includeArchived: true })
  const tags = listTags({ includeArchived: true })
  const versions = listVersions({ includeArchived: true })
  const projectNameById = Object.fromEntries(projects.map((p) => [p.id, p.name]))
  const prompt = [
    '日期参考：',
    buildDateReference(dayjs()),
    '',
    '已有项目：',
    ...listLines(projects, (p) => (p.archived ? `${p.name}（已归档）` : p.name)),
    '',
    '已有标签：',
    ...listLines(tags, (t) => t.name),
    '',
    '已有版本（所属项目 / 版本名）：',
    ...listLines(versions, (v) => `${projectNameById[v.projectId] || '未知项目'} / ${v.name}`),
    '',
    `用户描述：${text}`
  ].join('\n')

  const parsed = parseJsonObject(await requestShortText(config, SYSTEM_PROMPT, prompt, 2000), '新建草稿')

  // 只取约定的字段：模型自带的 key / id 一律不采信，项目归属只按名称在代码里解析
  const raw = {
    projects: asItems(parsed.projects).map((p) => ({
      name: p.name,
      color: p.color,
      estimatedHours: p.estimatedHours
    })),
    tags: asItems(parsed.tags).map((t) => ({ name: t.name, color: t.color })),
    versions: asItems(parsed.versions).map((v) => ({
      projectName: v.project,
      name: v.name,
      color: v.color,
      startDate: v.startDate,
      endDate: v.endDate,
      estimatedHours: v.estimatedHours
    }))
  }
  const { draft, notices } = normalizeCatalogDraft(raw, { mode: 'draft' })
  if (!draft.projects.length && !draft.tags.length && !draft.versions.length) {
    throw new Error(
      notices.length
        ? `没有可新建的内容：${notices.join('；')}`
        : '没能从描述中识别出要新建的项目、标签或版本，请换个说法再试'
    )
  }
  return { draft, notices }
}

// 用户核对（可能已修改）后提交；先整体校验，再按 项目 → 标签 → 版本 的顺序写入，版本才能引用刚建好的项目
export function applyCatalogDraft({ draft } = {}) {
  if (!draft || typeof draft !== 'object') {
    throw new Error('草稿内容无效')
  }
  const { draft: valid, notices } = normalizeCatalogDraft(draft, { mode: 'apply' })
  if (!valid.projects.length && !valid.tags.length && !valid.versions.length) {
    throw new Error(notices.length ? `没有可创建的内容：${notices.join('；')}` : '没有可创建的内容')
  }

  const projectIdByKey = {}
  for (const p of valid.projects) {
    const created = createProject({ name: p.name, color: p.color, estimatedHours: p.estimatedHours })
    projectIdByKey[p.key] = created.id
  }
  for (const t of valid.tags) {
    createTag({ name: t.name, color: t.color })
  }
  for (const v of valid.versions) {
    createVersion({
      projectId: v.projectId || projectIdByKey[v.projectKey],
      name: v.name,
      color: v.color,
      startDate: v.startDate,
      endDate: v.endDate,
      estimatedHours: v.estimatedHours
    })
  }

  return {
    created: { projects: valid.projects.length, tags: valid.tags.length, versions: valid.versions.length },
    notices
  }
}

export function register(ipcMain) {
  handle(ipcMain, 'ai-catalog:parseDraft', parseCatalogDraft)
  handle(ipcMain, 'ai-catalog:applyDraft', applyCatalogDraft)
}
