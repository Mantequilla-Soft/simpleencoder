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

/**
 * Encode a video to H.264/AAC MP4.
 * @param {File} file
 * @param {{ crf: number, maxShortSide?: number|null, onStats?: (s: object) => void }} opts
 * @returns {Promise<Blob>}
 */
export async function encodeVideo(file, { crf, maxShortSide = null, onStats } = {}) {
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
      '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      out,
    ])
    if (code !== 0) {
      const reason = tail.filter((l) => /error|invalid|not supported|could not/i.test(l)).pop()
      throw new Error(reason ? `Encoding failed: ${reason}` : 'Encoding failed. This file may not be supported.')
    }
    const data = await f.readFile(out)
    return new Blob([data], { type: 'video/mp4' })
  } catch (err) {
    if (!ffmpeg || ffmpeg !== f || /terminate/i.test(String(err?.message))) {
      const e = new Error('cancelled')
      e.cancelled = true
      throw e
    }
    throw err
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
