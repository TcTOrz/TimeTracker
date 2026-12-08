import { createApp } from 'vue'
import Button from 'ant-design-vue/es/button'
import Select from 'ant-design-vue/es/select'
import 'ant-design-vue/dist/reset.css'
import ReminderPopup from './ReminderPopup.vue'

// 提醒弹窗是频繁创建/销毁的小窗口，只按需引入实际用到的组件，
// 避免每次弹出都要解析注册整个 antd 组件库（已验证构建产物中不含 Table/Timeline/ConfigProvider 等未使用组件）
createApp(ReminderPopup).use(Button).use(Select).mount('#app')
