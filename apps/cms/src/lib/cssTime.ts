/**
 * A CSS time read from a custom property, in milliseconds.
 *
 * ⚠️ THE BUILT STYLESHEET WRITES SECONDS. `tokens.css` says `--slow: 800ms` and `--showpiece: 1400ms`,
 * but the CSS the site serves has them minified to `.8s` and `1.4s` (read live on wear-run.com and in
 * the local build, 10 Dec 2026), so `Number.parseFloat` of the value gives 0.8 and 1.4: a motion
 * meant to take 800ms took 0.8ms (found building the diagrams' motion, `DiagramMotion.tsx`). Read the
 * unit, never assume it.
 */
export function cssTimeMs(value: string, fallback: number): number {
  const match = /^\s*(-?\d*\.?\d+)\s*(ms|s)\s*$/i.exec(value)
  if (!match) return fallback
  const amount = Number(match[1]) * (match[2]?.toLowerCase() === 's' ? 1000 : 1)
  return Number.isFinite(amount) && amount > 0 ? amount : fallback
}
