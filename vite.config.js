import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    target: 'esnext', // allows top-level await
    chunkSizeWarningLimit: 1500, // three.js is large
  },
})
