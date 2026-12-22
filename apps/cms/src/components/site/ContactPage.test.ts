import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  EMAIL_INPUT_PATTERN,
  NON_BLANK_INPUT_PATTERN,
  PHONE_INPUT_PATTERN,
} from '../../lib/inquiry'
import { MESSAGE_FIELD_NOTE, PHONE_FIELD_NOTE } from '../../lib/inquiryForm'
import { MESSAGE_FIELD_NOTE_RU, PHONE_FIELD_NOTE_RU } from '../../lib/inquiryForm.ru'
import type { ClientQuote } from '../../lib/caseStudyPublic'
import { EMPTY_FOOTER, type PublicSiteSettings } from '../../lib/projectPublic'
import { SITE_ORIGIN } from '../../lib/seo'
import {
  INQUIRY_PROOF_SCOPE,
  signSubmissionProof,
  templateProofScope,
} from '../../lib/submissionProof'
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

// `n001` drives the garment-kit picker tests (#870); `r-xmp` the garment WhatsApp tests (#888).
const mockCards = [
  {
    slug: 'n001',
    productName: 'Velocity Performance Tee',
    productCode: 'N001',
    colours: [{ slug: 'black', name: 'Black' }],
  },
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
    colours: [{ slug: 'wine', name: 'Wine', swatch: '#5a1e2a', image: null }],
  },
]

let mockQuotes: ClientQuote[] = [
  {
    text: 'Quality stayed consistent across every size and colourway.',
    attribution: 'Sports club, Netherlands',
    title: 'Dutch sports club — team kits and windbreakers',
    path: '/case-studies/dutch-sports-club-team-kits-and-windbreakers',
    updatedAt: '2026-11-28T00:00:00.000Z',
  },
]

vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => mockCards,
  getClientQuotes: async () => mockQuotes,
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
      expect(phoneTag).toContain('type="tel"')
      expect(phoneTag).toContain('inputMode="tel"')
      expect(phoneTag).toContain('autoComplete="tel"')
      expect(phoneTag).toContain(`pattern="${PHONE_INPUT_PATTERN}"`)
      expect(html).not.toContain('id="inquiry-phone-code"')
      expect(html).not.toContain('name="phoneCode"')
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

function findElement(
  node: unknown,
  predicate: (el: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>> | null {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate)
      if (found) return found
    }
    return null
  }
  const el = node as ReactElement<Record<string, unknown>>
  if ('type' in el && 'props' in el) {
    if (predicate(el)) return el
    return findElement(el.props?.children, predicate)
  }
  return null
}

describe('ContactPageView HMAC submission proof verification', () => {
  const SECRET = 'contact-page-test-secret-0123456'

  it('passes verifiedSubmission=true only for a valid inquiry proof and false for missing, expired, tampered, or wrong-scope proofs', async () => {
    vi.stubEnv('PAYLOAD_SECRET', SECRET)
    try {
      const validProof = (await signSubmissionProof(INQUIRY_PROOF_SCOPE)) as string
      const expiredProof = (await signSubmissionProof(INQUIRY_PROOF_SCOPE, {
        now: Date.now() - 10 * 60 * 1000,
      })) as string
      const wrongScopeProof = (await signSubmissionProof(templateProofScope('tech-pack'))) as string
      const tamperedProof = `${validProof.slice(0, -1)}${validProof.endsWith('A') ? 'B' : 'A'}`

      const cases: Array<[string, string | undefined, boolean]> = [
        ['valid proof', validProof, true],
        ['missing proof', undefined, false],
        ['expired proof', expiredProof, false],
        ['tampered proof', tamperedProof, false],
        ['wrong scope proof', wrongScopeProof, false],
      ]

      for (const [label, proof, expected] of cases) {
        const tree = await ContactPageView({
          searchParams: Promise.resolve({ sent: '1', ...(proof ? { proof } : {}) }),
          locale: 'en',
        })
        const received = findElement(
          tree,
          (el) => typeof el.type === 'function' && el.type.name === 'InquiryReceived',
        )
        expect(received, `${label}: InquiryReceived should still render for stealth`).not.toBeNull()
        expect(received?.props.verifiedSubmission, label).toBe(expected)
      }
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('ContactPageView required-first order and extra-details disclosure', () => {
  const formHtmlOf = (html: string): string =>
    /<form[^>]*class="inquiry-form"[^>]*>[\s\S]*?<\/form>/.exec(html)?.[0] ?? ''

  const fieldOrderOf = (formHtml: string): string[] => [
    ...new Set(
      [...formHtml.matchAll(/name="([^"]+)"/g)]
        .map((match) => match[1] ?? '')
        .filter(
          (name) =>
            ![
              'website',
              'subjectOther',
              'lang',
              'landingPage',
              'sourcePage',
              'referrerDomain',
              'utmSource',
              'utmMedium',
              'utmCampaign',
            ].includes(name),
        ),
    ),
  ]

  for (const [locale, expectedSummary, expectedWithoutSubject] of [
    ['en', 'Add company, country or subject', 'Add company, country or job title'],
    ['ru', 'Указать компанию, страну или тему', 'Указать компанию, страну или должность'],
  ] as const) {
    it(`${locale}: renders required fields first and collapses Company, Country, Job title and Subject in <details>`, async () => {
      const html = await renderContact(locale)
      const form = formHtmlOf(html)
      expect(form).not.toBe('')

      // Required fields come first in contiguous DOM order before optional details; the
      // optional garment kit (#870) follows them, outside the collapsed details. #832's order-quantity
      // chips, product category and target delivery are optional too, so they sit in the details
      // after the subject.
      expect(fieldOrderOf(form)).toEqual([
        'name',
        'email',
        'phone',
        'message',
        'garments',
        'garmentQty:n001:black',
        'garmentQty:r-xmp:wine',
        'company',
        'country',
        'jobTitle',
        'subject',
        'quantityTier',
        'productCategory',
        'targetDelivery',
        'files',
      ])

      // First .inquiry-form__pair holds Name and Email only, before the Phone box.
      const pairStart = form.indexOf('<div class="inquiry-form__pair">')
      const phoneStart = form.indexOf('id="inquiry-phone"')
      expect(pairStart).toBeGreaterThan(-1)
      expect(phoneStart).toBeGreaterThan(pairStart)
      const firstPair = form.slice(pairStart, phoneStart)
      expect(firstPair).toContain('id="inquiry-name"')
      expect(firstPair).toContain('id="inquiry-email"')
      expect(firstPair).not.toContain('id="inquiry-job"')
      expect(firstPair).not.toContain('id="inquiry-company"')

      // Native <details class="inquiry-form__more"> starts collapsed, sits below Message and above FilePicker & actions.
      const detailsMatch = /<details class="inquiry-form__more"([^>]*)>([\s\S]*?)<\/details>/.exec(
        form,
      )
      expect(detailsMatch, '<details class="inquiry-form__more"> missing').not.toBeNull()
      expect(detailsMatch?.[1] ?? '').not.toContain('open')

      const detailsHtml = detailsMatch?.[2] ?? ''
      expect(detailsHtml).toContain(
        `<summary class="inquiry-form__more-summary"><span>${expectedSummary}</span>`,
      )
      expect(detailsHtml).toContain('id="inquiry-company"')
      expect(detailsHtml).toContain('id="inquiry-country"')
      expect(detailsHtml).toContain('id="inquiry-job"')
      expect(detailsHtml).toContain('<fieldset class="inquiry-form__subject">')
      expect(detailsHtml).not.toMatch(/\boptional\b/i)

      const messageIdx = form.indexOf('id="inquiry-message"')
      const detailsIdx = form.indexOf('<details class="inquiry-form__more"')
      const filesIdx = form.indexOf('id="inquiry-files"')
      const actionsIdx = form.indexOf('<div class="site-actions">')
      expect(detailsIdx).toBeGreaterThan(messageIdx)
      expect(filesIdx).toBeGreaterThan(detailsIdx)
      expect(actionsIdx).toBeGreaterThan(filesIdx)
    })

    it(`${locale}: omits Subject fieldset and adjusts summary copy when asking about a garment`, async () => {
      const html = renderToStaticMarkup(
        (await ContactPageView({
          searchParams: Promise.resolve({ garment: 'n001', colour: 'black' }),
          locale,
        })) as ReactElement,
      )
      const form = formHtmlOf(html)
      const detailsMatch = /<details class="inquiry-form__more"([^>]*)>([\s\S]*?)<\/details>/.exec(
        form,
      )
      expect(detailsMatch).not.toBeNull()
      expect(detailsMatch?.[1] ?? '').not.toContain('open')
      const detailsHtml = detailsMatch?.[2] ?? ''
      expect(detailsHtml).toContain(
        `<summary class="inquiry-form__more-summary"><span>${expectedWithoutSubject}</span>`,
      )
      // No Subject question: its radios are gone (#832's order-quantity chips reuse the fieldset's
      // class, so the class alone no longer says which question is there).
      expect(detailsHtml).not.toMatch(/type="radio"[^>]*name="subject"/)
      expect(detailsHtml).toContain('id="inquiry-company"')
      expect(detailsHtml).toContain('id="inquiry-country"')
      expect(detailsHtml).toContain('id="inquiry-job"')
    })
  }

  // NEGATIVE CONTROL: opening the disclosure by default is caught.
  it('negative control: detects when <details class="inquiry-form__more"> is rendered open', async () => {
    const form = formHtmlOf(await renderContact('en'))
    const planted = form.replace(
      '<details class="inquiry-form__more">',
      '<details class="inquiry-form__more" open="">',
    )
    expect(planted).not.toBe(form)
    const attrs = /<details class="inquiry-form__more"([^>]*)>/.exec(planted)?.[1] ?? ''
    expect(attrs).toContain('open')
  })
})

describe('ContactPageView inline trust proof, phone usage note, and message guidance', () => {
  for (const [locale, phoneNote, messageNote, certLabel] of [
    ['en', PHONE_FIELD_NOTE, MESSAGE_FIELD_NOTE, 'Certification'],
    ['ru', PHONE_FIELD_NOTE_RU, MESSAGE_FIELD_NOTE_RU, 'Сертификация'],
  ] as const) {
    it(`${locale}: keeps #inquiry-phone required with aria-describedby usage note and adds persistent #inquiry-message guidance without placeholder`, async () => {
      const html = await renderContact(locale)
      const phoneTag = /<input[^>]*id="inquiry-phone"[^>]*>/.exec(html)?.[0] ?? ''
      const messageTag = /<textarea[^>]*id="inquiry-message"[^>]*>/.exec(html)?.[0] ?? ''

      expect(phoneTag).toContain('required=""')
      expect(phoneTag).toContain('aria-describedby="inquiry-phone-note"')
      expect(html).toContain(
        `<p class="inquiry-form__note" id="inquiry-phone-note">${phoneNote}</p>`,
      )

      expect(messageTag).toContain('required=""')
      expect(messageTag).toContain('aria-describedby="inquiry-message-note"')
      expect(messageTag).not.toContain('placeholder=')
      expect(html).toContain(
        `<p class="inquiry-form__note" id="inquiry-message-note">${messageNote}</p>`,
      )
    })

    it(`${locale}: renders compact CertMarkPopover and anonymous ClientQuotes in .inquiry-layout__proof after details`, async () => {
      const html = await renderContact(locale)
      const proofIdx = html.indexOf('class="inquiry-layout__proof inquiry-trust"')
      const detailsIdx = html.indexOf('class="inquiry-layout__details contact-grid"')
      expect(proofIdx).toBeGreaterThan(detailsIdx)
      expect(html).toContain(`<p class="field-label">${certLabel}</p>`)
      expect(html).toContain('class="cert__marks cert__trigger"')
      expect(html).toContain('class="client-quotes client-quotes--compact"')
      expect(html).toContain('Sports club, Netherlands')
      expect(html).toContain('/case-studies/dutch-sports-club-team-kits-and-windbreakers')
    })
  }

  it('omits the quote block cleanly when no anonymous quotes are available', async () => {
    const previous = mockQuotes
    mockQuotes = []
    try {
      const html = await renderContact('en')
      expect(html).toContain('class="cert__marks cert__trigger"')
      expect(html).not.toContain('client-quotes--compact')
    } finally {
      mockQuotes = previous
    }
  })
})
