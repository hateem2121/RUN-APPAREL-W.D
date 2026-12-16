import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FAMILY_PAGES } from '../../lib/familyPages'
import { familyInquiryHref } from '../../lib/inquiryForm'

let currentPath = '/products'

vi.mock('next/navigation', () => ({
  usePathname: () => currentPath,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

import {
  attachMobileBarFocusClearance,
  buildMobileWhatsAppHref,
  type FocusClearanceDocument,
  type FocusClearanceElement,
  type FocusClearanceWindow,
  isContactPath,
  isFocusLeavingContainer,
  MobileContactBar,
  resolveActionBarTabIndex,
} from './MobileContactBar'

describe('MobileContactBar helpers', () => {
  it('identifies /contact and /ru/contact as contact routes', () => {
    expect(isContactPath('/contact')).toBe(true)
    expect(isContactPath('/ru/contact')).toBe(true)
    expect(isContactPath('/products')).toBe(false)
    expect(isContactPath('/')).toBe(false)
    expect(isContactPath(null)).toBe(false)
  })

  it('builds a normalized wa.me href with page context', () => {
    const enHref = buildMobileWhatsAppHref('+92-336-1777313', '/products', 'en')
    expect(enHref).toMatch(/^https:\/\/wa\.me\/923361777313\?text=/)
    expect(decodeURIComponent(enHref)).toContain('/products')

    const ruHref = buildMobileWhatsAppHref('+92-336-1777313', '/ru/products', 'ru')
    expect(ruHref).toMatch(/^https:\/\/wa\.me\/923361777313\?text=/)
    expect(decodeURIComponent(ruHref)).toContain('/ru/products')
  })
})

describe('MobileContactBar SSR markup', () => {
  beforeEach(() => {
    currentPath = '/products'
  })

  it('renders an <aside aria-label="Contact"> with WhatsApp us and Start a conversation on English pages', () => {
    const html = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'en' }),
    )
    expect(html).toContain('<aside class="site-action-bar" aria-label="Contact"')
    expect(html).not.toContain('data-tucked')
    expect(html).toContain('href="https://wa.me/923361777313?text=')
    expect(html).toContain('WhatsApp us')
    expect(html).toContain('href="/contact#inquiry"')
    expect(html).toContain('Start a conversation')
  })

  it('renders Russian chrome strings and /ru/contact#inquiry on Russian pages', () => {
    currentPath = '/ru/products'
    const html = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'ru' }),
    )
    expect(html).toContain('<aside class="site-action-bar" aria-label="Контакты"')
    expect(html).not.toContain('data-tucked')
    expect(html).toContain('Написать в WhatsApp')
    expect(html).toContain('href="/ru/contact#inquiry"')
    expect(html).toContain('Обсудить проект')
  })

  it('preserves #inquiry-family-<slug> on all seven buyer landing pages (English and Russian)', () => {
    for (const page of FAMILY_PAGES) {
      const expectedEn = familyInquiryHref(page.familySlug)
      currentPath = page.path
      const enHtml = renderToStaticMarkup(
        createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'en' }),
      )
      expect(enHtml, `EN ${page.path}`).toContain(`href="${expectedEn}"`)

      currentPath = `/ru${page.path}`
      const ruHtml = renderToStaticMarkup(
        createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'ru' }),
      )
      expect(ruHtml, `RU ${page.path}`).toContain(`href="/ru${expectedEn}"`)
    }
  })

  it('sets data-tucked and removes links from tab order on /contact and /ru/contact', () => {
    currentPath = '/contact'
    const enHtml = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'en' }),
    )
    expect(enHtml).toContain('data-tucked=""')
    expect(enHtml.match(/tabindex="-1"/g)).toHaveLength(2)

    currentPath = '/ru/contact'
    const ruHtml = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'ru' }),
    )
    expect(ruHtml).toContain('data-tucked=""')
    expect(ruHtml.match(/tabindex="-1"/g)).toHaveLength(2)
  })

  it('uses CONSENT_VISIBILITY_EVENT instead of a document-wide MutationObserver', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const source = readFileSync(join(import.meta.dirname, 'MobileContactBar.tsx'), 'utf8')
    expect(source).toContain('CONSENT_VISIBILITY_EVENT')
    expect(source).not.toContain('MutationObserver')
  })
})

describe('MobileContactBar focus retention and clearance', () => {
  it('keeps links focusable while internal focus is active and restores tabIndex=-1 after focusout', () => {
    const whatsappLink = {} as unknown as Node
    const contactLink = {} as unknown as Node
    const outsideLink = {} as unknown as Node
    const container = {
      contains: (node: Node | null) => node === whatsappLink || node === contactLink,
    }

    // Untucked: links are always focusable.
    expect(resolveActionBarTabIndex(false, false)).toBeUndefined()
    expect(resolveActionBarTabIndex(false, true)).toBeUndefined()

    // Tucked while focus is inside the bar: links stay focusable (tabIndex undefined).
    expect(resolveActionBarTabIndex(true, true)).toBeUndefined()

    // Moving focus between the two bar links does NOT leave the container.
    expect(isFocusLeavingContainer(container, contactLink)).toBe(false)

    // Moving focus outside the bar (or to null) leaves the container, restoring tabIndex=-1.
    expect(isFocusLeavingContainer(container, outsideLink)).toBe(true)
    expect(isFocusLeavingContainer(container, null)).toBe(true)
    expect(resolveActionBarTabIndex(true, false)).toBe(-1)
  })

  it('scrolls overlapping external elements clear on focusin and ignores internal, hidden, or tall targets', () => {
    const listeners = new Set<(event: { readonly target: EventTarget | null }) => void>()
    const scrollCalls: Array<{ top: number; behavior: 'instant' }> = []
    let barDisplay = 'flex'
    let barVisibility = 'visible'
    let barHeight = 72
    const internalLink = {
      getBoundingClientRect: () => ({ top: 780, bottom: 824 }),
    } as unknown as EventTarget

    const barEl: FocusClearanceElement = {
      contains: (node) => node === (internalLink as unknown as Node),
      getBoundingClientRect: () => ({ top: 772, bottom: 844, height: barHeight }),
    }
    const doc: FocusClearanceDocument = {
      addEventListener: (_type, listener) => {
        listeners.add(listener)
      },
      removeEventListener: (_type, listener) => {
        listeners.delete(listener)
      },
      querySelector: (selector) =>
        selector === '.notch-shell'
          ? { getBoundingClientRect: () => ({ top: 0, bottom: 60, height: 60 }) }
          : null,
    }
    const win: FocusClearanceWindow = {
      innerHeight: 844,
      getComputedStyle: () => ({ display: barDisplay, visibility: barVisibility }),
      scrollBy: (opts) => {
        scrollCalls.push(opts)
      },
    }

    const fireFocusIn = (target: EventTarget | null) => {
      for (const listener of listeners) listener({ target })
    }

    const detach = attachMobileBarFocusClearance(barEl, doc, win)

    // Overlapping external element behind the 72px bar -> scrolled clear by overlap + 16px.
    const obscuredLink = {
      getBoundingClientRect: () => ({ top: 780, bottom: 824 }),
    } as unknown as EventTarget
    fireFocusIn(obscuredLink)
    expect(scrollCalls).toEqual([{ top: 68, behavior: 'instant' }])

    // Non-overlapping element above the bar -> no scroll.
    scrollCalls.length = 0
    fireFocusIn({
      getBoundingClientRect: () => ({ top: 400, bottom: 444 }),
    } as unknown as EventTarget)
    expect(scrollCalls).toEqual([])

    // Internal link inside the bar -> no scroll.
    fireFocusIn(internalLink)
    expect(scrollCalls).toEqual([])

    // Tall element (<main tabIndex={-1}>) -> no scroll.
    fireFocusIn({
      getBoundingClientRect: () => ({ top: 60, bottom: 2600 }),
    } as unknown as EventTarget)
    expect(scrollCalls).toEqual([])

    // Hidden bar (display: none or visibility: hidden or zero height) -> no scroll.
    barDisplay = 'none'
    fireFocusIn(obscuredLink)
    barDisplay = 'flex'
    barVisibility = 'hidden'
    fireFocusIn(obscuredLink)
    barVisibility = 'visible'
    barHeight = 0
    fireFocusIn(obscuredLink)
    expect(scrollCalls).toEqual([])

    // Cleanup removes listener.
    detach()
    expect(listeners.size).toBe(0)
  })

  it('lifts what already has focus when the bar comes back (focus moved while it stepped aside)', () => {
    const scrollCalls: Array<{ top: number; behavior: 'instant' }> = []
    const focusedAtFoot = {
      getBoundingClientRect: () => ({ top: 800, bottom: 844 }),
    } as unknown as EventTarget
    const barEl: FocusClearanceElement = {
      contains: () => false,
      getBoundingClientRect: () => ({ top: 772, bottom: 844, height: 72 }),
    }
    const doc: FocusClearanceDocument = {
      addEventListener: () => {},
      removeEventListener: () => {},
      querySelector: () => null,
      activeElement: focusedAtFoot,
    }
    const win: FocusClearanceWindow = {
      innerHeight: 844,
      getComputedStyle: () => ({ display: 'flex', visibility: 'visible' }),
      scrollBy: (opts) => {
        scrollCalls.push(opts)
      },
    }
    attachMobileBarFocusClearance(barEl, doc, win)
    // 844 - 772 = 72px under the bar, plus the 16px clearance.
    expect(scrollCalls).toEqual([{ top: 88, behavior: 'instant' }])
  })
})
