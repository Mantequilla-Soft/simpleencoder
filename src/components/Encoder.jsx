import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import Logo from './Logo'
import ProgressRing from './ProgressRing'
import {
  ArrowIcon, BoltIcon, CheckIcon, ChipIcon, CloseIcon, DownloadIcon, FeatherIcon,
  FilmIcon, GaugeIcon, LockIcon, RefreshIcon, ScaleIcon, SendIcon, UploadIcon,
} from './icons'
import { APP_NAME, KNOWN_APPS } from '../brand'
import { cancelEncode, encodeVideo, engineReady, loadEngine } from '../lib/engine'
import { cancelWebCodecs, detectHardware, encodeWithWebCodecs, warmWebCodecs } from '../lib/webcodecs'
import { startBridge } from '../lib/bridge'
import { probeVideo } from '../lib/probe'
import { baseName, formatBytes, formatClock } from '../lib/format'

const PRESETS = [
  { id: 'light', crf: 24, label: 'Light', hint: 'Best quality, gentle squeeze', Icon: FeatherIcon },
  { id: 'medium', crf: 28, label: 'Medium', hint: 'Balanced size and quality', Icon: ScaleIcon },
  { id: 'strong', crf: 32, label: 'Strong', hint: 'Smallest file, softer detail', Icon: BoltIcon },
]
const RESOLUTIONS = [
  { id: 'original', label: 'Original', short: null },
  { id: '1080', label: '1080p', short: 1080 },
  { id: '720', label: '720p', short: 720 },
]
const ENGINE_NAMES = { gpu: 'your graphics chip', browser: 'the browser’s encoder', ffmpeg: 'the standard engine' }
const HW_KEY = 'simpleencode.hardware'
const savedHardware = () => {
  try { const v = localStorage.getItem(HW_KEY); return v === '1' ? true : v === '0' ? false : null } catch { return null }
}
// Firefox for Android ships without WebCodecs (on in Nightly only), so it has no
// fast path at all; Chrome on the same phone has one.
const FIREFOX_ANDROID = /Android/.test(navigator.userAgent) && /Firefox\//.test(navigator.userAgent)
const VIDEO_EXT = /\.(mp4|m4v|mov|mkv|webm|avi|wmv|flv|3gp|3g2|mts|m2ts|ts|mpg|mpeg|ogv|hevc)$/i
// Phones and tablets: the one-core wasm engine is slow there and gets little
// memory, so it runs x264's quicker setting (see engine.js).
const SMALL_DEVICE = (() => {
  try {
    return window.matchMedia?.('(pointer: coarse)').matches
      || (navigator.deviceMemory != null && navigator.deviceMemory <= 4)
  } catch { return false }
})()

// What went wrong, in words, plus the engine's own line for anyone debugging.
function describeFailure(err, shortSide, resolution) {
  const detail = err?.detail || (err?.message && !/^(Encoding failed|Out of memory)$/.test(err.message) ? err.message : null)
  // The browser threw its copy of the file away. Firefox for Android does that to
  // every picked file as soon as any tab opens another site.
  if (/NS_ERROR_FILE_NOT_FOUND|File error: Not found|NotFoundError|NotReadableError|could not be read/i
    .test(`${detail || ''} ${err?.message || ''}`)) {
    return {
      message: 'Your browser no longer has this video file. Tap Change, pick the video again, then encode.',
      detail,
    }
  }
  if (err?.memory) {
    const next = RESOLUTIONS.find((r) => r.short && (!shortSide || r.short < shortSide)
      && (resolution === 'original' || r.short < Number(resolution)))
    return {
      message: next
        ? `This device ran out of memory on a video this big. Pick ${next.label} under Size limit and try again.`
        : 'This device ran out of memory on this video. Try a shorter video, or a computer.',
      detail,
    }
  }
  return { message: 'Encoding failed. This video may not be supported here.', detail }
}

export default function Encoder() {
  const [mode, setMode] = useState(() =>
    new URLSearchParams(window.location.search).get('popup') === '1' ? 'connecting' : 'standalone')
  const [peer, setPeer] = useState(null)
  const bridgeRef = useRef(null)

  const [engine, setEngine] = useState({ status: 'loading', progress: 0 })
  const [file, setFile] = useState(null)
  const [meta, setMeta] = useState(null)
  const [preset, setPreset] = useState('medium')
  const [resolution, setResolution] = useState('original')
  // Hardware acceleration: on by default where the browser has an H.264 encoder.
  const [hw, setHw] = useState({ status: 'checking', available: false, gpu: false })
  const [hardware, setHardware] = useState(() => savedHardware() ?? true)
  const [phase, setPhase] = useState('pick')
  const [stats, setStats] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [errorDetail, setErrorDetail] = useState('')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)
  const cardRef = useRef(null)
  const probeToken = useRef(0)
  const autoStart = useRef(false)
  const autoSent = useRef(false)
  const cancelRequested = useRef(false)

  // ---- engine: start downloading at once, so it is ready by the time a file is picked
  const warmEngine = useCallback(() => {
    setEngine({ status: 'loading', progress: 0 })
    loadEngine((p) => setEngine((prev) =>
      Math.round(prev.progress * 100) === Math.round(p * 100) ? prev : { status: 'loading', progress: p }))
      .then(() => setEngine({ status: 'ready', progress: 1 }))
      .catch((err) => {
        console.error('engine load failed', err)
        setEngine({ status: 'error', progress: 0 })
      })
  }, [])
  useEffect(() => { warmEngine() }, [warmEngine])
  useEffect(() => {
    detectHardware()
      .then((r) => setHw({ status: 'done', ...r }))
      .catch(() => setHw({ status: 'done', available: false, gpu: false }))
  }, [])
  const useHardware = hardware && hw.available
  useEffect(() => { if (useHardware) warmWebCodecs() }, [useHardware])
  const chooseHardware = (on) => {
    setHardware(on)
    try { localStorage.setItem(HW_KEY, on ? '1' : '0') } catch { /* private mode */ }
  }

  // ---- file selection
  const selectFile = useCallback((f) => {
    if (!f) return
    if (!(f.type?.startsWith('video/') || VIDEO_EXT.test(f.name || ''))) {
      setError('That does not look like a video file.')
      return
    }
    setResult((prev) => { if (prev?.url) URL.revokeObjectURL(prev.url); return null })
    setFile(f)
    setMeta(null)
    setStats(null)
    setError('')
    setErrorDetail('')
    setPhase('ready')
    const token = ++probeToken.current
    probeVideo(f).then((m) => { if (probeToken.current === token) setMeta(m) })
  }, [])

  // ---- popup hand-shake with the page that opened us
  useEffect(() => {
    const bridge = startBridge({
      onInit: ({ origin, file: incoming, options }) => {
        setPeer({ origin, host: new URL(origin).host, name: KNOWN_APPS[origin] || null })
        setMode('popup')
        if (options.preset) setPreset(options.preset)
        if (options.resolution) setResolution(options.resolution)
        if (options.hardware != null) setHardware(options.hardware)
        if (incoming) {
          autoStart.current = options.autoStart
          selectFile(incoming)
        }
      },
      onGiveUp: () => setMode((m) => (m === 'connecting' ? 'standalone' : m)),
    })
    bridgeRef.current = bridge
    return () => bridge?.stop()
  }, [selectFile])

  const peerLabel = peer ? (peer.name || peer.host) : ''
  const shortSide = meta?.width && meta?.height ? Math.min(meta.width, meta.height) : null
  // A cap at or above the video's own size does nothing (it never upscales), so
  // a page asking for 1080p while the video is 720p shows Original as chosen.
  const capFor = (id) => RESOLUTIONS.find((r) => r.id === id)?.short
  const shownResolution = capFor(resolution) && shortSide && shortSide <= capFor(resolution) ? 'original' : resolution

  // ---- encode
  const start = useCallback(async () => {
    if (!file) return
    const startedAt = performance.now()
    const maxShortSide = RESOLUTIONS.find((r) => r.id === resolution).short
    autoSent.current = false
    cancelRequested.current = false
    setError('')
    setErrorDetail('')
    setStats({ startedAt, progress: null, via: useHardware ? 'webcodecs' : 'ffmpeg' })
    setPhase('encoding')
    let lastPing = 0
    const onStats = (s) => {
      setStats((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v != null)) }))
      const now = performance.now()
      if (now - lastPing > 500 && s.progress != null) {
        lastPing = now
        bridgeRef.current?.send('progress', { stage: 'encoding', progress: s.progress })
      }
    }
    try {
      let blob = null
      let used = 'ffmpeg'
      let fellBack = false
      if (useHardware) {
        try {
          const r = await encodeWithWebCodecs(file, { preset, maxShortSide, gpu: hw.gpu, onStats })
          blob = r.blob
          used = r.accel
        } catch (err) {
          if (!err?.unsupported) throw err
          if (cancelRequested.current) throw Object.assign(new Error('cancelled'), { cancelled: true })
          // The hardware path could not do this one: the standard engine can.
          fellBack = true
          setStats({ startedAt: performance.now(), progress: null, via: 'ffmpeg', fellBack: true })
        }
      }
      if (!blob) {
        blob = await encodeVideo(file, {
          crf: PRESETS.find((p) => p.id === preset).crf, maxShortSide, quick: SMALL_DEVICE, onStats,
        })
      }
      const out = new File([blob], `${baseName(file.name)}.mp4`, { type: 'video/mp4' })
      setResult({
        file: out, url: URL.createObjectURL(out), size: out.size,
        elapsed: (performance.now() - startedAt) / 1000, engine: used, fellBack,
      })
      setPhase('done')
    } catch (err) {
      if (err?.cancelled) {
        setPhase('ready')
        setStats(null)
        if (!engineReady()) warmEngine()
        return
      }
      console.error(err)
      const { message, detail } = describeFailure(err, shortSide, resolution)
      setError(message)
      setErrorDetail(detail || '')
      setPhase('error')
      // A crash leaves no usable engine behind: fetch a fresh one for the retry.
      if (!engineReady()) warmEngine()
    }
  }, [file, preset, resolution, warmEngine, useHardware, hw.gpu, shortSide])

  // autoStart from the SDK: go as soon as file and engine are both there
  useEffect(() => {
    if (autoStart.current && phase === 'ready' && file && hw.status === 'done'
      && (useHardware || engine.status === 'ready')) {
      autoStart.current = false
      start()
    }
  }, [phase, file, engine.status, hw.status, useHardware, start])

  const cancel = () => {
    cancelRequested.current = true
    cancelWebCodecs()
    if (stats?.via !== 'webcodecs') cancelEncode()
  }

  // ---- hand the result back
  const sendBack = useCallback((f, encoded) => {
    const ok = bridgeRef.current?.send('done', {
      file: f, name: f.name, size: f.size, encoded, originalSize: file?.size ?? null,
      engine: encoded ? result?.engine ?? null : null,
    })
    if (ok) {
      setPhase('sent')
      setTimeout(() => window.close(), 1600)
    } else {
      setError(`Could not reach ${peerLabel || 'the page that opened this window'}. It may have been closed. Download the file instead.`)
    }
  }, [file, peerLabel, result])

  // In a popup the finished file goes straight back, unless it came out bigger.
  useEffect(() => {
    if (mode === 'popup' && phase === 'done' && result && file && result.size < file.size && !autoSent.current) {
      autoSent.current = true
      sendBack(result.file, true)
    }
  }, [mode, phase, result, file, sendBack])

  const closePopup = () => {
    if (phase === 'encoding') cancel()
    bridgeRef.current?.send('cancel')
    window.close()
  }

  // The card scrolls inside itself (as on butrauth.com). A new screen starts at
  // its top, not wherever the last one was scrolled to reach its button.
  useEffect(() => { cardRef.current?.scrollTo?.({ top: 0 }) }, [phase, mode])

  // Leaving mid-encode loses the work: ask first.
  useEffect(() => {
    if (phase !== 'encoding') return
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [phase])

  const download = () => {
    if (!result) return
    const a = document.createElement('a')
    a.href = result.url
    a.download = `${baseName(file?.name)}-encoded.mp4`
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const reset = () => {
    setResult((prev) => { if (prev?.url) URL.revokeObjectURL(prev.url); return null })
    setFile(null)
    setMeta(null)
    setStats(null)
    setError('')
    setErrorDetail('')
    setPhase('pick')
  }

  // ---- drag and drop
  const dropProps = {
    onDragEnter: (e) => { e.preventDefault(); setDragging(true) },
    onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) },
    onDrop: (e) => { e.preventDefault(); setDragging(false); selectFile(e.dataTransfer.files?.[0]) },
  }

  return (
    <div className="page">
      <main ref={cardRef} className="card glass auth-card">
        {mode === 'popup' && (
          <div className="opener-bar">
            <span className="opener-dot" />
            <span className="opener-text">
              Opened by <strong>{peer.name || peer.host}</strong>
              {peer.name && <span className="opener-host">{peer.host}</span>}
            </span>
            {phase !== 'sent' && (
              <button type="button" className="icon-btn" onClick={closePopup} aria-label="Cancel and close">
                <CloseIcon size={18} />
              </button>
            )}
          </div>
        )}

        <header>
          <Logo alt="" />
          <h1>{APP_NAME}</h1>
          <p className="subtitle">
            {mode === 'popup'
              ? `Shrink your video here, then it goes straight back to ${peerLabel}.`
              : 'Shrink videos right in your browser.'}
          </p>
          <div className="chips">
            <span className="chip"><LockIcon size={14} /> Encoded on your device</span>
            <EngineChip engine={engine} onRetry={warmEngine} />
          </div>
        </header>

        {mode === 'connecting' && (
          <section className="center-stack step-in">
            <div className="spinner" />
            <p className="dim">Connecting to the page that opened this window…</p>
          </section>
        )}

        {mode !== 'connecting' && phase === 'pick' && (
          <section className="stage step-in" key="pick">
            <button
              type="button"
              className={`dropzone ${dragging ? 'is-dragging' : ''}`}
              onClick={() => inputRef.current?.click()}
              {...dropProps}
            >
              <span className="drop-icon"><UploadIcon size={30} /></span>
              <span className="drop-title">{dragging ? 'Drop it like it’s hot' : 'Drop a video here'}</span>
              <span className="drop-sub">or click to browse · MP4, MOV, MKV, WebM, AVI and more</span>
            </button>
            <input ref={inputRef} type="file" accept="video/*" hidden
              onChange={(e) => { selectFile(e.target.files?.[0]); e.target.value = '' }} />
            {error && <div className="error-msg">{error}</div>}
          </section>
        )}

        {mode !== 'connecting' && file && (phase === 'ready' || phase === 'error') && (
          <section className="stage step-in" key="ready">
            <FileCard file={file} meta={meta} onChange={() => inputRef.current?.click()} />
            <input ref={inputRef} type="file" accept="video/*" hidden
              onChange={(e) => { selectFile(e.target.files?.[0]); e.target.value = '' }} />

            <div className="section">
            <h3>Compression</h3>
            <div className="presets" role="radiogroup" aria-label="Compression">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={preset === p.id}
                  className={`preset ${preset === p.id ? 'is-on' : ''}`} onClick={() => setPreset(p.id)}>
                  <span className="preset-icon"><p.Icon size={22} /></span>
                  <span className="preset-label">{p.label}</span>
                  <span className="preset-hint">{p.hint}</span>
                </button>
              ))}
            </div>
            </div>

            <div className="section">
            <h3>Size limit</h3>
            <div className="segmented" role="radiogroup" aria-label="Size limit">
              {RESOLUTIONS.map(({ id, label, short }) => {
                const pointless = short && shortSide && shortSide <= short
                return (
                  <button key={id} type="button" role="radio" aria-checked={shownResolution === id}
                    disabled={!!pointless} title={pointless ? 'Your video is already this size or smaller' : undefined}
                    className={`seg ${shownResolution === id ? 'is-on' : ''}`} onClick={() => setResolution(id)}>
                    {label}
                  </button>
                )
              })}
            </div>
            </div>

            <div className="section">
            <h3>Speed</h3>
            <HardwareToggle hw={hw} on={useHardware} onChange={chooseHardware} />
            </div>

            {phase === 'error' && (
              <div className="error-msg">
                {error}
                {errorDetail && <div className="error-detail">{errorDetail}</div>}
              </div>
            )}

            <button type="button" className="btn-primary btn-wide" onClick={start}>
              {mode === 'popup' ? <SendIcon size={18} /> : <BoltIcon size={18} />}
              {mode === 'popup' ? `Encode and send to ${peerLabel}` : 'Encode video'}
            </button>
            <p className="fine-print">
              Encoding runs on your own computer{useHardware ? '' : ', so long videos take a while'}. Keep this window open until it is done.
            </p>
          </section>
        )}

        {phase === 'encoding' && (
          <EncodingView stats={stats} engine={engine} file={file} meta={meta} onCancel={cancel} />
        )}

        {phase === 'done' && result && (
          <DoneView
            file={file} result={result} mode={mode} peerLabel={peerLabel}
            error={error}
            onDownload={download} onAgain={reset} onTweak={() => setPhase('ready')}
            onSendEncoded={() => sendBack(result.file, true)}
            onSendOriginal={() => sendBack(file, false)}
          />
        )}

        {phase === 'sent' && (
          <section className="center-stack step-in" key="sent">
            <div className="big-check"><CheckIcon size={44} /></div>
            <h2>Sent to {peerLabel}</h2>
            <p className="dim">This window closes by itself.</p>
          </section>
        )}
      </main>

    </div>
  )
}

function EngineChip({ engine, onRetry }) {
  if (engine.status === 'ready') {
    return <span className="chip chip-ok"><ChipIcon size={14} /> Engine ready</span>
  }
  if (engine.status === 'error') {
    return (
      <button type="button" className="chip chip-error" onClick={onRetry}>
        <RefreshIcon size={14} /> Engine failed to load, retry
      </button>
    )
  }
  return (
    <span className="chip chip-loading">
      <ChipIcon size={14} /> Warming up engine {Math.round(engine.progress * 100)}%
      <span className="chip-bar"><span style={{ width: `${Math.round(engine.progress * 100)}%` }} /></span>
    </span>
  )
}

function HardwareToggle({ hw, on, onChange }) {
  const checking = hw.status === 'checking'
  const hint = checking
    ? 'Checking what your browser can do…'
    : !hw.available
      ? FIREFOX_ANDROID
        ? 'Firefox on Android has no built-in video encoder, so the slower standard engine is used. Chrome has one and is many times faster.'
        : 'Not available in this browser, so the standard engine is used.'
      : !on
        ? 'Off: the standard engine. Slower, but the smallest files.'
        : hw.gpu
          ? 'Uses your graphics chip. Many times faster; files come out bigger.'
          : 'Uses the browser’s built-in encoder. Many times faster; files come out bigger.'
  return (
    <button type="button" role="switch" aria-checked={on} disabled={checking || !hw.available}
      className={`hw-toggle ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}>
      <span className="hw-icon"><GaugeIcon size={22} /></span>
      <span className="hw-text">
        <span className="hw-title">Hardware acceleration</span>
        <span className="hw-hint">{hint}</span>
      </span>
      <span className="switch" aria-hidden="true"><span className="switch-knob" /></span>
    </button>
  )
}

function FileCard({ file, meta, onChange }) {
  const facts = [
    formatBytes(file.size),
    meta?.width && meta?.height ? `${meta.width}×${meta.height}` : null,
    meta?.duration ? formatClock(meta.duration) : null,
  ].filter(Boolean)
  return (
    <div className="file-card">
      <div className="file-thumb">
        {meta?.thumb ? <img src={meta.thumb} alt="" /> : <FilmIcon size={26} />}
      </div>
      <div className="file-info">
        <div className="file-name" title={file.name}>{file.name}</div>
        <div className="file-facts">
          {facts.map((f, i) => <Fragment key={i}>{i > 0 && '\u00a0· '}<span>{f}</span></Fragment>)}
        </div>
      </div>
      <button type="button" className="btn-ghost btn-small" onClick={onChange}>Change</button>
    </div>
  )
}

function EncodingView({ stats, engine, file, meta, onCancel }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 500)
    return () => clearInterval(t)
  }, [])
  const hardware = stats?.via === 'webcodecs'
  const warming = !hardware && engine.status !== 'ready' && stats?.time == null
  const p = warming ? engine.progress : stats?.progress
  const elapsed = stats?.startedAt ? (now - stats.startedAt) / 1000 : 0
  const eta = !warming && p > 0.01 ? (elapsed * (1 - p)) / p : null
  const duration = stats?.duration || meta?.duration || null

  return (
    <section className="center-stack step-in">
      <ProgressRing value={p} busy>
        <div className="meter-pct">{Number.isFinite(p) ? `${Math.floor(p * 100)}%` : '…'}</div>
        <div className="meter-sub">
          {warming ? 'warming up' : eta != null ? `${formatClock(eta)} left` : 'starting'}
        </div>
      </ProgressRing>

      {stats?.fellBack && (
        <p className="dim small fallback-note">Hardware acceleration could not handle this video, so the standard engine took over.</p>
      )}

      <div className={`stats ${hardware ? 'stats-3' : ''}`}>
        <Stat label="Speed" value={stats?.speed != null ? `${stats.speed.toFixed(2)}×` : '…'} />
        {hardware
          ? <Stat label="Encoder" value={stats?.accel === 'gpu' ? 'Graphics chip' : stats?.accel === 'browser' ? 'Browser' : '…'} />
          : <Stat label="Frames/s" value={stats?.fps != null ? stats.fps.toFixed(1) : '…'} />}
        <Stat label="Encoded" value={stats?.time != null ? `${formatClock(stats.time)}${duration ? ` / ${formatClock(duration)}` : ''}` : '…'} />
        {!hardware && <Stat label="Output so far" value={stats?.outSize ? formatBytes(stats.outSize) : '…'} />}
      </div>

      <div className="ticker" aria-hidden="true">
        {hardware
          ? `webcodecs · h264 · ${stats?.accel === 'gpu' ? 'hardware' : stats?.accel === 'browser' ? 'browser encoder' : 'starting'} · ${file?.name || ''}`
          : stats?.line || `ffmpeg · ${file?.name || ''}`}
      </div>

      <div className="row">
        <span className="dim small">Elapsed {formatClock(elapsed)}</span>
        <button type="button" className="btn-ghost btn-small" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

function DoneView({ file, result, mode, peerLabel, error, onDownload, onAgain, onTweak, onSendEncoded, onSendOriginal }) {
  const saved = file?.size ? 1 - result.size / file.size : 0
  const bigger = saved <= 0
  const ratio = file?.size ? Math.min(1, result.size / file.size) : 1
  return (
    <section className="step-in">
      <div className="done-head">
        <div className="big-check small-check"><CheckIcon size={26} /></div>
        <div>
          <h2>{bigger ? 'Done, but no smaller' : 'Done'}</h2>
          <p className="dim small">Encoded in {formatClock(result.elapsed)} with {ENGINE_NAMES[result.engine] || ENGINE_NAMES.ffmpeg}</p>
        </div>
        {!bigger && <div className="saved-badge">−{Math.round(saved * 100)}%</div>}
      </div>

      <div className="compare">
        <div className="compare-row">
          <span className="compare-label">Before</span>
          <span className="bar"><span className="bar-fill bar-before" style={{ width: '100%' }} /></span>
          <span className="compare-size">{formatBytes(file?.size)}</span>
        </div>
        <div className="compare-row">
          <span className="compare-label">After</span>
          <span className="bar"><span className="bar-fill bar-after" style={{ width: `${Math.max(2, ratio * 100)}%` }} /></span>
          <span className="compare-size accent">{formatBytes(result.size)}</span>
        </div>
      </div>

      <video className="preview" src={result.url} controls playsInline preload="metadata" />

      {bigger && (
        <div className="warning-msg">
          The encoded file is not smaller than the original, which is usually already well compressed.
          {mode === 'popup' ? ' Send the original instead, or try a stronger setting.' : ' Keep the original, or try a stronger setting.'}
          {result.engine !== 'ffmpeg' && ' Turning hardware acceleration off gives smaller files.'}
        </div>
      )}
      {result.fellBack && !bigger && (
        <p className="dim small fallback-note">Hardware acceleration could not handle this video, so the standard engine did it.</p>
      )}
      {error && <div className="error-msg">{error}</div>}

      {mode === 'popup' ? (
        <div className="actions">
          {bigger ? (
            <>
              <button type="button" className="btn-primary" onClick={onSendOriginal}><SendIcon size={18} /> Send the original</button>
              <button type="button" className="btn-ghost" onClick={onSendEncoded}>Send encoded anyway</button>
              <button type="button" className="btn-ghost" onClick={onTweak}>Try another setting</button>
            </>
          ) : (
            <button type="button" className="btn-primary" onClick={onSendEncoded}><SendIcon size={18} /> Send to {peerLabel}</button>
          )}
          <button type="button" className="btn-ghost" onClick={onDownload}><DownloadIcon size={18} /> Download</button>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="btn-primary" onClick={onDownload}><DownloadIcon size={18} /> Download</button>
          <button type="button" className="btn-ghost" onClick={onTweak}>Try another setting</button>
          <button type="button" className="btn-ghost" onClick={onAgain}>Encode another <ArrowIcon size={16} /></button>
        </div>
      )}
    </section>
  )
}
