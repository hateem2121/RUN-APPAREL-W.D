import {
  CLIMATE_COMMITMENT,
  CONSENT_OPEN_EVENT,
  DEFAULT_SITE_SETTINGS,
  EMPTY_FOOTER,
  FOOTER_RU,
  formatAddress,
  SITE_FOOTER_LINKS,
  SITE_FOOTER_MADE,
  type ViewerSiteSettings,
} from '@run-apparel/shared'
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { SITE_ORIGIN } from '../lib/siteLinks'
import { Footer } from './Footer'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The garment pages draw the WEBSITE's footer since 2026-10-02 (visual audit VA-31). The
 * contact details stay what audit FA-Q-09 asked for on the one surface reached by scanning a
 * physical garment tag — email, WhatsApp and the postal address — now in the website's
 * Contact block, with the website's call to action, clock and bottom row around them.
 *
 * The browser suites hold both footers to one template (`siteFooterAriaSnapshot`); these
 * tests pin what the template cannot see: the addresses the links go to.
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
})

const settings: ViewerSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  email: 'sales@example.com',
  whatsappNumber: '+44 1234 567890',
}

const render = (node: React.ReactNode) => act(() => root.render(node))

const links = () => [...host.querySelectorAll<HTMLAnchorElement>('footer a')]
const byText = (label: string) => links().find((a) => a.textContent === label)
const headings = () => [...host.querySelectorAll('footer h3')].map((h) => h.textContent)

describe('Footer', () => {
  it('prints the contact details the CMS holds, as readable text', () => {
    render(<Footer settings={settings} />)

    const text = host.textContent ?? ''
    // The ADDRESS is the label, not "Email Us" — a buyer verifying a supplier reads
    // and copies it. The enquiry buttons elsewhere on the page are the conversion
    // control and say the verb instead.
    expect(text).toContain('sales@example.com')
    expect(text).toContain('+44 1234 567890')
    expect(links().map((a) => a.getAttribute('href'))).toContain('mailto:sales@example.com')
  })

  it('strips the WhatsApp number to digits, because wa.me rejects the rest', () => {
    render(<Footer settings={settings} />)

    const wa = links().find((a) => (a.getAttribute('href') ?? '').includes('wa.me'))
    // The displayed value keeps its spaces and its `+`; the href must not, and carries a
    // contextual greeting. The words around it are the website footer's since VA-31.
    expect(wa?.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/441234567890\?text=/)
    expect(decodeURIComponent(wa?.getAttribute('href') ?? '')).toContain('wear-run.com')
    expect(wa?.textContent).toBe('WhatsApp +44 1234 567890 (opens in a new tab)')
    expect(wa?.getAttribute('target')).toBe('_blank')
    expect(wa?.getAttribute('rel')).toBe('noopener noreferrer')
    expect(wa?.getAttribute('data-contact-place')).toBe('footer')
  })

  it('carries no enquiry template — that belongs to the conversion controls', () => {
    render(<Footer settings={settings} />)

    // `viewer.spec.ts` pins the locked template on `.contact a`. If this link ever
    // grew one, that test would not notice and the two would drift; the footer is a
    // detail to read, not a prefilled message to send.
    const mailto = links().find((a) => (a.getAttribute('href') ?? '').startsWith('mailto:'))
    expect(mailto?.getAttribute('href')).not.toContain('?')
    expect(mailto?.closest('[data-contact-place]')?.getAttribute('data-contact-place')).toBe(
      'footer',
    )
  })

  it("offers routes out that are not an enquiry: the website's own pages", () => {
    render(<Footer settings={settings} />)

    // Audit FA-W-01 found every anchor on this page was an enquiry or the skip link. The
    // website's bottom row answers it with Products, and its Learn group with Guides (in the bottom
    // row until 2026-10-07; the "wear-run.com" link the old footer carried went with it, VA-31).
    expect(byText('Products')?.getAttribute('href')).toBe('https://wear-run.com/products')
    expect(byText('Guides')?.getAttribute('href')).toBe('https://wear-run.com/guides')
  })

  // The footer the same on every page (owner, 2026-10-17, home page audit Q11): the garment pages
  // draw the tab, the question and the clock too, beside their own "Ask about this garment". From
  // polish Q42 (2026-10-04) until then they left all three out. They arrive lazily (FooterPrompt.tsx),
  // so this waits for them, a few ticks at most.
  it('asks as every website page does: the tab, the question and the clock', async () => {
    render(<Footer settings={settings} />)
    for (let tick = 0; tick < 50 && !host.querySelector('.site-footer__tab'); tick++) {
      await act(async () => {
        await new Promise((done) => setTimeout(done, 10))
      })
    }
    expect(host.querySelector('footer')?.className).toBe('site-footer')
    const tab = host.querySelector('.site-footer__tab')
    expect(tab?.getAttribute('href')).toBe(`${SITE_ORIGIN}/contact`)
    expect(tab?.textContent).toContain(EMPTY_FOOTER.ctaLabel)
    expect(host.querySelector('.footer-q')?.textContent).toBe(EMPTY_FOOTER.ctaQuestion)
    expect(host.querySelector('.footer-clock')).not.toBeNull()
    // The routes stay: the facts still carry the email and WhatsApp.
    expect(headings()).toContain('Contact')
  })

  it('still shows the legal line', () => {
    render(<Footer settings={settings} />)
    expect(host.textContent).toContain(DEFAULT_SITE_SETTINGS.legalLine)
  })

  it('links every page in the bottom row on the website, in the shared order', () => {
    render(<Footer settings={settings} />)

    // Both surfaces process visitor data, and the notice says it covers these pages; a
    // visitor looks for it in the footer of the page they are on.
    const row = [...host.querySelectorAll<HTMLAnchorElement>('.footer-legal a')]
    expect(row.map((a) => a.textContent)).toEqual(SITE_FOOTER_LINKS.map((link) => link.label))
    expect(byText('Privacy')?.getAttribute('href')).toBe('https://wear-run.com/privacy')
    expect(byText('Terms')?.getAttribute('href')).toBe('https://wear-run.com/terms')
  })

  /*
   * The way back to the cookie question. Withdrawing a choice must be as easy as making
   * it, so the link is on the page itself. Both halves matter: with a banner listening the
   * click stays put (the question opens in place); with none, it must remain a working
   * link, or the control would silently do nothing.
   */
  it('offers the cookie question again, and stays a real link when no banner answers', () => {
    render(<Footer settings={settings} />)
    const cookies = byText('Cookies')
    expect(cookies?.getAttribute('href')).toBe('https://wear-run.com/privacy#cookies')

    // Read at the document, which is above React's root, so the footer's handler has run.
    // Then cancel, so jsdom does not try to follow the link.
    const click = () => {
      let stayed = false
      const after = (event: Event) => {
        stayed = event.defaultPrevented
        event.preventDefault()
      }
      document.addEventListener('click', after, { once: true })
      act(() => {
        cookies?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })
      return stayed
    }

    expect(click(), 'no banner is listening, so the link must navigate').toBe(false)

    let opened = 0
    const banner = (event: Event) => {
      opened += 1
      event.preventDefault()
    }
    document.addEventListener(CONSENT_OPEN_EVENT, banner)
    try {
      expect(click(), 'a banner answered, so the page must stay put').toBe(true)
      expect(opened).toBe(1)
    } finally {
      document.removeEventListener(CONSENT_OPEN_EVENT, banner)
    }
  })

  it('prints the postal address the site footer prints', () => {
    render(<Footer settings={settings} />)
    expect(host.querySelector('.footer-block--contact')?.textContent).toContain(formatAddress())
  })

  // Polish F9 (the owner's Q22): the five category pages plus the two product-line pages, from every footer.
  it('links "What we make" to the website\'s category and product-line pages', () => {
    render(<Footer settings={settings} />)
    const made = [...host.querySelectorAll<HTMLAnchorElement>('.footer-block--made a')]
    expect(made.map((a) => [a.textContent, a.getAttribute('href')])).toEqual(
      SITE_FOOTER_MADE.map((link) => [link.label, `${SITE_ORIGIN}${link.href}`]),
    )
    expect(made).toHaveLength(12)
  })

  it('draws no claim block for a blank claim, and each claim block once it is set', () => {
    render(<Footer settings={settings} />)
    // "What we make" and "Company" (2026-10-07) are not claims: they are there with nothing set.
    // Standards always: the company's own climate commitment (owner, 2026-10-17).
    expect(headings()).toEqual(['Contact', 'What we make', 'Company', 'Learn', 'Standards'])
    // ... and the marks row holds only its badge, a link to where a buyer can check it.
    expect(
      [...host.querySelectorAll<HTMLImageElement>('.footer-marks img')].map((img) => img.alt),
    ).toEqual([CLIMATE_COMMITMENT.logo.alt])
    expect(host.querySelector('.footer-marks a')?.getAttribute('href')).toBe(
      CLIMATE_COMMITMENT.href,
    )

    render(
      <Footer
        settings={{
          ...settings,
          footer: {
            ...EMPTY_FOOTER,
            capacity: { moq: '300 pieces', leadTime: '6 weeks', hours: null },
            worksCoordinates: '32.4945° N, 74.5229° E',
            certifications: ['Suppliers: OEKO-TEX, GOTS'],
            socialLinks: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/company/x' }],
          },
        }}
      />,
    )
    // The website's order since polish X23: the link groups (Company and Learn since 2026-10-07), then
    // the two claims.
    expect(headings()).toEqual([
      'Contact',
      'What we make',
      'Company',
      'Learn',
      'Elsewhere',
      'Capacity',
      'Standards',
    ])
    expect(host.textContent).toContain('MOQ 300 pieces')
    expect(host.textContent).toContain('32.4945° N, 74.5229° E')
    // The marks follow from the entry's words, in the order named, from the website's files.
    const marks = [...host.querySelectorAll<HTMLImageElement>('.footer-marks img')]
    // No GOTS mark since 2026-11-04 (standardsLogos.ts), though the entry still names it in text.
    expect(marks.map((img) => img.alt)).toEqual(['OEKO-TEX', CLIMATE_COMMITMENT.logo.alt])
    expect(marks.map((img) => img.getAttribute('src'))).toEqual([
      '/standards/oeko-tex.svg',
      CLIMATE_COMMITMENT.logo.src,
    ])
    // A new tab, and it says so, seen ("↗") and heard (owner, 2026-10-17; W3C G201).
    const linkedIn = byText('LinkedIn ↗ (opens in a new tab)')
    expect(linkedIn?.getAttribute('href')).toBe('https://www.linkedin.com/company/x')
    expect(linkedIn?.getAttribute('target')).toBe('_blank')
    expect(linkedIn?.getAttribute('rel')).toBe('noopener')
  })

  it('draws the default footer from an API answer cached before the footer joined it', () => {
    const { footer: _dropped, ...older } = settings
    render(<Footer settings={older} />)
    // The facts with no claim (no capacity, standards or links), and the legal row.
    expect(headings()).toEqual(['Contact', 'What we make', 'Company', 'Learn', 'Standards'])
    expect(host.textContent).toContain(DEFAULT_SITE_SETTINGS.legalLine)
  })

  it('counts the email and WhatsApp clicks, as the footer it replaced did', () => {
    render(<Footer settings={settings} />)
    const events: string[] = []
    const listen = (event: Event) => {
      events.push((event as CustomEvent<{ event: string }>).detail.event)
    }
    document.addEventListener('run:analytics', listen)
    const stay = (event: Event) => event.preventDefault()
    document.addEventListener('click', stay)
    try {
      for (const a of links().filter((l) => /^(mailto:|https:\/\/wa\.me)/.test(l.href))) {
        act(() => {
          a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        })
      }
    } finally {
      document.removeEventListener('run:analytics', listen)
      document.removeEventListener('click', stay)
    }
    expect(events).toEqual(['email_clicked', 'whatsapp_clicked'])
  })

  it('carries garment and colour context on FooterTab and the bottom-row Contact link', async () => {
    render(<Footer settings={settings} garment={{ productSlug: 'n001', colourSlug: 'wine' }} />)
    for (let tick = 0; tick < 50 && !host.querySelector('.site-footer__tab'); tick++) {
      await act(async () => {
        await new Promise((done) => setTimeout(done, 10))
      })
    }
    const tab = () => host.querySelector<HTMLAnchorElement>('.site-footer__tab')
    const bottomContact = () =>
      [...host.querySelectorAll<HTMLAnchorElement>('.footer-legal a')].find(
        (a) => a.textContent === 'Contact',
      )

    expect(tab()?.getAttribute('href')).toBe(
      `${SITE_ORIGIN}/contact?garment=n001&colour=wine#inquiry`,
    )
    expect(bottomContact()?.getAttribute('href')).toBe(
      `${SITE_ORIGIN}/contact?garment=n001&colour=wine#inquiry`,
    )

    // Switching colourway updates both footer /contact links.
    render(<Footer settings={settings} garment={{ productSlug: 'n001', colourSlug: 'olive' }} />)
    expect(tab()?.getAttribute('href')).toBe(
      `${SITE_ORIGIN}/contact?garment=n001&colour=olive#inquiry`,
    )
    expect(bottomContact()?.getAttribute('href')).toBe(
      `${SITE_ORIGIN}/contact?garment=n001&colour=olive#inquiry`,
    )

    // Without garment prop, both fall back cleanly to plain /contact.
    render(<Footer settings={settings} />)
    expect(tab()?.getAttribute('href')).toBe(`${SITE_ORIGIN}/contact`)
    expect(bottomContact()?.getAttribute('href')).toBe(`${SITE_ORIGIN}/contact`)
  })

  it('carries garment and colour context to /ru/contact on Russian pages', async () => {
    const before = window.location.pathname
    try {
      window.history.pushState({}, '', '/ru/products/n001/wine')
      render(<Footer settings={settings} garment={{ productSlug: 'n001', colourSlug: 'wine' }} />)
      for (let tick = 0; tick < 50 && !host.querySelector('.site-footer__tab'); tick++) {
        await act(async () => {
          await new Promise((done) => setTimeout(done, 10))
        })
      }
      expect(host.querySelector('.site-footer__tab')?.getAttribute('href')).toBe(
        `${SITE_ORIGIN}/ru/contact?garment=n001&colour=wine#inquiry`,
      )
      const bottomContact = [...host.querySelectorAll<HTMLAnchorElement>('.footer-legal a')].find(
        (a) => a.textContent === 'Contact' || a.textContent === 'Контакты',
      )
      expect(bottomContact?.getAttribute('href')).toBe(
        `${SITE_ORIGIN}/ru/contact?garment=n001&colour=wine#inquiry`,
      )
    } finally {
      window.history.pushState({}, '', before)
    }
  })

  it('localizes the climate commitment badge alt text, coordinates, and lang="en" slogan on Russian garment pages (WCAG 3.1.2)', () => {
    const before = window.location.pathname
    registerRussian(RU_PACK)
    try {
      window.history.pushState({}, '', '/ru/products/n001/wine')
      render(
        <Footer
          settings={{
            ...settings,
            footer: { ...EMPTY_FOOTER, worksCoordinates: '32.41° N · 74.46° E' },
          }}
        />,
      )
      const ruAlt = FOOTER_RU[CLIMATE_COMMITMENT.logo.alt]
      const ruCoords = FOOTER_RU['32.41° N · 74.46° E']
      expect(ruAlt).toBeDefined()
      expect(ruCoords).toBeDefined()
      const marks = [...host.querySelectorAll<HTMLImageElement>('.footer-marks img')]
      expect(marks.map((img) => img.alt)).toEqual([ruAlt])
      const wa = links().find((a) => (a.getAttribute('href') ?? '').includes('wa.me'))
      expect(wa?.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/441234567890\?text=/)
      expect(decodeURIComponent(wa?.getAttribute('href') ?? '')).toContain(
        'Здравствуйте, RUN APPAREL!',
      )
      expect(host.querySelector('.footer-block__sub')?.textContent).toBe(ruCoords)
      const footerLineSpan = [...host.querySelectorAll('.footer-legal span')].find(
        (el) => el.textContent === settings.footerLine,
      )
      expect(footerLineSpan?.getAttribute('lang')).toBe('en')
    } finally {
      registerRussian(null)
      window.history.pushState({}, '', before)
    }

    render(<Footer settings={settings} />)
    const enFooterLineSpan = [...host.querySelectorAll('.footer-legal span')].find(
      (el) => el.textContent === settings.footerLine,
    )
    expect(enFooterLineSpan?.getAttribute('lang')).toBeNull()
  })
})
