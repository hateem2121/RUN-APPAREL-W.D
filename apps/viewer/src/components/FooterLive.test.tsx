import { publishCursor, resetCursorBus } from '@run-apparel/shared'
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FooterGlow, FooterWordmark } from '@run-apparel/ui/footer-live'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The garment footer's live parts (visual audit VA-31): they follow the website's islands line
 * for line, so these pin the behaviour a visitor sees from each — the light following the cursor
 * ring, and the wordmark refitting.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  resetCursorBus()
})

const render = (node: React.ReactNode) => act(() => root.render(node))

// The clock's tests left with the clock (polish Q42). The website keeps its clock; the rules it
// shows (Sialkot time, open or closed) are tested in packages/shared/src/footerHours.test.ts, and
// the website's footer suite holds the clock's line to the shared template.

describe('FooterGlow', () => {
  // jsdom has no hit-testing; each test says what the point is over.
  const over = (el: () => Element | null) => {
    document.elementFromPoint = () => el()
  }
  afterEach(() => {
    delete (document as unknown as { elementFromPoint?: unknown }).elementFromPoint
  })
  const slab = () => host.querySelector<HTMLElement>('.site-footer__slab')
  const mount = () =>
    render(
      <div className="site-footer__slab">
        <FooterGlow />
        <p className="footer-q">Question</p>
      </div>,
    )

  it('lights the slab from the ring’s point, and switches off when the pointer leaves', () => {
    // jsdom lays nothing out: every box is 0×0 at the origin, so (0, 0) is "inside".
    over(() => host.querySelector('.footer-q'))
    mount()
    act(() => publishCursor({ x: 0, y: 0, placed: true, now: 1000 }))
    expect(slab()?.dataset.glow).toBe('true')
    expect(slab()?.dataset.over).toBe('true')
    expect(slab()?.style.getPropertyValue('--gx')).toBe('0px')

    act(() => publishCursor({ x: 0, y: 0, placed: false, now: 1016 }))
    expect(slab()?.dataset.glow).toBe('false')
  })

  it('stops listening when it leaves the page', () => {
    over(() => null)
    mount()
    act(() => root.unmount())
    root = createRoot(host)
    // A publish after unmount must reach no slab and throw nothing.
    expect(() => publishCursor({ x: 0, y: 0, placed: true, now: 2000 })).not.toThrow()
  })

  it('skips layout reads while off-screen, lights on intersection, and resets on exit', () => {
    vi.useFakeTimers()
    const observed: Element[] = []
    let notify: ((entries: IntersectionObserverEntry[]) => void) | undefined
    let disconnected = false
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          notify = (entries) => callback(entries, this as unknown as IntersectionObserver)
        }
        observe(el: Element) {
          observed.push(el)
        }
        disconnect() {
          disconnected = true
        }
      },
    )

    over(() => host.querySelector('.footer-q'))
    render(
      <div className="site-footer__slab">
        <FooterGlow />
        <p className="footer-q">Question</p>
        <div className="footer-mark" data-lit="false">
          <div className="footer-mark__layer">RUN APPAREL</div>
          <div className="footer-mark__layer footer-mark__layer--lit">RUN APPAREL</div>
        </div>
      </div>,
    )

    const slabEl = slab() as HTMLElement
    const markEl = host.querySelector<HTMLElement>('.footer-mark') as HTMLElement
    expect(observed).toEqual([slabEl])

    const slabRectSpy = vi.spyOn(slabEl, 'getBoundingClientRect')
    const markRectSpy = vi.spyOn(markEl, 'getBoundingClientRect')

    // Pointer moves while footer is off-screen: zero layout reads and no glow writes.
    act(() => publishCursor({ x: 0, y: 0, placed: true, now: 1000 }))
    act(() => publishCursor({ x: 0, y: 0, placed: true, now: 1016 }))
    expect(slabRectSpy).not.toHaveBeenCalled()
    expect(markRectSpy).not.toHaveBeenCalled()
    expect(slabEl.dataset.glow).toBeUndefined()

    // Footer enters viewport: cursorBus replays the last point and activates glow + wordmark.
    act(() => notify?.([{ isIntersecting: true } as IntersectionObserverEntry]))
    expect(slabRectSpy).toHaveBeenCalledTimes(1)
    expect(markRectSpy).toHaveBeenCalledTimes(1)
    expect(slabEl.dataset.glow).toBe('true')
    expect(slabEl.dataset.over).toBe('true')
    expect(markEl.dataset.lit).toBe('true')

    // Move off content to start the 300ms linger timer, then scroll footer off-screen.
    over(() => null)
    act(() => publishCursor({ x: 0, y: 0, placed: true, now: 1050 }))
    expect(slabEl.dataset.over).toBe('true')

    slabRectSpy.mockClear()
    markRectSpy.mockClear()
    act(() => notify?.([{ isIntersecting: false } as IntersectionObserverEntry]))
    expect(slabEl.dataset.glow).toBe('false')
    expect(slabEl.dataset.over).toBe('false')
    expect(markEl.dataset.lit).toBe('false')

    // Advancing past the 300ms linger window and publishing more cursor frames does nothing off-screen.
    act(() => {
      vi.advanceTimersByTime(400)
      publishCursor({ x: 0, y: 0, placed: true, now: 1500 })
    })
    expect(slabRectSpy).not.toHaveBeenCalled()
    expect(markRectSpy).not.toHaveBeenCalled()
    expect(slabEl.dataset.glow).toBe('false')

    act(() => root.unmount())
    root = createRoot(host)
    expect(disconnected).toBe(true)
  })

  it('batches all DOM geometry reads before style and dataset writes inside light()', () => {
    const events: string[] = []
    render(
      <div className="site-footer__slab">
        <FooterGlow />
        <p className="footer-q">Question</p>
        <div className="footer-mark" data-lit="false">
          <div className="footer-mark__layer">RUN APPAREL</div>
          <div className="footer-mark__layer footer-mark__layer--lit">RUN APPAREL</div>
        </div>
      </div>,
    )

    const slabEl = slab() as HTMLElement
    const markEl = host.querySelector<HTMLElement>('.footer-mark') as HTMLElement
    const litEl = host.querySelector<HTMLElement>('.footer-mark__layer--lit') as HTMLElement
    const rect = { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 } as DOMRect

    vi.spyOn(slabEl, 'getBoundingClientRect').mockImplementation(() => {
      events.push('read:slabRect')
      return rect
    })
    vi.spyOn(markEl, 'getBoundingClientRect').mockImplementation(() => {
      events.push('read:markRect')
      return rect
    })
    document.elementFromPoint = () => {
      events.push('read:elementFromPoint')
      return host.querySelector('.footer-q')
    }

    const origSlabSetProp = slabEl.style.setProperty.bind(slabEl.style)
    vi.spyOn(slabEl.style, 'setProperty').mockImplementation((prop, val) => {
      events.push(`write:slabStyle:${prop}`)
      origSlabSetProp(prop, val)
    })
    const origLitSetProp = litEl.style.setProperty.bind(litEl.style)
    vi.spyOn(litEl.style, 'setProperty').mockImplementation((prop, val) => {
      events.push(`write:litStyle:${prop}`)
      origLitSetProp(prop, val)
    })
    const origSlabSetAttr = slabEl.setAttribute.bind(slabEl)
    vi.spyOn(slabEl, 'setAttribute').mockImplementation((name, val) => {
      events.push(`write:slabAttr:${name}`)
      origSlabSetAttr(name, val)
    })
    const origMarkSetAttr = markEl.setAttribute.bind(markEl)
    vi.spyOn(markEl, 'setAttribute').mockImplementation((name, val) => {
      events.push(`write:markAttr:${name}`)
      origMarkSetAttr(name, val)
    })

    act(() => publishCursor({ x: 50, y: 60, placed: true, now: 1000 }))

    const lastReadIndex = Math.max(
      events.lastIndexOf('read:slabRect'),
      events.lastIndexOf('read:elementFromPoint'),
      events.lastIndexOf('read:markRect'),
    )
    const firstWriteIndex = events.findIndex((e) => e.startsWith('write:'))

    expect(events.filter((e) => e.startsWith('read:'))).toEqual([
      'read:slabRect',
      'read:elementFromPoint',
      'read:markRect',
    ])
    expect(firstWriteIndex).toBeGreaterThan(-1)
    expect(lastReadIndex).toBeLessThan(firstWriteIndex)
    expect(slabEl.style.getPropertyValue('--gx')).toBe('50px')
    expect(slabEl.style.getPropertyValue('--gy')).toBe('60px')
    expect(litEl.style.getPropertyValue('--mx')).toBe('50px')
    expect(litEl.style.getPropertyValue('--my')).toBe('60px')
    expect(markEl.dataset.lit).toBe('true')
  })
})

describe('FooterWordmark', () => {
  it('draws the name twice, both hidden from assistive technology', () => {
    render(<FooterWordmark text="RUN APPAREL" />)
    const layers = [...host.querySelectorAll('.footer-mark__layer')]
    expect(layers.map((l) => l.textContent)).toEqual(['RUN APPAREL', 'RUN APPAREL'])
    expect(layers.every((l) => l.getAttribute('aria-hidden') === 'true')).toBe(true)
  })

  it('schedules fitting outside resize delivery, and stops watching when it leaves', () => {
    let frame: FrameRequestCallback | undefined
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const observed: Element[] = []
    let refit = () => {}
    let disconnected = false
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          refit = callback
        }
        observe(el: Element) {
          observed.push(el)
        }
        disconnect() {
          disconnected = true
        }
      },
    )
    render(<FooterWordmark text="RUN APPAREL" />)
    const mark = host.querySelector<HTMLElement>('.footer-mark')
    expect(observed).toEqual([mark])
    if (mark) mark.style.fontSize = '99px'
    act(() => refit())
    // The observer itself must never write layout (the mobile WebKit loop).
    expect(mark?.style.fontSize).toBe('99px')
    expect(frame).toBeTypeOf('function')
    act(() => frame?.(0))
    act(() => root.unmount())
    root = createRoot(host)
    expect(disconnected).toBe(true)
  })
})
