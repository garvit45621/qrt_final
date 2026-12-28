import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const api = process.env.SURAKSHA_PREVIEW==='1'?'127.0.0.1:5006':'localhost:5005'
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api/tracking/socket': { target: 'ws://'+api, ws: true, changeOrigin: false },
      '/api': {
        target: 'http://'+api,
        changeOrigin: true,
      },
    },
  },
})
