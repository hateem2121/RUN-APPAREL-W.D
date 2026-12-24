/** Types for `menu-motion-probe.mjs`, so TypeScript tests can import it. */

export interface MenuFrame {
  t: number
  width: number
  height: number
  /** How far below the bar the panel is seen. */
  depth: number
  /** Drawn, and not faded away. */
  seen: boolean
  join: number
  /** The panel stands out under one of the bar's round corners. */
  feet: boolean
  /** How far the first row's words start from the name's; null while the panel is too shallow. */
  column: number | null
  /** How far inside the bar's edge the panel's edge is seen; null while the panel is too shallow. */
  left: number | null
  right: number | null
  rows: { drawn: boolean; height: number; lit: number }[]
}

export interface MenuSweep {
  before: MenuFrame
  frames: MenuFrame[]
  after: MenuFrame
}

export function sweepMenu(options: { opening: boolean; step?: number; end?: number }): MenuSweep
export function menuMotionFaults(sweep: MenuSweep, options: { opening: boolean }): string[]
