import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg'
// Served from our own origin (hashed, cached for a year), not from a CDN.
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'

/* global __WASM_SIZE__ */

let ffmpeg = null
let loading = null
let wasmBlobURL = null

// fetch() with progress. The total is the uncompressed size known at build time,
// because a compressed response's Content-Length does not match the bytes read.
async function downloadWasm(onProgress) {
  const res = await fetch(wasmURL)
  if (!res.ok) throw new Error(`Engine download failed (${res.status})`)
  const total = __WASM_SIZE__ || Number(res.headers.get('content-length')) || 0
  if (!res.body) {
    const blob = await res.blob()
    onProgress?.(1)
    return URL.createObjectURL(new Blob([blob], { type: 'application/wasm' }))
  }
  const reader = res.body.getReader()
  const chunks = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.length
    if (total) onProgress?.(Math.min(0.99, received / total))
  }
  onProgress?.(1)
  return URL.createObjectURL(new Blob(chunks, { type: 'application/wasm' }))
}

export function engineReady() {
  return !!ffmpeg?.loaded
}

/** Download (first time only) and start the ffmpeg engine. Safe to call often. */
export function loadEngine(onProgress) {
  if (ffmpeg?.loaded) return Promise.resolve(ffmpeg)
  if (loading) return loading
  loading = (async () => {
    if (!wasmBlobURL) wasmBlobURL = await downloadWasm(onProgress)
    const f = new FFmpeg()
    await f.load({ coreURL: new URL(coreURL, location.href).href, wasmURL: wasmBlobURL })
    ffmpeg = f
    return f
  })()
  loading.then(() => { loading = null }, () => { loading = null })
  return loading
}

/** Stop a running encode. encodeVideo then rejects with { cancelled: true }. */
export function cancelEncode() {
  if (!ffmpeg) return
  try { ffmpeg.terminate() } catch { /* already gone */ }
  ffmpeg = null
}

const toSeconds = (h, m, s) => Number(h) * 3600 + Number(m) * 60 + Number(s)

// The engine's own failures (a crash inside the wasm, a file system error) come
// back as bare strings, not Errors. These lines say it ran out of memory, which
// on phones is the usual way a big video fails.
const MEMORY_LINE = /out of memory|cannot allocate memory|malloc of size|\boom\b|memory access out of bounds|memory\.grow|allocation failed|could not allocate/i
const failure = (detail, memory) => Object.assign(
  new Error(memory ? 'Out of memory' : 'Encoding failed'),
  { detail: detail || null, memory: !!memory },
)

/**
 * Encode a video to H.264/AAC MP4.
 * @param {File} file
 * @param {{ crf: number, maxShortSide?: number|null, quick?: boolean, onStats?: (s: object) => void }} opts
 *   quick: x264 'superfast' instead of 'fast', for phones, where this one-core
 *   engine is the slow part. Measured on a 1080p camera clip at the same crf:
 *   2.7x faster, same file size, SSIM 0.947 against 0.957, a fifth less memory.
 * @returns {Promise<Blob>} Rejects with an Error carrying `memory` (ran out of memory)
 *   and `detail` (the engine's own words), or `cancelled`.
 */
export async function encodeVideo(file, { crf, maxShortSide = null, quick = false, onStats } = {}) {
  const f = await loadEngine()
  const dir = '/in'
  const out = 'out.mp4'
  let input = null
  let mounted = false

  let duration = null
  let inputDone = false
  const tail = []
  const onLog = ({ message }) => {
    if (typeof message !== 'string') return
    tail.push(message)
    if (tail.length > 30) tail.shift()
    if (duration == null) {
      const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message)
      if (d) duration = toSeconds(d[1], d[2], d[3]) || null
    }
    if (!inputDone && /^Output #0/.test(message.trim())) inputDone = true
    const t = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message)
    if (!t) return
    const time = toSeconds(t[1], t[2], t[3])
    const fps = /fps=\s*([\d.]+)/.exec(message)
    const speed = /speed=\s*([\d.]+)x/.exec(message)
    const size = /size=\s*(\d+)\s*(k|K)i?B/.exec(message)
    onStats?.({
      time,
      duration,
      progress: duration ? Math.max(0, Math.min(1, time / duration)) : null,
      fps: fps ? Number(fps[1]) : null,
      speed: speed ? Number(speed[1]) : null,
      outSize: size ? Number(size[1]) * 1024 : null,
      line: message.trim(),
    })
  }
  // Fallback when the log carries no duration: ffmpeg's own estimate.
  const onProgress = ({ progress }) => {
    if (duration == null && Number.isFinite(progress) && progress >= 0 && progress <= 1) {
      onStats?.({ progress })
    }
  }
  f.on('log', onLog)
  f.on('progress', onProgress)

  try {
    // Read the file in place (WORKERFS), so a 4 GB source is not copied into memory.
    try {
      try { await f.createDir(dir) } catch { /* exists */ }
      await f.mount(FFFSType.WORKERFS, { files: [file] }, dir)
      mounted = true
      input = `${dir}/${file.name}`
    } catch {
      input = 'input'
      await f.writeFile(input, new Uint8Array(await file.arrayBuffer()))
    }

    // Short side capped (works for portrait and landscape), never upscaled,
    // both sides even (libx264 with 4:2:0 needs that).
    const vf = maxShortSide
      ? `scale=w='trunc(iw*min(1,${maxShortSide}/min(iw,ih))/2)*2':h=-2`
      : `scale=w='trunc(iw/2)*2':h='trunc(ih/2)*2'`

    const code = await f.exec([
      '-hide_banner',
      '-i', input,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', vf,
      '-c:v', 'libx264', '-preset', quick ? 'superfast' : 'fast', '-crf', String(crf),
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      out,
    ])
    if (code !== 0) {
      const memory = tail.find((l) => MEMORY_LINE.test(l))
      const reason = memory || tail.filter((l) => /error|invalid|not supported|could not|failed/i.test(l)).pop()
      throw failure(reason?.trim() || `ffmpeg exit code ${code}`, !!memory)
    }
    const data = await f.readFile(out)
    return new Blob([data], { type: 'video/mp4' })
  } catch (err) {
    if (!ffmpeg || ffmpeg !== f || /terminate/i.test(String(err?.message ?? err))) {
      const e = new Error('cancelled')
      e.cancelled = true
      throw e
    }
    if (err instanceof Error && 'memory' in err) throw err
    // A crash inside the engine (a string, or an Error from the worker). The
    // wasm is unusable after that: drop it, the page loads a fresh one.
    const text = String(err?.message ?? err ?? '')
    const memory = MEMORY_LINE.test(text) || tail.some((l) => MEMORY_LINE.test(l))
    try { f.terminate() } catch { /* already gone */ }
    if (ffmpeg === f) ffmpeg = null
    throw failure(text || tail.at(-1)?.trim(), memory)
  } finally {
    if (ffmpeg === f) {
      f.off('log', onLog)
      f.off('progress', onProgress)
      try { await f.deleteFile(out) } catch { /* not written */ }
      if (mounted) { try { await f.unmount(dir) } catch { /* ignore */ } }
      else if (input === 'input') { try { await f.deleteFile(input) } catch { /* ignore */ } }
    }
  }
}
