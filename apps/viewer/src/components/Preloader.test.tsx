import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { Preloader } from './Preloader'

const reduced = vi.hoisted(() => ({ value: false }))
vi.mock('../lib/capabilities', () => ({
  prefersReducedMotion: () => reduced.value,
}))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * ⚠️ WHY THIS FILE EXISTS. `Preloader` had no test of any kind, and shipped two
 * defects that no gate in the repo could see.
 *
 * 1. Under `prefers-reduced-motion: reduce` it returned `null`. `App` renders
 *    `{preloader}` beside `<div className="page" aria-hidden="true" />` while
 *    loading, so the ENTIRE output for such a visitor was one empty div marked
 *    hidden from assistive technology — a blank page for the ~2 s data fetch, and
 *    silence for a screen reader. `docs/DESIGN.md` §5 calls that inversion "the
 *    single most load-bearing line in the motion layer": the preference removes
 *    the MOTION, not the CONTENT. The rule was written about CSS, and this
 *    inversion was in JS, which is why it was missed.
 * 2. The `N°XXX` counter was a rAF-driven curve unrelated to any real work, inside
 *    a `role="status"` region. role=status implies aria-live=polite AND
 *    aria-atomic=true, so every one of its ~90 distinct values in the first 1.7 s
 *    re-announced the whole panel.
 *
 * e2e cannot cover either: `navigator.webdriver` is true under Playwright, which
 * takes the same early-return branch. So this is the only level at which the
 * reduced-motion branch is reachable at all.
 */

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  reduced.value = false
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

const render = (props: { done: boolean; onExited: () => void }) => {
  act(() => root.render(<Preloader {...props} />))
}

describe('Preloader on a Russian page', () => {
  // "PREPARING…" was typed into the component, so it flashed in English (Stitch, 23 Dec 2026).
  it('shows no English word', () => {
    window.history.pushState({}, '', '/ru/products/n001/wine')
    registerRussian(RU_PACK)
    try {
      render({ done: false, onExited: () => {} })
      expect(container.querySelector('.preloader__status')?.textContent).toBe('ГОТОВИМ…')
      expect(container.textContent?.replaceAll('3D', '')).not.toMatch(/[A-Za-z]/)
    } finally {
      window.history.pushState({}, '', '/')
      registerRussian(null)
    }
  })
})

describe('Preloader under reduced motion', () => {
  it('still renders something a visitor can see and a screen reader can announce', () => {
    reduced.value = true
    render({ done: false, onExited: () => {} })

    // The regression: this was `null`, so the app rendered a single empty
    // aria-hidden div for the whole data fetch.
    expect(container.textContent?.trim()).not.toBe('')

    /**
     * ⚠️ THE MECHANISM CHANGED ON 2026-08-14; THE REQUIREMENT DID NOT.
     *
     * This used to assert `[role="status"]`, which the overlay carried along with
     * `aria-label="Loading product reference"`. Neither did what it read like. A
     * live region announces its CONTENTS when they CHANGE, and nothing inside
     * this overlay ever changes — so the region had nothing to say. `aria-label`
     * NAMES a region; it is not an announcement, and it was never spoken.
     *
     * Meanwhile App renders the whole document `aria-hidden` behind this overlay,
     * so the net result was silence for the 1.77–2.27s the CMS fetch takes.
     *
     * A plain, visually-hidden sentence in the normal reading order is what
     * actually reaches a screen-reader user. Asserting THAT is asserting the
     * requirement rather than the implementation that failed to meet it.
     */
    const spoken = container.querySelector('.visually-hidden')
    expect(spoken, 'nothing in the overlay is perceivable to a screen reader').not.toBeNull()
    expect(spoken?.textContent).toMatch(/loading the product reference/i)
  })

  it('names what is happening rather than showing a bare number', () => {
    reduced.value = true
    render({ done: false, onExited: () => {} })
    // "PREPARING…" since 2026-08-14. It said "PREPARING REFERENCE…" while
    // <Stage> said "LOADING REFERENCE" for a different and much longer event, so
    // one noun stood for two operations seconds apart. Stage now names the 3D
    // model; this covers the data fetch and names nothing, which is the honest
    // option. The assertion that matters is that it says SOMETHING, not a number.
    expect(container.textContent).toMatch(/preparing/i)
    expect(container.textContent).not.toMatch(/\d+%/)
  })

  it('still hands control to the app once loading finishes', () => {
    // The one thing the old early-return got right, and easy to lose while fixing
    // the rest: if `onExited` never fires, `App` keeps the overlay mounted forever.
    reduced.value = true
    const onExited = vi.fn()
    render({ done: true, onExited })
    expect(onExited).toHaveBeenCalled()
  })

  it('hands control immediately on coarse-pointer mobile without 400 ms dwell or 800 ms wipe', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('coarse'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const onExited = vi.fn()
    render({ done: true, onExited })
    expect(onExited).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})

describe('Preloader progress reporting', () => {
  it('shows no invented percentage', () => {
    // The counter climbed to 90 on a timer while the 27 MB garment had not even
    // begun to download. Any digit-bearing "N°NNN" or "NN%" in this component is
    // a number the visitor will read as progress, so there must be none — the
    // real figures belong to the stage readout, which counts actual bytes.
    render({ done: false, onExited: () => {} })
    expect(container.textContent ?? '').not.toMatch(/N°\s*\d/i)
    expect(container.textContent ?? '').not.toMatch(/\d+\s*%/)
  })
})

describe('Preloader timing for PostHog (12 Nov 2026, F3)', () => {
  it('reports how long it covered the page when it starts to leave, after Accept only', () => {
    vi.useFakeTimers()
    const seen: Array<[string, Record<string, unknown>]> = []
    const w = window as unknown as { posthog?: unknown; runTrackersStarted?: boolean }
    w.posthog = {
      capture: (name: string, props: Record<string, unknown>) => seen.push([name, props]),
    }
    w.runTrackersStarted = true
    render({ done: false, onExited: () => {} })
    act(() => vi.advanceTimersByTime(1200))
    render({ done: true, onExited: () => {} })
    act(() => vi.advanceTimersByTime(10))
    expect(seen).toHaveLength(1)
    expect(seen[0]?.[0]).toBe('loader_timing')
    expect(seen[0]?.[1]).toMatchObject({ loader: 'garment_opening', reason: 'ready' })
    delete w.posthog
    delete w.runTrackersStarted
    vi.useRealTimers()
  })
})
