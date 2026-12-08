import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/slip-ledger/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'mcp/src/**/*.test.ts'],
  },
})
