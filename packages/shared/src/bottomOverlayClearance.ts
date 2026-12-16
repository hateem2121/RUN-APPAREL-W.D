/**
 * Vertical bounding box of an element or fixed overlay in viewport coordinates (`getBoundingClientRect()`).
 * Kept DOM-free so `packages/shared` stays usable in Workers and Node without the DOM lib.
 */
export interface FocusRect {
  readonly top: number
  readonly bottom: number
}

export interface BottomOverlayClearanceOptions {
  /** Extra clearance (px) between the focused element and the overlay's top edge. Default: 16. */
  readonly gap?: number
  /**
   * Minimum top coordinate (px) the focused element must stay at or below after scrolling —
   * for example, the bottom edge of the fixed top header (`.notch-shell`). Default: 0.
   */
  readonly topInset?: number
}

/**
 * How far to scroll DOWN (px, >= 0) so a newly focused element clears a fixed bottom overlay, or 0.
 *
 * WCAG 2.2 SC 2.4.11 (Focus Not Obscured, Minimum): CSS `scroll-padding-block-end` (Technique C43)
 * shapes scrolls the browser makes on its own, but WebKit (and Chromium/Firefox for elements
 * already inside the viewport) does not scroll a focused control that already sits behind a fixed
 * bottom bar or consent card. This helper computes the minimum downward scroll offset needed to
 * lift `target` clear of `overlay` by `gap` px, while:
 *   - ignoring elements with no vertical overlap or off-screen below the viewport;
 *   - ignoring elements taller than the available space between `topInset` and `overlay.top`
 *     (such as `<main tabIndex={-1}>`), because no scroll can fit them above the overlay and a
 *     focus jump would throw the page to its footer;
 *   - capping the lift at `target.top - topInset` so the element never scrolls above the viewport
 *     top or under the fixed top header.
 */
export function liftClearOfBottomOverlay(
  overlay: FocusRect,
  target: FocusRect,
  viewportHeight: number,
  options: BottomOverlayClearanceOptions = {},
): number {
  const gap = options.gap ?? 16
  const topInset = Math.max(0, options.topInset ?? 0)

  if (overlay.bottom <= overlay.top) return 0
  const availableAbove = overlay.top - topInset
  if (availableAbove <= 0) return 0

  const targetHeight = target.bottom - target.top
  if (targetHeight <= 0 || targetHeight > availableAbove) return 0
  if (target.top >= viewportHeight) return 0

  const overlaps = target.bottom > overlay.top && target.top < overlay.bottom
  if (!overlaps) return 0

  const needed = target.bottom - overlay.top + gap
  const maxLift = target.top - topInset
  const lift = Math.min(needed, maxLift)
  return lift > 0 ? lift : 0
}
