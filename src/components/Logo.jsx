import { useEffect, useRef } from 'react'

/**
 * Butter Auth logo that leans toward the mouse cursor.
 *
 * Motion is driven by a small spring simulation in a single rAF loop rather
 * than a CSS transition, which gives two things a transition can't:
 *   - overshoot: it swings slightly past the target and settles back
 *   - idle float: when the mouse rests, it drifts gently instead of freezing
 *
 * The transform is written straight to the node (never through React state),
 * so nothing re-renders while it animates. Browsers pause rAF in background
 * tabs, so the idle float costs nothing when the page isn't visible.
 * Skipped entirely when the user asked for reduced motion.
 */
export default function Logo({
  max = 22,        // peak tilt in degrees
  shift = 12,      // peak lean toward the cursor, in px
  className = 'logo-img',
  alt = 'Butter Auth'
}) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    // Spring state: c = current, v = velocity, t = target (all normalised -1..1)
    let cx = 0, cy = 0, vx = 0, vy = 0, tx = 0, ty = 0
    // Randomise each wave's period a little per page load, so the drift differs
    // every time. Frequencies (not phases) are randomised on purpose: every
    // wave must still start at sin(0) === 0, i.e. exactly at rest.
    const rnd = (a, b) => a + Math.random() * (b - a)
    const fx = rnd(0.42, 0.58), fy = rnd(0.28, 0.40)
    // Two feels, picked per frame. While tracking the cursor the motion should
    // be direct (heavily damped = no wobble following the mouse); the spring
    // only shows itself on the way back to centre.
    const TRACK_STIFFNESS = 0.30, TRACK_DAMPING = 0.50   // tight, no overshoot
    const SPRING_STIFFNESS = 0.05, SPRING_DAMPING = 0.72 // slow, smooth return
    const IDLE_AFTER = 1500  // ms of stillness before it settles back to centre
    const FLOAT = true       // gentle drift once it has settled at centre
    let lastMove = 0
    let raf = 0
    // When the float begins, so its waves can start at phase 0 (see below).
    let idleStart = 0, wasIdle = false

    const onMove = e => {
      // Mouse only. Touch/pen fire pointermove too (and a tap even synthesises
      // a mousemove), which would leave the logo stuck leaning at wherever the
      // finger last touched. Checking pointerType rather than a media query
      // keeps this precise: a touchscreen laptop with a mouse still works.
      if (e.pointerType && e.pointerType !== 'mouse') return
      const r = el.getBoundingClientRect()
      const cxp = r.left + r.width / 2
      const cyp = r.top + r.height / 2
      // Measure against the CARD, not the viewport, so the motion feels the
      // same at any window size. Half the card's width is the distance at
      // which the lean maxes out.
      const box = el.closest('.card') || el.parentElement
      const half = ((box?.getBoundingClientRect().width) || 600) / 2
      let dx = (e.clientX - cxp) / half
      let dy = (e.clientY - cyp) / half
      // Clamp the vector (not each axis) so it always points at the cursor.
      const mag = Math.hypot(dx, dy)
      if (mag > 1) { dx /= mag; dy /= mag }
      tx = dx; ty = dy
      lastMove = performance.now()
    }

    // Pointer gone: fall back to the idle float straight away.
    const onLeave = () => { tx = 0; ty = 0; lastMove = 0 }

    const frame = now => {
      raf = requestAnimationFrame(frame)

      let goalX = tx, goalY = ty
      const idle = now - lastMove > IDLE_AFTER
      if (idle) {
        if (!wasIdle) { wasIdle = true; idleStart = now }
        // Idle target is DEAD CENTRE: the spring carries the logo home from
        // wherever it was leaning. With FLOAT on it then drifts around that
        // centre; both waves start at 0 (sin(0) === 0) so there's no jump.
        goalX = 0
        goalY = 0
        if (FLOAT) {
          const e = (now - idleStart) / 1000
          goalX = Math.sin(e * fx) * 0.24
          goalY = Math.sin(e * fy) * 0.2
        }
      } else {
        wasIdle = false
      }

      const k = idle ? SPRING_STIFFNESS : TRACK_STIFFNESS
      const d = idle ? SPRING_DAMPING : TRACK_DAMPING
      vx = (vx + (goalX - cx) * k) * d
      vy = (vy + (goalY - cy) * k) * d
      cx += vx
      cy += vy

      el.style.transform =
        `perspective(420px) translate3d(${(cx * shift).toFixed(2)}px, ${(cy * shift).toFixed(2)}px, 0)` +
        ` rotateX(${(-cy * max).toFixed(2)}deg) rotateY(${(cx * max).toFixed(2)}deg)` +
        ` scale(${(1 + (Math.abs(cx) + Math.abs(cy)) * 0.03).toFixed(3)})`
      // Nudge the glow opposite the lean, as if the cursor were a light source.
      el.style.filter =
        `drop-shadow(${(-cx * 6).toFixed(1)}px ${(4 - cy * 6).toFixed(1)}px 16px var(--accent-glow))`
    }

    // pointermove carries pointerType so we can ignore touch; fall back to
    // mousemove on anything that lacks the Pointer Events API.
    const moveEvent = window.PointerEvent ? 'pointermove' : 'mousemove'
    window.addEventListener(moveEvent, onMove, { passive: true })
    document.addEventListener('mouseleave', onLeave)
    raf = requestAnimationFrame(frame)
    return () => {
      window.removeEventListener(moveEvent, onMove)
      document.removeEventListener('mouseleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [max, shift])

  return <img ref={ref} src="/logo.png" alt={alt} className={className} />
}
