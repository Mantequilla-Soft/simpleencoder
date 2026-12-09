import { useEffect, useRef } from 'react'

/**
 * The Butter Auth mark, leaning toward the mouse with a small spring (same feel
 * as on butrauth.com) and drifting gently when the mouse rests. `busy` makes it
 * bob while the encoder works. Written straight to the node, no re-renders.
 */
export default function Logo({ size = 76, busy = false, max = 20, shift = 10 }) {
  const ref = useRef(null)
  const busyRef = useRef(busy)
  busyRef.current = busy

  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let cx = 0, cy = 0, vx = 0, vy = 0, tx = 0, ty = 0
    let lastMove = 0, idleStart = 0, wasIdle = false, raf = 0
    const fx = 0.42 + Math.random() * 0.16
    const fy = 0.28 + Math.random() * 0.12

    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return
      const r = el.getBoundingClientRect()
      const half = (el.closest('.card')?.getBoundingClientRect().width || 600) / 2
      let dx = (e.clientX - (r.left + r.width / 2)) / half
      let dy = (e.clientY - (r.top + r.height / 2)) / half
      const mag = Math.hypot(dx, dy)
      if (mag > 1) { dx /= mag; dy /= mag }
      tx = dx; ty = dy
      lastMove = performance.now()
    }
    const onLeave = () => { tx = 0; ty = 0; lastMove = 0 }

    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      let gx = tx, gy = ty
      const idle = now - lastMove > 1500
      if (idle) {
        if (!wasIdle) { wasIdle = true; idleStart = now }
        const t = (now - idleStart) / 1000
        const amp = busyRef.current ? 2.2 : 1
        gx = Math.sin(t * fx * amp) * 0.24 * amp
        gy = Math.sin(t * fy * amp) * 0.2 * amp
      } else {
        wasIdle = false
      }
      const k = idle ? 0.05 : 0.3
      const d = idle ? 0.72 : 0.5
      vx = (vx + (gx - cx) * k) * d
      vy = (vy + (gy - cy) * k) * d
      cx += vx; cy += vy
      el.style.transform =
        `perspective(420px) translate3d(${(cx * shift).toFixed(2)}px, ${(cy * shift).toFixed(2)}px, 0)` +
        ` rotateX(${(-cy * max).toFixed(2)}deg) rotateY(${(cx * max).toFixed(2)}deg)`
      el.style.filter = `drop-shadow(${(-cx * 6).toFixed(1)}px ${(4 - cy * 6).toFixed(1)}px 18px var(--accent-glow))`
    }

    const ev = window.PointerEvent ? 'pointermove' : 'mousemove'
    window.addEventListener(ev, onMove, { passive: true })
    document.addEventListener('mouseleave', onLeave)
    raf = requestAnimationFrame(frame)
    return () => {
      window.removeEventListener(ev, onMove)
      document.removeEventListener('mouseleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [max, shift])

  return <img ref={ref} src="/logo.png" alt="" width={size} height={size} className="logo-img" draggable="false" />
}
