import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/schedule-review/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'mcp/src/**/*.test.ts'],
  },
})
