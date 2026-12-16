import { DEFAULT_SITE_SETTINGS, type EnquiryContext } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MobileActionBar } from './Contact'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function mockRect(el: Element, top: number, bottom: number, height = bottom - top) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    top,
    bottom,
    left: 0,
    right: 390,
    width: 390,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect)
}

const SETTINGS = {
  ...DEFAULT_SITE_SETTINGS,
  email: 'sales@example.com',
  whatsappNumber: '+441234567890',
}

const ENQUIRY: EnquiryContext = {
  productName: 'Velocity Tee',
  productCode: 'N001',
  colourName: 'Wine',
}

const GARMENT = { productSlug: 'n001', colourSlug: 'wine' }

let host: HTMLDivElement
let root: Root
let scrollBySpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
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

describe('MobileActionBar — focus clearance behind fixed .action-bar (WCAG 2.2 SC 2.4.11 / 2.4.12)', () => {
  it('scrolls down when an external focused control overlaps .action-bar, and stops on unmount', () => {
    act(() =>
      root.render(<MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />),
    )
    const bar = host.querySelector('aside.action-bar') as HTMLElement
    mockRect(bar, 772, 844)

    const button = document.createElement('button')
    host.append(button)
    mockRect(button, 780, 824)

    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(scrollBySpy).toHaveBeenCalledWith({ top: 68, behavior: 'instant' })

    scrollBySpy.mockClear()
    act(() => root.render(<div />))
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(scrollBySpy).not.toHaveBeenCalled()
  })

  it('caps downward scroll using .notch-shell bottom edge as topInset', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 520 })
    act(() =>
      root.render(<MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />),
    )
    const bar = host.querySelector('aside.action-bar') as HTMLElement
    mockRect(bar, 448, 520)

    const header = document.createElement('header')
    header.className = 'notch-shell'
    host.append(header)
    mockRect(header, 0, 60)

    const tallControl = document.createElement('button')
    host.append(tallControl)
    mockRect(tallControl, 68, 452)

    tallControl.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(scrollBySpy).toHaveBeenCalledWith({ top: 8, behavior: 'instant' })
  })

  it('skips controls inside .action-bar, #viewer-top, #main-content, and hidden or tucked bars', () => {
    act(() =>
      root.render(<MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />),
    )
    const bar = host.querySelector('aside.action-bar') as HTMLElement
    mockRect(bar, 772, 844)

    // Inside bar
    const innerLink = bar.querySelector('a') as HTMLElement
    mockRect(innerLink, 780, 828)
    innerLink.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    // Programmatic handoff targets
    const top = document.createElement('div')
    top.id = 'viewer-top'
    host.append(top)
    mockRect(top, 780, 824)
    top.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    const main = document.createElement('main')
    main.id = 'main-content'
    host.append(main)
    mockRect(main, 780, 824)
    main.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    // Tucked bar
    bar.setAttribute('data-tucked', '')
    const external = document.createElement('button')
    host.append(external)
    mockRect(external, 780, 824)
    external.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    // Hidden bar
    bar.removeAttribute('data-tucked')
    bar.style.display = 'none'
    external.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    expect(scrollBySpy).not.toHaveBeenCalled()
  })
})
