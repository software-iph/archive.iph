import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// In development the website calls /api on its own address and Vite passes it to the server.
// In production nginx does the same (see deploy/nginx).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    allowedHosts: true,
    host: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3002', changeOrigin: false, xfwd: true },
    },
  },
})
