import { DEFAULT_SITE_SETTINGS, type ViewerSiteSettings } from '@run-apparel/shared'
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CrashedState, RetiredNotice, UnavailableState, UnreachableState } from './States'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The two states a visitor sees when something has gone wrong — which is exactly
 * when the viewer is least forgiving, because the person looking at it scanned a
 * printed tag and cannot "try a different link".
 *
 * WHY THE noindex EFFECT IS THE POINT OF THIS FILE. `UnavailableState` appends a
 * `<meta name="robots" content="noindex">` on mount and removes it on unmount. Both
 * halves matter and both fail silently:
 *
 *   - Without the ADD, a retired product code gets indexed as "This reference has
 *     moved forward" and that page outlives the garment in search results. QR URLs
 *     are printed on tags and do get crawled.
 *   - Without the REMOVE, the tag survives client-side navigation to a product that
 *     IS available, and a live garment is silently deindexed. Nothing on the page
 *     looks different in either case, and no test elsewhere in this repo — including
 *     the axe scan and the Lighthouse run, which measure a single static state —
 *     could observe the difference.
 *
 * ⚠️ AND WHAT THIS FILE DELIBERATELY DOES NOT COVER, because it reads as though it
 * does. Measured 2026-09-07: both the `[ REFERENCE UNAVAILABLE ]` label and the
 * `display display--hero` class were stripped off `UnavailableState` and this file
 * stayed **16 passed**. That is correct — the visible chrome of these screens is
 * asserted in a real browser by `apps/viewer/e2e/viewer.spec.ts` ("an unknown product
 * shows the designed unavailable state", audit FA-I-15), where the fonts, the
 * blueprint and the reveal layer actually exist and jsdom's are stubs.
 *
 * The risk in duplicating those assertions here is the one this repo keeps meeting
 * from the other direction: two places to update, and the weaker one passing while the
 * screen is wrong. What was missing was not a test, it was this paragraph.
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
  for (const meta of document.head.querySelectorAll('meta[name="robots"]')) meta.remove()
})

const render = (node: React.ReactNode) => {
  act(() => root.render(node))
}

const robotsMetas = () => [...document.head.querySelectorAll('meta[name="robots"]')]

describe('RetiredNotice', () => {
  it('announces the message as a live status region', () => {
    render(<RetiredNotice message="This colourway is no longer active." />)

    const notice = host.querySelector('.notice')
    // role="status" is what makes a screen reader announce the substitution. Without
    // it the visitor is shown a different garment than their tag pointed at, with no
    // spoken indication that anything was swapped.
    expect(notice?.getAttribute('role')).toBe('status')
    expect(notice?.textContent).toContain('This colourway is no longer active.')
  })

  it('renders whatever message the CMS supplied, per-product', () => {
    render(<RetiredNotice message="Ask us about the replacement." />)
    expect(host.textContent).toContain('Ask us about the replacement.')
  })

  it('localizes the note label on Russian routes', () => {
    registerRussian(RU_PACK)
    try {
      window.history.replaceState({}, '', '/products/n001/wine')
      render(<RetiredNotice message="Retired colourway." />)
      expect(host.querySelector('.notice .label')?.textContent).toBe('[ NOTE ]')

      window.history.replaceState({}, '', '/ru/products/n001/wine')
      render(<RetiredNotice message="Расцветка больше не производится." />)
      expect(host.querySelector('.notice .label')?.textContent).toBe('[ ПРИМЕЧАНИЕ ]')
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })
})

describe('UnavailableState', () => {
  it('adds a robots noindex tag while it is on screen', () => {
    expect(robotsMetas()).toHaveLength(0)
    render(<UnavailableState />)

    expect(robotsMetas()).toHaveLength(1)
    expect(robotsMetas()[0]?.getAttribute('content')).toBe('noindex')
  })

  it('removes the noindex tag on unmount, so a later live product is not deindexed', () => {
    render(<UnavailableState />)
    expect(robotsMetas()).toHaveLength(1)

    act(() => root.render(<div />))

    expect(robotsMetas(), 'the meta must not survive the component').toHaveLength(0)
  })

  it('falls back to the shared default settings when none are supplied', () => {
    render(<UnavailableState />)

    // The primary action moved from the catalogue to Email on 2026-09-04, when the
    // catalogue button was removed. This screen must keep exactly ONE primary
    // action — it is the only screen a visitor reaches with intent and gets
    // nothing, so an ambiguous recovery path is the expensive failure here.
    const primary = host.querySelector<HTMLAnchorElement>('a.btn--primary')
    expect(primary?.href).toContain(`mailto:${DEFAULT_SITE_SETTINGS.email}`)
    expect(host.querySelectorAll('a.btn--primary')).toHaveLength(1)
  })

  it('offers both contact routes, and deliberately does NOT link the catalogue', () => {
    // `catalogueUrl` left the type and the payload on 2026-10-25 (retired in place), but an answer
    // cached before then still carries it, so the settings here still hold one: going through a
    // variable lets the old field ride along, exactly as it does in such an answer.
    const cachedBeforeRetirement = {
      ...DEFAULT_SITE_SETTINGS,
      email: 'sales@example.com',
      whatsappNumber: '+441234567890',
      catalogueUrl: 'https://example.com/catalogue',
    }
    const settings: ViewerSiteSettings = cachedBeforeRetirement
    render(<UnavailableState settings={settings} />)

    const hrefs = [...host.querySelectorAll<HTMLAnchorElement>('a')].map(
      (a) => a.getAttribute('href') ?? '',
    )

    // This page is a dead end unless these work: the visitor arrived from a printed
    // tag for a product that no longer exists, and these are the only path from
    // "your QR is dead" to "talk to us".
    expect(hrefs.some((h) => h.startsWith('mailto:sales@example.com'))).toBe(true)
    expect(hrefs.some((h) => h.includes('441234567890'))).toBe(true)

    // ⚠️ THE NEGATIVE HALF IS THE POINT, and it is why this assertion exists at all.
    // Owner decision 2026-09-04: no page may hand a visitor the catalogue, because
    // these pages are indexed and the catalogue is a 54 MB B2B PDF. `catalogueUrl`
    // is no longer sent (2026-10-25), but a cached answer can still carry it, and
    // nothing at run time stops someone rendering it again — only this line does. It was
    // previously asserted the other way round (`toBe(true)`), so the decision would
    // silently revert if this were merely deleted rather than inverted.
    expect(hrefs.some((h) => h.includes('example.com/catalogue'))).toBe(false)
  })

  it('offers a browse route out, and it is the index rather than the catalogue', () => {
    // Audit FA-W-03: a mistyped URL on the marketing site got "Browse the
    // references"; a DEAD QR TAG — the visitor who arrived with intent, holding the
    // garment — got the two enquiry buttons and nothing else. Both halves are
    // asserted, because the fix is only correct if it is the ordinary index page:
    // linking the catalogue here would satisfy "a browse route exists" and break
    // the 2026-09-04 decision the assertion below guards.
    render(<UnavailableState />)

    const browse = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      (a.getAttribute('href') ?? '').includes('/products'),
    )
    expect(browse?.getAttribute('href')).toBe('https://wear-run.com/products')
    // The website's one name for this page (D45, 2026-10-17; "Browse in 3D" until then).
    expect(browse?.textContent?.trim()).toBe('See products in 3D')
    // …and it did not smuggle the catalogue back in under a different label.
    expect(browse?.getAttribute('href')).not.toContain('catalogue')
  })

  it('opens WhatsApp in a new tab without leaking the referrer', () => {
    render(<UnavailableState />)
    const wa = [...host.querySelectorAll<HTMLAnchorElement>('a')].find((a) =>
      (a.getAttribute('href') ?? '').includes('wa.me'),
    )

    expect(wa?.getAttribute('target')).toBe('_blank')
    // `noopener` is the security half (the opened page cannot reach back through
    // window.opener); dropping it is invisible until it is exploited.
    expect(wa?.getAttribute('rel')).toContain('noopener')
  })

  it('marks itself as the page main landmark and skip-link target', () => {
    render(<UnavailableState />)
    const main = host.querySelector('main')
    expect(main).not.toBeNull()
    expect(main?.id).toBe('main-content')
    expect(main?.getAttribute('tabindex')).toBe('-1')
  })
})

/**
 * The screen a buyer gets when the payload does not arrive — audit FA-P-05/P-06.
 *
 * ⚠️ EVERY ASSERTION HERE IS ABOUT A SENTENCE, and that is the point. The bug was
 * not a crash: it was that a 500 and a phone with no signal both printed "THIS
 * REFERENCE IS NO LONGER LIVE" at someone holding the garment. Nothing catches
 * copy that is grammatical, branded, calm and false.
 */
describe('UnreachableState', () => {
  const RETIRED_COPY = /no longer live|no longer show here/i

  it('does not tell an offline visitor the garment has been retired', () => {
    render(<UnreachableState reason="offline" onRetry={() => {}} />)

    expect(host.textContent).not.toMatch(RETIRED_COPY)
    expect(host.textContent).toContain('[ NO CONNECTION ]')
    expect(host.textContent).toMatch(/offline/i)
    // It must also say the garment is FINE, not merely omit the claim that it is not.
    expect(host.textContent).toMatch(/still here/i)
  })

  it('does not tell a visitor hitting a 500 that the garment has been retired', () => {
    render(<UnreachableState reason="server" onRetry={() => {}} />)

    expect(host.textContent).not.toMatch(RETIRED_COPY)
    expect(host.textContent).toContain('[ TEMPORARILY UNAVAILABLE ]')
    expect(host.textContent).toMatch(/nothing has been discontinued/i)
  })

  it('says something different for offline than for a server failure', () => {
    // Negative control for the two above: if the copy were one string, both would
    // pass while the split did nothing.
    render(<UnreachableState reason="offline" onRetry={() => {}} />)
    const offline = host.textContent
    act(() => root.render(<UnreachableState reason="server" onRetry={() => {}} />))
    expect(host.textContent).not.toBe(offline)
  })

  it('offers a retry, and it re-fetches rather than reloading the document', () => {
    // `location.reload()` offline would replace a working precached page with the
    // browser's own error page. The affordance is a button wired to the fetch.
    const onRetry = vi.fn()
    render(<UnreachableState reason="network" onRetry={onRetry} />)

    const button = host.querySelector<HTMLButtonElement>('button.btn--primary')
    expect(button?.textContent).toMatch(/try again/i)
    act(() => button?.click())
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('reports the attempt and cannot be fired twice while it runs', () => {
    render(<UnreachableState reason="network" onRetry={() => {}} retrying />)

    const button = host.querySelector<HTMLButtonElement>('button.btn--primary')
    expect(button?.disabled).toBe(true)
    expect(button?.textContent).toMatch(/trying/i)
  })

  it('keeps both enquiry routes, because the visitor may not want to wait', () => {
    render(<UnreachableState reason="server" onRetry={() => {}} />)
    const hrefs = [...host.querySelectorAll<HTMLAnchorElement>('a')].map(
      (a) => a.getAttribute('href') ?? '',
    )
    expect(hrefs.some((h) => h.startsWith('mailto:'))).toBe(true)
    expect(hrefs.some((h) => h.includes('wa.me'))).toBe(true)
  })

  it('offers a /products ghost recovery link in EN and RU with one primary and no catalogue link', () => {
    registerRussian(RU_PACK)
    try {
      window.history.replaceState({}, '', '/products/n001/wine')
      render(<UnreachableState reason="server" onRetry={() => {}} />)

      const main = host.querySelector('main')
      expect(main?.id).toBe('main-content')
      expect(main?.getAttribute('tabindex')).toBe('-1')
      expect(host.querySelectorAll('.btn--primary')).toHaveLength(1)

      const browseEn = host.querySelector<HTMLAnchorElement>('a.btn--ghost[href*="/products"]')
      expect(browseEn?.getAttribute('href')).toBe('https://wear-run.com/products')
      expect(browseEn?.textContent?.trim()).toBe('See products in 3D')
      expect(
        [...host.querySelectorAll<HTMLAnchorElement>('a')].some((a) =>
          (a.getAttribute('href') ?? '').includes('catalogue'),
        ),
      ).toBe(false)

      window.history.replaceState({}, '', '/ru/products/n001/wine')
      render(<UnreachableState reason="server" onRetry={() => {}} />)
      const browseRu = host.querySelector<HTMLAnchorElement>('a.btn--ghost[href*="/products"]')
      expect(browseRu?.getAttribute('href')).toBe('https://wear-run.com/ru/products')
      expect(browseRu?.textContent?.trim()).toBe('Смотреть изделия в\u00a03D')
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('adds and removes the robots noindex tag, exactly as the retired screen does', () => {
    // A crawler that catches a 5xx minute must not bank this page as the garment's
    // content — and must not keep the tag once a live product renders.
    expect(robotsMetas()).toHaveLength(0)
    render(<UnreachableState reason="server" onRetry={() => {}} />)
    expect(robotsMetas()).toHaveLength(1)
    expect(robotsMetas()[0]?.getAttribute('content')).toBe('noindex')

    act(() => root.render(<div />))
    expect(robotsMetas()).toHaveLength(0)
  })
})

/**
 * The crash screen (2026-10-14). Its sentence is asserted in ErrorBoundary.test.tsx, where
 * a real throw draws it; this pins the parts a crash must not lose and the button's two
 * states, because offline the button must not hand the visitor the browser's error page.
 */
describe('CrashedState', () => {
  const setOnline = (value: boolean) => {
    Object.defineProperty(window.navigator, 'onLine', { get: () => value, configurable: true })
    act(() => {
      window.dispatchEvent(new Event(value ? 'online' : 'offline'))
    })
  }

  afterEach(() => setOnline(true))

  it('adds noindex while shown and removes it after', () => {
    render(<CrashedState />)
    expect(robotsMetas()).toHaveLength(1)
    act(() => root.render(<div />))
    expect(robotsMetas()).toHaveLength(0)
  })

  it('has one primary action, the reload, and a tap reloads', () => {
    const reload = vi.fn()
    render(<CrashedState reload={reload} />)

    expect(host.querySelectorAll('.btn--primary')).toHaveLength(1)
    const button = host.querySelector<HTMLButtonElement>('button.btn--primary')
    expect(button?.disabled).toBe(false)
    act(() => button?.click())
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload while offline, says why, and comes back with the signal', () => {
    const reload = vi.fn()
    render(<CrashedState reload={reload} />)

    setOnline(false)
    const button = host.querySelector<HTMLButtonElement>('button.btn--primary')
    expect(button?.disabled).toBe(true)
    expect(button?.textContent).toBe('Waiting for Connection…')
    const note = host.querySelector('[role="status"]')
    expect(note?.textContent).toContain('This device is offline')
    act(() => button?.click())
    expect(reload).not.toHaveBeenCalled()

    // Back online: usable again, and it still waits for a tap rather than reloading itself.
    setOnline(true)
    expect(button?.disabled).toBe(false)
    expect(button?.textContent).toBe('Reload Page')
    expect(note?.textContent).toBe('')
    expect(reload).not.toHaveBeenCalled()
  })

  it('tells the team which garment a failed scan was for, by email and WhatsApp', () => {
    window.history.replaceState({}, '', '/products/rxps/wine')
    try {
      const messages = () =>
        [...host.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:"], a[href*="wa.me"]')].map(
          (link) => decodeURIComponent(link.href),
        )
      for (const screen of [
        <UnavailableState key="gone" />,
        <UnreachableState key="down" reason="server" onRetry={() => {}} />,
        <CrashedState key="crash" />,
      ]) {
        render(screen)
        expect(messages()).toHaveLength(2)
        for (const message of messages()) {
          expect(message).toContain('rxps')
          expect(message).toContain('wine')
        }
      }
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('names a page error in the enquiry, not a dead QR tag', () => {
    render(<CrashedState />)
    const mailto = host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')?.href ?? ''
    expect(decodeURIComponent(mailto)).toContain('Page error: reference not shown')
    expect(decodeURIComponent(mailto)).not.toContain('QR reference unavailable')
  })

  it('marks itself as the skip-link target and offers a /products ghost link in EN and RU', () => {
    registerRussian(RU_PACK)
    try {
      window.history.replaceState({}, '', '/products/n001/wine')
      render(<CrashedState />)

      const main = host.querySelector('main')
      expect(main?.id).toBe('main-content')
      expect(main?.getAttribute('tabindex')).toBe('-1')
      expect(host.querySelectorAll('.btn--primary')).toHaveLength(1)

      const browseEn = host.querySelector<HTMLAnchorElement>('a.btn--ghost[href*="/products"]')
      expect(browseEn?.getAttribute('href')).toBe('https://wear-run.com/products')
      expect(browseEn?.textContent?.trim()).toBe('See products in 3D')
      expect(
        [...host.querySelectorAll<HTMLAnchorElement>('a')].some((a) =>
          (a.getAttribute('href') ?? '').includes('catalogue'),
        ),
      ).toBe(false)

      window.history.replaceState({}, '', '/ru/products/n001/wine')
      render(<CrashedState />)
      const browseRu = host.querySelector<HTMLAnchorElement>('a.btn--ghost[href*="/products"]')
      expect(browseRu?.getAttribute('href')).toBe('https://wear-run.com/ru/products')
      expect(browseRu?.textContent?.trim()).toBe('Смотреть изделия в\u00a03D')
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })
})

describe('error states mark contact links with data-contact-place="garment-error"', () => {
  it.each([
    ['UnavailableState', () => <UnavailableState />],
    ['UnreachableState', () => <UnreachableState reason="server" onRetry={() => {}} />],
    ['CrashedState', () => <CrashedState />],
  ])('%s wraps its Email and WhatsApp links in data-contact-place="garment-error"', (_name, ui) => {
    render(ui())
    const mailto = host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')
    const whatsapp = host.querySelector<HTMLAnchorElement>('a[href*="wa.me"]')
    expect(mailto).not.toBeNull()
    expect(whatsapp).not.toBeNull()
    expect(mailto?.closest('[data-contact-place]')?.getAttribute('data-contact-place')).toBe(
      'garment-error',
    )
    expect(whatsapp?.closest('[data-contact-place]')?.getAttribute('data-contact-place')).toBe(
      'garment-error',
    )
  })
})

describe('error states localize mailto and WhatsApp fallback enquiries on Russian routes', () => {
  it.each([
    [
      'UnreachableState',
      () => <UnreachableState reason="server" onRetry={() => {}} />,
      '3D-модель временно недоступна',
    ],
    ['CrashedState', () => <CrashedState />, 'Ошибка страницы: модель не загрузилась'],
    ['UnavailableState', () => <UnavailableState />, 'QR-ссылка недоступна'],
  ])(
    '%s prefills Russian fallback briefs on /ru/products/* and stays English on /products/*',
    (_name, ui, expectedCode) => {
      registerRussian(RU_PACK)
      try {
        window.history.replaceState({}, '', '/ru/products/n001/wine')
        render(ui())
        const mailtoRu = decodeURIComponent(
          host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')?.getAttribute('href') ?? '',
        )
        const waRu = decodeURIComponent(
          host.querySelector<HTMLAnchorElement>('a[href*="wa.me"]')?.getAttribute('href') ?? '',
        )
        expect(mailtoRu).toContain('Запрос по изделию:')
        expect(mailtoRu).toContain(expectedCode)
        expect(waRu).toContain('Здравствуйте, команда RUN APPAREL!')
        expect(waRu).toContain(expectedCode)

        window.history.replaceState({}, '', '/products/n001/wine')
        render(ui())
        const mailtoEn = decodeURIComponent(
          host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')?.getAttribute('href') ?? '',
        )
        expect(mailtoEn).toContain('Product Inquiry:')
        expect(mailtoEn).not.toMatch(/[Ѐ-ӿ]/)
      } finally {
        window.history.replaceState({}, '', '/')
      }
    },
  )
})
