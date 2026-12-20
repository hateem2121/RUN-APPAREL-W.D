import { DEFAULT_SITE_SETTINGS, type EnquiryContext } from '@run-apparel/shared'
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContactSection, GarmentSharePrintButtons, MobileActionBar, StageContact } from './Contact'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The contact surfaces — the only conversion path in the whole product. There is no
 * cart and no form: a buyer either taps one of these or leaves.
 *
 * THE ONE THAT AXE CANNOT CATCH. `StickyContactRail` sets `aria-hidden` AND `inert`
 * from the same boolean. The comment beside it names the axe rule (`aria-hidden-focus`)
 * and that rule is real — but axe evaluates a STATIC snapshot, and `e2e/a11y.spec.ts`
 * scans the page in its default state where the rail is hidden and correct. The bug
 * this guards against is the pair drifting apart: keep `aria-hidden` and drop `inert`
 * and a keyboard user tabs into two links a screen reader has been told do not exist.
 * The page passes every scan in the repo the entire time, because the broken state is
 * one the scanner never puts it in.
 *
 * jsdom has no IntersectionObserver, so it is stubbed rather than mocked away — the
 * stub keeps the real callback so the visibility transition is genuinely exercised.
 */

interface StubObserver {
  trigger: (isIntersecting: boolean) => void
  disconnected: boolean
}

let observers: StubObserver[] = []

beforeEach(() => {
  observers = []
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private readonly cb: (entries: { isIntersecting: boolean }[]) => void) {
        observers.push({
          trigger: (isIntersecting) => this.cb([{ isIntersecting }]),
          disconnected: false,
        })
      }
      observe() {}
      disconnect() {
        const own = observers[observers.length - 1]
        if (own) own.disconnected = true
      }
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

let host: HTMLDivElement
let root: Root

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

const render = (node: React.ReactNode) => act(() => root.render(node))
const anchors = () => [...host.querySelectorAll<HTMLAnchorElement>('a')]

describe('contact buttons (shared by all three surfaces)', () => {
  it.each([
    [
      'ContactSection',
      <ContactSection key="s" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
    [
      'StageContact',
      <StageContact key="st" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
  ])('%s builds a mailto carrying the garment context', (_label, node) => {
    render(node)

    const mailto = anchors().find((a) => a.getAttribute('href')?.startsWith('mailto:'))
    const href = decodeURIComponent(mailto?.getAttribute('href') ?? '')

    // The pre-filled template is what makes an enquiry answerable — without the
    // product code the sales reply starts with "which garment?".
    expect(href).toContain('sales@example.com')
    expect(href).toContain('N001')
    expect(href).toContain('Wine')
  })

  it.each([
    [
      'ContactSection',
      <ContactSection key="s" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
    [
      'StageContact',
      <StageContact key="st" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
    [
      'MobileActionBar',
      <MobileActionBar key="m" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
  ])('%s opens WhatsApp safely in a new tab', (_label, node) => {
    render(node)

    const wa = anchors().find((a) => a.getAttribute('href')?.includes('wa.me'))
    expect(wa?.getAttribute('href')).toContain('441234567890')
    expect(wa?.getAttribute('target')).toBe('_blank')
    expect(wa?.getAttribute('rel')).toContain('noopener')
    expect(wa?.getAttribute('rel')).toContain('noreferrer')
    // And says so, seen and heard, as the footer's social links do (audit 2026-11-28; W3C G201):
    // an arrow the eye reads and the screen reader skips, then the words the screen reader reads.
    expect(wa?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('↗')
    expect(wa?.querySelector('.visually-hidden')?.textContent?.trim()).toBe('(opens in a new tab)')
  })

  it('promotes Ask about this garment as primary beside ghost WhatsApp Us in MobileActionBar', () => {
    render(<MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
    const buttons = [...host.querySelectorAll<HTMLAnchorElement>('.action-bar a')]
    expect(buttons.map((a) => a.textContent)).toEqual([
      'Ask about this garment',
      'WhatsApp Us ↗ (opens in a new tab)',
    ])
    expect(buttons[0]?.getAttribute('href')).toBe(
      'https://wear-run.com/contact?garment=n001&colour=wine#inquiry',
    )
    expect(buttons.map((a) => a.classList.contains('btn--primary'))).toEqual([true, false])
    expect(buttons.map((a) => a.classList.contains('btn--ghost'))).toEqual([false, true])
    expect(anchors().find((a) => a.getAttribute('href')?.startsWith('mailto:'))).toBeUndefined()
  })

  it('leads StageContact with primary Ask about this garment above ghost WhatsApp Us and Email Us', () => {
    render(<StageContact settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
    const buttons = [...host.querySelectorAll<HTMLAnchorElement>('.stage__contact a')]
    expect(buttons.map((a) => a.textContent)).toEqual([
      'Ask about this garment',
      'WhatsApp Us ↗ (opens in a new tab)',
      'Email Us',
    ])
    expect(buttons[0]?.getAttribute('href')).toBe(
      'https://wear-run.com/contact?garment=n001&colour=wine#inquiry',
    )
    expect(buttons[0]?.classList.contains('contact__ask')).toBe(true)
    expect(buttons.map((a) => a.classList.contains('btn--primary'))).toEqual([true, false, false])
    expect(buttons.map((a) => a.classList.contains('btn--ghost'))).toEqual([false, true, true])
  })

  it.each([
    [
      'StageContact',
      <StageContact key="st" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} actionGlow />,
    ],
    [
      'MobileActionBar',
      <MobileActionBar
        key="m"
        settings={SETTINGS}
        enquiry={ENQUIRY}
        garment={GARMENT}
        actionGlow
      />,
    ],
  ])(
    '%s opens the Russian form on /ru/ pages and emits ask_about_garment analytics',
    (_label, node) => {
      const before = window.location.pathname
      const win = window as unknown as { dataLayer?: unknown[]; runTrackersStarted?: boolean }
      const events: { event: string; product?: string; variant?: string }[] = []
      const listen = (event: Event) =>
        events.push(
          (event as CustomEvent<{ event: string; product?: string; variant?: string }>).detail,
        )
      const stay = (event: Event) => event.preventDefault()
      document.addEventListener('run:analytics', listen)
      document.addEventListener('click', stay)
      try {
        window.history.pushState({}, '', '/ru/products/n001/wine')
        render(node)
        const ask = host.querySelector<HTMLAnchorElement>('.contact__ask')
        expect(ask?.getAttribute('href')).toBe(
          'https://wear-run.com/ru/contact?garment=n001&colour=wine#inquiry',
        )
        expect(ask?.classList.contains('btn--action-glow')).toBe(true)

        win.runTrackersStarted = true
        ask?.click()
        expect(events).toEqual([{ event: 'ask_about_garment', product: 'N001', variant: 'wine' }])
        const queued = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
        expect(queued).toEqual([
          ['event', 'ask_about_garment', { garment_code: 'N001', colour: 'Wine' }],
        ])
      } finally {
        window.history.pushState({}, '', before)
        document.removeEventListener('run:analytics', listen)
        document.removeEventListener('click', stay)
        delete win.dataLayer
        delete win.runTrackersStarted
      }
    },
  )

  it.each([
    [
      'StageContact',
      'garment-top',
      2,
      <StageContact key="t" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
    [
      'MobileActionBar',
      'garment-bar',
      1,
      <MobileActionBar key="m" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
    [
      'ContactSection',
      'garment-section',
      2,
      <ContactSection key="s" settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
    ],
  ])(
    '%s marks its direct contact links with data-contact-place="%s"',
    (_label, place, expectedCount, node) => {
      render(node)
      const contactLinks = anchors().filter((a) =>
        /^(mailto:|https:\/\/wa\.me\/)/.test(a.getAttribute('href') ?? ''),
      )
      expect(contactLinks).toHaveLength(expectedCount)
      for (const a of contactLinks) {
        expect(a.getAttribute('data-contact-place')).toBe(place)
      }
    },
  )
})

describe('ContactSection', () => {
  it('is a labelled landmark section', () => {
    render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)

    const section = host.querySelector('section.contact')
    const labelledBy = section?.getAttribute('aria-labelledby')
    expect(labelledBy).toBe('contact-heading')
    // A dangling aria-labelledby is worse than none — the accessible name silently
    // becomes empty rather than falling back to the heading text.
    expect(host.querySelector(`#${labelledBy}`)).not.toBeNull()
  })

  // Polish S10 + Q42 (owner, 2026-10-04): the page's one prompt.
  it('leads with "Ask about this garment", to the website’s form with the garment and colour', () => {
    render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
    const buttons = [...host.querySelectorAll<HTMLAnchorElement>('.contact__buttons a')]
    expect(buttons.map((a) => a.textContent)).toEqual([
      'Ask about this garment',
      'Email Us',
      // The arrow and the words say it opens a new tab (audit 2026-11-28).
      'WhatsApp Us ↗ (opens in a new tab)',
    ])
    expect(buttons[0]?.getAttribute('href')).toBe(
      'https://wear-run.com/contact?garment=n001&colour=wine#inquiry',
    )
    // One main button in the section: the other two are the quieter alternatives.
    expect(buttons.map((a) => a.classList.contains('btn--primary'))).toEqual([true, false, false])
  })

  /*
   * 29 Nov 2026: a Russian garment page's button read «Спросить об этом изделии» and opened the
   * ENGLISH form. The Russian form fills in the same garment (checked live that day), so the
   * button follows the page's language, as the footer's contact link already did. The page's
   * language is read from its address, so the test moves the address and puts it back.
   */
  it('opens the Russian form from a Russian garment page, and the English one otherwise', () => {
    const before = window.location.pathname
    const askHref = () =>
      host.querySelector<HTMLAnchorElement>('.contact__ask')?.getAttribute('href')
    try {
      window.history.pushState({}, '', '/ru/products/n001/wine')
      render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
      expect(askHref()).toBe('https://wear-run.com/ru/contact?garment=n001&colour=wine#inquiry')

      act(() => root.unmount())
      root = createRoot(host)
      window.history.pushState({}, '', '/products/n001/wine')
      render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
      expect(askHref()).toBe('https://wear-run.com/contact?garment=n001&colour=wine#inquiry')
    } finally {
      window.history.pushState({}, '', before)
    }
  })

  it('says what the buttons do before them, not after (X23)', () => {
    render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
    const children = [...(host.querySelector('section.contact')?.children ?? [])]
    const micro = children.findIndex((el) => el.classList.contains('contact__micro'))
    const buttons = children.findIndex((el) => el.classList.contains('contact__buttons'))
    expect(micro).toBeGreaterThan(-1)
    expect(micro).toBeLessThan(buttons)
  })

  it('counts the ask in the event log, and in Google Analytics only once it was accepted', () => {
    const win = window as unknown as { dataLayer?: unknown[]; runTrackersStarted?: boolean }
    const events: { event: string; product?: string; variant?: string }[] = []
    const listen = (event: Event) =>
      events.push(
        (event as CustomEvent<{ event: string; product?: string; variant?: string }>).detail,
      )
    document.addEventListener('run:analytics', listen)
    const stay = (event: Event) => event.preventDefault()
    document.addEventListener('click', stay)
    try {
      render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
      const ask = () => host.querySelector<HTMLAnchorElement>('.contact__buttons a')
      ask()?.click()
      expect(events).toEqual([{ event: 'ask_about_garment', product: 'N001', variant: 'wine' }])
      expect(win.dataLayer).toBeUndefined()

      win.runTrackersStarted = true
      ask()?.click()
      const queued = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
      expect(queued).toEqual([
        ['event', 'ask_about_garment', { garment_code: 'N001', colour: 'Wine' }],
      ])
    } finally {
      document.removeEventListener('run:analytics', listen)
      document.removeEventListener('click', stay)
      delete win.dataLayer
      delete win.runTrackersStarted
    }
  })

  it('applies btn--action-glow when actionGlow is true', () => {
    render(
      <ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} actionGlow={true} />,
    )
    const askBtn = host.querySelector<HTMLAnchorElement>('.contact__ask')
    expect(askBtn?.classList.contains('btn--action-glow')).toBe(true)
  })

  it('localizes MobileActionBar landmark aria-label on Russian routes', () => {
    registerRussian(RU_PACK)
    try {
      window.history.replaceState({}, '', '/products/n001/wine')
      render(<MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
      expect(host.querySelector('aside.action-bar')?.getAttribute('aria-label')).toBe('Contact')

      window.history.replaceState({}, '', '/ru/products/n001/wine')
      render(<MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
      expect(host.querySelector('aside.action-bar')?.getAttribute('aria-label')).toBe('Контакты')
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it.each([
    [
      'ContactSection',
      () => <ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
      true,
    ],
    [
      'StageContact',
      () => <StageContact settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
      true,
    ],
    [
      'MobileActionBar',
      () => <MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />,
      false,
    ],
  ])(
    '%s uses Russian mailto and WhatsApp templates on /ru/products/* and English on /products/*',
    (_label, makeNode, hasMailto) => {
      registerRussian(RU_PACK)
      try {
        window.history.replaceState({}, '', '/ru/products/n001/wine')
        render(makeNode())

        const waRu = decodeURIComponent(
          anchors()
            .find((a) => a.getAttribute('href')?.includes('wa.me'))
            ?.getAttribute('href') ?? '',
        )
        expect(waRu).toContain('Здравствуйте, команда RUN APPAREL!')
        expect(waRu).toContain('Меня интересует изделие Velocity Tee (N001), расцветка Wine.')

        if (hasMailto) {
          const mailtoRu = decodeURIComponent(
            anchors()
              .find((a) => a.getAttribute('href')?.startsWith('mailto:'))
              ?.getAttribute('href') ?? '',
          )
          expect(mailtoRu).toContain('Запрос по изделию: Velocity Tee / Wine')
          expect(mailtoRu).toContain('Здравствуйте, команда RUN APPAREL!')
        }

        // Negative control: English route stays English even with RU_PACK registered.
        act(() => root.unmount())
        root = createRoot(host)
        window.history.replaceState({}, '', '/products/n001/wine')
        render(makeNode())
        const waEn = decodeURIComponent(
          anchors()
            .find((a) => a.getAttribute('href')?.includes('wa.me'))
            ?.getAttribute('href') ?? '',
        )
        expect(waEn).toContain('Hello RUN Team,')
        expect(waEn).not.toMatch(/[Ѐ-ӿ]/)
      } finally {
        window.history.replaceState({}, '', '/')
      }
    },
  )
})

describe('GarmentSharePrintButtons', () => {
  it('renders Share link and Print spec sheet ghost buttons in ContactSection only', () => {
    render(<ContactSection settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />)
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.contact__buttons button')]
    expect(buttons.map((b) => b.textContent)).toEqual(['Share link', 'Print spec sheet'])
    expect(buttons.every((b) => b.classList.contains('btn--ghost'))).toBe(true)
    expect(
      host.querySelector('.contact__buttons [role="status"][aria-live="polite"]'),
    ).not.toBeNull()

    // StageContact and MobileActionBar stay unchanged.
    act(() => root.unmount())
    root = createRoot(host)
    render(
      <>
        <StageContact settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />
        <MobileActionBar settings={SETTINGS} enquiry={ENQUIRY} garment={GARMENT} />
      </>,
    )
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })

  it('invokes navigator.share and emits garment_link_shared analytics', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...window.navigator, share, clipboard: undefined })
    const win = window as unknown as {
      dataLayer?: unknown[]
      runTrackersStarted?: boolean
      posthog?: { capture: ReturnType<typeof vi.fn> }
    }
    const capture = vi.fn()
    const events: Record<string, string>[] = []
    const listen = (event: Event) =>
      events.push((event as CustomEvent<Record<string, string>>).detail)
    document.addEventListener('run:analytics', listen)
    try {
      win.runTrackersStarted = true
      win.posthog = { capture }
      render(<GarmentSharePrintButtons enquiry={ENQUIRY} garment={GARMENT} />)
      const shareBtn = host.querySelector<HTMLButtonElement>('button')
      await act(async () => {
        shareBtn?.click()
        await Promise.resolve()
      })
      expect(share).toHaveBeenCalledWith({
        title: 'Velocity Tee in Wine — RUN APPAREL',
        text: 'Velocity Tee in Wine — RUN APPAREL',
        url: window.location.href,
      })
      expect(events).toEqual([
        { event: 'garment_link_shared', product: 'N001', variant: 'wine', method: 'share' },
      ])
      const queued = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
      expect(queued).toEqual([
        ['event', 'garment_link_shared', { garment_code: 'N001', colour: 'Wine', method: 'share' }],
      ])
      expect(capture).toHaveBeenCalledWith(
        'garment_link_shared',
        { garment_code: 'N001', colour: 'Wine', method: 'share' },
        { transport: 'sendBeacon' },
      )
    } finally {
      document.removeEventListener('run:analytics', listen)
      delete win.dataLayer
      delete win.runTrackersStarted
      delete win.posthog
    }
  })

  it('silently cancels when navigator.share rejects with AbortError', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'))
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...window.navigator, share, clipboard: { writeText } })
    const win = window as unknown as {
      dataLayer?: unknown[]
      runTrackersStarted?: boolean
      posthog?: { capture: ReturnType<typeof vi.fn> }
    }
    const capture = vi.fn()
    const events: Record<string, string>[] = []
    const listen = (event: Event) =>
      events.push((event as CustomEvent<Record<string, string>>).detail)
    document.addEventListener('run:analytics', listen)
    try {
      win.runTrackersStarted = true
      win.posthog = { capture }
      render(<GarmentSharePrintButtons enquiry={ENQUIRY} garment={GARMENT} />)
      const shareBtn = host.querySelector<HTMLButtonElement>('button')
      await act(async () => {
        shareBtn?.click()
        await Promise.resolve()
      })
      expect(writeText).not.toHaveBeenCalled()
      expect(events).toEqual([])
      expect(win.dataLayer).toBeUndefined()
      expect(capture).not.toHaveBeenCalled()
      expect(shareBtn?.textContent).toBe('Share link')
      expect(host.querySelector('[role="status"]')?.textContent).toBe('')
    } finally {
      document.removeEventListener('run:analytics', listen)
      delete win.dataLayer
      delete win.runTrackersStarted
      delete win.posthog
    }
  })

  it('falls back to clipboard, announces Link copied in live region, and resets after 2500ms', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...window.navigator, share: undefined, clipboard: { writeText } })
    const win = window as unknown as {
      dataLayer?: unknown[]
      runTrackersStarted?: boolean
      posthog?: { capture: ReturnType<typeof vi.fn> }
    }
    const capture = vi.fn()
    const events: Record<string, string>[] = []
    const listen = (event: Event) =>
      events.push((event as CustomEvent<Record<string, string>>).detail)
    document.addEventListener('run:analytics', listen)
    try {
      win.runTrackersStarted = true
      win.posthog = { capture }
      render(<GarmentSharePrintButtons enquiry={ENQUIRY} garment={GARMENT} />)
      const shareBtn = host.querySelector<HTMLButtonElement>('button')
      const status = host.querySelector<HTMLElement>('[role="status"]')
      expect(status?.getAttribute('aria-live')).toBe('polite')
      expect(status?.textContent).toBe('')

      await act(async () => {
        shareBtn?.click()
        await Promise.resolve()
      })

      expect(writeText).toHaveBeenCalledWith(window.location.href)
      expect(shareBtn?.textContent).toBe('Link copied')
      expect(status?.textContent).toBe('Link copied')
      expect(events).toEqual([
        { event: 'garment_link_shared', product: 'N001', variant: 'wine', method: 'clipboard' },
      ])
      const queued = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
      expect(queued).toEqual([
        [
          'event',
          'garment_link_shared',
          { garment_code: 'N001', colour: 'Wine', method: 'clipboard' },
        ],
      ])
      expect(capture).toHaveBeenCalledWith(
        'garment_link_shared',
        { garment_code: 'N001', colour: 'Wine', method: 'clipboard' },
        { transport: 'sendBeacon' },
      )

      act(() => {
        vi.advanceTimersByTime(2_500)
      })
      expect(shareBtn?.textContent).toBe('Share link')
      expect(status?.textContent).toBe('')
    } finally {
      document.removeEventListener('run:analytics', listen)
      delete win.dataLayer
      delete win.runTrackersStarted
      delete win.posthog
      vi.useRealTimers()
    }
  })

  it('announces fallback prompt without throwing when both share and clipboard are unavailable', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { ...window.navigator, share: undefined, clipboard: undefined })
    const win = window as unknown as {
      dataLayer?: unknown[]
      runTrackersStarted?: boolean
      posthog?: { capture: ReturnType<typeof vi.fn> }
    }
    const capture = vi.fn()
    try {
      win.runTrackersStarted = true
      win.posthog = { capture }
      render(<GarmentSharePrintButtons enquiry={ENQUIRY} garment={GARMENT} />)
      const shareBtn = host.querySelector<HTMLButtonElement>('button')
      const status = host.querySelector<HTMLElement>('[role="status"]')

      await act(async () => {
        shareBtn?.click()
        await Promise.resolve()
      })

      expect(shareBtn?.textContent).toBe('Copy link from address bar')
      expect(status?.textContent).toBe('Copy link from address bar')
      expect(win.dataLayer).toBeUndefined()
      expect(capture).not.toHaveBeenCalled()

      act(() => {
        vi.advanceTimersByTime(2_500)
      })
      expect(shareBtn?.textContent).toBe('Share link')
      expect(status?.textContent).toBe('')
    } finally {
      delete win.dataLayer
      delete win.runTrackersStarted
      delete win.posthog
      vi.useRealTimers()
    }
  })

  it('calls window.print(), mutates print button DOM beforehand, and emits spec_sheet_printed on Print spec sheet click', () => {
    let attrDuringPrint: string | null = null
    const win = window as unknown as {
      dataLayer?: unknown[]
      runTrackersStarted?: boolean
      posthog?: { capture: ReturnType<typeof vi.fn> }
    }
    const capture = vi.fn()
    const events: Record<string, string>[] = []
    const listen = (event: Event) =>
      events.push((event as CustomEvent<Record<string, string>>).detail)
    document.addEventListener('run:analytics', listen)
    render(<GarmentSharePrintButtons enquiry={ENQUIRY} garment={GARMENT} />)
    const printBtn = host.querySelectorAll<HTMLButtonElement>('button')[1]
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      attrDuringPrint = printBtn?.getAttribute('data-print-triggered') ?? null
    })
    try {
      win.runTrackersStarted = true
      win.posthog = { capture }
      expect(printBtn?.getAttribute('data-print-triggered')).toBeNull()
      act(() => {
        printBtn?.click()
      })
      expect(printSpy).toHaveBeenCalledTimes(1)
      expect(attrDuringPrint).toBe('1')
      expect(printBtn?.getAttribute('data-print-triggered')).toBe('1')
      expect(events).toEqual([{ event: 'spec_sheet_printed', product: 'N001', variant: 'wine' }])
      const queued = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>))
      expect(queued).toEqual([
        ['event', 'spec_sheet_printed', { garment_code: 'N001', colour: 'Wine' }],
      ])
      expect(capture).toHaveBeenCalledWith(
        'spec_sheet_printed',
        { garment_code: 'N001', colour: 'Wine' },
        { transport: 'sendBeacon' },
      )

      act(() => {
        printBtn?.click()
      })
      expect(printBtn?.getAttribute('data-print-triggered')).toBe('2')
    } finally {
      document.removeEventListener('run:analytics', listen)
      printSpy.mockRestore()
      delete win.dataLayer
      delete win.runTrackersStarted
      delete win.posthog
    }
  })

  it('localizes share and print labels and live status on Russian routes', async () => {
    registerRussian(RU_PACK)
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...window.navigator, share: undefined, clipboard: { writeText } })
    try {
      window.history.replaceState({}, '', '/ru/products/n001/wine')
      render(<GarmentSharePrintButtons enquiry={ENQUIRY} garment={GARMENT} />)
      const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')]
      expect(buttons.map((b) => b.textContent)).toEqual([
        'Поделиться ссылкой',
        'Распечатать спецификацию',
      ])

      await act(async () => {
        buttons[0]?.click()
        await Promise.resolve()
      })
      expect(buttons[0]?.textContent).toBe('Ссылка скопирована')
      expect(host.querySelector('[role="status"]')?.textContent).toBe('Ссылка скопирована')
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })
})

/**
 * ⚠️ THIS BLOCK USED TO ASSERT THE OPPOSITE, and it was replaced 2026-08-17 by
 * owner decision rather than because the old assertions were wrong.
 *
 * The rail was gated on an IntersectionObserver watching `.stage`: it appeared
 * only once the garment had scrolled out of view. So on a desktop machine, for
 * the whole first screen — which is the entire page for a visitor who does not
 * scroll — there was no way to make contact at all. This is the only conversion
 * path in the product: there is no cart and no form, a buyer either taps one of
 * these or leaves.
 *
 * The observer, the `visible` state, `aria-hidden`, `inert` and the
 * `stageSelector` prop all went together. Their tests went with them: an
 * always-visible rail cannot have the two attributes drift apart, because it no
 * longer sets either.
 */
