import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { InquiryReceived } from './InquiryOutcome'

const { mockPathname } = vi.hoisted(() => ({
  mockPathname: vi.fn(() => '/contact'),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
}))

describe('InquiryReceived contact place', () => {
  it('marks the confirmation contact line with data-contact-place="inquiry-done"', () => {
    mockPathname.mockReturnValue('/contact')
    const html = renderToStaticMarkup(
      createElement(InquiryReceived, {
        thanks: 'We received your inquiry.',
        email: 'inquiry@wear-run.com',
        whatsappHref: 'https://wa.me/923361777313',
        whatsappLabel: '+92 336 1777313',
      }),
    )
    const lineMatch = /<p class="inquiry-done__line"[^>]*>[\s\S]*?<\/p>/.exec(html)
    expect(lineMatch).not.toBeNull()
    expect(lineMatch?.[0]).toContain('data-contact-place="inquiry-done"')
    expect(lineMatch?.[0]).toContain('href="mailto:inquiry@wear-run.com"')
    expect(lineMatch?.[0]).toContain('href="https://wa.me/923361777313"')
  })

  it('renders the validated reference ID for verified inquiries', () => {
    mockPathname.mockReturnValue('/contact')
    const html = renderToStaticMarkup(
      createElement(InquiryReceived, {
        thanks: 'We received your inquiry.',
        email: 'inquiry@wear-run.com',
        whatsappHref: 'https://wa.me/923361777313',
        whatsappLabel: '+92 336 1777313',
        reference: 'RA-00082',
      }),
    )
    expect(html).toContain('inquiry-done__tick')
    expect(html).toContain('Reference:')
    expect(html).toContain('RA-00082')
  })

  it('renders honest manual-review copy, reference ID, and direct links when held in EN and RU', () => {
    mockPathname.mockReturnValue('/contact')
    const enHtml = renderToStaticMarkup(
      createElement(InquiryReceived, {
        thanks: 'Held text.',
        email: 'inquiry@wear-run.com',
        whatsappHref: 'https://wa.me/923361777313',
        whatsappLabel: '+92 336 1777313',
        held: true,
        reference: 'RA-00082',
      }),
    )
    expect(enHtml).toContain('inquiry-done--held')
    expect(enHtml).toContain('Saved for manual review.')
    expect(enHtml).toContain('RA-00082')
    expect(enHtml).toContain('Reach us directly:')
    expect(enHtml).not.toContain('inquiry-done__tick')

    mockPathname.mockReturnValue('/ru/contact')
    const ruHtml = renderToStaticMarkup(
      createElement(InquiryReceived, {
        thanks: 'Held text RU.',
        email: 'inquiry@wear-run.com',
        whatsappHref: 'https://wa.me/923361777313',
        whatsappLabel: '+92 336 1777313',
        held: true,
        reference: 'RA-00082',
      }),
    )
    expect(ruHtml).toContain('Запрос сохранён для ручной проверки.')
    expect(ruHtml).toContain('Номер запроса:')
    expect(ruHtml).toContain('RA-00082')
    expect(ruHtml).toContain('Связаться напрямую:')
    expect(ruHtml).not.toContain('inquiry-done__tick')
  })
})
