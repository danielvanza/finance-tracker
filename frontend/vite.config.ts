/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // FINANCES_BASE is the sub-path the built app is served under; default '/'.
  base: process.env.FINANCES_BASE ?? '/',
  plugins: [react()],
  // Bot-kit and the app must share one React copy: https://react.dev/warnings/invalid-hook-call-warning
  resolve: { dedupe: ['react', 'react-dom'] },
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8000', rewrite: (p) => p.replace(/^\/api/, '') },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    globals: true,
  },
})
