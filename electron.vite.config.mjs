import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { AntDesignVueResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    // 按模板里用到的 <a-xxx> 标签自动按需导入组件，替代 main.js 里 app.use(Antd) 的全量注册
    plugins: [vue(), Components({ resolvers: [AntDesignVueResolver({ importStyle: false })] })],
    // 固定用一个不常见的端口，避免占用 5173/3000/8080 这类常被其他项目占用的端口
    server: {
      port: 51730,
      strictPort: true
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          reminder: resolve('src/renderer/reminder.html')
        }
      }
    }
  }
})
