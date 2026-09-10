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
        // The photographic report reads its gallery from a legacy Flask route
        // (GET /reporte/api/fotos/<ot_id>); without this the feature only works
        // in the production build, where Flask serves both on one origin.
        '/reporte': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
        // Login branding is owned by Flask's existing static asset catalog.
        // Proxy it during Vite QA so development matches the production shell.
        '/static': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
      },
    },
  }
})
