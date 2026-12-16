import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Header } from './Header'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function mockRect(el: Element, top: number, bottom: number, height = bottom - top) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    top,
    bottom,
    left: 0,
    right: 320,
    width: 320,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect)
}

let host: HTMLDivElement
let root: Root
let scrollBySpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  scrollBySpy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('Header — focus clearance behind sticky .notch-shell (WCAG 2.2 SC 2.4.11 / 2.4.12)', () => {
  it('scrolls up when an external focused control overlaps .notch-shell, and stops on unmount', () => {
    act(() => root.render(<Header wordmark="RUN APPAREL" />))
    const shell = host.querySelector('header.notch-shell') as HTMLElement
    mockRect(shell, 0, 60)

    const button = document.createElement('button')
    host.append(button)
    mockRect(button, 20, 64)

    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(scrollBySpy).toHaveBeenCalledWith({ top: -56, behavior: 'instant' })

    scrollBySpy.mockClear()
    act(() => root.render(<div />))
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(scrollBySpy).not.toHaveBeenCalled()
  })

  it('caps upward scroll against a visible untucked .action-bar', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 520 })
    act(() => root.render(<Header wordmark="RUN APPAREL" />))
    const shell = host.querySelector('header.notch-shell') as HTMLElement
    mockRect(shell, 0, 60)

    const bar = document.createElement('aside')
    bar.className = 'action-bar'
    host.append(bar)
    mockRect(bar, 448, 520)

    const tallControl = document.createElement('button')
    host.append(tallControl)
    mockRect(tallControl, 56, 440)

    tallControl.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(scrollBySpy).toHaveBeenCalledWith({ top: -8, behavior: 'instant' })
  })

  it('ignores controls inside .notch-shell, skip-link, #viewer-top, #main-content, and hidden header', () => {
    act(() => root.render(<Header wordmark="RUN APPAREL" />))
    const shell = host.querySelector('header.notch-shell') as HTMLElement
    mockRect(shell, 0, 60)

    // Inside header
    const wordmark = shell.querySelector('a.notch__wordmark') as HTMLElement
    mockRect(wordmark, 10, 54)
    wordmark.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    // Skip link
    const skip = document.createElement('a')
    skip.className = 'skip-link'
    host.append(skip)
    mockRect(skip, 0, 44)
    skip.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    // Programmatic handoff targets
    const top = document.createElement('div')
    top.id = 'viewer-top'
    host.append(top)
    mockRect(top, 0, 44)
    top.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    const main = document.createElement('main')
    main.id = 'main-content'
    host.append(main)
    mockRect(main, 0, 44)
    main.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    // Hidden header
    shell.style.visibility = 'hidden'
    const external = document.createElement('button')
    host.append(external)
    mockRect(external, 10, 54)
    external.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    expect(scrollBySpy).not.toHaveBeenCalled()
  })
})
