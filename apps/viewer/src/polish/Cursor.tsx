import { mountSharedCursor } from '@run-apparel/shared'
import { isCoarsePointer, prefersReducedMotion } from '../lib/capabilities'

/**
 * A precision "crosshair" cursor: a crisp dot tracking the pointer exactly, and
 * a frame-rate-independent trailing ring that expands over interactive targets.
 * Fine-pointer devices only; never mounts under touch, reduced-motion or
 * automation, and never interferes with keyboard focus.
 *
 * Delegates DOM creation, rAF trailing, top-layer handling, and cursor-bus
 * publishing to `mountSharedCursor` in `packages/shared/src/cursorController.ts`,
 * with no React root and no `motion` dependency.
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

  const stopCursor = mountSharedCursor({ hostId: 'polish-cursor-root' })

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
    for (const cleanup of cleanups) cleanup()
    stopCursor()
  }
}
