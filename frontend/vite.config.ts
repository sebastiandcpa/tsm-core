/// <reference types="vitest/config" />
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
    // Igual que en CI (`npm test -- --maxWorkers=2 --testTimeout=15000`), para
    // que `npm test` local dé el mismo resultado. Con un proceso por núcleo, las
    // pantallas completas (jsdom, decenas de clics simulados) se ahogan entre
    // sí y fallan por tiempo, no por error; solas pasan en 1–3 s.
    test: {
      maxWorkers: 2,
      testTimeout: 15000,
      setupFiles: ['./src/test-setup.ts'],
    },
  }
})
