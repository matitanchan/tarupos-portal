import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    globals: true,
  },
  resolve: {
    alias: [
      { find: '~/server', replacement: fileURLToPath(new URL('./server', import.meta.url)) },
      { find: '~~', replacement: fileURLToPath(new URL('./', import.meta.url)) },
      { find: '@@', replacement: fileURLToPath(new URL('./', import.meta.url)) },
      { find: '~', replacement: fileURLToPath(new URL('./app', import.meta.url)) },
      { find: '@', replacement: fileURLToPath(new URL('./app', import.meta.url)) },
    ],
  },
})
