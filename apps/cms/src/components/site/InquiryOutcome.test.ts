import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { InquiryReceived } from './InquiryOutcome'

vi.mock('next/navigation', () => ({
  usePathname: () => '/contact',
}))

describe('InquiryReceived contact place', () => {
  it('marks the confirmation contact line with data-contact-place="inquiry-done"', () => {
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
})
