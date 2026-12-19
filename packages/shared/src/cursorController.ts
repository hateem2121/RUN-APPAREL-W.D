import { publishCursor } from './cursorBus.ts'
import {
  cursorGrows,
  cursorOverThreeD,
  FRAME_MS,
  keepAboveTopLayer,
  type PointerTarget,
  ringTransform,
  type TopLayerDocument,
  type TopLayerElement,
  trail,
} from './cursorRules.ts'

/**
 * Inflated ring scale over interactive targets: 52/34 = 1.53, measured from the
 * resting and inflated ring sizes in packages/ui/src/base.css. Shared by both the
 * website and the 3D viewer so neither surface can drift.
 */
export const CURSOR_RING_INFLATED_SCALE = 1.53

/** Fraction of the remaining gap the trailing ring closes per 60Hz frame. */
export const CURSOR_TRAIL_FACTOR = 0.22

// Narrow browser contracts: shared also runs in Workers and deliberately has no DOM or Node types.
export interface SharedCursorElement extends TopLayerElement {
  id: string
  className: string
  readonly dataset: {
    hidden?: string | undefined
    pointer?: string | undefined
  }
  readonly style: {
    transform: string
  }
  setAttribute(name: string, value: string): void
  appendChild(child: SharedCursorElement): unknown
  remove(): void
}

export interface SharedCursorMouseEvent {
  readonly clientX: number
  readonly clientY: number
  readonly target: unknown
}

export interface SharedCursorPointerEvent {
  readonly target: unknown
}

type ToggleListener = (event: { readonly target: unknown; readonly newState?: string }) => void
type PointerOverListener = (event: SharedCursorPointerEvent) => void

export interface SharedCursorDocument extends TopLayerDocument {
  readonly body: {
    appendChild(child: SharedCursorElement): unknown
  }
  readonly documentElement: {
    readonly classList: {
      add(token: string): void
      remove(token: string): void
    }
  }
  createElement(tagName: 'span' | 'div'): SharedCursorElement
  addEventListener(type: 'toggle', listener: ToggleListener, capture: boolean): void
  addEventListener(
    type: 'pointerover',
    listener: PointerOverListener,
    options?: { readonly passive?: boolean },
  ): void
  addEventListener(type: 'mouseleave', listener: () => void): void
  removeEventListener(type: 'toggle', listener: ToggleListener, capture: boolean): void
  removeEventListener(type: 'pointerover', listener: PointerOverListener): void
  removeEventListener(type: 'mouseleave', listener: () => void): void
}

export interface SharedCursorWindow {
  addEventListener(
    type: 'mousemove',
    listener: (event: SharedCursorMouseEvent) => void,
    options?: { readonly passive?: boolean },
  ): void
  addEventListener(
    type: 'scroll',
    listener: () => void,
    options?: { readonly passive?: boolean },
  ): void
  removeEventListener(type: 'mousemove', listener: (event: SharedCursorMouseEvent) => void): void
  removeEventListener(type: 'scroll', listener: () => void): void
}

export interface SharedCursorOptions {
  /** Optional wrapper `<div id={hostId}>` around the dot and ring (used by the viewer). */
  hostId?: string
  doc?: SharedCursorDocument
  win?: SharedCursorWindow
}

declare const document: SharedCursorDocument | undefined
declare const window: SharedCursorWindow | undefined
declare const performance: { now(): number }
declare function requestAnimationFrame(callback: (time: number) => void): number
declare function cancelAnimationFrame(frame: number): void

function asPointerTarget(target: unknown): PointerTarget | null {
  return target !== null && typeof target === 'object' ? (target as PointerTarget) : null
}

/**
 * Mounts the shared plain-DOM precision cursor (`.cursor-dot` + `.cursor-ring`),
 * drives its single `requestAnimationFrame` trailing loop, publishes trailed
 * coordinates on the cursor bus for `watchFooterGlow`, and returns a teardown
 * function.
 *
 * Shared by both the marketing site (`apps/cms/src/components/site/Cursor.tsx`)
 * and the 3D viewer (`apps/viewer/src/polish/Cursor.tsx`).
 */
export function mountSharedCursor(options: SharedCursorOptions = {}): () => void {
  const doc = options.doc ?? (typeof document === 'undefined' ? undefined : document)
  const win = options.win ?? (typeof window === 'undefined' ? undefined : window)
  if (!doc || !win) return () => {}

  const dot = doc.createElement('span')
  dot.className = 'cursor-dot'
  dot.setAttribute('aria-hidden', 'true')
  dot.dataset.hidden = 'true'

  const ring = doc.createElement('span')
  ring.className = 'cursor-ring'
  ring.setAttribute('aria-hidden', 'true')
  ring.dataset.hidden = 'true'
  ring.dataset.pointer = 'false'

  // appendChild, not append: with workers-types in apps/cms's tsconfig, `append`
  // resolves to a string/Blob overload and the typecheck refuses an element.
  let host: SharedCursorElement | null = null
  if (options.hostId) {
    host = doc.createElement('div')
    host.id = options.hostId
    host.appendChild(dot)
    host.appendChild(ring)
    doc.body.appendChild(host)
  } else {
    doc.body.appendChild(dot)
    doc.body.appendChild(ring)
  }

  // While the phone menu is open, the dot and ring rise above it (polish F5).
  const releaseTopLayer = keepAboveTopLayer([dot, ring], doc)

  const root = doc.documentElement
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
  let lastTarget: unknown = null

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
     * cursor on a 120Hz display or after a dropped frame (audit FA-H-03). `last = 0`
     * below resets it when the loop parks so a restart after an idle gap does not see
     * a huge `dt` and teleport the ring on the next small movement.
     */
    const dt = last === 0 ? FRAME_MS : now - last
    last = now
    rx = trail(rx, px, CURSOR_TRAIL_FACTOR, dt)
    ry = trail(ry, py, CURSOR_TRAIL_FACTOR, dt)
    scale = trail(scale, targetScale, CURSOR_TRAIL_FACTOR, dt)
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

  const syncTarget = (target: unknown) => {
    if (target === lastTarget) return
    lastTarget = target
    const el = asPointerTarget(target)
    const interactive = cursorGrows(el)
    const nextScale = interactive ? CURSOR_RING_INFLATED_SCALE : 1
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
  const onMove = (event: SharedCursorMouseEvent) => {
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
   * The interactive/3D state has to be re-read when the element under a STATIONARY
   * pointer changes, which `mousemove` alone cannot see (smooth-scrolling under a
   * still pointer, or clicking a control that re-renders the layout).
   */
  const onOver = (event: SharedCursorPointerEvent) => {
    if (!placed) return
    syncTarget(event.target)
  }

  // Scrolling moves the page under a still pointer; re-publish from the same point
  // so `watchFooterGlow` refreshes against the new slab position.
  const onScroll = () => {
    if (placed && !frame) frame = requestAnimationFrame(paint)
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

  win.addEventListener('mousemove', onMove, { passive: true })
  win.addEventListener('scroll', onScroll, { passive: true })
  doc.addEventListener('pointerover', onOver, { passive: true })
  doc.addEventListener('mouseleave', onLeave)

  return () => {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    win.removeEventListener('mousemove', onMove)
    win.removeEventListener('scroll', onScroll)
    doc.removeEventListener('pointerover', onOver)
    doc.removeEventListener('mouseleave', onLeave)
    root.classList.remove('has-custom-cursor')
    releaseTopLayer()
    if (host) {
      host.remove()
    } else {
      dot.remove()
      ring.remove()
    }
  }
}
