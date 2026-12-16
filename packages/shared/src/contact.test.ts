import { describe, expect, it } from 'vitest'
import * as contactEn from './contact'
import {
  askAboutGarmentMessage,
  askAboutGarmentPath,
  askAboutGarmentSubject,
  askAboutGarmentsMessage,
  askAboutGarmentsPath,
  askAboutGarmentsSubject,
  askedGarment,
  askedGarments,
  buildContextualWhatsAppMessageEn,
  buildContextualWhatsAppUrlEn,
  buildEnquiryBody,
  buildEnquirySubject,
  buildMailtoUrl,
  buildWhatsAppUrl,
  formatPhoneForDisplay,
  MAX_QUOTE_GARMENTS,
  normalizeWhatsAppNumber,
  parseGarmentPairToken,
  type WhatsAppContext,
} from './contact'
import {
  askAboutGarmentMessageRu,
  askAboutGarmentsMessageRu,
  buildContextualWhatsAppMessageRu,
  buildContextualWhatsAppUrlRu,
  buildEnquiryBodyRu,
  buildEnquirySubjectRu,
  buildMailtoUrlRu,
  buildWhatsAppUrlRu,
  CRASHED_ENQUIRY_RU,
  UNAVAILABLE_ENQUIRY_RU,
  UNREACHABLE_ENQUIRY_RU,
} from './contact.ru'
import { buildContextualWhatsAppUrl } from './contextualWhatsApp'
import { findBritishSpellings } from '../../../scripts/copy-rules.mjs'

const ctx = {
  productName: 'Velocity Performance Tee',
  productCode: 'N001',
  colourName: 'Navy',
}

describe('buildEnquirySubject', () => {
  it('matches the locked template', () => {
    expect(buildEnquirySubject(ctx)).toBe('Product Inquiry: Velocity Performance Tee / Navy')
  })
})

describe('buildEnquiryBody', () => {
  it('contains the locked template lines in order', () => {
    const body = buildEnquiryBody(ctx)
    expect(body.startsWith('Hello RUN Team,')).toBe(true)
    expect(body).toContain('I am interested in Velocity Performance Tee (N001) in Navy.')
    for (const line of [
      'Company:',
      'Brand / website:',
      'My role:',
      'Country / target market:',
      'Estimated quantity:',
      'Target delivery date:',
      'Requirements / customization needed:',
      'Do you have a tech pack, artwork or reference image? Yes / No',
      'Please contact me to discuss this product.',
    ]) {
      expect(body).toContain(line)
    }
    expect(body.endsWith('Regards,\n[Name]')).toBe(true)
  })
})

describe('buildMailtoUrl', () => {
  it('encodes subject and body', () => {
    const url = buildMailtoUrl('inquiry@wear-run.com', ctx)
    expect(url.startsWith('mailto:inquiry@wear-run.com?subject=')).toBe(true)
    expect(url).toContain(encodeURIComponent('Product Inquiry: Velocity Performance Tee / Navy'))
    expect(url).toContain('&body=')
    expect(url).not.toContain('\n')
  })
})

describe('WhatsApp', () => {
  it('normalises numbers to wa.me digits', () => {
    expect(normalizeWhatsAppNumber('+92-336-1777313')).toBe('923361777313')
    expect(normalizeWhatsAppNumber('+92 336 1777313')).toBe('923361777313')
  })
  it('builds a wa.me url with encoded text', () => {
    const url = buildWhatsAppUrl('+923361777313', ctx)
    expect(url.startsWith('https://wa.me/923361777313?text=')).toBe(true)
    expect(url).toContain(encodeURIComponent('Hello RUN Team,'))
  })
})

describe('formatPhoneForDisplay (VA-57)', () => {
  it('groups a Pakistani mobile number the way E.123 writes it', () => {
    expect(formatPhoneForDisplay('+923361777313')).toBe('+92 336 1777313')
    expect(formatPhoneForDisplay('923361777313')).toBe('+92 336 1777313')
    expect(formatPhoneForDisplay(' +923361777313 ')).toBe('+92 336 1777313')
  })
  it('shows a number the owner already spaced exactly as typed', () => {
    expect(formatPhoneForDisplay('+92 336 177 7313')).toBe('+92 336 177 7313')
  })
  it('never guesses a grouping for any other number', () => {
    // Negative controls: a landline, another country and a malformed value stay as stored.
    expect(formatPhoneForDisplay('+92524000000')).toBe('+92524000000')
    expect(formatPhoneForDisplay('+4930123456')).toBe('+4930123456')
    expect(formatPhoneForDisplay('+92336177731')).toBe('+92336177731')
  })
  it('leaves the link digits untouched', () => {
    expect(normalizeWhatsAppNumber(formatPhoneForDisplay('+923361777313'))).toBe('923361777313')
  })
})

describe('the enquiry template is written in American spelling — owner decision 2026-09-04', () => {
  it('has no British forms in the words it always sends', () => {
    const context = { productName: 'Velocity Tee', productCode: 'N001', colourName: 'Wine' }
    expect(
      findBritishSpellings(`${buildEnquirySubject(context)}\n${buildEnquiryBody(context)}`),
    ).toEqual([])
  })
})

describe('"Ask about this garment" (polish S10)', () => {
  it('opens the contact page’s form with the garment and colour as slugs', () => {
    expect(askAboutGarmentPath('r-xmp', 'wine')).toBe('/contact?garment=r-xmp&colour=wine#inquiry')
  })

  it('names the garment, its code and its colour as the inquiry’s subject', () => {
    expect(askAboutGarmentSubject(ctx)).toBe('Velocity Performance Tee (N001) / Navy')
  })

  it('reads the two slugs back, and nothing else', () => {
    expect(askedGarment({ garment: 'r-xmp', colour: 'wine' })).toEqual({
      productSlug: 'r-xmp',
      colourSlug: 'wine',
    })
    // A typed or pasted address is tidied the way a QR typo is (normalizeSlug).
    expect(askedGarment({ garment: ' R-XMP ', colour: 'Wine' })).toEqual({
      productSlug: 'r-xmp',
      colourSlug: 'wine',
    })
  })

  it('opens an empty form for a missing, repeated or empty value', () => {
    expect(askedGarment({})).toBeNull()
    expect(askedGarment({ garment: 'r-xmp' })).toBeNull()
    expect(askedGarment({ garment: ['r-xmp', 'rxps'], colour: 'wine' })).toBeNull()
    expect(askedGarment({ garment: '---', colour: 'wine' })).toBeNull()
  })

  it('starts the message with the enquiry template’s own sentence, then room to write', () => {
    expect(askAboutGarmentMessage(ctx)).toBe(
      'I am interested in Velocity Performance Tee (N001) in Navy.\n\n',
    )
    expect(buildEnquiryBody(ctx)).toContain(askAboutGarmentMessage(ctx).trim())
    expect(findBritishSpellings(askAboutGarmentMessage(ctx))).toEqual([])
  })
})

describe('Russian contact module (contact.ru.ts)', () => {
  const CYRILLIC = /[Ѐ-ӿ]/

  it('keeps contact.ts English-only with zero Cyrillic characters', () => {
    for (const [name, value] of Object.entries(contactEn)) {
      const source = typeof value === 'function' ? value.toString() : String(value)
      expect(source, `contact.ts export ${name} contains Cyrillic`).not.toMatch(CYRILLIC)
    }
    expect(buildEnquirySubject(ctx)).not.toMatch(CYRILLIC)
    expect(buildEnquiryBody(ctx)).not.toMatch(CYRILLIC)
    expect(askAboutGarmentMessage(ctx)).not.toMatch(CYRILLIC)
    expect(askAboutGarmentSubject(ctx)).not.toMatch(CYRILLIC)
    expect(decodeURIComponent(buildMailtoUrl('inquiry@wear-run.com', ctx))).not.toMatch(CYRILLIC)
    expect(decodeURIComponent(buildWhatsAppUrl('+923361777313', ctx))).not.toMatch(CYRILLIC)
  })

  it('builds Russian subject and structured B2B body around untranslated CMS identifiers', () => {
    expect(buildEnquirySubjectRu(ctx)).toBe('Запрос по изделию: Velocity Performance Tee / Navy')

    const body = buildEnquiryBodyRu(ctx)
    expect(body.startsWith('Здравствуйте, команда RUN APPAREL!')).toBe(true)
    expect(body).toContain(
      'Меня интересует изделие Velocity Performance Tee (N001), расцветка Navy.',
    )
    for (const line of [
      'Компания:',
      'Бренд / сайт:',
      'Должность:',
      'Страна / целевой рынок:',
      'Ориентировочное количество:',
      'Желаемый срок поставки:',
      'Требования и доработки:',
      'Есть техпакет, макет или референс? Да / Нет',
      'Пожалуйста, свяжитесь со мной, чтобы обсудить это изделие.',
    ]) {
      expect(body).toContain(line)
    }
    expect(body.endsWith('С уважением,\n[Имя]')).toBe(true)
  })

  it('builds the Russian garment form prefill matching the Russian body opening sentence', () => {
    expect(askAboutGarmentMessageRu(ctx)).toBe(
      'Меня интересует изделие Velocity Performance Tee (N001), расцветка Navy.\n\n',
    )
    expect(buildEnquiryBodyRu(ctx)).toContain(askAboutGarmentMessageRu(ctx).trim())
  })

  it('builds encoded Russian mailto and wa.me URLs', () => {
    const mailto = buildMailtoUrlRu('inquiry@wear-run.com', ctx)
    expect(mailto.startsWith('mailto:inquiry@wear-run.com?subject=')).toBe(true)
    expect(mailto).toContain(
      encodeURIComponent('Запрос по изделию: Velocity Performance Tee / Navy'),
    )
    expect(mailto).toContain('&body=')
    expect(mailto).not.toContain('\n')
    expect(decodeURIComponent(mailto)).toContain('Здравствуйте, команда RUN APPAREL!')

    const wa = buildWhatsAppUrlRu('+923361777313', ctx)
    expect(wa.startsWith('https://wa.me/923361777313?text=')).toBe(true)
    expect(decodeURIComponent(wa)).toContain(
      'Меня интересует изделие Velocity Performance Tee (N001), расцветка Navy.',
    )
  })

  it('provides distinct Russian fallback enquiry contexts for error states', () => {
    for (const fallback of [UNREACHABLE_ENQUIRY_RU, CRASHED_ENQUIRY_RU, UNAVAILABLE_ENQUIRY_RU]) {
      expect(fallback.productName).toMatch(CYRILLIC)
      expect(fallback.productCode).toMatch(CYRILLIC)
      expect(fallback.colourName).toMatch(CYRILLIC)
    }
    expect(CRASHED_ENQUIRY_RU.productCode).not.toBe(UNAVAILABLE_ENQUIRY_RU.productCode)
    expect(UNREACHABLE_ENQUIRY_RU.productCode).not.toBe(UNAVAILABLE_ENQUIRY_RU.productCode)
  })
})

describe('buildContextualWhatsAppUrl', () => {
  const contexts: readonly [string, WhatsAppContext, string, string][] = [
    [
      'garment',
      {
        kind: 'garment',
        garment: { productName: 'Velocity Tee', productCode: 'N001', colourName: 'Navy' },
      },
      'Velocity Tee (N001) in Navy',
      'Velocity Tee (N001), расцветка Navy',
    ],
    [
      'family',
      { kind: 'family', name: 'Teamwear & Uniforms' },
      'Teamwear & Uniforms',
      '«Teamwear & Uniforms»',
    ],
    [
      'guide',
      { kind: 'guide', title: 'Minimum Order and Samples' },
      'Minimum Order and Samples',
      '«Minimum Order and Samples»',
    ],
    [
      'template',
      { kind: 'template', name: 'Tech Pack Template' },
      'Tech Pack Template',
      '«Tech Pack Template»',
    ],
    [
      'page',
      { kind: 'page', path: '/products' },
      '/products on wear-run.com',
      '/products на wear-run.com',
    ],
    ['general', { kind: 'general' }, 'visiting wear-run.com', 'Смотрю сайт wear-run.com'],
  ]

  for (const [label, context, expectedEn, expectedRu] of contexts) {
    it(`builds localized contextual URLs for ${label} context`, () => {
      const enUrl = buildContextualWhatsAppUrl('+92-336-1777313', 'en', context)
      expect(enUrl).toBe(buildContextualWhatsAppUrlEn('+92-336-1777313', context))
      expect(enUrl.startsWith('https://wa.me/923361777313?text=')).toBe(true)
      const enText = decodeURIComponent(enUrl.split('?text=')[1] ?? '')
      expect(enText).toBe(buildContextualWhatsAppMessageEn(context))
      expect(enText).toContain(expectedEn)
      expect(enText).not.toMatch(/[Ѐ-ӿ]/)
      expect(findBritishSpellings(enText)).toEqual([])

      const ruUrl = buildContextualWhatsAppUrl('+92-336-1777313', 'ru', context)
      expect(ruUrl).toBe(buildContextualWhatsAppUrlRu('+92-336-1777313', context))
      expect(ruUrl.startsWith('https://wa.me/923361777313?text=')).toBe(true)
      const ruText = decodeURIComponent(ruUrl.split('?text=')[1] ?? '')
      expect(ruText).toBe(buildContextualWhatsAppMessageRu(context))
      expect(ruText).toContain(expectedRu)
      expect(ruText).toMatch(/[Ѐ-ӿ]/)
    })
  }
})

describe('multi-garment quote query and builders', () => {
  it('parses slug:colour tokens and rejects malformed entries', () => {
    expect(parseGarmentPairToken('r-snp:scrum-olive')).toEqual({
      productSlug: 'r-snp',
      colourSlug: 'scrum-olive',
    })
    expect(parseGarmentPairToken(' RXPS : Wine ')).toEqual({
      productSlug: 'rxps',
      colourSlug: 'wine',
    })
    expect(parseGarmentPairToken('rxps')).toBeNull()
    expect(parseGarmentPairToken('rxps:wine:extra')).toBeNull()
    expect(parseGarmentPairToken(':wine')).toBeNull()
    expect(parseGarmentPairToken('rxps:---')).toBeNull()
  })

  it('parses ?garments=slug:colour,slug2:colour2 up to 10 unique pairs and preserves legacy links', () => {
    expect(askedGarments({ garments: 'r-snp:olive,rxps:wine,r-snp:olive,bad' })).toEqual([
      { productSlug: 'r-snp', colourSlug: 'olive' },
      { productSlug: 'rxps', colourSlug: 'wine' },
    ])
    // Legacy single-garment link still works identically.
    expect(askedGarments({ garment: 'rxps', colour: 'wine' })).toEqual([
      { productSlug: 'rxps', colourSlug: 'wine' },
    ])
    // Caps at MAX_QUOTE_GARMENTS (10) unique pairs.
    const twelve = Array.from({ length: 12 }, (_, i) => `g-${i + 1}:black`).join(',')
    expect(askedGarments({ garments: twelve })).toHaveLength(MAX_QUOTE_GARMENTS)
    // Repeated array value for garments is ignored safely.
    expect(askedGarments({ garments: ['rxps:wine', 'r-snp:olive'] })).toEqual([])
  })

  it('builds deduplicated multi-garment paths capped at 10', () => {
    expect(
      askAboutGarmentsPath([
        { productSlug: 'r-snp', colourSlug: 'olive' },
        { productSlug: 'rxps', colourSlug: 'wine' },
        { productSlug: 'r-snp', colourSlug: 'olive' },
      ]),
    ).toBe('/contact?garments=r-snp:olive,rxps:wine#inquiry')
    expect(askAboutGarmentsPath([])).toBe('/contact#inquiry')
  })

  it('formats English and Russian multi-garment messages and canonical subjects', () => {
    const items = [
      { ...ctx, quantity: 250 },
      { productName: 'Coach Jacket', productCode: 'R-CCH', colourName: 'Navy' },
    ]
    expect(askAboutGarmentsMessage([])).toBe('')
    expect(askAboutGarmentsMessage([ctx])).toBe(askAboutGarmentMessage(ctx))
    expect(askAboutGarmentsMessage([{ ...ctx, quantity: 100 }])).toBe(
      'I am interested in Velocity Performance Tee (N001) in Navy (qty: 100).\n\n',
    )
    const multiEn = askAboutGarmentsMessage(items)
    expect(multiEn).toContain('I am interested in 2 garments:')
    expect(multiEn).toContain('- Velocity Performance Tee (N001) — Navy (qty: 250)')
    expect(multiEn).toContain('- Coach Jacket (R-CCH) — Navy')
    expect(findBritishSpellings(multiEn)).toEqual([])

    expect(askAboutGarmentsSubject([])).toBe('')
    expect(askAboutGarmentsSubject([ctx])).toBe(askAboutGarmentSubject(ctx))
    expect(askAboutGarmentsSubject(items)).toBe('Quote for 2 garments: N001, R-CCH')

    expect(askAboutGarmentsMessageRu([])).toBe('')
    expect(askAboutGarmentsMessageRu([ctx])).toBe(askAboutGarmentMessageRu(ctx))
    expect(askAboutGarmentsMessageRu([{ ...ctx, quantity: 100 }])).toBe(
      'Меня интересует изделие Velocity Performance Tee (N001), расцветка Navy (100 шт.).\n\n',
    )
    const multiRu = askAboutGarmentsMessageRu(items)
    expect(multiRu).toContain('Меня интересуют 2 изделия:')
    expect(multiRu).toContain('- Velocity Performance Tee (N001) — Navy (250 шт.)')
    expect(multiRu).toContain('- Coach Jacket (R-CCH) — Navy')
    const fiveRu = askAboutGarmentsMessageRu(Array.from({ length: 5 }, () => ctx))
    expect(fiveRu).toContain('Меня интересуют 5 изделий:')
  })
})
