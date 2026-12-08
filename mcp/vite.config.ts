import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    ssr: 'mcp/src/server.ts',
    outDir: 'mcp/dist',
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'server.mjs' } },
  },
})
