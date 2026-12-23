import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ALLOWED_PLACES,
  BOOKING_URL,
  DEFAULT_SITE_SETTINGS,
  EMPTY_FOOTER,
  type FooterHours,
  SITE_FOOTER_WORDS,
} from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guideAt } from '../../lib/guides'
import { CHROME } from '../../lib/i18n/chrome'
import type { Locale } from '../../lib/locale'
import type { PublicSiteSettings } from '../../lib/projectPublic'

const route = vi.hoisted(() => ({ path: '/products' }))

vi.mock('next/navigation', () => ({
  usePathname: () => route.path,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

import { SiteClosing } from './ArticleParts'
import { EXTERNAL_LINK_NEW_TAB_HINT } from './ExternalContactLink'
import { FactsBento } from './FactsBento'
import { FloorCall } from './FloorCall'
import { GuidePage } from './GuidePage'
import { HomeHero } from './HomeHero'
import { MobileContactBar } from './MobileContactBar'
import { SiteFooter } from './SiteFooter'
import { TemplateDownload } from './TemplateDownload'

// Drawn directly here: `renderToStaticMarkup` cannot wait for a block that is a file of its own, as
// Next's server does (GuideInteractive.tsx). The browser tests read the built page.
vi.mock('./GuideInteractive', async () => ({
  ...(await import('./GuideTools')),
  ...(await import('./TemplateDownload')),
}))

const SITE_DIR = import.meta.dirname
const HOURS: FooterHours = { firstDay: 1, lastDay: 6, open: '08:00', close: '17:00' }

const SETTINGS: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

interface ParsedAnchor {
  attrs: string
  inner: string
  href: string
  target: string | null
  rel: string | null
  place: string | null
}

function readAttr(attrs: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)
  return match ? (match[1] ?? null) : null
}

function externalContactAnchors(html: string): ParsedAnchor[] {
  const anchors: ParsedAnchor[] = []
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    const attrs = match[1] ?? ''
    const inner = match[2] ?? ''
    const href = readAttr(attrs, 'href') ?? ''
    const isWhatsApp = /^https?:\/\/wa\.me(?:[/?#]|$)/i.test(href)
    const isBooking = /^https?:\/\/wear-run\.com\/meeting\/?(?:[?#]|$)/i.test(href)
    if (!isWhatsApp && !isBooking) continue
    anchors.push({
      attrs,
      inner,
      href,
      target: readAttr(attrs, 'target'),
      rel: readAttr(attrs, 'rel'),
      place: readAttr(attrs, 'data-contact-place'),
    })
  }
  return anchors
}

function assertValidExternalContactLinks(
  label: string,
  html: string,
  locale: Locale,
  expectedPlace: string,
) {
  const anchors = externalContactAnchors(html)
  expect(
    anchors.length,
    `${label} (${locale}) rendered no wa.me or /meeting anchor`,
  ).toBeGreaterThan(0)
  const expectedHint = EXTERNAL_LINK_NEW_TAB_HINT[locale]
  for (const anchor of anchors) {
    expect(anchor.target, `${label} (${locale}) ${anchor.href} missing target="_blank"`).toBe(
      '_blank',
    )
    expect(anchor.rel, `${label} (${locale}) ${anchor.href} missing rel noopener`).toContain(
      'noopener',
    )
    expect(anchor.place, `${label} (${locale}) ${anchor.href} wrong data-contact-place`).toBe(
      expectedPlace,
    )
    expect(
      ALLOWED_PLACES.has(anchor.place ?? ''),
      `${label} (${locale}) place "${anchor.place}" is not in ALLOWED_PLACES`,
    ).toBe(true)
    expect(
      anchor.inner,
      `${label} (${locale}) ${anchor.href} missing localized screen-reader new-tab hint`,
    ).toContain(`<span class="visually-hidden"> ${expectedHint}</span>`)
  }
}

describe('ExternalContactLink regression guard across CMS components', () => {
  beforeEach(() => {
    route.path = '/products'
  })

  it('keeps EXTERNAL_LINK_NEW_TAB_HINT in sync with shared footer chrome', () => {
    expect(EXTERNAL_LINK_NEW_TAB_HINT.en).toBe(SITE_FOOTER_WORDS.newTab)
    expect(EXTERNAL_LINK_NEW_TAB_HINT.ru).toBe(CHROME.ru.footer.newTab)
  })

  for (const locale of ['en', 'ru'] as const) {
    it(`enforces new-tab, rel, allow-listed place, and SR hint on all migrated CTAs (${locale})`, () => {
      route.path = locale === 'ru' ? '/ru/products' : '/products'

      assertValidExternalContactLinks(
        'MobileContactBar',
        renderToStaticMarkup(
          createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale }),
        ),
        locale,
        'mobile-bar',
      )

      assertValidExternalContactLinks(
        'TemplateDownload',
        renderToStaticMarkup(
          createElement(TemplateDownload, {
            notice: null,
            template: 'tech-pack',
            whatsappNumber: '+92-336-1777313',
          }),
        ),
        locale,
        'template',
      )

      assertValidExternalContactLinks(
        'SiteClosing',
        renderToStaticMarkup(
          createElement(SiteClosing, {
            locale,
            whatsappHref: 'https://wa.me/923361777313',
          }),
        ),
        locale,
        'closing',
      )

      assertValidExternalContactLinks(
        'SiteFooter',
        renderToStaticMarkup(
          createElement(SiteFooter, {
            settings: SETTINGS,
            chrome: CHROME[locale],
          }),
        ),
        locale,
        'footer',
      )

      assertValidExternalContactLinks(
        'FactsBento',
        renderToStaticMarkup(
          createElement(FactsBento, {
            worksCoordinates: null,
            hours: HOURS,
            locale,
          }),
        ),
        locale,
        'works-ask',
      )

      assertValidExternalContactLinks(
        'HomeHero',
        renderToStaticMarkup(HomeHero({ locale })),
        locale,
        'hero',
      )

      assertValidExternalContactLinks(
        'FloorCall',
        renderToStaticMarkup(createElement(FloorCall, { locale })),
        locale,
        'floor-call',
      )
    })
  }

  it('threads live CMS whatsappNumber into TemplateDownload and GuidePage closing blocks', () => {
    const customNumber = '+44 7700 900123'
    const directHtml = renderToStaticMarkup(
      createElement(TemplateDownload, {
        notice: null,
        template: 'tech-pack',
        whatsappNumber: customNumber,
      }),
    )
    expect(directHtml).toContain('href="https://wa.me/447700900123?text=')
    expect(directHtml).not.toContain('href="https://wa.me/923361777313')

    const guideHtml = renderToStaticMarkup(
      createElement(GuidePage, {
        guide: guideAt('/guides/tech-pack-template'),
        cards: [],
        notice: null,
        whatsappNumber: customNumber,
      }),
    )
    expect(guideHtml).toContain('href="https://wa.me/447700900123?text=')
    expect(guideHtml).toContain('data-contact-place="template"')
    expect(guideHtml).toContain('data-contact-place="mid-guide"')
    expect(guideHtml).toContain('data-contact-place="closing"')
  })

  it('static guard: every CMS site component rendering a wa.me or /meeting link uses ExternalContactLink', () => {
    const files = readdirSync(SITE_DIR).filter(
      (file) => file.endsWith('.tsx') && file !== 'ExternalContactLink.tsx',
    )
    const offenders: string[] = []
    for (const file of files) {
      const source = readFileSync(join(SITE_DIR, file), 'utf8')
      const rawAnchors = [...source.matchAll(/<a\b[\s\S]*?>/g)].map((m) => m[0])
      for (const tag of rawAnchors) {
        const isWhatsApp =
          tag.includes('wa.me') || tag.includes('whatsappHref') || tag.includes('href={whatsapp}')
        if (isWhatsApp) {
          offenders.push(`${file}: raw WhatsApp anchor must use ExternalContactLink`)
          continue
        }
        const isBooking = tag.includes('BOOKING_URL') || tag.includes(BOOKING_URL)
        if (!isBooking) continue
        if (!tag.includes('target="_blank"') || !tag.includes('noopener')) {
          offenders.push(`${file}: raw contact anchor missing target="_blank" or rel noopener`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
