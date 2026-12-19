import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RU_NAV_LINKS, SITE_NAV_LINKS } from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const route = vi.hoisted(() => ({ path: '/products' }))

vi.mock('next/navigation', () => ({
  usePathname: () => route.path,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
  useLinkStatus: () => ({ pending: false }),
}))

import { NavLinks } from './NavLinks'

const SITE_DIR = import.meta.dirname
const BARE_CONTACT_HREF = /href=["'](?:\/ru)?\/contact["']/

/** The menu's last link: Contact since 18 Dec 2026 (owner, D60), with its own aria-current rule. */
const lastLink = () => {
  const links = renderToStaticMarkup(createElement(NavLinks)).match(/<a [^>]*>/g) ?? []
  return links.at(-1) ?? ''
}

describe('the menu ends on Contact, which keeps aria-current="page" with its #inquiry href', () => {
  beforeEach(() => {
    route.path = '/products'
  })

  it('links to /contact#inquiry and /ru/contact#inquiry in SITE_NAV_LINKS and RU_NAV_LINKS', () => {
    expect(SITE_NAV_LINKS.at(-1)?.href).toBe('/contact#inquiry')
    expect(RU_NAV_LINKS.at(-1)?.href).toBe('/ru/contact#inquiry')
    expect(RU_NAV_LINKS.at(-1)?.label).toBe('Контакты')
  })

  it('sets aria-current="page" on /contact and /ru/contact despite the #inquiry fragment', () => {
    for (const [path, expectedHref] of [
      ['/contact', '/contact#inquiry'],
      ['/ru/contact', '/ru/contact#inquiry'],
    ] as const) {
      route.path = path
      const html = lastLink()
      expect(html, path).toContain(`href="${expectedHref}"`)
      expect(html, path).toContain('aria-current="page"')
    }
  })

  it('omits aria-current on non-contact pages', () => {
    for (const [path, expectedHref] of [
      ['/products', '/contact#inquiry'],
      ['/ru/products', '/ru/contact#inquiry'],
    ] as const) {
      route.path = path
      const html = lastLink()
      expect(html, path).toContain(`href="${expectedHref}"`)
      expect(html, path).not.toContain('aria-current="page"')
    }
  })
})

describe('no sitewide primary contact CTA links to bare /contact', () => {
  const CTA_COMPONENTS = [
    'HomeHero.tsx',
    'FactsBento.tsx',
    'ArticleParts.tsx',
    'MobileContactBar.tsx',
    'FooterTab.tsx',
    'NavLinks.tsx',
  ] as const

  it('finds zero bare /contact or /ru/contact hrefs in the six sitewide contact components', () => {
    for (const file of CTA_COMPONENTS) {
      const source = readFileSync(join(SITE_DIR, file), 'utf8')
      expect(source, `${file} must not link to bare /contact`).not.toMatch(BARE_CONTACT_HREF)
    }
  })

  // NEGATIVE CONTROL: a bare href="/contact" or href="/ru/contact" is caught by the same guard.
  it('catches a planted bare /contact or /ru/contact href', () => {
    expect('<Link className="btn btn--primary" href="/contact">').toMatch(BARE_CONTACT_HREF)
    expect('<Link className="site-footer__tab" href="/ru/contact">').toMatch(BARE_CONTACT_HREF)
    expect('<Link className="btn btn--primary" href="/contact#inquiry">').not.toMatch(
      BARE_CONTACT_HREF,
    )
  })
})
