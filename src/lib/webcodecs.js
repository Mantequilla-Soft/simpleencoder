// Hardware-accelerated path: the browser's own H.264 encoder (WebCodecs),
// driven by Mediabunny. Tried in this order:
//
//   1. 'prefer-hardware'  the graphics chip's encoder (only if the browser says it has one)
//   2. 'no-preference'    whatever encoder the browser picks: still native code,
//                         many times faster than the wasm engine
//
// When neither can do the job well (no H.264 encoder, a codec the browser cannot
// decode, audio that would need an AAC encoder the browser lacks, a video without
// color tags) this throws an error with `unsupported: true` and the caller falls
// back to ffmpeg, so the option never makes a video fail, lose its sound or
// change its colors.

/* global __MB_WORKER__ */

// Quality 0..1 maps to a constant quantizer (41 at 0, 16 at 1) where the encoder
// supports one, else to a bitrate. Picked to land near the ffmpeg presets.
const QUALITY = { light: 0.6, medium: 0.44, strong: 0.28 }
const AUDIO_BITRATE = 128_000
const PROBE_PROFILES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'] // High, Main, Baseline @ 4.0

let mbPromise = null
let active = null
let cancelled = false

function loadMediabunny() {
  // Mediabunny starts small helper workers. By default they come from blob:
  // URLs, which our CSP (worker-src 'self') refuses; point it at the copy we
  // serve ourselves (see vite.config.js).
  if (import.meta.env.PROD) {
    globalThis[Symbol.for('mediabunny:workerUrl')] ??= new URL(__MB_WORKER__, location.href).href
  }
  mbPromise ??= import('mediabunny').catch((err) => { mbPromise = null; throw err })
  return mbPromise
}

/** Fetch the encoder code ahead of time, so pressing Encode starts at once. */
export function warmWebCodecs() {
  loadMediabunny().catch(() => { /* retried on encode */ })
}

const fail = (message, extra = {}) => Object.assign(new Error(message), extra)

/**
 * What this browser can do. `available`: WebCodecs can encode H.264 at all.
 * `gpu`: it says a hardware encoder is there.
 */
export async function detectHardware() {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    return { available: false, gpu: false }
  }
  const supported = async (hardwareAcceleration) => {
    for (const codec of PROBE_PROFILES) {
      try {
        const r = await VideoEncoder.isConfigSupported({
          codec, width: 1920, height: 1080, bitrate: 4_000_000, framerate: 30, hardwareAcceleration,
        })
        if (r.supported) return true
      } catch { /* try the next profile */ }
    }
    return false
  }
  const [gpu, any] = await Promise.all([supported('prefer-hardware'), supported('no-preference')])
  return { available: gpu || any, gpu }
}

// Short-side cap in display orientation; Mediabunny keeps the aspect ratio and
// rounds to even sizes. Never upscales.
function videoSize(track, maxShortSide) {
  const w = track.displayWidth
  const h = track.displayHeight
  if (!maxShortSide || !w || !h || Math.min(w, h) <= maxShortSide) return {}
  return w >= h ? { height: maxShortSide } : { width: maxShortSide }
}

/** Stop a running hardware encode. encodeWithWebCodecs then rejects with { cancelled: true }. */
export function cancelWebCodecs() {
  cancelled = true
  active?.cancel().catch(() => {})
}

/**
 * @param {File} file
 * @param {{ preset: 'light'|'medium'|'strong', maxShortSide: number|null, gpu: boolean,
 *           onStats?: (s: object) => void }} opts
 * @returns {Promise<{ blob: Blob, accel: 'gpu'|'browser' }>}
 */
export async function encodeWithWebCodecs(file, { preset, maxShortSide, gpu, onStats }) {
  cancelled = false
  const mb = await loadMediabunny()
  const {
    ALL_FORMATS, BlobSource, BufferTarget, Conversion, ConversionCanceledError,
    Input, Mp4OutputFormat, Output, Quality,
  } = mb
  const quality = new Quality(QUALITY[preset] ?? QUALITY.medium)
  const attempts = gpu ? ['prefer-hardware', 'no-preference'] : ['no-preference']
  let lastError = null

  for (const accel of attempts) {
    if (cancelled) break
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
    try {
      const videoTrack = await input.getPrimaryVideoTrack()
      if (!videoTrack) throw fail('No video track found.', { unsupported: true, final: true })
      // Without a color matrix in the file, the browser guesses one and tones
      // shift on the way through (measured: luma off by ~10 dB PSNR on untagged
      // test clips, exact on tagged ones). ffmpeg leaves such video as it is.
      const colorSpace = await videoTrack.getColorSpace().catch(() => null)
      if (!colorSpace?.matrix) throw fail('Video has no color tags.', { unsupported: true, final: true })
      const audioTrack = await input.getPrimaryAudioTrack()
      const duration = await input.computeDuration().catch(() => null)

      const target = new BufferTarget()
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
      const conversion = await Conversion.init({
        input,
        output,
        tracks: 'primary',
        showWarnings: false,
        video: (track) => ({
          ...videoSize(track, maxShortSide),
          codec: 'avc',
          quality,
          hardwareAcceleration: accel,
          forceTranscode: true,
        }),
        // AAC is copied as is; anything else becomes 128 kbit/s AAC.
        audio: (track) => (track.codec === 'aac'
          ? { codec: 'aac' }
          : { codec: 'aac', quality: new Quality({ bitrate: AUDIO_BITRATE }) }),
      })

      const dropped = (t) => t && conversion.discardedTracks.some((d) => d.track === t)
      if (!conversion.isValid || dropped(videoTrack)) {
        const why = conversion.discardedTracks.find((d) => d.track === videoTrack)?.reason || 'invalid'
        throw fail(`Browser encoder cannot handle this video (${why}).`, { unsupported: true })
      }
      if (dropped(audioTrack)) {
        const why = conversion.discardedTracks.find((d) => d.track === audioTrack)?.reason
        throw fail(`Browser encoder would drop the sound (${why}).`, { unsupported: true, final: true })
      }

      const startedAt = performance.now()
      onStats?.({ accel: accel === 'prefer-hardware' ? 'gpu' : 'browser', duration, progress: 0, time: 0 })
      conversion.onProgress = (progress, processedTime) => {
        const elapsed = (performance.now() - startedAt) / 1000
        onStats?.({
          progress,
          time: processedTime,
          duration,
          speed: elapsed > 0.5 && processedTime > 0 ? processedTime / elapsed : null,
        })
      }
      active = conversion
      await conversion.execute()
      active = null
      if (!target.buffer) throw fail('The browser encoder produced no file.')
      return { blob: new Blob([target.buffer], { type: 'video/mp4' }), accel: accel === 'prefer-hardware' ? 'gpu' : 'browser' }
    } catch (err) {
      active = null
      if (cancelled || err instanceof ConversionCanceledError) throw fail('cancelled', { cancelled: true })
      console.warn(`[simpleencode] WebCodecs (${accel}) gave up:`, err?.message || err)
      lastError = err
      if (err?.final) break // about the video itself: another accel setting will not help
    } finally {
      try { input.dispose() } catch { /* already gone */ }
    }
  }
  if (cancelled) throw fail('cancelled', { cancelled: true })
  throw fail(lastError?.message || 'Browser encoder unavailable.', { unsupported: true, cause: lastError })
}
