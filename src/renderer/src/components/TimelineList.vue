<template>
  <a-empty v-if="entries.length === 0" description="今天还没有记录，点击上方开始打卡或补填" />
  <a-timeline v-else class="entry-timeline">
    <a-timeline-item v-for="item in groupedEntries" :key="item.key" :color="item.projectColor || '#bfbfbf'">
      <div class="entry-row">
        <div class="entry-main">
          <div class="entry-title">
            <a-tag :color="item.projectColor || '#bfbfbf'">{{ item.projectName || typeLabel(item.type) }}</a-tag>
            <span v-if="item.tagName" class="tag-text">· {{ item.tagName }}</span>
            <span v-if="item.versionName" class="tag-text">· {{ item.versionName }}</span>
            <span v-if="item.mergedCount > 1" class="tag-text">×{{ item.mergedCount }}</span>
          </div>
          <div class="entry-desc">
            {{ formatTime(item.startAt) }} - {{ item.endAt ? formatTime(item.endAt) : '进行中' }}
            （{{ item.durationHours.toFixed(1) }} 小时）
            <span v-if="item.note"> · {{ item.note }}</span>
          </div>
        </div>
        <div class="entry-actions">
          <a @click="$emit('edit', item.editTarget)">编辑</a>
          <a-popconfirm
            :title="item.mergedCount > 1 ? `确认删除这 ${item.mergedCount} 条已聚合的记录？` : '确认删除这条记录？'"
            @confirm="$emit('delete', item.deleteTarget)"
          >
            <a class="danger-link">删除</a>
          </a-popconfirm>
        </div>
      </div>
    </a-timeline-item>
  </a-timeline>
</template>

<script setup>
import { computed } from 'vue'
import dayjs from 'dayjs'

const props = defineProps({ entries: { type: Array, default: () => [] } })
defineEmits(['edit', 'delete'])

// 相邻记录的项目/标签/版本/类型完全一致时，视为同一段工作，聚合为一条展示
function isSameGroup(a, b) {
  return a.type === b.type && a.projectId === b.projectId && a.tagId === b.tagId && a.versionId === b.versionId
}

const groupedEntries = computed(() => {
  const groups = []
  for (const entry of props.entries) {
    const current = groups[groups.length - 1]
    if (current && isSameGroup(current.items[current.items.length - 1], entry)) {
      current.items.push(entry)
    } else {
      groups.push({ items: [entry] })
    }
  }
  return groups.map(({ items }) => {
    const first = items[0]
    const last = items[items.length - 1]
    const notes = [...new Set(items.map((e) => e.note).filter(Boolean))]
    return {
      key: first.id,
      type: first.type,
      projectName: first.projectName,
      projectColor: first.projectColor,
      tagName: first.tagName,
      versionName: first.versionName,
      startAt: first.startAt,
      endAt: last.endAt,
      durationHours: items.reduce((sum, e) => sum + e.durationHours, 0),
      note: notes.join('；'),
      mergedCount: items.length,
      // 聚合编辑：以最后一条的字段为基础，但时间范围/备注取整组合并后的值；
      // 保存时整组会被合并为一条记录（见 TimelineView.handleManualSubmit）
      editTarget: { ...last, startAt: first.startAt, note: notes.join('；'), mergedIds: items.map((e) => e.id) },
      // 聚合删除：整组的原始记录 id 都要删除
      deleteTarget: items.map((e) => e.id)
    }
  })
})

function formatTime(ts) {
  return dayjs(ts).format('HH:mm')
}
function typeLabel(type) {
  if (type === 'break') return '休息'
  if (type === 'leave') return '休假'
  return '未分类'
}
</script>

<style scoped>
.entry-timeline {
  padding-top: var(--space-xs);
}
.entry-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-lg);
  margin: -6px -8px;
  padding: 6px 8px;
  border-radius: 8px;
  animation: entry-row-in var(--dur-slow) var(--ease-standard);
  transition: background-color var(--dur-fast) var(--ease-standard);
}
.entry-row:hover {
  background: rgba(14, 116, 144, 0.06);
}
@keyframes entry-row-in {
  from {
    opacity: 0;
    transform: translateX(-8px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
.entry-main {
  flex: 1;
  min-width: 0;
}
.entry-title {
  margin-bottom: var(--space-xs);
}
.entry-desc {
  color: var(--text-secondary);
  font-size: 13px;
}
.entry-actions {
  display: flex;
  gap: var(--space-sm);
  flex-shrink: 0;
  padding-top: 2px;
}
.tag-text {
  color: var(--text-tertiary);
  margin-left: var(--space-xs);
}
</style>
