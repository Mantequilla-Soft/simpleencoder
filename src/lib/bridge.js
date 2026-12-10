// Popup side of the hand-over protocol (the opener side is sdk/simpleencode.js).
//
//   popup  -> opener  simpleencode:ready     (repeated until init arrives; carries nothing)
//   opener -> popup   simpleencode:init      { file?, options? }
//   popup  -> opener  simpleencode:progress  { stage, progress }
//   popup  -> opener  simpleencode:done      { file, name, size, encoded, originalSize, engine }
//   popup  -> opener  simpleencode:cancel
//
// Everything after `ready` goes ONLY to the origin that sent `init`, and only
// messages from the page that opened us are read, so another tab or frame can
// neither feed this popup a file nor receive the result. That page is
// window.opener in a popup, or window.parent when the SDK shows us as a
// full-screen layer (an iframe) on its own page, as it does on phones.

export const PROTOCOL = 'simpleencode'
const VERSION = 1
const PRESETS = ['light', 'medium', 'strong']
const RESOLUTIONS = ['original', '1080', '720']

function cleanOptions(o) {
  const opts = o && typeof o === 'object' ? o : {}
  return {
    preset: PRESETS.includes(opts.preset) ? opts.preset : null,
    resolution: RESOLUTIONS.includes(String(opts.resolution)) ? String(opts.resolution) : null,
    autoStart: opts.autoStart === true,
    hardware: typeof opts.hardware === 'boolean' ? opts.hardware : null,
  }
}

function asFile(f) {
  if (!(f instanceof Blob) || f.size === 0) return null
  if (f instanceof File && f.name) return f
  return new File([f], 'video', { type: f.type || 'video/mp4' })
}

/**
 * @param {{ onInit: (x: { origin: string, file: File|null, options: object }) => void,
 *           onGiveUp?: () => void }} handlers
 * @returns {null | { readonly origin: string|null, send: (type: string, data?: object) => boolean, stop: () => void }}
 */
function findPeer() {
  try {
    if (window.parent && window.parent !== window) return window.parent
    return window.opener || null
  } catch {
    return null
  }
}

/** True when the SDK showed us as a layer (an iframe) instead of a popup. */
export const inFrame = (() => { try { return window.parent !== window } catch { return true } })()

export function startBridge({ onInit, onGiveUp }) {
  const opener = findPeer()
  if (!opener) {
    onGiveUp?.()
    return null
  }

  let origin = null
  let tries = 0
  const ready = () => {
    try { opener.postMessage({ type: `${PROTOCOL}:ready`, v: VERSION }, '*') } catch { /* closed */ }
  }
  const onMessage = (e) => {
    if (e.source !== opener) return
    const d = e.data
    if (!d || typeof d !== 'object' || d.type !== `${PROTOCOL}:init`) return
    if (!/^https?:\/\/[^/]+$/.test(e.origin)) return
    if (origin) return // first init wins; the SDK answers every `ready`
    origin = e.origin
    clearInterval(timer)
    onInit({ origin, file: asFile(d.file), options: cleanOptions(d.options) })
  }
  window.addEventListener('message', onMessage)
  ready()
  // ~6 s of asking. No answer means the opener is not using the SDK.
  const timer = setInterval(() => {
    if (++tries > 15) {
      clearInterval(timer)
      if (!origin) onGiveUp?.()
    } else {
      ready()
    }
  }, 400)

  return {
    get origin() { return origin },
    send(type, data = {}) {
      if (!origin) return false
      try {
        if (opener.closed) return false
        opener.postMessage({ ...data, type: `${PROTOCOL}:${type}`, v: VERSION }, origin)
        return true
      } catch {
        return false
      }
    },
    stop() {
      clearInterval(timer)
      window.removeEventListener('message', onMessage)
    },
  }
}
