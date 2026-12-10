import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))

// Uncompressed engine size, for an honest download bar (see src/lib/engine.js).
const WASM_SIZE = statSync(here('./node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm')).size
const BUILD_ID = Date.now().toString(36)

// Mediabunny's helper workers, served from our origin so CSP can stay at
// worker-src 'self' (see src/lib/webcodecs.js). Versioned name: cached for a year.
const MB_VERSION = JSON.parse(readFileSync(here('./node_modules/mediabunny/package.json'), 'utf8')).version
const MB_WORKER = `assets/mediabunny-worker-${MB_VERSION}.js`

// Publish the SDK next to the app at /sdk/simpleencode.js (used by /demo.html),
// and Mediabunny's worker file.
const sdk = () => ({
  name: 'simpleencode-sdk',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'sdk/simpleencode.js', source: readFileSync(here('./sdk/simpleencode.js'), 'utf8') })
    this.emitFile({ type: 'asset', fileName: MB_WORKER, source: readFileSync(here('./node_modules/mediabunny/dist/bundles/mediabunny.worker.js'), 'utf8') })
  },
})

export default defineConfig({
  plugins: [react(), sdk()],
  define: {
    __WASM_SIZE__: JSON.stringify(WASM_SIZE),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
    __MB_WORKER__: JSON.stringify(`/${MB_WORKER}`),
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
