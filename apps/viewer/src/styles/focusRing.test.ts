import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SITE_SETTINGS, type EnquiryContext } from '@run-apparel/shared'
import { act, createElement } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContactSection, MobileActionBar, StageContact } from '../components/Contact'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The shared keyboard-focus rule (packages/ui audit, 2026-10-21), read as text. An outline
 * already follows the element's own corners (MDN, outline), so a `border-radius` in this rule
 * never shaped the ring: it reshaped the FOCUSED ELEMENT. Until 2026-10-21 it held a 6px
 * `--radius-chip`, and a filled box with no radius of its own (the skip link) took rounded
 * corners only while focused. The rendered check is the website's e2e/focusRing.spec.ts, which
 * compares every focusable element's corners at rest and in focus.
 */

const REPO = join(import.meta.dirname, '..', '..', '..', '..')
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))

const BASE = stripComments(readFileSync(join(REPO, 'packages/ui/src/base.css'), 'utf8'))

/** Every rule whose selector list is exactly the bare `:focus-visible`, as its declaration blocks. */
function sharedFocusRules(css: string): string[] {
  return [...css.matchAll(/(?:^|\})\s*:focus-visible\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '')
}

/** Every declaration block for `.btn--action-glow` (at top level or inside an @media block). */
function actionGlowRules(css: string): string[] {
  return [
    ...css.matchAll(
      /(?:^|[{}])\s*(?::root(?:\[[^\]]+\]|:not\(\[[^\]]+\]\))\s+)?\.btn--action-glow(?::not\(:focus-visible\))?\s*\{([^}]*)\}/g,
    ),
  ].map((m) => m[1] ?? '')
}

/** Every declaration block for `.btn--action-glow:focus-visible`. */
function actionGlowFocusRules(css: string): string[] {
  return [...css.matchAll(/(?:^|[{}])\s*\.btn--action-glow:focus-visible\s*\{([^}]*)\}/g)].map(
    (m) => m[1] ?? '',
  )
}

/** The body of `@keyframes action-glow-pulse { ... }`, supporting nested stop blocks. */
function actionGlowKeyframes(css: string): string {
  const start = css.search(/@keyframes\s+action-glow-pulse\s*\{/)
  if (start === -1) return ''
  const open = css.indexOf('{', start)
  let depth = 0
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1
    else if (css[i] === '}') {
      depth -= 1
      if (depth === 0) return css.slice(open + 1, i)
    }
  }
  return ''
}

/** Every `.btn--action-glow` block inside `@media (prefers-reduced-motion: reduce)`. */
function reducedMotionActionGlowRules(css: string): string[] {
  const blocks: string[] = []
  const re = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/g
  for (const match of css.matchAll(re)) {
    const open = css.indexOf('{', match.index)
    let depth = 0
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1
      else if (css[i] === '}') {
        depth -= 1
        if (depth === 0) {
          const mediaBody = css.slice(open + 1, i)
          blocks.push(...actionGlowRules(mediaBody))
          break
        }
      }
    }
  }
  return blocks
}

/** The property names a declaration block sets. */
const properties = (block: string) =>
  block
    .split(';')
    .map((d) => d.split(':')[0]?.trim() ?? '')
    .filter(Boolean)

/** All property names across nested blocks (e.g. inside @keyframes). */
const keyframeProperties = (body: string) =>
  [...body.matchAll(/\{([^}]*)\}/g)].flatMap((m) => properties(m[1] ?? ''))

describe('the shared :focus-visible rule', () => {
  const rules = sharedFocusRules(BASE)

  it('exists once in base.css', () => {
    expect(rules).toHaveLength(1)
  })

  it('draws the 2px solid ring at a 2px offset', () => {
    const block = rules[0] ?? ''
    expect(block).toMatch(/outline:\s*2px solid var\(--focus-ring\);/)
    expect(block).toMatch(/outline-offset:\s*2px;/)
  })

  it('sets no radius, so the ring takes each element its own corners', () => {
    const radii = properties(rules[0] ?? '').filter((p) => /radius/.test(p))
    expect(radii).toEqual([])
  })

  // Negative control: the check above must see the line that shipped until 2026-10-21.
  it('would catch the radius line coming back', () => {
    const planted = BASE.replace(
      /(:focus-visible\s*\{)/,
      '$1\n  border-radius: var(--radius-chip);',
    )
    const radii = properties(sharedFocusRules(planted)[0] ?? '').filter((p) => /radius/.test(p))
    expect(radii).toContain('border-radius')
  })
})

describe('.btn--action-glow decoupled from :focus-visible outline', () => {
  it('never declares outline or outline-offset in .btn--action-glow rules', () => {
    const rules = actionGlowRules(BASE)
    expect(rules.length).toBeGreaterThanOrEqual(2)
    const outlineProps = rules.flatMap((block) =>
      properties(block).filter((p) => p === 'outline' || p === 'outline-offset'),
    )
    expect(outlineProps).toEqual([])
  })

  it('never declares outline or outline-offset in @keyframes action-glow-pulse', () => {
    const body = actionGlowKeyframes(BASE)
    expect(body).not.toBe('')
    const outlineProps = keyframeProperties(body).filter(
      (p) => p === 'outline' || p === 'outline-offset',
    )
    expect(outlineProps).toEqual([])
    expect(body).toMatch(/box-shadow:/)
    expect(body).toMatch(/var\(--glow\)/)
    expect(body).toMatch(/color-mix\(in srgb,\s*var\(--btn-primary-bg\)/)
  })

  it('keeps a static box-shadow halo without outline under prefers-reduced-motion: reduce', () => {
    const reducedRules = reducedMotionActionGlowRules(BASE)
    expect(reducedRules).toHaveLength(1)
    const block = reducedRules[0] ?? ''
    expect(block).toMatch(/animation:\s*none;/)
    expect(block).toMatch(/box-shadow:/)
    expect(properties(block).filter((p) => p === 'outline' || p === 'outline-offset')).toEqual([])
  })

  it('stops the glow on .btn--action-glow:focus-visible so :focus-visible outline shows cleanly', () => {
    const focusRules = actionGlowFocusRules(BASE)
    expect(focusRules).toHaveLength(1)
    const block = focusRules[0] ?? ''
    expect(block).toMatch(/animation:\s*none;/)
    expect(block).toMatch(/box-shadow:\s*none;/)
    expect(properties(block).filter((p) => p === 'outline' || p === 'outline-offset')).toEqual([])
  })

  // Negative controls: the checks above must catch the WCAG 2.4.7 / F78 regression if reintroduced.
  it('would catch outline returning to .btn--action-glow', () => {
    const planted = BASE.replace(
      /(\.btn--action-glow\s*\{)/,
      '$1\n  outline: 2px solid var(--focus-ring);\n  outline-offset: 2px;',
    )
    const outlineProps = actionGlowRules(planted).flatMap((block) =>
      properties(block).filter((p) => p === 'outline' || p === 'outline-offset'),
    )
    expect(outlineProps).toContain('outline')
    expect(outlineProps).toContain('outline-offset')
  })

  it('would catch outline-offset returning to @keyframes action-glow-pulse', () => {
    const planted = BASE.replace(/(0%,\s*100%\s*\{)/, '$1\n    outline-offset: 1px;')
    const outlineProps = keyframeProperties(actionGlowKeyframes(planted)).filter(
      (p) => p === 'outline' || p === 'outline-offset',
    )
    expect(outlineProps).toContain('outline-offset')
  })
})

describe('glowing contact buttons keyboard focus visibility', () => {
  const SETTINGS = {
    ...DEFAULT_SITE_SETTINGS,
    email: 'hello@wear-run.com',
    whatsappNumber: '923001234567',
  }
  const ENQUIRY: EnquiryContext = {
    productCode: 'N001',
    productName: 'Classic Track Jacket',
    colourName: 'Wine',
  }
  const GARMENT = { productSlug: 'n001', colourSlug: 'wine' }

  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  for (const reducedMotion of [false, true]) {
    const modeLabel = reducedMotion ? 'prefers-reduced-motion: reduce' : 'default motion'

    it(`focuses glowing Contact buttons cleanly under ${modeLabel}`, () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: reducedMotion && query.includes('prefers-reduced-motion: reduce'),
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => false,
      }))

      act(() => {
        root.render(
          createElement(
            'div',
            null,
            createElement(ContactSection, {
              settings: SETTINGS,
              enquiry: ENQUIRY,
              garment: GARMENT,
              actionGlow: true,
            }),
            createElement(StageContact, {
              settings: SETTINGS,
              enquiry: ENQUIRY,
              garment: GARMENT,
              actionGlow: true,
            }),
            createElement(MobileActionBar, {
              settings: SETTINGS,
              enquiry: ENQUIRY,
              garment: GARMENT,
              actionGlow: true,
            }),
          ),
        )
      })

      const glowingButtons = [...host.querySelectorAll<HTMLAnchorElement>('a.btn--action-glow')]
      expect(glowingButtons).toHaveLength(3)

      for (const button of glowingButtons) {
        button.focus()
        expect(document.activeElement).toBe(button)
        // No inline outline override that would mask the shared :focus-visible ring.
        expect(button.style.outline).toBe('')
        expect(button.style.outlineOffset).toBe('')
      }

      // Under both default and reduced-motion modes, resting .btn--action-glow rules never
      // claim outline, while :focus-visible owns the 2px solid focus ring and pauses the glow.
      const applicableGlowBlocks = reducedMotion
        ? reducedMotionActionGlowRules(BASE)
        : actionGlowRules(BASE)
      expect(
        applicableGlowBlocks.flatMap((block) =>
          properties(block).filter((p) => p === 'outline' || p === 'outline-offset'),
        ),
      ).toEqual([])
      expect(sharedFocusRules(BASE)[0]).toMatch(/outline:\s*2px solid var\(--focus-ring\);/)
      expect(actionGlowFocusRules(BASE)[0]).toMatch(/box-shadow:\s*none;/)
    })
  }
})
