import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
        '/reporte': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
        '/static': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
      },
    },
  }
})
