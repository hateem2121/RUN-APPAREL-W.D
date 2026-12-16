import { describe, expect, it, vi } from 'vitest'
import {
  type BottomOverlayElement,
  liftClearOfBottomOverlay,
  watchBottomOverlayFocus,
} from './bottomOverlayClearance.ts'

const VIEWPORT_H = 844
const BAR = { top: 772, bottom: 844 } // 72px fixed bottom bar at 390x844

describe('liftClearOfBottomOverlay', () => {
  it('lifts a fully obscured element clear of the bottom bar with default 16px gap', () => {
    const target = { top: 780, bottom: 824 }
    expect(liftClearOfBottomOverlay(BAR, target, VIEWPORT_H)).toBe(68)
  })

  it('lifts a partially obscured element clear of the bottom bar', () => {
    const target = { top: 750, bottom: 794 }
    expect(liftClearOfBottomOverlay(BAR, target, VIEWPORT_H)).toBe(38)
  })

  it('returns 0 when the element does not overlap the bottom bar', () => {
    // Completely above the bar
    expect(liftClearOfBottomOverlay(BAR, { top: 700, bottom: 744 }, VIEWPORT_H)).toBe(0)
    // Touching the bar's top edge without overlapping
    expect(liftClearOfBottomOverlay(BAR, { top: 728, bottom: 772 }, VIEWPORT_H)).toBe(0)
    // Completely below the bar / viewport
    expect(liftClearOfBottomOverlay(BAR, { top: 844, bottom: 888 }, VIEWPORT_H)).toBe(0)
    expect(liftClearOfBottomOverlay(BAR, { top: 900, bottom: 944 }, VIEWPORT_H)).toBe(0)
  })

  it('ignores elements taller than the space above the bar (e.g. <main tabIndex={-1}>)', () => {
    // Full-page <main>
    expect(liftClearOfBottomOverlay(BAR, { top: 60, bottom: 2500 }, VIEWPORT_H)).toBe(0)
    // Just 1px taller than BAR.top (772px) with default topInset = 0
    expect(liftClearOfBottomOverlay(BAR, { top: 10, bottom: 783 }, VIEWPORT_H)).toBe(0)
    // Taller than available space when topInset = 60 (available = 712px)
    expect(
      liftClearOfBottomOverlay(BAR, { top: 70, bottom: 783 }, VIEWPORT_H, { topInset: 60 }),
    ).toBe(0)
  })

  it('caps the lift so the element never scrolls above the viewport top', () => {
    // Target height 766 <= 772, overlaps by 4px -> needed 20px, but target.top is only 10px
    const target = { top: 10, bottom: 776 }
    expect(liftClearOfBottomOverlay(BAR, target, VIEWPORT_H)).toBe(10)
    // Already at or above viewport top
    expect(liftClearOfBottomOverlay(BAR, { top: 0, bottom: 772 + 4 }, VIEWPORT_H)).toBe(0)
  })

  it('caps the lift so the element never scrolls under the fixed top header (topInset)', () => {
    // Short viewport with 60px top header and 72px bottom bar (availableAbove = 388px)
    const shortBar = { top: 448, bottom: 520 }
    // Target height 384 <= 388, overlaps by 4px -> needed 20px, maxLift = 68 - 60 = 8px
    expect(
      liftClearOfBottomOverlay(shortBar, { top: 68, bottom: 452 }, 520, { topInset: 60 }),
    ).toBe(8)
    // Already touching or under the top header
    expect(
      liftClearOfBottomOverlay(shortBar, { top: 55, bottom: 443 }, 520, { topInset: 60 }),
    ).toBe(0)
  })

  it('supports a custom gap and ignores zero-height overlays or targets', () => {
    expect(liftClearOfBottomOverlay(BAR, { top: 750, bottom: 794 }, VIEWPORT_H, { gap: 8 })).toBe(
      30,
    )
    expect(
      liftClearOfBottomOverlay({ top: 0, bottom: 0 }, { top: 780, bottom: 824 }, VIEWPORT_H),
    ).toBe(0)
    expect(liftClearOfBottomOverlay(BAR, { top: 780, bottom: 780 }, VIEWPORT_H)).toBe(0)
  })
})

describe('watchBottomOverlayFocus', () => {
  function setup(
    options: {
      overlayRect?: { top: number; bottom: number } | null
      headerRect?: { top: number; bottom: number } | null
      innerHeight?: number
      gap?: number
      ignoreSelector?: string
    } = {},
  ) {
    const listeners = new Set<(event: { readonly target: unknown }) => void>()
    const scrollBy = vi.fn()
    const insideNode = { getBoundingClientRect: () => ({ top: 780, bottom: 824 }) }
    const overlay: BottomOverlayElement | null =
      options.overlayRect === null
        ? null
        : {
            contains: (node) => node === insideNode,
            getBoundingClientRect: () => options.overlayRect ?? { top: 448, bottom: 520 },
          }
    const headerRect =
      options.headerRect === undefined ? { top: 0, bottom: 60 } : options.headerRect
    const stop = watchBottomOverlayFocus({
      doc: {
        addEventListener: (_type, listener) => listeners.add(listener),
        removeEventListener: (_type, listener) => listeners.delete(listener),
        querySelector: (selector) =>
          selector === '.notch-shell' && headerRect
            ? { getBoundingClientRect: () => headerRect }
            : null,
      },
      win: {
        innerHeight: options.innerHeight ?? 520,
        scrollBy,
      },
      getOverlay: () => overlay,
      ...(options.gap !== undefined ? { gap: options.gap } : {}),
      ...(options.ignoreSelector !== undefined ? { ignoreSelector: options.ignoreSelector } : {}),
    })
    const fire = (target: unknown) => {
      for (const listener of [...listeners]) listener({ target })
    }
    return { fire, stop, scrollBy, insideNode, listeners }
  }

  it('measures .notch-shell for topInset and caps upward scroll clearance', () => {
    // Available space between .notch-shell (bottom: 60) and overlay (top: 448) is 388px.
    // Target height 384px overlaps overlay by 4px (needed 20px), capped at target.top - 60 = 8px.
    const run = setup({
      headerRect: { top: 0, bottom: 60 },
      overlayRect: { top: 448, bottom: 520 },
    })
    run.fire({ getBoundingClientRect: () => ({ top: 68, bottom: 452 }) })
    expect(run.scrollBy).toHaveBeenCalledWith({ top: 8, behavior: 'instant' })
  })

  it('uses topInset 0 when .notch-shell is absent or zero-height and supports custom gap', () => {
    const run = setup({
      headerRect: { top: 0, bottom: 0 },
      overlayRect: BAR,
      innerHeight: VIEWPORT_H,
      gap: 8,
    })
    run.fire({ getBoundingClientRect: () => ({ top: 750, bottom: 794 }) })
    expect(run.scrollBy).toHaveBeenCalledWith({ top: 30, behavior: 'instant' })
  })

  it('ignores focus inside the overlay, non-element targets, null overlay, and tall landmarks', () => {
    const run = setup()
    run.fire(run.insideNode)
    run.fire(null)
    run.fire({})
    run.fire({ getBoundingClientRect: () => ({ top: 60, bottom: 2000 }) })
    expect(run.scrollBy).not.toHaveBeenCalled()

    const empty = setup({ overlayRect: null })
    empty.fire({ getBoundingClientRect: () => ({ top: 450, bottom: 490 }) })
    expect(empty.scrollBy).not.toHaveBeenCalled()
  })

  it('ignores focus inside controls matching ignoreSelector', () => {
    const run = setup({
      overlayRect: { top: 627, bottom: 771 },
      innerHeight: 844,
      ignoreSelector: '.action-bar',
    })
    run.fire({
      getBoundingClientRect: () => ({ top: 680, bottom: 724 }),
      closest: (selector: string) => (selector === '.action-bar' ? {} : null),
    })
    expect(run.scrollBy).not.toHaveBeenCalled()

    run.fire({
      getBoundingClientRect: () => ({ top: 680, bottom: 724 }),
      closest: () => null,
    })
    expect(run.scrollBy).toHaveBeenCalledWith({ top: 113, behavior: 'instant' })
  })

  it('removes its focusin listener on cleanup', () => {
    const run = setup()
    expect(run.listeners.size).toBe(1)
    run.stop()
    expect(run.listeners.size).toBe(0)
  })
})
