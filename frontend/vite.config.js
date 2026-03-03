import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/auth': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err) => { /* suppress ECONNREFUSED noise when backend isn't up yet */ })
        }
      },
      '/jobs': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err) => { /* suppress ECONNREFUSED noise */ })
        }
      },
      '/providers': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err) => { /* suppress ECONNREFUSED noise */ })
        }
      },
      '/health': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err) => { /* suppress ECONNREFUSED noise */ })
        }
      },
    }
  }
})

