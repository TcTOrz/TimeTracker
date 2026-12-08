import { createApp } from 'vue'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'ant-design-vue/dist/reset.css'
import App from './App.vue'
import router from './router/index.js'
import './style.css'

dayjs.locale('zh-cn')

const app = createApp(App)
app.use(router)
app.mount('#app')
