/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export const sharedBuild = {
  emptyOutDir: true,
  sourcemap: false,
  assetsInlineLimit: 0,
  rolldownOptions: {
    output: {
      minify: { compress: { dropConsole: true, dropDebugger: true } },
    },
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { ...sharedBuild, outDir: 'dist/public' },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
