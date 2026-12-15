import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  EMAIL_INPUT_PATTERN,
  NON_BLANK_INPUT_PATTERN,
  PHONE_INPUT_PATTERN,
} from '../../lib/inquiry'
import { EMPTY_FOOTER, type ProductCard, type PublicSiteSettings } from '../../lib/projectPublic'
import { SITE_ORIGIN } from '../../lib/seo'
import { ContactPageView } from './ContactPage'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

const mockCards: ProductCard[] = [
  {
    slug: 'r-xmp',
    productName: 'Velocity Performance Tee',
    productCode: 'N001',
    category: 'teamwear',
    garmentType: 'T-shirt',
    shortDescription: '',
    posterUrl: null,
    posterAlt: '',
    defaultColourSlug: 'wine',
    colourNames: ['Wine'],
    updatedAt: null,
    model: null,
    colours: [
      {
        slug: 'wine',
        name: 'Wine',
        swatch: '#5a1e2a',
        image: null,
      },
    ],
  },
]

vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => mockCards,
}))

const expectedWhatsAppHref = (locale: 'en' | 'ru') =>
  buildContextualWhatsAppUrl(settings.whatsappNumber, locale, { kind: 'general' })

const renderContact = async (locale: 'en' | 'ru') =>
  renderToStaticMarkup(
    (await ContactPageView({ searchParams: Promise.resolve({}), locale })) as ReactElement,
  )

/** Extract the `.site-actions` block inside `<form class="inquiry-form" ...>`. */
const formActionsHtml = (html: string): string => {
  const formMatch = /<form[^>]*class="inquiry-form"[^>]*>[\s\S]*?<\/form>/.exec(html)
  if (!formMatch) return ''
  const actionsMatch = /<div class="site-actions">[\s\S]*?<\/div>/.exec(formMatch[0])
  return actionsMatch?.[0] ?? ''
}

const formWhatsAppLink = (html: string) => {
  const actions = formActionsHtml(html)
  return (
    [...actions.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].find((match) =>
      match[0].includes('href="https://wa.me/'),
    ) ?? null
  )
}

describe('ContactPageView form actions', () => {
  for (const [locale, expectedLabel, expectedNewTab] of [
    ['en', 'WhatsApp us', '(opens in a new tab)'],
    ['ru', 'Написать в WhatsApp', '(откроется в новой вкладке)'],
  ] as const) {
    it(`${locale}: renders a ghost WhatsApp link beside Send and Email with the expected wa.me href`, async () => {
      const html = await renderContact(locale)
      const actions = formActionsHtml(html)
      expect(actions).not.toBe('')

      const waLink = formWhatsAppLink(html)
      const expectedHref = expectedWhatsAppHref(locale)
      expect(waLink, 'WhatsApp link missing from .inquiry-form .site-actions').not.toBeNull()
      expect(waLink?.[0]).toContain(`href="${expectedHref}"`)
      expect(waLink?.[0]).toContain('class="btn btn--ghost"')
      expect(waLink?.[0]).toContain('target="_blank"')
      expect(waLink?.[0]).toContain('rel="noopener noreferrer"')
      expect(waLink?.[0]).toContain(expectedLabel)
      expect(waLink?.[0]).toContain('<span aria-hidden="true"> ↗</span>')
      expect(waLink?.[0]).toContain(expectedNewTab)

      // Order: Send inquiry -> Or email us instead -> WhatsApp us
      const sendIdx = actions.indexOf('type="submit"')
      const emailIdx = actions.indexOf(`href="mailto:${settings.email}"`)
      const waIdx = actions.indexOf(`href="${expectedHref}"`)
      expect(sendIdx).toBeGreaterThan(-1)
      expect(emailIdx).toBeGreaterThan(sendIdx)
      expect(waIdx).toBeGreaterThan(emailIdx)

      // Send inquiry remains the sole .btn--primary on /contact.
      expect(html.split('btn--primary').length - 1).toBe(1)
    })
  }

  it('marks the form Email and WhatsApp links with data-contact-place="form"', async () => {
    const html = await renderContact('en')
    const actions = formActionsHtml(html)
    const contactLinks = [...actions.matchAll(/<a [^>]*>/g)].map((m) => m[0])
    expect(contactLinks).toHaveLength(2)
    for (const tag of contactLinks) {
      expect(tag).toContain('data-contact-place="form"')
    }
  })

  // NEGATIVE CONTROL: removing the form WhatsApp link causes the helper to return null.
  it('detects when the form WhatsApp link is missing', async () => {
    const html = await renderContact('en')
    const actions = formActionsHtml(html)
    const waLink = formWhatsAppLink(html)
    expect(waLink).not.toBeNull()
    const planted = html.replace(actions, actions.replace(waLink?.[0] ?? '', ''))
    expect(planted, 'the planted fault did not land').not.toBe(html)
    expect(formWhatsAppLink(planted)).toBeNull()
  })
})

describe('ContactPageView mobile inquiry intro quick bar and split steps', () => {
  for (const [locale, expectedWhatsApp, expectedEmail, expectedNewTab] of [
    ['en', 'WhatsApp us', 'Email us', '(opens in a new tab)'],
    ['ru', 'Написать в WhatsApp', 'Написать на почту', '(откроется в новой вкладке)'],
  ] as const) {
    it(`${locale}: renders WhatsApp and Email ghost buttons in .inquiry-layout__quick and splits .inquiry-steps outside .inquiry-layout__intro`, async () => {
      const html = await renderContact(locale)
      const introMatch =
        /<div class="inquiry-layout__intro">([\s\S]*?)<\/div>\s*<div class="inquiry-layout__main">/.exec(
          html,
        )
      expect(introMatch, '.inquiry-layout__intro missing').not.toBeNull()
      const introHtml = introMatch?.[1] ?? ''

      // .inquiry-steps is no longer nested inside .inquiry-layout__intro.
      expect(introHtml).not.toContain('inquiry-steps')

      // .inquiry-layout__quick sits inside .inquiry-layout__intro with WhatsApp + Email ghost links.
      const quickMatch = /<div class="inquiry-layout__quick">([\s\S]*?)<\/div>/.exec(introHtml)
      expect(
        quickMatch,
        '.inquiry-layout__quick missing from .inquiry-layout__intro',
      ).not.toBeNull()
      const quickHtml = quickMatch?.[1] ?? ''
      expect(quickHtml).toContain(`href="${expectedWhatsAppHref(locale)}"`)
      expect(quickHtml).toContain('target="_blank"')
      expect(quickHtml).toContain('rel="noopener noreferrer"')
      expect(quickHtml).toContain(`href="mailto:${settings.email}"`)
      expect(quickHtml).toContain(expectedWhatsApp)
      expect(quickHtml).toContain('<span aria-hidden="true"> ↗</span>')
      expect(quickHtml).toContain(expectedNewTab)
      expect(quickHtml).toContain(expectedEmail)
      expect(quickHtml).not.toContain('btn--primary')
      const quickLinks = [...quickHtml.matchAll(/<a [^>]*>/g)].map((m) => m[0])
      expect(quickLinks).toHaveLength(2)
      for (const tag of quickLinks) {
        expect(tag).toContain('data-contact-place="form"')
      }

      // .inquiry-steps is its own .inquiry-layout__steps grid child after the form.
      expect(html).toContain('class="inquiry-steps inquiry-layout__steps"')
      expect(html.indexOf('class="inquiry-steps inquiry-layout__steps"')).toBeGreaterThan(
        html.indexOf('</form>'),
      )
    })
  }
})

describe('ContactPageView validation attributes and repeated query params', () => {
  for (const locale of ['en', 'ru'] as const) {
    it(`${locale}: renders derived email, phone and name pattern attributes and text/inputMode=email`, async () => {
      const html = await renderContact(locale)
      const emailTag = /<input[^>]*id="inquiry-email"[^>]*>/.exec(html)?.[0] ?? ''
      const phoneTag = /<input[^>]*id="inquiry-phone"[^>]*>/.exec(html)?.[0] ?? ''
      const nameTag = /<input[^>]*id="inquiry-name"[^>]*>/.exec(html)?.[0] ?? ''

      expect(emailTag).toContain('type="text"')
      expect(emailTag).toContain('inputMode="email"')
      expect(emailTag).toContain('autoComplete="email"')
      expect(emailTag.toLowerCase()).toContain('autocapitalize="none"')
      expect(emailTag.toLowerCase()).toContain('autocorrect="off"')
      expect(emailTag).toContain(`pattern="${EMAIL_INPUT_PATTERN}"`)
      expect(phoneTag).toContain(`pattern="${PHONE_INPUT_PATTERN}"`)
      expect(nameTag).toContain(`pattern="${NON_BLANK_INPUT_PATTERN}"`)
    })
  }

  it('renders allowlisted field notice when repeated ?fields= params arrive as string[]', async () => {
    const html = renderToStaticMarkup(
      (await ContactPageView({
        searchParams: Promise.resolve({ error: 'invalid', fields: ['email', 'phone'] }),
        locale: 'en',
      })) as ReactElement,
    )
    expect(html).toContain(
      'Your message has not been sent. Please check your email address and phone number and send again.',
    )
  })

  for (const locale of ['en', 'ru'] as const) {
    it(`${locale}: renders all four inline error slots through FieldError with persistent alert live regions`, async () => {
      const html = await renderContact(locale)
      for (const id of [
        'inquiry-name-error',
        'inquiry-email-error',
        'inquiry-phone-error',
        'inquiry-message-error',
      ]) {
        expect(html).toContain(`<p class="inquiry-form__error" id="${id}" hidden=""></p>`)
        expect(html).toContain(
          `<span class="visually-hidden" role="alert" data-field-error-live="${id}"></span>`,
        )
      }
    })
  }
})

const jsonLdBlocksIn = (html: string): Record<string, unknown>[] =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1] ?? '{}') as Record<string, unknown>,
  )

describe('ContactPageView BreadcrumbList JSON-LD', () => {
  it('emits BreadcrumbList alongside ContactPage in EN and RU', async () => {
    const enBlocks = jsonLdBlocksIn(await renderContact('en'))
    expect(enBlocks.map((block) => block['@type'])).toEqual(['BreadcrumbList', 'ContactPage'])
    expect(enBlocks[0]).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Contact', item: `${SITE_ORIGIN}/contact` },
      ],
    })

    const ruBlocks = jsonLdBlocksIn(await renderContact('ru'))
    expect(ruBlocks.map((block) => block['@type'])).toEqual(['BreadcrumbList', 'ContactPage'])
    expect(ruBlocks[0]).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Главная', item: `${SITE_ORIGIN}/ru` },
        { '@type': 'ListItem', position: 2, name: 'Контакты', item: `${SITE_ORIGIN}/ru/contact` },
      ],
    })
  })

  // NEGATIVE CONTROL: stripping JSON-LD scripts from the rendered HTML is caught.
  it('negative control: detects when BreadcrumbList is missing from the rendered HTML', async () => {
    const html = await renderContact('en')
    const stripped = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
    expect(jsonLdBlocksIn(html).some((block) => block['@type'] === 'BreadcrumbList')).toBe(true)
    expect(jsonLdBlocksIn(stripped).some((block) => block['@type'] === 'BreadcrumbList')).toBe(
      false,
    )
  })
})

describe('ContactPageView contextual WhatsApp links', () => {
  const waHrefs = (html: string) =>
    [...html.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/g)].map((m) => m[1] ?? '')

  for (const locale of ['en', 'ru'] as const) {
    it(`${locale}: prefills all WhatsApp links with resolved garment details when ?garment and ?colour match a published product`, async () => {
      const expected = buildContextualWhatsAppUrl(settings.whatsappNumber, locale, {
        kind: 'garment',
        garment: {
          productName: 'Velocity Performance Tee',
          productCode: 'N001',
          colourName: 'Wine',
        },
      })
      const formHtml = renderToStaticMarkup(
        (await ContactPageView({
          searchParams: Promise.resolve({ garment: 'r-xmp', colour: 'wine' }),
          locale,
        })) as ReactElement,
      )
      const formHrefs = waHrefs(formHtml)
      expect(formHrefs.length).toBe(4)
      for (const href of formHrefs) {
        expect(href).toBe(expected)
      }

      // 5th WhatsApp link: inside InquiryReceived when ?sent=1
      const sentHtml = renderToStaticMarkup(
        (await ContactPageView({
          searchParams: Promise.resolve({ garment: 'r-xmp', colour: 'wine', sent: '1' }),
          locale,
        })) as ReactElement,
      )
      const sentHrefs = waHrefs(sentHtml)
      expect(sentHrefs.length).toBe(5)
      for (const href of sentHrefs) {
        expect(href).toBe(expected)
      }
      expect(sentHtml).toContain('data-contact-place="inquiry-done"')
    })

    it(`${locale}: falls back to general greeting and never echoes raw query params for invalid slugs`, async () => {
      const expected = expectedWhatsAppHref(locale)
      const html = renderToStaticMarkup(
        (await ContactPageView({
          searchParams: Promise.resolve({
            garment: 'unknown-slug-inject-me',
            colour: 'fake-colour-inject-me',
          }),
          locale,
        })) as ReactElement,
      )
      const hrefs = waHrefs(html)
      expect(hrefs.length).toBe(4)
      for (const href of hrefs) {
        expect(href).toBe(expected)
        expect(decodeURIComponent(href)).not.toContain('inject-me')
      }
    })
  }
})
