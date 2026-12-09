import { useEffect } from 'react'

/**
 * Feeds a short trail of cursor positions (as --t0x/--t0y … --t4x/--t4y,
 * card-local px) to whichever .card.glass the mouse is over. The CSS masks a
 * brighter copy of the honeycomb with one soft circle per point, so the texture
 * lights up under the cursor and fades out behind it like a comet tail
 * (see .card.glass::after).
 *
 * Each point chases the one in front of it a little slower, which is what makes
 * the tail lag and then catch up when you stop. Mouse only: touch/pen never set
 * the variables, so the effect simply never appears on phones. Mount once.
 */
const POINTS = 9
const CHASE = 0.14   // lower = the tail lags further behind and lingers longer

export default function CardSpotlight() {
  useEffect(() => {
    if (typeof window === 'undefined') return

    let card = null                 // card currently under the pointer
    let target = null               // latest cursor position, card-local
    const trail = Array.from({ length: POINTS }, () => null)
    let raf = 0

    const clear = el => {
      if (!el) return
      for (let i = 0; i < POINTS; i++) {
        el.style.removeProperty(`--t${i}x`)
        el.style.removeProperty(`--t${i}y`)
      }
    }

    const frame = () => {
      raf = requestAnimationFrame(frame)
      if (!card || !target) return

      // Head snaps to the cursor; every following point eases toward the one
      // ahead of it, so the tail trails behind and settles when you stop.
      trail[0] = trail[0]
        ? { x: trail[0].x + (target.x - trail[0].x) * 0.45, y: trail[0].y + (target.y - trail[0].y) * 0.45 }
        : { ...target }
      for (let i = 1; i < POINTS; i++) {
        const prev = trail[i - 1]
        trail[i] = trail[i]
          ? { x: trail[i].x + (prev.x - trail[i].x) * CHASE, y: trail[i].y + (prev.y - trail[i].y) * CHASE }
          : { ...prev }
      }
      for (let i = 0; i < POINTS; i++) {
        card.style.setProperty(`--t${i}x`, `${trail[i].x.toFixed(1)}px`)
        card.style.setProperty(`--t${i}y`, `${trail[i].y.toFixed(1)}px`)
      }
    }

    const onMove = e => {
      if (e.pointerType && e.pointerType !== 'mouse') return
      const next = e.target?.closest?.('.card.glass') || null
      if (next !== card) {
        clear(card)                 // left a card: park its whole trail
        card = next
        trail.fill(null)            // start the new card's trail fresh
      }
      if (!card) { target = null; return }
      const r = card.getBoundingClientRect()
      target = { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    const onLeave = () => { clear(card); card = null; target = null; trail.fill(null) }

    const moveEvent = window.PointerEvent ? 'pointermove' : 'mousemove'
    window.addEventListener(moveEvent, onMove, { passive: true })
    document.addEventListener('mouseleave', onLeave)
    raf = requestAnimationFrame(frame)
    return () => {
      window.removeEventListener(moveEvent, onMove)
      document.removeEventListener('mouseleave', onLeave)
      cancelAnimationFrame(raf)
      clear(card)
    }
  }, [])

  return null
}
