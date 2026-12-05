import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))
const shared = { '@shared': resolve(root, 'src/shared') }

/**
 * Injects a Content-Security-Policy meta tag. Dev mode needs 'unsafe-inline'
 * scripts for React Fast Refresh and a websocket for HMR; production does not.
 */
function cspPlugin(): Plugin {
  return {
    name: 'reelcut-csp',
    transformIndexHtml(html, ctx) {
      const dev = ctx.server !== undefined
      const policy = [
        "default-src 'self'",
        dev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: reelcut-media:",
        "media-src 'self' blob: data: reelcut-media:",
        "font-src 'self' data:",
        dev ? "connect-src 'self' ws: http://localhost:*" : "connect-src 'self' reelcut-media:",
        "object-src 'none'",
        "base-uri 'none'"
      ].join('; ')
      return html.replace(
        '<!--CSP-->',
        `<meta http-equiv="Content-Security-Policy" content="${policy}" />`
      )
    }
  }
}

export default defineConfig({
  main: {
    resolve: { alias: shared },
    build: { externalizeDeps: true }
  },
  preload: {
    resolve: { alias: shared },
    // The preload runs sandboxed, so it must not require() anything from node_modules.
    build: { externalizeDeps: { exclude: ['zod'] } }
  },
  renderer: {
    root: resolve(root, 'src/renderer'),
    resolve: {
      alias: {
        ...shared,
        '@renderer': resolve(root, 'src/renderer/src')
      }
    },
    plugins: [react(), cspPlugin()],
    build: {
      rollupOptions: { input: resolve(root, 'src/renderer/index.html') }
    }
  }
})
