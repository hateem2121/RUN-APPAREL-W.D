import { describe, expect, it } from 'vitest'
import { kitWhatsAppUrl } from './kitWhatsApp'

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
