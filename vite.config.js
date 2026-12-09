import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))

// Uncompressed engine size, for an honest download bar (see src/lib/engine.js).
const WASM_SIZE = statSync(here('./node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm')).size
const BUILD_ID = Date.now().toString(36)

// Publish the SDK next to the app at /sdk/simpleencode.js (used by /demo.html).
const sdk = () => ({
  name: 'simpleencode-sdk',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'sdk/simpleencode.js', source: readFileSync(here('./sdk/simpleencode.js'), 'utf8') })
  },
})

export default defineConfig({
  plugins: [react(), sdk()],
  define: {
    __WASM_SIZE__: JSON.stringify(WASM_SIZE),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: { ffmpeg: ['@ffmpeg/ffmpeg'] },
      },
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/core'],
  },
})
