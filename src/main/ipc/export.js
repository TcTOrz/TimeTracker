import dayjs from 'dayjs'
import { dialog } from 'electron'
import fs from 'fs'
import ExcelJS from 'exceljs'
import { store } from '../store/index.js'
import { listProjects } from './projects.js'
import { nonDeletedEntries } from './entries.js'
import { getMainWindow } from '../windows.js'
import { splitDurationHoursByDay, resolveEffectiveEndAt } from '../utils/duration.js'

const HEADER_FILL = 'FF0E7490'
const TOTAL_FILL = 'FFE6F4F4'
const BORDER = { style: 'thin', color: { argb: 'FFBFBFBF' } }
const THIN_BOX = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER }

function roundHours(hours) {
  if (!hours) return null
  return Math.round(hours * 100) / 100
}

function styleHeaderCell(cell) {
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
  cell.alignment = { horizontal: 'center', vertical: 'middle' }
  cell.border = THIN_BOX
}

function styleDataCell(cell, { isLabel, numeric }) {
  cell.alignment = { horizontal: isLabel ? 'left' : 'right', vertical: 'middle' }
  cell.border = THIN_BOX
  if (numeric) cell.numFmt = '0.0'
}

function styleTotalCell(cell, { isLabel }) {
  cell.font = { bold: true }
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } }
  cell.alignment = { horizontal: isLabel ? 'left' : 'right', vertical: 'middle' }
  cell.border = THIN_BOX
  if (!isLabel) cell.numFmt = '0.0'
}

function styleTitleCell(cell) {
  cell.font = { bold: true, size: 14, color: { argb: HEADER_FILL } }
  cell.alignment = { horizontal: 'center', vertical: 'middle' }
}

function styleNoteCell(cell) {
  cell.font = { italic: true, size: 10, color: { argb: 'FF8C8C8C' } }
  cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true }
}

export async function exportToExcel(payload) {
  // 兼容旧签名：payload 可能直接是 'YYYY-MM' 字符串（历史调用方式）
  const normalized = typeof payload === 'string' ? { mode: 'month', month: payload } : payload

  let rangeStartStr, rangeEndStr, titleLabel, defaultFileName
  if (normalized.mode === 'range') {
    rangeStartStr = normalized.start
    rangeEndStr = normalized.end
    titleLabel = `${rangeStartStr} 至 ${rangeEndStr} 工时统计表`
    defaultFileName = `工时统计-${rangeStartStr}_至_${rangeEndStr}.xlsx`
  } else {
    const month = dayjs(normalized.month, 'YYYY-MM')
    rangeStartStr = month.startOf('month').format('YYYY-MM-DD')
    rangeEndStr = month.endOf('month').format('YYYY-MM-DD')
    titleLabel = `${month.format('YYYY年MM月')}工时统计表`
    defaultFileName = `工时统计-${normalized.month}.xlsx`
  }

  const rangeStart = dayjs(rangeStartStr, 'YYYY-MM-DD')
  const rangeEnd = dayjs(rangeEndStr, 'YYYY-MM-DD')
  const totalDays = rangeEnd.diff(rangeStart, 'day') + 1
  const rangeStartMs = rangeStart.startOf('day').valueOf()
  const rangeEndMs = rangeEnd.endOf('day').valueOf()
  // 跨年区间用完整日期避免歧义，同年区间沿用紧凑的 MM-DD
  const labelFmt = rangeStart.year() === rangeEnd.year() ? 'MM-DD' : 'YYYY-MM-DD'

  const activeEntryId = store.settings.data.activeEntryId
  // 与区间有重叠即纳入，而不是只看 startAt 是否落在区间内——跨天记录才能被正确裁剪
  const entries = nonDeletedEntries().filter(
    (e) =>
      e.startAt <= rangeEndMs &&
      resolveEffectiveEndAt(e, activeEntryId) >= rangeStartMs &&
      e.type === 'work' &&
      e.projectId
  )

  const projectsById = {}
  for (const p of listProjects({ includeArchived: true })) projectsById[p.id] = p

  const dayLabels = []
  for (let d = 0; d < totalDays; d++) {
    dayLabels.push(rangeStart.add(d, 'day').format(labelFmt))
  }

  const dailyTotals = new Array(totalDays).fill(0)
  const rest = store.settings.data.restPeriods || []

  // 按项目分组，不区分版本；跨天记录按自然日切分，只累加落在区间内的那几段
  const rowMap = new Map()
  for (const e of entries) {
    const key = e.projectId
    if (!rowMap.has(key)) {
      const project = projectsById[e.projectId]
      rowMap.set(key, { label: project?.name || '未知项目', row: new Array(totalDays).fill(0) })
    }
    const group = rowMap.get(key)
    const segments = splitDurationHoursByDay(e.startAt, resolveEffectiveEndAt(e, activeEntryId), rest)
    for (const s of segments) {
      if (s.date < rangeStartStr || s.date > rangeEndStr) continue
      const dayIndex = dayjs(s.date, 'YYYY-MM-DD').diff(rangeStart, 'day')
      group.row[dayIndex] += s.hours
      dailyTotals[dayIndex] += s.hours
    }
  }

  const rows = [...rowMap.values()].sort((a, b) => a.label.localeCompare(b.label, 'zh'))
  const grandTotal = dailyTotals.reduce((sum, v) => sum + v, 0)

  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet('工时表')

  const labelColWidth = Math.max(14, ...rows.map((r) => r.label.length + 2), '项目'.length + 2)
  const totalCols = dayLabels.length + 2
  worksheet.columns = [
    { width: labelColWidth },
    ...dayLabels.map(() => ({ width: 9 })),
    { width: 10 }
  ]

  const titleRow = worksheet.addRow([titleLabel])
  worksheet.mergeCells(titleRow.number, 1, titleRow.number, totalCols)
  titleRow.height = 30
  styleTitleCell(titleRow.getCell(1))

  const headerRow = worksheet.addRow(['项目', ...dayLabels, '合计'])
  headerRow.height = 24
  headerRow.eachCell((cell) => styleHeaderCell(cell))

  for (const { label, row } of rows) {
    const rowTotal = row.reduce((sum, v) => sum + v, 0)
    const sheetRow = worksheet.addRow([label, ...row.map(roundHours), roundHours(rowTotal)])
    sheetRow.height = 20
    sheetRow.eachCell((cell, colNumber) => {
      styleDataCell(cell, { isLabel: colNumber === 1, numeric: colNumber > 1 })
    })
  }

  const totalRow = worksheet.addRow(['合计', ...dailyTotals.map(roundHours), roundHours(grandTotal)])
  totalRow.height = 22
  totalRow.eachCell((cell, colNumber) => {
    styleTotalCell(cell, { isLabel: colNumber === 1 })
  })

  const spacerRow = worksheet.addRow([])
  spacerRow.height = 10

  const noteRow = worksheet.addRow([
    '说明：数值单位为小时，保留1位小数；空白格表示当天无记录；"合计"列为该项目在此区间内的汇总工时，"合计"行为当日全部项目汇总工时；本表按项目汇总，不区分版本。'
  ])
  worksheet.mergeCells(noteRow.number, 1, noteRow.number, totalCols)
  noteRow.height = 34
  styleNoteCell(noteRow.getCell(1))

  worksheet.views = [{ state: 'frozen', ySplit: 2 }]

  const buffer = await workbook.xlsx.writeBuffer()

  const win = getMainWindow()
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '导出工时表',
    defaultPath: defaultFileName,
    filters: [{ name: 'Excel 文件', extensions: ['xlsx'] }]
  })

  if (canceled || !filePath) {
    return { success: false, canceled: true }
  }

  fs.writeFileSync(filePath, buffer)
  if (normalized.mode === 'range') {
    store.settings.data.lastExportRange = { start: rangeStartStr, end: rangeEndStr }
  } else {
    store.settings.data.lastExportMonth = normalized.month
  }
  store.settings.scheduleFlush()

  return { success: true, path: filePath }
}

const SEARCH_RESULT_HEADERS = ['日期', '项目', '标签', '版本', '开始时间', '结束时间', '时长(小时)', '备注']

export async function exportSearchResults(rows) {
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet('搜索结果')

  worksheet.columns = [
    { width: 12 },
    { width: 16 },
    { width: 10 },
    { width: 16 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 30 }
  ]

  const headerRow = worksheet.addRow(SEARCH_RESULT_HEADERS)
  headerRow.eachCell((cell) => styleHeaderCell(cell))

  for (const r of rows) {
    const row = worksheet.addRow([
      r.date,
      r.project,
      r.tag,
      r.version,
      r.start,
      r.end,
      r.durationHours,
      r.note
    ])
    row.eachCell((cell, colNumber) => {
      styleDataCell(cell, { isLabel: colNumber !== 7, numeric: colNumber === 7 })
    })
  }

  worksheet.views = [{ state: 'frozen', ySplit: 1 }]

  const buffer = await workbook.xlsx.writeBuffer()

  const win = getMainWindow()
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '导出搜索结果',
    defaultPath: `搜索结果-${dayjs().format('YYYYMMDD-HHmmss')}.xlsx`,
    filters: [{ name: 'Excel 文件', extensions: ['xlsx'] }]
  })

  if (canceled || !filePath) {
    return { success: false, canceled: true }
  }

  fs.writeFileSync(filePath, buffer)
  return { success: true, path: filePath }
}

export function register(ipcMain) {
  ipcMain.handle('export:toExcel', (_e, payload) => exportToExcel(payload))
  ipcMain.handle('export:searchResults', (_e, rows) => exportSearchResults(rows))
}
