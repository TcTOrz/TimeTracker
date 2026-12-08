import { createRouter, createWebHashHistory } from 'vue-router'

// 路由级懒加载：按页面拆分 chunk，echarts/exceljs 等重量级依赖只在进入对应页面时才加载，
// 避免应用启动时把全部页面代码一次性解析执行
const routes = [
  { path: '/', name: 'timeline', component: () => import('../views/TimelineView.vue') },
  { path: '/dashboard', name: 'dashboard', component: () => import('../views/DashboardView.vue') },
  { path: '/assistant', name: 'assistant', component: () => import('../views/ChatView.vue') },
  { path: '/projects', name: 'projects', component: () => import('../views/ProjectsTagsView.vue') },
  { path: '/search', name: 'search', component: () => import('../views/SearchView.vue') },
  { path: '/export', name: 'export', component: () => import('../views/ExportView.vue') },
  { path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue') }
]

export default createRouter({
  history: createWebHashHistory(),
  routes
})
