// Reads duration, size and a preview frame with the browser's own decoder.
// Resolves null for files the browser cannot decode (ffmpeg may still read them).
export function probeVideo(file, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.muted = true
    v.playsInline = true
    v.preload = 'metadata'
    let done = false
    const finish = (meta) => {
      if (done) return
      done = true
      clearTimeout(timer)
      v.removeAttribute('src')
      v.load()
      URL.revokeObjectURL(url)
      resolve(meta)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    v.onerror = () => finish(null)
    v.onloadedmetadata = () => {
      const meta = {
        duration: Number.isFinite(v.duration) ? v.duration : null,
        width: v.videoWidth || null,
        height: v.videoHeight || null,
        thumb: null,
      }
      if (!v.videoWidth) return finish(meta)
      v.onseeked = () => {
        try {
          const scale = Math.min(1, 480 / v.videoWidth)
          const c = document.createElement('canvas')
          c.width = Math.round(v.videoWidth * scale)
          c.height = Math.round(v.videoHeight * scale)
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
          meta.thumb = c.toDataURL('image/jpeg', 0.8)
        } catch { /* no frame, no problem */ }
        finish(meta)
      }
      v.currentTime = Math.min(1, (meta.duration || 2) / 4)
    }
    v.src = url
  })
}
