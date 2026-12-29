import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { port: 5190, proxy: { '/api': { target: 'http://localhost:8790', ws: true } } },
  build: { target: 'es2022' },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 5000,
    alias: { 'cloudflare:workers': fileURLToPath(new URL('./tests/worker/cloudflare.ts', import.meta.url)) },
    coverage: {
      include: [
        'src/core/**',
        'src/live/reader.ts',
        'src/live/sentences.ts',
        'src/live/items.ts',
        'src/live/picture-rate.ts',
        'worker/budget.ts',
        'worker/hedge.ts',
        'worker/index.ts',
      ],
      thresholds: { lines: 95, branches: 90 },
    },
  },
})
