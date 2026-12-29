import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { port: 5190, proxy: { '/api': { target: 'http://localhost:8790', ws: true } } },
  build: { target: 'es2022' },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 5000,
    coverage: {
      include: ['src/core/**', 'src/live/reader.ts', 'src/live/items.ts', 'worker/budget.ts'],
      thresholds: { lines: 90, branches: 85 },
    },
  },
})
