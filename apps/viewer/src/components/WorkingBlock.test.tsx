import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRussian } from '../lib/locale'
import { MOTION_REST_AFTER_MS } from '../lib/motion'
import { RU_PACK } from '../lib/ru'
import { MOBILE_HD_SHORTCUT_AFTER_MS, WorkingBlock } from './WorkingBlock'

/**
 * The 3D download block (12 Nov 2026, loader fixes C1 and C2). On a slow line the woven mark looped
 * for 16 s and more beside a page people can use, and WCAG 2.2 SC 2.2.2 asks motion over five
 * seconds next to other content to stop; the owner chose "rest after 5 s". And a screen reader can
 * now ask for the download's share at any moment, from the browser's own progress bar.
 */
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

function draw(props: Partial<Parameters<typeof WorkingBlock>[0]> = {}) {
  act(() => {
    root.render(
      <WorkingBlock
        phase="downloading"
        percent={42}
        bytesLoaded={4_200_000}
        bytesTotal={10_000_000}
        reduceMotion={false}
        retryNote={null}
        {...props}
      />,
    )
  })
}

const block = () => host.querySelector('.working') as HTMLElement

describe('the woven mark rests after five seconds (C1)', () => {
  it('weaves from one second and is still weaving just before five seconds more', () => {
    draw()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    act(() => {
      vi.advanceTimersByTime(MOTION_REST_AFTER_MS - 100)
    })
    expect(block().classList.contains('working--rest')).toBe(false)
  })

  it('rests once it has woven for five seconds, while the numbers keep updating', () => {
    draw()
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    act(() => {
      vi.advanceTimersByTime(MOTION_REST_AFTER_MS)
    })
    expect(block().classList.contains('working--rest')).toBe(true)
    draw({ percent: 77 })
    expect(host.querySelector('.working__pct')?.textContent).toBe('77%')
  })
})

/**
 * The bar's sweep rests with the mark (audit 2026-11-28, WCAG 2.2.2). The mark rested after five
 * seconds since C1, but the bar under it ran the same `pick-loop` with `infinite` and nothing
 * stopped it: the audit found it still sweeping. It now moves only while the mark does, from one
 * second to six, and then shows what a reduced-motion visitor sees.
 */
describe('the bar sweeps only while the mark weaves (WCAG 2.2.2)', () => {
  const sweeping = () => host.querySelector('.stage__loading-bar--indeterminate') !== null
  for (const [label, props] of [
    ['while the file is being prepared', { phase: 'preparing' as const }],
    ['before the first byte arrives', { bytesLoaded: 0, percent: 0 }],
  ] as const) {
    it(`${label}: sweeps after one second, rests five seconds later`, () => {
      draw(props)
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      act(() => {
        vi.advanceTimersByTime(MOTION_REST_AFTER_MS - 100)
      })
      expect(sweeping(), 'the sweep never started, so the rest below proves nothing').toBe(true)
      act(() => {
        vi.advanceTimersByTime(100)
      })
      expect(sweeping(), 'the bar is still sweeping after the mark rested').toBe(false)
    })
  }
})

describe('the browser\x27s own progress bar, for assistive technology (C2)', () => {
  it('carries the download share and a name, outside the hidden block', () => {
    draw({ percent: 42 })
    const bar = host.querySelector('progress') as HTMLProgressElement
    expect(bar).not.toBeNull()
    expect(bar.max).toBe(100)
    expect(bar.value).toBe(42)
    expect(bar.getAttribute('aria-label')).toBe('3D model download')
    expect(bar.closest('[aria-hidden="true"]')).toBeNull()
  })

  it('has no value while the model is being prepared, so it reads as working', () => {
    draw({ phase: 'preparing', percent: 100 })
    expect((host.querySelector('progress') as HTMLProgressElement).hasAttribute('value')).toBe(
      false,
    )
  })
})

describe('3D download timing for PostHog (12 Nov 2026, F3)', () => {
  it('reports unmount by default when no exitReasonRef is provided, never ended', () => {
    const seen: Array<[string, Record<string, unknown>]> = []
    const w = window as unknown as { posthog?: unknown; runTrackersStarted?: boolean }
    w.posthog = {
      capture: (name: string, props: Record<string, unknown>) => seen.push([name, props]),
    }
    w.runTrackersStarted = true
    draw()
    act(() => root.render(null))
    expect(seen).toHaveLength(1)
    expect(seen[0]?.[0]).toBe('loader_timing')
    expect(seen[0]?.[1]).toMatchObject({ loader: 'model_3d', reason: 'unmount' })
    expect(seen[0]?.[1]?.reason).not.toBe('ended')
    delete w.posthog
    delete w.runTrackersStarted
  })

  for (const reason of ['ready', 'fallback', 'hd_toggle', 'unmount'] as const) {
    it(`reports ${reason} from exitReasonRef when unmounting`, () => {
      const seen: Array<[string, Record<string, unknown>]> = []
      const w = window as unknown as { posthog?: unknown; runTrackersStarted?: boolean }
      w.posthog = {
        capture: (name: string, props: Record<string, unknown>) => seen.push([name, props]),
      }
      w.runTrackersStarted = true
      const exitReasonRef = { current: 'unmount' as 'ready' | 'fallback' | 'hd_toggle' | 'unmount' }
      draw({ exitReasonRef })
      exitReasonRef.current = reason
      act(() => root.render(null))
      expect(seen).toHaveLength(1)
      expect(seen[0]?.[1]).toMatchObject({ loader: 'model_3d', reason })
      expect(seen[0]?.[1]?.reason).not.toBe('ended')
      delete w.posthog
      delete w.runTrackersStarted
    })
  }
})

describe('localized 3D view suffix in the loader title', () => {
  afterEach(() => {
    registerRussian(null)
    window.history.replaceState({}, '', '/')
  })

  it('shows the English suffix on English garment pages', () => {
    window.history.replaceState({}, '', '/products/rxps/wine')
    draw({ phase: 'downloading' })
    const spans = host.querySelectorAll('.stage__loading-title > span')
    expect(spans).toHaveLength(2)
    expect(spans[0]?.textContent).toBe('Working')
    expect(spans[1]?.textContent).toBe(' · 3D view')
  })

  it('shows the Russian suffix on Russian garment pages with one text node per span', () => {
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    draw({ phase: 'downloading' })
    const spans = host.querySelectorAll('.stage__loading-title > span')
    expect(spans).toHaveLength(2)
    expect(spans[0]?.textContent).toBe('Загрузка')
    expect(spans[1]?.textContent).toBe(' · 3D-просмотр')
    expect(host.querySelector('.stage__loading-title')?.textContent).not.toContain('3D view')

    draw({ phase: 'preparing' })
    const prepSpans = host.querySelectorAll('.stage__loading-title > span')
    expect(prepSpans[0]?.textContent).toBe('Подготовка')
    expect(prepSpans[1]?.textContent).toBe(' · 3D-просмотр')
  })
})

describe('tap feedback during loading', () => {
  it('highlights the block and shows the localized cue when tapCue is active', () => {
    draw({ tapCue: false })
    expect(block().classList.contains('working--ack')).toBe(false)
    expect(host.querySelector('.stage__loading-detail')).toBeNull()

    draw({ tapCue: true })
    expect(block().classList.contains('working--ack')).toBe(true)
    expect(block().getAttribute('data-tap-cue')).toBe('true')
    expect(host.querySelector('.stage__loading-detail')?.textContent).toBe(
      'LOADING 3D — READY IN A MOMENT',
    )
  })

  it('keeps retryNote visible when both retryNote and tapCue are present', () => {
    draw({ tapCue: true, retryNote: 'DOWNLOAD STOPPED · TRYING AGAIN (2 OF 3)' })
    expect(block().classList.contains('working--ack')).toBe(true)
    expect(host.querySelector('.stage__loading-detail')?.textContent).toBe(
      'DOWNLOAD STOPPED · TRYING AGAIN (2 OF 3)',
    )
  })
})

describe('mobile HD studio render shortcut after 2.5 s', () => {
  afterEach(() => {
    registerRussian(null)
    window.history.replaceState({}, '', '/')
  })

  it('surfaces an accessible HD shortcut after 2.5 s when onShowHd is provided and invokes it on click', () => {
    const onShowHd = vi.fn()
    draw({ onShowHd })
    act(() => {
      vi.advanceTimersByTime(MOBILE_HD_SHORTCUT_AFTER_MS - 100)
    })
    expect(host.querySelector('.working__hd-shortcut')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(100)
    })
    const btn = host.querySelector('.working__hd-shortcut') as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    expect(btn?.textContent).toBe('VIEW HD IMAGE')
    expect(btn?.closest('[aria-hidden="true"]')).toBeNull()

    act(() => {
      btn?.click()
    })
    expect(onShowHd).toHaveBeenCalledTimes(1)
  })

  it('never renders the shortcut when onShowHd is omitted', () => {
    draw({ onShowHd: undefined })
    act(() => {
      vi.advanceTimersByTime(MOBILE_HD_SHORTCUT_AFTER_MS + 1000)
    })
    expect(host.querySelector('.working__hd-shortcut')).toBeNull()
  })

  it('uses localized Russian copy on Russian garment pages', () => {
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    draw({ onShowHd: vi.fn() })
    act(() => {
      vi.advanceTimersByTime(MOBILE_HD_SHORTCUT_AFTER_MS)
    })
    expect(host.querySelector('.working__hd-shortcut')?.textContent).toBe('СМОТРЕТЬ HD РЕНДЕР')
  })
})
