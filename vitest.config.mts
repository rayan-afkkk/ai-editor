import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve(fileURLToPath(new URL('.', import.meta.url)), 'src/shared') } },
  test: {
    include: ['src/**/*.test.ts'],
    // Integration tests spawn ffmpeg; run files one at a time to keep CPU usage sane.
    fileParallelism: false,
    environment: 'node',
    testTimeout: 60_000
  }
})
