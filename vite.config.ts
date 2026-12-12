import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // 相对基址：localhost、GitHub Pages 子路径、自定义域名都能直接跑。
  // SPA 用 hash 路由，document 路径恒为 index.html，所以相对路径永远指向同级资源。
  base: './',
  plugins: [vue()],
})
