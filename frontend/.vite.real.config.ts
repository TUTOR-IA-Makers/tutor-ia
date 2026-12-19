import { mergeConfig } from 'vitest/config'
import base from '/Users/hugorosa/UnB/tutor-ia/frontend/vite.config'

const API = 'http://127.0.0.1:8010'
export default mergeConfig(base, {
  server: {
    port: 5174,
    proxy: {
      '/api': { target: API, changeOrigin: false },
      '/health': { target: API, changeOrigin: false },
    },
  },
})
