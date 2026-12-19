import { describe, expect, it } from 'vitest'
import {
  ALLOWED_PLACES,
  BOOKING_URL,
  CONTACT_PLACE_ATTR,
  type ClickWindow,
  contactMethod,
  contactPlace,
  externalContactLinkProps,
  watchContactClicks,
} from './contactClicks.ts'

const INQUIRY = 'inquiry@wear-run.com'

describe('which links are a buyer reaching out', () => {
  it.each([
    ['https://wa.me/923361777313', 'whatsapp'],
    ['https://wa.me/923361777313?text=Hello%20there', 'whatsapp'],
    ['tel:+923361777313', 'phone'],
    ['TEL:+92 336 1777313', 'phone'],
    ['mailto:inquiry@wear-run.com', 'email'],
    ['mailto:inquiry@wear-run.com?subject=A%20garment', 'email'],
    ['mailto:Inquiry@Wear-Run.com', 'email'],
    [BOOKING_URL, 'booking'],
    ['https://wear-run.com/meeting/', 'booking'],
    ['https://wear-run.com/meeting?utm_source=site', 'booking'],
    ['https://wear-run.com/meeting#floor', 'booking'],
    ['https://WEAR-RUN.COM/meeting', 'booking'],
  ])('%s is %s', (href, method) => {
    expect(contactMethod(href, INQUIRY)).toBe(method)
  })

  it.each([
    // The other two mailboxes on the site are not buyers' inquiries.
    'mailto:hr@wear-run.com',
    'mailto:press@wear-run.com',
    // A look-alike host must not pass for WhatsApp or booking.
    'https://wa.me.evil.example/923361777313',
    'https://notwa.me/923361777313',
    'https://wear-run.com.evil.example/meeting',
    'https://notwear-run.com/meeting',
    'https://wear-run.com/meetings',
    'https://wear-run.com/meeting-room',
    'https://wear-run.com/meeting/extra',
    '/meeting',
    'https://example.com/contact',
    '/contact',
    '#inquiry',
    'javascript:void(0)',
    '',
  ])('%s is not counted', (href) => {
    expect(contactMethod(href, INQUIRY)).toBeNull()
  })

  it('builds consistent new-tab and tracking attributes with externalContactLinkProps', () => {
    expect(externalContactLinkProps('mobile-bar')).toEqual({
      target: '_blank',
      rel: 'noopener noreferrer',
      'data-contact-place': 'mobile-bar',
    })
    expect(externalContactLinkProps('works-ask')).toEqual({
      target: '_blank',
      rel: 'noopener noreferrer',
      'data-contact-place': 'works-ask',
    })
  })

  it('includes mobile-bar, template, works-ask, floor-call, and mid-guide in ALLOWED_PLACES', () => {
    for (const place of [
      'mobile-bar',
      'template',
      'works-ask',
      'floor-call',
      'mid-guide',
    ] as const) {
      expect(ALLOWED_PLACES.has(place)).toBe(true)
      expect(contactPlace(place)).toBe(place)
    }
  })

  it('counts the mailbox the site settings name, not a fixed one', () => {
    expect(contactMethod('mailto:hello@example.com', 'hello@example.com')).toBe('email')
    expect(contactMethod('mailto:inquiry@wear-run.com', 'hello@example.com')).toBeNull()
  })
})

/** A page with a click listener and a way to click an element on it. */
function fakePage(options: { started: boolean }) {
  type Listener = (event: { target: unknown }) => void
  const listeners = new Set<Listener>()
  const win = {
    dataLayer: [] as unknown[],
    runTrackersStarted: options.started,
    document: {
      createElement: () => ({ src: '', async: false, onload: null }),
      head: { appendChild: (node: unknown) => node },
      addEventListener: (_type: 'click', fn: Listener) => listeners.add(fn),
      removeEventListener: (_type: 'click', fn: Listener) => listeners.delete(fn),
    },
  } as unknown as ClickWindow
  const anchor = (href: string | null, opts: { place?: string; ancestorPlace?: string } = {}) => ({
    closest: (selector: string) => {
      if (selector === 'a[href]' && href !== null) {
        return {
          getAttribute: (name: string) => {
            if (name === 'href') return href
            if (name === CONTACT_PLACE_ATTR) return opts.place ?? null
            return null
          },
        }
      }
      if (selector === `[${CONTACT_PLACE_ATTR}]` && opts.ancestorPlace !== undefined) {
        return {
          getAttribute: (name: string) =>
            name === CONTACT_PLACE_ATTR ? (opts.ancestorPlace ?? null) : null,
        }
      }
      return null
    },
  })
  const click = (target: unknown) => {
    for (const fn of [...listeners]) fn({ target })
  }
  const events = () =>
    (win.dataLayer as ArrayLike<unknown>[])
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'event')
  return { win, anchor, click, events, listeners }
}

describe('telling Google Analytics about a tap', () => {
  it('queues one `contact_click` with only the method, for a visitor who accepted', () => {
    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('https://wa.me/923361777313'))
    page.click(page.anchor('tel:+923361777313'))
    page.click(page.anchor('mailto:inquiry@wear-run.com?subject=x'))
    expect(page.events()).toEqual([
      ['event', 'contact_click', { method: 'whatsapp' }],
      ['event', 'contact_click', { method: 'phone' }],
      ['event', 'contact_click', { method: 'email' }],
    ])
  })

  it('never puts the number or the address in the event', () => {
    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('https://wa.me/923361777313'))
    page.click(page.anchor('mailto:inquiry@wear-run.com'))
    const sent = JSON.stringify(page.events())
    expect(sent).not.toContain('923361777313')
    expect(sent).not.toContain('wear-run.com')
  })

  it('queues nothing for a visitor who has not accepted', () => {
    const page = fakePage({ started: false })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('https://wa.me/923361777313'))
    expect(page.events()).toEqual([])
  })

  it('starts counting when the visitor accepts later on the same page', () => {
    const page = fakePage({ started: false })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('tel:+923361777313'))
    page.win.runTrackersStarted = true
    page.click(page.anchor('tel:+923361777313'))
    expect(page.events()).toEqual([['event', 'contact_click', { method: 'phone' }]])
  })

  it('ignores a tap on anything that is not a counted link', () => {
    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor(null))
    page.click(page.anchor('mailto:hr@wear-run.com'))
    page.click(page.anchor('/products'))
    page.click(null)
    page.click({})
    expect(page.events()).toEqual([])
  })

  it('stops listening when told to', () => {
    const page = fakePage({ started: true })
    const stop = watchContactClicks(page.win, INQUIRY)
    expect(page.listeners.size).toBe(1)
    stop()
    expect(page.listeners.size).toBe(0)
    page.click(page.anchor('tel:+923361777313'))
    expect(page.events()).toEqual([])
  })

  it('includes a clean `place` from the link or an ancestor container', () => {
    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('https://wa.me/923361777313', { place: 'hero' }))
    page.click(page.anchor('mailto:inquiry@wear-run.com', { place: 'garment-top' }))
    page.click(page.anchor('tel:+923361777313', { ancestorPlace: 'footer' }))
    page.click(page.anchor(BOOKING_URL, { place: 'works-ask' }))
    page.click(page.anchor(BOOKING_URL, { place: 'floor-call' }))
    page.click(page.anchor('https://wa.me/923361777313', { place: 'mid-guide' }))
    expect(page.events()).toEqual([
      ['event', 'contact_click', { method: 'whatsapp', place: 'hero' }],
      ['event', 'contact_click', { method: 'email', place: 'garment-top' }],
      ['event', 'contact_click', { method: 'phone', place: 'footer' }],
      ['event', 'contact_click', { method: 'booking', place: 'works-ask' }],
      ['event', 'contact_click', { method: 'booking', place: 'floor-call' }],
      ['event', 'contact_click', { method: 'whatsapp', place: 'mid-guide' }],
    ])
    expect(JSON.stringify(page.events())).not.toContain('wear-run.com')
  })

  it('rejects PII or unsafe values in `data-contact-place` so nothing private is sent', () => {
    expect(contactPlace('hero')).toBe('hero')
    expect(contactPlace('garment-bar')).toBe('garment-bar')
    expect(contactPlace('  FOOTER  ')).toBe('footer')
    for (const unsafe of [
      null,
      undefined,
      '',
      '+923361777313',
      '923361777313',
      'inquiry@wear-run.com',
      'mailto:inquiry@wear-run.com',
      'https://wa.me/923361777313',
      'hero section',
    ]) {
      expect(contactPlace(unsafe)).toBeNull()
    }

    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('https://wa.me/923361777313', { place: '+923361777313' }))
    page.click(page.anchor('mailto:inquiry@wear-run.com', { place: 'inquiry@wear-run.com' }))
    expect(page.events()).toEqual([
      ['event', 'contact_click', { method: 'whatsapp' }],
      ['event', 'contact_click', { method: 'email' }],
    ])
    const sent = JSON.stringify(page.events())
    expect(sent).not.toContain('923361777313')
    expect(sent).not.toContain('wear-run.com')
  })

  it('drops unlisted lowercase words outside the fixed allow-list', () => {
    expect(contactPlace('john')).toBeNull()
    expect(contactPlace('custom-button')).toBeNull()

    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY)
    page.click(page.anchor('https://wa.me/923361777313', { place: 'john' }))
    expect(page.events()).toEqual([['event', 'contact_click', { method: 'whatsapp' }]])
  })

  it('calls beforeTrack on contact clicks so consent-gated callers can boot trackers first', () => {
    const page = fakePage({ started: false })
    let calls = 0
    watchContactClicks(page.win, INQUIRY, () => {
      calls += 1
      page.win.runTrackersStarted = true
    })

    // Non-contact links must never invoke beforeTrack.
    page.click(page.anchor('/products', { ancestorPlace: 'garment-error' }))
    page.click(page.anchor('mailto:hr@wear-run.com', { ancestorPlace: 'garment-error' }))
    expect(calls).toBe(0)
    expect(page.events()).toEqual([])

    page.click(page.anchor('mailto:inquiry@wear-run.com', { ancestorPlace: 'garment-error' }))
    expect(calls).toBe(1)
    expect(page.events()).toEqual([
      ['event', 'contact_click', { method: 'email', place: 'garment-error' }],
    ])
  })

  it('counts taps made before it listened (the garment first screen) by the same rules, once', () => {
    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY, undefined, [
      page.anchor('https://wa.me/923361777313', { place: 'garment-bar' }),
      page.anchor('/contact?garment=n001&colour=wine'),
      page.anchor('mailto:inquiry@wear-run.com', { place: 'garment-top' }),
    ])
    expect(page.events()).toEqual([
      ['event', 'contact_click', { method: 'whatsapp', place: 'garment-bar' }],
      ['event', 'contact_click', { method: 'email', place: 'garment-top' }],
    ])
    page.click(page.anchor('https://wa.me/923361777313', { place: 'garment-bar' }))
    expect(page.events()).toHaveLength(3)
  })

  it('counts nothing from before it listened when the trackers do not run', () => {
    const page = fakePage({ started: false })
    watchContactClicks(page.win, INQUIRY, undefined, [page.anchor('https://wa.me/923361777313')])
    expect(page.events()).toEqual([])
  })

  it('swallows throws from beforeTrack so click handling never breaks', () => {
    const page = fakePage({ started: true })
    watchContactClicks(page.win, INQUIRY, () => {
      throw new Error('storage blocked')
    })

    expect(() =>
      page.click(page.anchor('https://wa.me/923361777313', { ancestorPlace: 'garment-error' })),
    ).not.toThrow()
    expect(page.events()).toEqual([
      ['event', 'contact_click', { method: 'whatsapp', place: 'garment-error' }],
    ])
  })
})
