import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 开发时把 /api 请求转给后端；构建后由后端直接托管前端，不需要代理
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false },
    },
  },
  build: {
    // 字体文件较多，关闭体积告警
    chunkSizeWarningLimit: 3000,
  },
})
