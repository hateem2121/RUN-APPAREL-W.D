import {
  CURSOR_INTERACTIVE,
  cursorGrows,
  FRAME_MS,
  ringTransform,
  trail,
} from '@run-apparel/shared'

/**
 * The targets the ring inflates over: ONE list for both pointers since polish F4 (2026-10-04),
 * in packages/shared/src/cursorRules.ts, which says why it grew to the form's controls.
 */
export const INTERACTIVE = CURSOR_INTERACTIVE

export { FRAME_MS, ringTransform, trail }

export function isInteractive(node: Element | null): boolean {
  return cursorGrows(node)
}
