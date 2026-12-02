import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { sharedBuild } from './vite.config'

// Served at /admin/; relative asset URLs keep the bundle free of that prefix.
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
