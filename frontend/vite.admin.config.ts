import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { sharedBuild } from './vite.config'

// The admin lives under a secret path known only at runtime, so every asset URL is relative.
export default defineConfig({
  root: fileURLToPath(new URL('./admin', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  build: {
    ...sharedBuild,
    outDir: fileURLToPath(new URL('./dist/admin', import.meta.url)),
  },
})
