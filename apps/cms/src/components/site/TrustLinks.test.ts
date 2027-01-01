import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ProductCard, PublicSiteSettings } from '../../lib/content'
import { FAMILY_PAGES } from '../../lib/familyPages'
import { FAMILY_PAGES_RU } from '../../lib/familyPages.ru'
import { hasRussianTwin } from '../../lib/locale'
import { EMPTY_FOOTER } from '../../lib/projectPublic'
import { AboutPage } from './AboutPage'
import { FactoryPage } from './FactoryPage'
import { FamilyLanding } from './FamilyLanding'
import { ProductsPageView } from './ProductsPage'

let currentPathname = '/'

vi.mock('next/navigation', () => ({
  usePathname: () => currentPathname,
  permanentRedirect: vi.fn(),
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

const TEST_SETTINGS: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  footer: EMPTY_FOOTER,
  logoUrl: null,
  logoMimeType: null,
  familyLists: {},
}

vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => TEST_SETTINGS,
  getProductCards: async () => [] as ProductCard[],
}))

const ALL_SEVEN_CATEGORIES = [
  '/custom-teamwear-manufacturer',
  '/custom-football-kit-manufacturer',
  '/custom-activewear-manufacturer',
  '/private-label-casual-wear-manufacturer',
  '/custom-outerwear-manufacturer',
  '/custom-soccer-ball-manufacturer',
  '/custom-sports-accessories-manufacturer',
] as const

const TRUST_TARGETS = [
  '/press',
  '/case-studies',
  '/journal',
  '/about',
  '/guides/what-sportswear-buyers-ask',
] as const

const extractHrefs = (html: string): string[] =>
  [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1] ?? '')

describe('contextual <main> trust links and /about 7-category coverage', () => {
  it('links all 7 commercial manufacturer categories on /about and /ru/about', () => {
    currentPathname = '/about'
    const enHtml = renderToStaticMarkup(AboutPage({ locale: 'en' }))
    const enHrefs = new Set(extractHrefs(enHtml))
    for (const path of ALL_SEVEN_CATEGORIES) {
      expect(enHrefs.has(path), `/about missing ${path}`).toBe(true)
    }

    currentPathname = '/ru/about'
    const ruHtml = renderToStaticMarkup(AboutPage({ locale: 'ru' }))
    const ruHrefs = new Set(extractHrefs(ruHtml))
    for (const path of ALL_SEVEN_CATEGORIES) {
      expect(ruHrefs.has(`/ru${path}`), `/ru/about missing /ru${path}`).toBe(true)
      expect(ruHrefs.has(path), `/ru/about leaked English ${path}`).toBe(false)
    }
  })

  // Two since D75 (31 Dec 2026): the buyer pages leave these links to the footer directly below them.
  it('gives each trust target at least 2 contextual <main> inbound links in EN and RU', async () => {
    const enPages: Array<{ path: string; html: string }> = []
    const ruPages: Array<{ path: string; html: string }> = []

    for (let i = 0; i < FAMILY_PAGES.length; i += 1) {
      const enPage = FAMILY_PAGES[i]
      const ruPage = FAMILY_PAGES_RU[i]
      if (!enPage || !ruPage) continue

      currentPathname = enPage.path
      enPages.push({
        path: enPage.path,
        html: renderToStaticMarkup(
          createElement(FamilyLanding, {
            page: enPage,
            products: [],
            settings: TEST_SETTINGS,
            locale: 'en',
          }),
        ),
      })

      currentPathname = `/ru${ruPage.path}`
      ruPages.push({
        path: `/ru${ruPage.path}`,
        html: renderToStaticMarkup(
          createElement(FamilyLanding, {
            page: ruPage,
            products: [],
            settings: TEST_SETTINGS,
            locale: 'ru',
          }),
        ),
      })
    }

    currentPathname = '/products'
    enPages.push({
      path: '/products',
      html: renderToStaticMarkup(
        (await ProductsPageView({
          searchParams: Promise.resolve({}),
          locale: 'en',
        })) as ReactElement,
      ),
    })

    currentPathname = '/ru/products'
    ruPages.push({
      path: '/ru/products',
      html: renderToStaticMarkup(
        (await ProductsPageView({
          searchParams: Promise.resolve({}),
          locale: 'ru',
        })) as ReactElement,
      ),
    })

    currentPathname = '/about'
    enPages.push({
      path: '/about',
      html: renderToStaticMarkup(AboutPage({ locale: 'en' })),
    })

    currentPathname = '/ru/about'
    ruPages.push({
      path: '/ru/about',
      html: renderToStaticMarkup(AboutPage({ locale: 'ru' })),
    })

    currentPathname = '/inside-the-factory'
    enPages.push({
      path: '/inside-the-factory',
      html: renderToStaticMarkup(FactoryPage({ locale: 'en' })),
    })

    currentPathname = '/ru/inside-the-factory'
    ruPages.push({
      path: '/ru/inside-the-factory',
      html: renderToStaticMarkup(FactoryPage({ locale: 'ru' })),
    })

    for (const target of TRUST_TARGETS) {
      const enCount = enPages.filter(
        (page) => page.path !== target && new Set(extractHrefs(page.html)).has(target),
      ).length
      expect(enCount, `EN inbound <main> links to ${target}`).toBeGreaterThanOrEqual(2)

      const ruTarget = `/ru${target}`
      const ruCount = ruPages.filter(
        (page) => page.path !== ruTarget && new Set(extractHrefs(page.html)).has(ruTarget),
      ).length
      expect(ruCount, `RU inbound <main> links to ${ruTarget}`).toBeGreaterThanOrEqual(2)
    }

    // Audit: no Russian <main> page should link to an unlocalized English route that has a Russian twin.
    for (const page of ruPages) {
      const hrefs = extractHrefs(page.html)
      for (const href of hrefs) {
        if (!href.startsWith('/') || href.startsWith('/ru')) continue
        const pathOnly = href.split(/[?#]/)[0] ?? href
        if (pathOnly.startsWith('/factory/') || pathOnly.startsWith('/families/')) continue
        expect(
          hasRussianTwin(pathOnly),
          `${page.path} links to unlocalized English path ${href}`,
        ).toBe(false)
      }
    }
  })
})
