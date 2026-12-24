import { describe, expect, it } from 'vitest'
import { kitMailtoUrl, kitWhatsAppUrl } from './kitWhatsApp'

const wine = { productName: 'VELOCITY', productCode: 'N001', colourName: 'Wine', quantity: 250 }
const black = { productName: 'VELOCITY', productCode: 'N001', colourName: 'Black' }
const text = (url: string) => new URL(url).searchParams.get('text') ?? ''

describe('WhatsApp from the quote picker', () => {
  it('names every garment, with its quantity, in both languages', () => {
    for (const locale of ['en', 'ru'] as const) {
      const message = text(kitWhatsAppUrl('+92 300 1234567', locale, [wine, black]))
      expect(message).toContain('Wine')
      expect(message).toContain('250')
      expect(message).toContain('Black')
    }
    expect(kitWhatsAppUrl('+92 300 1234567', 'en', [wine])).toContain('https://wa.me/923001234567?')
  })

  it('is the general hello once the list is empty', () => {
    expect(text(kitWhatsAppUrl('+92 300 1234567', 'en', []))).toContain('visiting wear-run.com')
  })
})

describe('an email from the contact page (24 Dec 2026)', () => {
  const read = (url: string) => {
    const at = new URL(url)
    return { subject: at.searchParams.get('subject'), body: at.searchParams.get('body') ?? '' }
  }
  const to = 'inquiry@wear-run.com'

  it('names the garments in the subject and says what the WhatsApp message says', () => {
    expect(read(kitMailtoUrl(to, 'en', [wine])).subject).toBe('Product Inquiry: VELOCITY / Wine')
    expect(read(kitMailtoUrl(to, 'ru', [wine])).subject).toBe('Запрос по изделию: VELOCITY / Wine')
    expect(read(kitMailtoUrl(to, 'en', [wine, black])).subject).toBe(
      'Quote for 2 garments: N001, N001',
    )
    expect(read(kitMailtoUrl(to, 'ru', [wine, black])).subject).toBe(
      'Изделия в запросе: N001, N001',
    )
    for (const locale of ['en', 'ru'] as const) {
      expect(read(kitMailtoUrl(to, locale, [wine, black])).body).toBe(
        text(kitWhatsAppUrl('+92 300 1234567', locale, [wine, black])),
      )
    }
  })

  it('writes a space as %20: a mail app shows a plus sign as a plus sign', () => {
    expect(kitMailtoUrl(to, 'en', [wine])).toMatch(
      /^mailto:inquiry@wear-run\.com\?subject=[^+\s]+$/,
    )
  })

  it('is the plain address when no garment is chosen', () => {
    expect(kitMailtoUrl(to, 'en', [])).toBe('mailto:inquiry@wear-run.com')
  })
})
