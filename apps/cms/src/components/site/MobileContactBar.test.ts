import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let currentPath = '/products'

vi.mock('next/navigation', () => ({
  usePathname: () => currentPath,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

import { buildMobileWhatsAppHref, isContactPath, MobileContactBar } from './MobileContactBar'

describe('MobileContactBar helpers', () => {
  it('identifies /contact and /ru/contact as contact routes', () => {
    expect(isContactPath('/contact')).toBe(true)
    expect(isContactPath('/ru/contact')).toBe(true)
    expect(isContactPath('/products')).toBe(false)
    expect(isContactPath('/')).toBe(false)
    expect(isContactPath(null)).toBe(false)
  })

  it('builds a normalized wa.me href with page context', () => {
    const enHref = buildMobileWhatsAppHref('+92-336-1777313', '/products', 'en')
    expect(enHref).toMatch(/^https:\/\/wa\.me\/923361777313\?text=/)
    expect(decodeURIComponent(enHref)).toContain('/products')

    const ruHref = buildMobileWhatsAppHref('+92-336-1777313', '/ru/products', 'ru')
    expect(ruHref).toMatch(/^https:\/\/wa\.me\/923361777313\?text=/)
    expect(decodeURIComponent(ruHref)).toContain('/ru/products')
  })
})

describe('MobileContactBar SSR markup', () => {
  beforeEach(() => {
    currentPath = '/products'
  })

  it('renders an <aside aria-label="Contact"> with WhatsApp us and Start a conversation on English pages', () => {
    const html = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'en' }),
    )
    expect(html).toContain('<aside class="site-action-bar" aria-label="Contact"')
    expect(html).not.toContain('data-tucked')
    expect(html).toContain('href="https://wa.me/923361777313?text=')
    expect(html).toContain('WhatsApp us')
    expect(html).toContain('href="/contact"')
    expect(html).toContain('Start a conversation')
  })

  it('renders Russian chrome strings and /ru/contact on Russian pages', () => {
    currentPath = '/ru/products'
    const html = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'ru' }),
    )
    expect(html).toContain('<aside class="site-action-bar" aria-label="Контакты"')
    expect(html).not.toContain('data-tucked')
    expect(html).toContain('Написать в WhatsApp')
    expect(html).toContain('href="/ru/contact"')
    expect(html).toContain('Обсудить проект')
  })

  it('sets data-tucked and removes links from tab order on /contact and /ru/contact', () => {
    currentPath = '/contact'
    const enHtml = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'en' }),
    )
    expect(enHtml).toContain('data-tucked=""')
    expect(enHtml.match(/tabindex="-1"/g)).toHaveLength(2)

    currentPath = '/ru/contact'
    const ruHtml = renderToStaticMarkup(
      createElement(MobileContactBar, { whatsappNumber: '+92-336-1777313', locale: 'ru' }),
    )
    expect(ruHtml).toContain('data-tucked=""')
    expect(ruHtml.match(/tabindex="-1"/g)).toHaveLength(2)
  })

  it('uses CONSENT_VISIBILITY_EVENT instead of a document-wide MutationObserver', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const source = readFileSync(join(import.meta.dirname, 'MobileContactBar.tsx'), 'utf8')
    expect(source).toContain('CONSENT_VISIBILITY_EVENT')
    expect(source).not.toContain('MutationObserver')
  })
})
