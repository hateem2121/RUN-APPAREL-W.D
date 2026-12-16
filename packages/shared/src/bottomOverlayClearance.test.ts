import { describe, expect, it } from 'vitest'
import { liftClearOfBottomOverlay, liftClearOfTopOverlay } from './bottomOverlayClearance.ts'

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

const HEADER = { top: 0, bottom: 60 } // 60px sticky header (.notch-shell)

describe('liftClearOfTopOverlay', () => {
  it('scrolls up to clear a fully obscured element behind the sticky header with default 16px gap', () => {
    const target = { top: 10, bottom: 54 }
    expect(liftClearOfTopOverlay(HEADER, target, VIEWPORT_H)).toBe(-66)
  })

  it('scrolls up to clear a partially obscured element behind the sticky header', () => {
    const target = { top: 40, bottom: 84 }
    expect(liftClearOfTopOverlay(HEADER, target, VIEWPORT_H)).toBe(-36)
  })

  it('returns 0 when the element does not overlap the top header', () => {
    // Completely below the header
    expect(liftClearOfTopOverlay(HEADER, { top: 100, bottom: 144 }, VIEWPORT_H)).toBe(0)
    // Touching the header's bottom edge without overlapping
    expect(liftClearOfTopOverlay(HEADER, { top: 60, bottom: 104 }, VIEWPORT_H)).toBe(0)
    // Completely above the header / viewport
    expect(liftClearOfTopOverlay(HEADER, { top: -60, bottom: -16 }, VIEWPORT_H)).toBe(0)
    expect(liftClearOfTopOverlay(HEADER, { top: -44, bottom: 0 }, VIEWPORT_H)).toBe(0)
  })

  it('ignores elements taller than the clear band below the header (e.g. <main> or #viewer-top)', () => {
    // Full-page <main>
    expect(liftClearOfTopOverlay(HEADER, { top: 0, bottom: 2500 }, VIEWPORT_H)).toBe(0)
    // 1px taller than availableBelow (844 - 60 = 784px)
    expect(liftClearOfTopOverlay(HEADER, { top: 20, bottom: 805 }, VIEWPORT_H)).toBe(0)
    // Taller than clear band when bottomLimit = 772 (availableBelow = 712px)
    expect(
      liftClearOfTopOverlay(HEADER, { top: 20, bottom: 733 }, VIEWPORT_H, { bottomLimit: 772 }),
    ).toBe(0)
  })

  it('caps the upward scroll so the element never jumps past viewport bottom or under bottomLimit', () => {
    // Short viewport 520px with 60px top header and 72px bottom bar (bottomLimit = 448, available = 388)
    // Target height 384 <= 388, overlaps header by 4px -> needed 20px, maxScrollUp = 448 - 440 = 8px
    expect(liftClearOfTopOverlay(HEADER, { top: 56, bottom: 440 }, 520, { bottomLimit: 448 })).toBe(
      -8,
    )
    // Already touching bottomLimit -> must return 0 (never -0)
    expect(
      Object.is(
        liftClearOfTopOverlay(HEADER, { top: 56, bottom: 448 }, 520, { bottomLimit: 448 }),
        0,
      ),
    ).toBe(true)
  })

  it('supports a custom gap and ignores zero-height or off-screen overlays and targets', () => {
    expect(liftClearOfTopOverlay(HEADER, { top: 40, bottom: 84 }, VIEWPORT_H, { gap: 8 })).toBe(-28)
    expect(liftClearOfTopOverlay({ top: 0, bottom: 0 }, { top: 10, bottom: 54 }, VIEWPORT_H)).toBe(
      0,
    )
    expect(
      liftClearOfTopOverlay({ top: -60, bottom: 0 }, { top: 10, bottom: 54 }, VIEWPORT_H),
    ).toBe(0)
    expect(liftClearOfTopOverlay(HEADER, { top: 20, bottom: 20 }, VIEWPORT_H)).toBe(0)
    expect(
      liftClearOfTopOverlay(HEADER, { top: 20, bottom: 50 }, VIEWPORT_H, { bottomLimit: 50 }),
    ).toBe(0)
  })
})
