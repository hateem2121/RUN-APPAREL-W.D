/**
 * How the guides' diagrams move (owner, 10 Dec 2026: "can we animate, put motion, effects ... into
 * each?"). Each drawing element that moves carries `data-step` (when it starts, from 1), optionally
 * `data-span` (how many steps it lasts, default 1) and `data-motion` (one of `MOTION_KINDS`);
 * `DiagramMotion.tsx` plays them. An element with no `data-step` is there from the start (the fabric).
 *
 * ⚠️ THE LAST FRAME IS THE DRAWING. Every keyframe list ends on the element's own drawn state, and the
 * player cancels each animation when it ends, so the picture left is exactly the server's markup:
 * what a visitor without scripting, a crawler, reduced motion and the tests all see.
 *
 * ⚠️ DISCRETE STEPS, EACH `--slow`, AT MOST `MAX_STEPS`. People think of a process as a sequence of
 * steps, not as continuous change (Tversky, Morrison & Bétrancourt, "Animation: can it facilitate?",
 * 2002, the apprehension principle), so a panel shows its process as 1 to 3 steps, needle before
 * looper, sheet down before ink. And motion that starts by itself (scrolling into view counts) needs a
 * pause control if it lasts more than five seconds (WCAG 2.2, 2.2.2 "Pause, Stop, Hide", Understanding
 * page updated 16 Nov 2026). One run is at most 3 × 800ms; the owner chose a loop (10 Dec 2026: "play in
 * loop"), which runs longer than five seconds, so every panel has a pause button (`DiagramMotion.tsx`).
 */

export const MOTION_KINDS = ['draw', 'down', 'up', 'stamp', 'soak', 'grow', 'fade'] as const
export type MotionKind = (typeof MOTION_KINDS)[number]

/** The most steps one panel may take: `MAX_STEPS` × `--slow` stays under WCAG's five seconds. */
export const MAX_STEPS = 3
/** WCAG 2.2.2's limit for motion that starts by itself, in ms. */
export const AUTO_MOTION_LIMIT_MS = 5000
/** How long the whole drawing holds between two runs of the loop, in steps (2 × 800ms). */
export const HOLD_STEPS = 2

/** How far a sheet or a layer travels, in the panel's own units (a CSS px on an SVG element is one). */
export const TRAVEL = 14

export function isMotionKind(value: string | undefined): value is MotionKind {
  return MOTION_KINDS.includes(value as MotionKind)
}

/** When an element starts and how long it moves, from its step, its span and one step's length. */
export function stepTiming(step: number, span: number, stepMs: number) {
  return { delay: (step - 1) * stepMs, duration: Math.max(1, span) * stepMs }
}

/** How long a panel's whole sequence lasts: the latest end among its elements. */
export function sequenceMs(elements: readonly { step: number; span: number }[], stepMs: number) {
  return elements.reduce((end, { step, span }) => {
    const { delay, duration } = stepTiming(step, span, stepMs)
    return Math.max(end, delay + duration)
  }, 0)
}

/**
 * The keyframes of one kind of motion. `length` is a drawn line's length (for `draw`); `from` and
 * `to` are the fills a yarn changes between (for `soak`). Each list ends where the drawing is.
 */
export function keyframesFor(
  kind: MotionKind,
  { length = 0, from = '', to = '' }: { length?: number; from?: string; to?: string } = {},
): Keyframe[] {
  switch (kind) {
    // A thread or a needle's path laid down from its start, as the machine lays it.
    case 'draw':
      return [
        { strokeDasharray: `${length} ${length}`, strokeDashoffset: `${length}` },
        { strokeDasharray: `${length} ${length}`, strokeDashoffset: '0' },
      ]
    // A layer or a print arriving from above and settling into place.
    case 'down':
      return [
        { transform: `translateY(-${TRAVEL}px)`, opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 },
      ]
    // A backing arriving from below.
    case 'up':
      return [
        { transform: `translateY(${TRAVEL}px)`, opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 },
      ]
    // A sheet that does the job and does not stay (screen, paper, film, carrier): it comes down onto
    // the fabric, stays there while the print is made, and lifts back to where the drawing has it.
    case 'stamp':
      return [
        { transform: `translateY(-${TRAVEL / 2}px)`, opacity: 0, offset: 0 },
        { transform: `translateY(${TRAVEL}px)`, opacity: 1, offset: 0.25 },
        { transform: `translateY(${TRAVEL}px)`, opacity: 1, offset: 0.7 },
        { transform: 'translateY(0)', opacity: 1, offset: 1 },
      ]
    // Dye taking hold inside a yarn: its fill changes from the plain yarn's to the print's.
    case 'soak':
      return [{ fill: from }, { fill: to }]
    // A raised print rising from a flat layer (a puff ink under heat).
    case 'grow':
      return [
        { transform: 'scaleY(0.3)', opacity: 0, offset: 0 },
        { transform: 'scaleY(0.3)', opacity: 1, offset: 0.4 },
        { transform: 'scaleY(1)', opacity: 1, offset: 1 },
      ]
    case 'fade':
      return [{ opacity: 0 }, { opacity: 1 }]
  }
}

/** The attributes that put one element into a panel's sequence. */
export function motion(step: number, kind: MotionKind, span = 1) {
  return {
    'data-step': step,
    'data-motion': kind,
    ...(span > 1 ? { 'data-span': span } : {}),
  }
}
