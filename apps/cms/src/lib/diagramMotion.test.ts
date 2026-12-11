import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DRAWINGS } from '../components/site/GuideDiagrams'
import {
  AUTO_MOTION_LIMIT_MS,
  isMotionKind,
  keyframesFor,
  MAX_STEPS,
  MOTION_KINDS,
  sequenceMs,
} from './diagramMotion'
import type { GuideDiagram } from './guides'

/** `--slow` in packages/ui/src/tokens.css: one step of a diagram's sequence. */
const SLOW_MS = 800

type Stepped = { step: number; span: number; kind: string; tag: string; className: string }

/** Every stepped element one panel draws, read from its markup as a browser would get it. */
function stepped(diagram: GuideDiagram, key: string): Stepped[] {
  const draw = DRAWINGS[diagram][key]
  if (!draw) throw new Error(`no drawing for ${diagram} ${key}`)
  const html = renderToStaticMarkup(draw() as ReactElement)
  return [...html.matchAll(/<(\w+)\s([^>]*data-step="(\d+)"[^>]*)>/g)].map((match) => {
    const attributes = match[2] ?? ''
    return {
      tag: match[1] ?? '',
      step: Number(match[3]),
      span: Number(/data-span="(\d+)"/.exec(attributes)?.[1] ?? 1),
      kind: /data-motion="([^"]+)"/.exec(attributes)?.[1] ?? '',
      className: /class="([^"]+)"/.exec(attributes)?.[1] ?? '',
    }
  })
}

const panels = (Object.keys(DRAWINGS) as GuideDiagram[]).flatMap((diagram) =>
  Object.keys(DRAWINGS[diagram]).map((key) => [diagram, key] as const),
)

describe('every diagram panel shows how it is made, in steps', () => {
  it('covers all 25 panels', () => {
    expect(panels).toHaveLength(25)
  })

  it.each(panels)('%s %s moves, in known kinds of motion', (diagram, key) => {
    const parts = stepped(diagram, key)
    expect(parts.length).toBeGreaterThan(0)
    for (const part of parts) expect(MOTION_KINDS).toContain(part.kind)
  })

  it.each(panels)('%s %s starts at step 1 and skips none', (diagram, key) => {
    const steps = [...new Set(stepped(diagram, key).map((part) => part.step))].sort()
    expect(steps[0]).toBe(1)
    steps.forEach((step, index) => {
      expect(step).toBe(index + 1)
    })
  })

  // WCAG 2.2, 2.2.2: motion that starts by itself needs a pause control past five seconds.
  it.each(panels)('%s %s ends within three steps, under five seconds', (diagram, key) => {
    const total = sequenceMs(stepped(diagram, key), SLOW_MS)
    expect(total).toBeLessThanOrEqual(MAX_STEPS * SLOW_MS)
    expect(total).toBeLessThan(AUTO_MOTION_LIMIT_MS)
  })

  it.each(panels)('%s %s draws only lines it can measure', (diagram, key) => {
    for (const part of stepped(diagram, key).filter((part) => part.kind === 'draw')) {
      expect(['path', 'line', 'polyline']).toContain(part.tag)
    }
  })

  // The thread the machine lays first is the needle's: in every stitch panel, a needle thread starts
  // at step 1 and no other thread starts before it.
  it.each(Object.keys(DRAWINGS['stitch-classes']))(
    'stitch %s lays its needle thread first',
    (key) => {
      const parts = stepped('stitch-classes', key)
      const needle = Math.min(
        ...parts.filter((part) => part.className === 'gd__needle').map((part) => part.step),
      )
      const others = parts.filter((part) => part.className === 'gd__other').map((part) => part.step)
      expect(needle).toBe(1)
      for (const step of others) expect(step).toBeGreaterThan(needle)
    },
  )

  // A seam's needle line comes after the layers it passes through.
  it.each(Object.keys(DRAWINGS['seam-classes']))('seam %s sews after its layers lie', (key) => {
    const parts = stepped('seam-classes', key)
    const sewn = Math.min(
      ...parts.filter((part) => part.className === 'gd__pass').map((part) => part.step),
    )
    const laid = Math.max(
      ...parts.filter((part) => part.className === 'gd__ply').map((part) => part.step),
    )
    expect(sewn).toBeGreaterThan(laid)
  })
})

describe('each motion ends on the drawing', () => {
  it.each(MOTION_KINDS)('%s ends where the drawing is', (kind) => {
    const frames = keyframesFor(kind, { length: 120, from: 'rgb(1, 1, 1)', to: 'rgb(2, 2, 2)' })
    const last = frames.at(-1) ?? {}
    if ('opacity' in last) expect(last.opacity).toBe(1)
    if ('transform' in last) expect(last.transform).toMatch(/^(translateY\(0\)|scaleY\(1\))$/)
    if ('strokeDashoffset' in last) expect(last.strokeDashoffset).toBe('0')
    if ('fill' in last) expect(last.fill).toBe('rgb(2, 2, 2)')
  })

  it('knows only its own kinds', () => {
    expect(isMotionKind('draw')).toBe(true)
    expect(isMotionKind('spin')).toBe(false)
    expect(isMotionKind(undefined)).toBe(false)
  })
})
