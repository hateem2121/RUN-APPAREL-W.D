import { DEFAULT_SITE_SETTINGS, normalizeWhatsAppNumber } from '@run-apparel/shared'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  EMAIL_INPUT_PATTERN,
  NON_BLANK_INPUT_PATTERN,
  PHONE_INPUT_PATTERN,
} from '../../lib/inquiry'
import { EMPTY_FOOTER, type PublicSiteSettings } from '../../lib/projectPublic'
import { SITE_ORIGIN } from '../../lib/seo'
import { ContactPageView } from './ContactPage'

const { mockPathname } = vi.hoisted(() => ({
  mockPathname: vi.fn(() => '/contact'),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}))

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

vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => [],
}))

const EXPECTED_WHATSAPP_HREF = `https://wa.me/${normalizeWhatsAppNumber(settings.whatsappNumber)}`

const renderContact = async (locale: 'en' | 'ru') => {
  mockPathname.mockReturnValue(locale === 'ru' ? '/ru/contact' : '/contact')
  return renderToStaticMarkup(
    (await ContactPageView({ searchParams: Promise.resolve({}), locale })) as ReactElement,
  )
}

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
      expect(waLink, 'WhatsApp link missing from .inquiry-form .site-actions').not.toBeNull()
      expect(waLink?.[0]).toContain(`href="${EXPECTED_WHATSAPP_HREF}"`)
      expect(waLink?.[0]).toContain('class="btn btn--ghost"')
      expect(waLink?.[0]).toContain('target="_blank"')
      expect(waLink?.[0]).toContain('rel="noopener noreferrer"')
      expect(waLink?.[0]).toContain(expectedLabel)
      expect(waLink?.[0]).toContain('<span aria-hidden="true"> ↗</span>')
      expect(waLink?.[0]).toContain(expectedNewTab)

      // Order: Send inquiry -> Or email us instead -> WhatsApp us
      const sendIdx = actions.indexOf('type="submit"')
      const emailIdx = actions.indexOf(`href="mailto:${settings.email}"`)
      const waIdx = actions.indexOf(`href="${EXPECTED_WHATSAPP_HREF}"`)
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
      expect(quickHtml).toContain(`href="${EXPECTED_WHATSAPP_HREF}"`)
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

describe('ContactPageView required-first order, explicit optional labels, and Turnstile hold fallback', () => {
  for (const [locale, optionalTag, groupHeading] of [
    ['en', '(optional)', 'Optional details'],
    ['ru', '(необязательно)', 'Необязательные поля'],
  ] as const) {
    it(`${locale}: orders required fields first and separates optional fields with explicit optional labels`, async () => {
      const html = await renderContact(locale)
      const names = [...html.matchAll(/name="([a-zA-Z]+)"/g)]
        .map((match) => match[1] ?? '')
        .filter((name) => !['website', 'subjectOther', 'lang'].includes(name))
      const uniqueOrder = [...new Set(names)]
      expect(uniqueOrder).toEqual([
        'name',
        'email',
        'phoneCode',
        'phone',
        'message',
        'company',
        'jobTitle',
        'country',
        'subject',
        'files',
      ])

      expect(html).toContain(`<p class="inquiry-form__group-heading">${groupHeading}</p>`)
      expect(html.indexOf('id="inquiry-message"')).toBeLessThan(
        html.indexOf('class="inquiry-form__optional"'),
      )
      expect(html.indexOf('class="inquiry-form__optional"')).toBeLessThan(
        html.indexOf('id="inquiry-company"'),
      )
      // All five optional fields carry explicit optional markers.
      expect(html.split(optionalTag).length - 1).toBe(5)
    })
  }

  it('renders validated RA-xxxxx reference on verified and held confirmations, and ignores invalid ref', async () => {
    mockPathname.mockReturnValue('/contact')
    const okHtml = renderToStaticMarkup(
      (await ContactPageView({
        searchParams: Promise.resolve({ sent: '1', ref: 'RA-00082' }),
        locale: 'en',
      })) as ReactElement,
    )
    expect(okHtml).toContain('RA-00082')
    expect(okHtml).toContain('Got it.')
    expect(okHtml).toContain('inquiry-done__tick')
    expect(okHtml).not.toContain('inquiry-done--held')

    const heldHtml = renderToStaticMarkup(
      (await ContactPageView({
        searchParams: Promise.resolve({ sent: 'held', ref: 'RA-00082' }),
        locale: 'en',
      })) as ReactElement,
    )
    expect(heldHtml).toContain('inquiry-done--held')
    expect(heldHtml).toContain('Saved for manual review.')
    expect(heldHtml).toContain('RA-00082')
    expect(heldHtml).toContain('automatic receipt email')
    expect(heldHtml).toContain(`href="mailto:${settings.email}"`)
    expect(heldHtml).toContain(`href="${EXPECTED_WHATSAPP_HREF}"`)
    expect(heldHtml).not.toContain('inquiry-done__tick')

    const hostileHtml = renderToStaticMarkup(
      (await ContactPageView({
        searchParams: Promise.resolve({ sent: 'held', ref: '<script>alert(1)</script>' }),
        locale: 'en',
      })) as ReactElement,
    )
    expect(hostileHtml).toContain('inquiry-done--held')
    expect(hostileHtml).not.toContain('alert(1)')
    expect(hostileHtml).not.toContain('inquiry-done__ref')
  })
})
