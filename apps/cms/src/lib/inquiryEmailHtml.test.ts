import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RECEIPT_GIF_RU } from './inquiryEmail.ru'
import type { InquiryInput } from './inquiry'
import {
  buyerReceipt,
  esc,
  inquiryReference,
  RECEIPT_GIF,
  RECEIPT_LOGO,
  teamEmailHtml,
  teamSubject,
  whatsappLink,
} from './inquiryEmailHtml'

const value: InquiryInput = {
  name: 'Dana Okafor',
  company: 'Northfield Athletic',
  email: 'dana@northfield.example',
  message: 'We need 400 training tops.\nTwo colourways.\n\nMarch delivery.',
  jobTitle: 'Head of product',
  country: 'United Kingdom',
  phone: '+44 7700 900123',
  subject: 'Request a quote',
  quantityTier: 'Test run (50 pcs)',
  productCategory: 'Teamwear',
  targetDelivery: '6-8 weeks',
}
const at = new Date('2026-11-10T06:04:54Z')

/*
 * ⚠️ THE REASON THIS FILE EXISTS. Every value in the notice is typed by a stranger; until
 * 2026-11-10 the notice was plain text so that no escape could ever be missed (lib/inquiry.ts).
 * A tag, a broken-out attribute and an entity are planted in EVERY typed field, and none may
 * survive as markup. The control: the same plant, unescaped, IS found by the same search.
 */
describe('the team notice escapes everything a stranger types', () => {
  const TAG = '<img src=x onerror=alert(1)>'
  const BREAKOUT = '" onmouseover="alert(2)'
  const planted: InquiryInput = {
    name: `${TAG}${BREAKOUT}`,
    company: `${TAG}${BREAKOUT}`,
    email: `x${BREAKOUT.replace(/ /g, '')}@evil.example`,
    message: `${TAG}\n${BREAKOUT}`,
    jobTitle: `${TAG}${BREAKOUT}`,
    country: `${TAG}${BREAKOUT}`,
    phone: `+44 ${TAG}`,
    subject: `${TAG}${BREAKOUT}`,
    quantityTier: `${TAG}${BREAKOUT}`,
    productCategory: `${TAG}${BREAKOUT}`,
    targetDelivery: `${TAG}${BREAKOUT}`,
  }
  const html = teamEmailHtml({
    value: planted,
    id: 82,
    receivedAt: at,
    extras: {
      files: [{ name: `${TAG}.pdf`, size: '1 MB' }],
      filesError: TAG,
      adminUrl: 'https://cms.wear-run.help/admin/collections/inquiries/82',
      attribution: {
        acquisitionChannel: 'AI Search',
        landingPage: `/${TAG}${BREAKOUT}`,
        sourcePage: `/${TAG}${BREAKOUT}`,
        referrerDomain: `${TAG}${BREAKOUT}`,
        utmSource: `${TAG}${BREAKOUT}`,
        utmMedium: `${TAG}${BREAKOUT}`,
        utmCampaign: `${TAG}${BREAKOUT}`,
        locale: 'en',
      },
    },
  })

  it('leaves no planted tag or attribute live', () => {
    expect(html).not.toContain('<img src=x')
    // "onerror=" survives as escaped TEXT; what may not exist is a live tag carrying it.
    expect(html).not.toMatch(/<[a-z][^>]*onerror=/i)
    expect(html).not.toMatch(/"\s*onmouseover=/)
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('control: the search finds the plant when it is NOT escaped', () => {
    expect(`<p>${planted.name}</p>`).toContain('<img src=x')
    expect(`<a title="${planted.name}">`).toMatch(/"\s*onmouseover=/)
  })

  it('esc covers the five characters that open markup or attributes', () => {
    expect(esc(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;')
  })
})

describe('the team notice', () => {
  const html = teamEmailHtml({
    value,
    id: 82,
    receivedAt: at,
    extras: { adminUrl: 'https://cms.wear-run.help/admin/collections/inquiries/82' },
  })

  it('opens with the RUN APPAREL wordmark, as the receipt does (owner, 2026-11-11)', () => {
    expect(html).toContain(`src="${RECEIPT_LOGO}"`)
    expect(html.indexOf(RECEIPT_LOGO)).toBeLessThan(html.indexOf('RA-00082'))
  })

  it('leads with the reference, the time in Sialkot, the company and the country', () => {
    expect(html).toContain('RA-00082')
    expect(html).toContain('10 Nov 2026, 11:04 PKT') // 06:04 UTC is 11:04 in Pakistan
    expect(html).toContain('Northfield Athletic')
    expect(html).toContain('from United Kingdom')
  })

  it('offers Reply, WhatsApp and the CMS as one-tap buttons', () => {
    expect(html).toContain(
      'href="mailto:dana@northfield.example?subject=Re%3A%20your%20inquiry%20to%20RUN%20APPAREL%20(RA-00082)"',
    )
    expect(html).toContain('href="https://wa.me/447700900123"')
    expect(html).toContain('href="https://cms.wear-run.help/admin/collections/inquiries/82"')
  })

  it('keeps the message’s own lines', () => {
    expect(html).toContain('We need 400 training tops.<br>Two colourways.<br><br>March delivery.')
  })

  it('renders scope rows when populated and omits them when blank', () => {
    expect(html).toContain('>Quantity<')
    expect(html).toContain('Test run (50 pcs)')
    expect(html).toContain('>Category<')
    expect(html).toContain('Teamwear')
    expect(html).toContain('>Delivery<')
    expect(html).toContain('6-8 weeks')

    const blankScope = teamEmailHtml({
      value: { ...value, quantityTier: '', productCategory: '', targetDelivery: '' },
      id: 82,
      receivedAt: at,
    })
    expect(blankScope).not.toContain('>Quantity<')
    expect(blankScope).not.toContain('>Category<')
    expect(blankScope).not.toContain('>Delivery<')
  })

  it('draws no WhatsApp button for a number without its country code', () => {
    expect(
      teamEmailHtml({ value: { ...value, phone: '07700 900123' }, id: 1, receivedAt: at }),
    ).not.toContain('wa.me/44')
  })

  it('is a whole document, light, and with no script', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).not.toMatch(/<script/i)
  })

  it('renders an escaped Acquisition summary block when attribution is populated and omits it when blank', () => {
    const withAttr = teamEmailHtml({
      value,
      id: 82,
      receivedAt: at,
      extras: {
        attribution: {
          acquisitionChannel: 'AI Search',
          landingPage: '/custom-outerwear-manufacturer',
          sourcePage: '/contact',
          referrerDomain: 'chatgpt.com',
          utmSource: 'chatgpt.com',
          utmMedium: '',
          utmCampaign: 'spring & <summer>',
          locale: 'en',
        },
      },
    })
    expect(withAttr).toContain('>Acquisition<')
    expect(withAttr).toContain('>Channel<')
    expect(withAttr).toContain('AI Search')
    expect(withAttr).toContain('>Landing<')
    expect(withAttr).toContain('/custom-outerwear-manufacturer')
    expect(withAttr).toContain('>UTM source<')
    expect(withAttr).toContain('chatgpt.com')
    expect(withAttr).toContain('spring &amp; &lt;summer&gt;')
    expect(withAttr).not.toContain('>UTM medium<')

    expect(html).not.toContain('>Acquisition<')
    const emptyAttr = teamEmailHtml({
      value,
      id: 82,
      receivedAt: at,
      extras: {
        attribution: {
          landingPage: '',
          sourcePage: '',
          referrerDomain: '',
          utmSource: '',
          utmMedium: '',
          utmCampaign: '',
        },
      },
    })
    expect(emptyAttr).not.toContain('>Acquisition<')
  })
})

describe('teamSubject', () => {
  it('reference, then who, where and what, bounded', () => {
    expect(teamSubject(value, 82)).toBe(
      'RA-00082 · Northfield Athletic (United Kingdom) — Request a quote',
    )
    expect(teamSubject({ ...value, company: '', country: '', subject: '' }, 7)).toBe(
      'RA-00007 · Dana Okafor',
    )
    expect(teamSubject({ ...value, company: 'z'.repeat(400) }, 1).length).toBe(160)
  })
})

describe('whatsappLink', () => {
  it.each([
    ['+44 7700 900123', 'https://wa.me/447700900123'],
    ['+92 300 1234567', 'https://wa.me/923001234567'],
    ['07700 900123', null], // no country code: cannot be dialled from Pakistan
    ['+12', null],
  ])('%j → %j', (phone, link) => {
    expect(whatsappLink(phone)).toBe(link)
  })
})

describe('inquiryReference', () => {
  it('pads to five digits', () => {
    expect(inquiryReference(82)).toBe('RA-00082')
    expect(inquiryReference('123456')).toBe('RA-123456')
  })
})

/*
 * ⚠️ THE RECEIPT MUST NOT CARRY A STRANGER'S WORDS: a receipt that echoes them lets a robot mail
 * its advert to any address, signed by us. Its input type takes no name and no message at all;
 * the subject is shown only when it is one the form itself offers.
 */
describe('the buyer receipt', () => {
  it('names the reference and a subject from the form’s own list', () => {
    const receipt = buyerReceipt({ id: 82, subject: 'Samples' })
    expect(receipt.subject).toBe('We have your inquiry — RUN APPAREL (RA-00082)')
    expect(receipt.html).toContain('RA-00082')
    expect(receipt.html).toContain('>Samples<')
    expect(receipt.text).toContain('You asked about: Samples')
  })

  it('drops a subject the sender typed themselves', () => {
    const advert = 'Cheap followers at spam.example'
    const receipt = buyerReceipt({ id: 82, subject: advert })
    expect(receipt.html).not.toContain(advert)
    expect(receipt.text).not.toContain(advert)
  })

  it('opens with the RUN APPAREL wordmark, linked to the site (owner, 2026-11-10)', () => {
    const { html } = buyerReceipt({ id: 1, subject: '' })
    expect(html).toContain(`src="${RECEIPT_LOGO}"`)
    expect(html).toContain('alt="RUN APPAREL"')
    // First: before the moving header.
    expect(html.indexOf(RECEIPT_LOGO)).toBeLessThan(html.indexOf(RECEIPT_GIF))
  })

  it('moves in its header, with words for anyone who cannot see it', () => {
    const { html } = buyerReceipt({ id: 1, subject: '' })
    expect(html).toContain(`src="${RECEIPT_GIF}"`)
    expect(html).toMatch(/alt="Inquiry received\. [^"]+"/)
  })

  it('promises only what the contact page already says', () => {
    const { text } = buyerReceipt({ id: 1, subject: '' })
    expect(text).toContain('within 24 hours') // /contact: "We reply within 24 hours."
    expect(text).toContain('+92 336 1777313') // the one number (owner, 2026-10-26)
    // Never a price and never a certificate claim (brand rules).
    expect(text).not.toMatch(/\$|USD|PKR|certified/i)
  })
})

/**
 * The receipt in Russian (owner, 2026-11-15), for an inquiry sent from /ru/contact. Same promises,
 * same bounds on what a stranger can put in it; no English picture.
 */
describe('the buyer receipt in Russian', () => {
  it('speaks Russian, names the subject by its Russian label, and links the Russian range', () => {
    const receipt = buyerReceipt({ id: 82, subject: 'Samples', lang: 'ru' })
    expect(receipt.subject).toBe('Мы получили ваш запрос\u00a0— RUN APPAREL (RA-00082)')
    expect(receipt.html).toContain('<html lang="ru">')
    expect(receipt.html).toContain('>Образцы<')
    expect(receipt.text).toContain('Тема запроса: Образцы')
    expect(receipt.html).toContain('href="https://wear-run.com/ru/products"')
    expect(receipt.text).toContain('https://wear-run.com/ru/products')
  })

  it('drops a subject the sender typed themselves, as the English one does', () => {
    const advert = 'Дешёвые подписчики на spam.example'
    const receipt = buyerReceipt({ id: 82, subject: advert, lang: 'ru' })
    expect(receipt.html).not.toContain(advert)
    expect(receipt.text).not.toContain(advert)
  })

  it('moves in its own Russian header, never the English one, with Russian words for anyone who cannot see it', () => {
    const { html } = buyerReceipt({ id: 1, subject: '', lang: 'ru' })
    expect(html).toContain(`src="${RECEIPT_LOGO}"`)
    expect(html).toContain(`src="${RECEIPT_GIF_RU}"`)
    expect(html).not.toContain(`src="${RECEIPT_GIF}"`)
    expect(html.indexOf(RECEIPT_LOGO)).toBeLessThan(html.indexOf(RECEIPT_GIF_RU))
    const alt = html.match(/<img src="[^"]*inquiry-received-ru\.gif"[^>]*alt="([^"]+)"/)?.[1] ?? ''
    expect(alt).toMatch(/^Запрос получен\. /)
    expect(alt).not.toMatch(/[A-Za-z]/)
  })

  it('points at a banner the site actually serves: the file is in public/email', () => {
    const file = new URL(`../../public/email/${RECEIPT_GIF_RU.split('/').pop()}`, import.meta.url)
    const bytes = readFileSync(file)
    expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a')
    expect(bytes.byteLength).toBeLessThan(150_000) // the English one is 100,035 bytes
  })

  it('promises only what the Russian contact page says, with no English left in the words', () => {
    const { html, text } = buyerReceipt({ id: 1, subject: 'Request a quote', lang: 'ru' })
    expect(text).toContain('в течение 24\u00a0часов')
    expect(text).toContain('+92 336 1777313')
    expect(text).not.toMatch(/\$|USD|PKR|руб|сертифиц/i)
    // Every English sentence of the English receipt is gone; only names, the address and links stay.
    const english = buyerReceipt({ id: 1, subject: 'Request a quote' })
    for (const line of english.text.split('\n').filter((l) => /[a-z]{4,} [a-z]{3,}/.test(l))) {
      if (line.startsWith('RUN APPAREL (PVT) LTD')) continue
      expect(text, line).not.toContain(line)
    }
    expect(html).toContain('Запросить расчёт стоимости')
  })
})

/*
 * ⚠️ WITH PICTURES OFF, THE TOP STILL READS (visual audit, 17 Dec 2026). Outlook on Windows blocks
 * pictures until the reader allows them, and the receipt's top showed two empty boxes: the logo's
 * box too small for its own words ("RUN / APPAREL", cut) and the moving header's box with no height
 * and its words in the client's default type. Every picture here gives the box its size (width AND
 * height, which Outlook draws the box from) and styles its alt text (the clients that show styled
 * alt text: Apple Mail, Outlook for Mac, Gmail's web app; Litmus's image-blocking guide), and the
 * logo's name fits its box on one line.
 */
describe('the buyer receipt with pictures off', () => {
  const pictures = (html: string) =>
    [...html.matchAll(/<img\b[^>]*>/g)].map(([tag]) => ({
      tag,
      attr: (name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '',
      style: (name: string) =>
        new RegExp(`(?:^|;)${name}:([^;"]+)`).exec(/style="([^"]*)"/.exec(tag)?.[1] ?? '')?.[1] ??
        '',
    }))

  for (const lang of ['en', 'ru'] as const) {
    it(`${lang}: every picture has words, a box of its own size and type for its words`, () => {
      const found = pictures(buyerReceipt({ id: 1, subject: '', lang }).html)
      expect(found.length).toBeGreaterThan(0)
      for (const picture of found) {
        expect(picture.attr('alt').trim(), picture.tag).not.toBe('')
        expect(Number(picture.attr('width')), picture.tag).toBeGreaterThan(0)
        expect(Number(picture.attr('height')), picture.tag).toBeGreaterThan(0)
        for (const property of ['font-family', 'font-size', 'line-height', 'color'])
          expect(picture.style(property), `${property} on ${picture.tag}`).not.toBe('')
      }
    })

    it(`${lang}: the top says the inquiry arrived in text, not only in pictures`, () => {
      const { html } = buyerReceipt({ id: 1, subject: '', lang })
      const top = html.slice(html.indexOf('<body'), html.indexOf('<h1'))
      // Apple Mail's engine shows a blocked picture as an empty box, alt text and all: what is left
      // is the text between the tags (owner, 17 Dec 2026: the line beside the logo).
      const words = top.replace(/<[^>]*>/g, ' ')
      expect(words).toContain(lang === 'ru' ? 'Запрос получен' : 'Inquiry received')
    })

    it(`${lang}: the logo's name fits its box on one line`, () => {
      const logo = pictures(buyerReceipt({ id: 1, subject: '', lang }).html).find(
        (picture) => picture.attr('src') === RECEIPT_LOGO,
      )
      expect(logo, 'no logo').toBeDefined()
      if (!logo) return
      const size = Number.parseFloat(logo.style('font-size'))
      // Arial Black-weight capitals run about 0.72em each: "RUN APPAREL" is 11 of them.
      expect(logo.attr('alt').length * size * 0.72).toBeLessThanOrEqual(Number(logo.attr('width')))
      expect(Number.parseFloat(logo.style('line-height'))).toBeLessThanOrEqual(
        Number(logo.attr('height')),
      )
    })
  }
})
