import {
  cursorGrows,
  cursorOverThreeD,
  FRAME_MS,
  keepAboveTopLayer,
  publishCursor,
  ringTransform,
  trail,
} from '@run-apparel/shared'
import { isCoarsePointer, prefersReducedMotion } from '../lib/capabilities'

/**
 * A precision "crosshair" cursor: a crisp dot tracking the pointer exactly, and
 * a frame-rate-independent trailing ring that expands over interactive targets.
 * Fine-pointer devices only; never mounts under touch, reduced-motion or
 * automation, and never interferes with keyboard focus.
 *
 * Plain DOM + `requestAnimationFrame` (same math as apps/cms/src/components/site/Cursor.tsx,
 * shared via packages/shared/src/cursorRules.ts), with no React root and no `motion` dependency.
 *
 * It also applies a subtle magnetic pull, to `.btn`, `.theme-toggle` and
 * `.camera-btn`. ⚠️ This said `[data-magnetic]` until 2026-08-15 — an attribute
 * that appears nowhere in this repo, so anyone adding it to a control got no
 * magnet and no error. The selector list below is the truth.
 *
 * `.colourway-tab` is deliberately NOT in it. Those five sit 8px apart and are
 * swept across in one motion; a pull of up to 0.18 of the pointer's offset would
 * let neighbouring tabs visibly lean into each other, and it would fight the
 * `HOVER_INTENT_MS` coalescing that exists precisely because that sweep is the
 * expected gesture. The ring still inflates over them — `[role="tab"]` is in the
 * interactive selector — which is the cue that matters.
 *
 * One pointer (polish F4, owner Q19, 2026-10-04): over the 3D model the dot and ring step
 * aside for the browser's grab hand, and while the phone menu is open they rise above it (F5).
 * Both rules, and the interactive selector, are shared with the website's cursor
 * (packages/shared/src/cursorRules.ts).
 */
export function mountCursor(): () => void {
  if (
    typeof window === 'undefined' ||
    isCoarsePointer() ||
    prefersReducedMotion() ||
    navigator.webdriver
  ) {
    return () => {}
  }

  const host = document.createElement('div')
  host.id = 'polish-cursor-root'

  const dot = document.createElement('span')
  dot.className = 'cursor-dot'
  dot.setAttribute('aria-hidden', 'true')
  dot.dataset.hidden = 'true'

  const ring = document.createElement('span')
  ring.className = 'cursor-ring'
  ring.setAttribute('aria-hidden', 'true')
  ring.dataset.hidden = 'true'
  ring.dataset.pointer = 'false'

  host.append(dot, ring)
  document.body.append(host)

  // While the phone menu is open, the dot and ring rise above it (F5).
  const releaseTopLayer = keepAboveTopLayer([dot, ring], document)

  const root = document.documentElement
  let px = -100
  let py = -100
  let rx = -100
  let ry = -100
  let scale = 1
  let targetScale = 1
  let last = 0
  // Whether the ring is currently parked at a known pointer position. Cleared on
  // exit so re-entry snaps instead of sweeping in from wherever the pointer left.
  let placed = false
  let threeD = false
  let frame = 0
  let lastTarget: EventTarget | null = null

  const syncHidden = () => {
    const hidden = String(!placed || threeD)
    dot.dataset.hidden = hidden
    ring.dataset.hidden = hidden
  }

  /**
   * ⚠️ ONE STRING, TRANSLATE BEFORE SCALE — driven via `ringTransform()`.
   * `.cursor-ring[data-pointer="true"]` must never carry a standalone CSS `scale`,
   * which composes ahead of `transform` and multiplies the position (measured at
   * (1224, 612) for a pointer at (800, 400)). Trailing `scale` here alongside `rx`/`ry`
   * keeps both in one `translate3d(...) scale(...)` transform string.
   */
  const paint = (now: number) => {
    frame = 0
    /*
     * ⚠️ REAL ELAPSED TIME, NOT AN ASSUMED FRAME. `trail`'s 0.22 is defined per 60Hz
     * frame; feeding it the frame that actually happened stops this being a different
     * cursor on a 120Hz display or after a dropped frame. `last = 0` below resets it
     * when the loop parks so a restart after an idle gap does not see a huge `dt`.
     */
    const dt = last === 0 ? FRAME_MS : now - last
    last = now
    rx = trail(rx, px, 0.22, dt)
    ry = trail(ry, py, 0.22, dt)
    scale = trail(scale, targetScale, 0.22, dt)
    const moving =
      Math.abs(px - rx) > 0.3 || Math.abs(py - ry) > 0.3 || Math.abs(targetScale - scale) > 0.004
    if (!moving) {
      // Land exactly so the ring and everything lit from it stop on the pointer.
      rx = px
      ry = py
      scale = targetScale
    }
    dot.style.transform = ringTransform(px, py, 1)
    ring.style.transform = ringTransform(rx, ry, scale)
    /*
     * The footer's light follows the RING, never the raw pointer (visual audit VA-31):
     * lit from the pointer, the halo sat 390px ahead of the ring on a fast move.
     */
    publishCursor({ x: rx, y: ry, placed, now })
    if (moving) frame = requestAnimationFrame(paint)
    else last = 0
  }

  const syncTarget = (target: EventTarget | null) => {
    if (target === lastTarget) return
    lastTarget = target
    const el = target as Element | null
    const interactive = cursorGrows(el)
    const nextScale = interactive ? 1.53 : 1
    const scaleChanged = nextScale !== targetScale
    targetScale = nextScale
    ring.dataset.pointer = String(interactive)
    threeD = cursorOverThreeD(el)
    syncHidden()
    if (placed && scaleChanged && !frame) frame = requestAnimationFrame(paint)
  }

  /**
   * ⚠️ `has-custom-cursor` IS APPLIED ONLY ONCE THE REPLACEMENT IS DRAWN, and that
   * ordering is the whole fix for "the cursor disappears". Gating on `placed` also
   * restores the real cursor whenever the pointer leaves the window, so the page
   * never owns a cursor it is not currently drawing.
   */
  const onMove = (event: MouseEvent) => {
    px = event.clientX
    py = event.clientY
    if (!placed) {
      placed = true
      // Snap on first entry and on re-entry after `mouseleave` so the ring never
      // flies across the viewport from -100 or from where the pointer exited.
      rx = px
      ry = py
      last = 0
      root.classList.add('has-custom-cursor')
      syncHidden()
    }
    syncTarget(event.target)
    if (!frame) frame = requestAnimationFrame(paint)
  }

  /**
   * The button state has to be re-read when the element under a STATIONARY
   * pointer changes, which `mousemove` alone cannot see (Lenis smooth-scrolling
   * under a still pointer, or clicking a colourway re-rendering the tablist).
   */
  const onOver = (event: PointerEvent) => {
    if (!placed) return
    syncTarget(event.target)
  }

  const onLeave = () => {
    placed = false
    lastTarget = null
    last = 0
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    root.classList.remove('has-custom-cursor')
    syncHidden()
    publishCursor({ x: rx, y: ry, placed: false, now: performance.now() })
  }

  window.addEventListener('mousemove', onMove, { passive: true })
  document.addEventListener('pointerover', onOver, { passive: true })
  document.addEventListener('mouseleave', onLeave)

  // Subtle magnetic pull on the interactive controls.
  const magnets = Array.from(
    document.querySelectorAll<HTMLElement>('.btn, .theme-toggle, .camera-btn'),
  )
  const cleanups = magnets.map((el) => {
    /**
     * ⚠️ `translate`, NOT `transform`.
     *
     * An inline style beats a stylesheet rule that is not `!important`, so
     * writing `el.style.transform` here silently overwrote
     * `.btn--primary:hover { transform: translateY(-2px) }` for the entire
     * time the pointer was near the button. `translate`, `scale` and `transform`
     * are three INDEPENDENT properties that compose.
     */
    let rect: DOMRect | null = null
    let magnetFrame = 0
    const enter = () => {
      rect = el.getBoundingClientRect()
    }
    const move = (event: MouseEvent) => {
      if (!rect) rect = el.getBoundingClientRect()
      const bounds = rect
      const dx = event.clientX - (bounds.left + bounds.width / 2)
      const dy = event.clientY - (bounds.top + bounds.height / 2)
      if (magnetFrame) return
      magnetFrame = requestAnimationFrame(() => {
        magnetFrame = 0
        el.style.translate = `${dx * 0.18}px ${dy * 0.18}px`
      })
    }
    const reset = () => {
      rect = null
      if (magnetFrame) {
        cancelAnimationFrame(magnetFrame)
        magnetFrame = 0
      }
      el.style.translate = ''
    }
    el.addEventListener('mouseenter', enter)
    el.addEventListener('mousemove', move)
    el.addEventListener('mouseleave', reset)
    return () => {
      el.removeEventListener('mouseenter', enter)
      el.removeEventListener('mousemove', move)
      el.removeEventListener('mouseleave', reset)
      reset()
    }
  })

  return () => {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    root.classList.remove('has-custom-cursor')
    window.removeEventListener('mousemove', onMove)
    document.removeEventListener('pointerover', onOver)
    document.removeEventListener('mouseleave', onLeave)
    for (const cleanup of cleanups) cleanup()
    releaseTopLayer()
    host.remove()
  }
}
