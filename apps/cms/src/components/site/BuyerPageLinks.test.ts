import {
  DEFAULT_SITE_SETTINGS,
  PRODUCT_LINE_LABELS_RU,
  PRODUCT_LINE_PAGES,
  SITE_FOOTER_LINKS,
  SITE_FOOTER_MADE,
} from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SITE_FOOTER_LEARN } from '../../../../../packages/shared/src/siteFooter'
import type { ProductCard, PublicSiteSettings } from '../../lib/content'
import { FAMILIES } from '../../lib/families'
import { FAMILY_PAGES, familyPageFor } from '../../lib/familyPages'
import { FAMILY_PAGES_RU } from '../../lib/familyPages.ru'
import { FAQ_GUIDES, FAQ_TOPICS } from '../../lib/faqs'
import { FAQ_TOPICS_RU } from '../../lib/faqs.ru'
import { buyerPageRu } from '../../lib/i18n/ruNames'
import { EMPTY_FOOTER } from '../../lib/projectPublic'
import { FamilyGroup } from './FamilyGroup'
import { FamilyLanding } from './FamilyLanding'
import { FaqHubPage, FaqTopicPage } from './FaqPages'
import { GlossaryPage } from './GlossaryPage'

const TEST_SETTINGS: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  footer: EMPTY_FOOTER,
  logoUrl: null,
  logoMimeType: null,
  familyLists: {},
}

const ACTIVE_PRODUCTS: ProductCard[] = FAMILIES.map((family, i) => ({
  id: i + 1,
  slug: `sample-${family.slug}`,
  productCode: `S${i + 1}`,
  productName: `Sample ${family.name}`,
  shortDescription: '',
  category: family.name,
  garmentType: family.slug === 'sports-accessories' ? 'Soccer Ball' : 'Soccer Jersey',
  colours: [],
  posterUrl: null,
  posterAlt: '',
  defaultColourSlug: 'black',
  colourNames: ['Black'],
  model: null,
  updatedAt: '2026-12-13T00:00:00Z',
}))

describe('commercial buyer-page internal links across FAQ, glossary, and range bars', () => {
  /*
   * D75 (31 Dec 2026): the FAQ pages closed on the buyer pages, all the guides, the FAQ and the products,
   * and each stood again in the footer directly below. What only these pages link stays: a topic's own
   * guides and the other topics.
   */
  it('the FAQ pages end without a link the footer repeats below, and keep the others', () => {
    const inFooter = [...SITE_FOOTER_MADE, ...SITE_FOOTER_LEARN, ...SITE_FOOTER_LINKS].map(
      (link) => link.href,
    )
    for (const locale of ['en', 'ru'] as const) {
      const topics = locale === 'ru' ? FAQ_TOPICS_RU : FAQ_TOPICS
      const closingLinks = (html: string) => {
        const closing = html.slice(html.lastIndexOf('<section'))
        return [...closing.matchAll(/href="(\/[^"]*)"/g)].map((match) => match[1] ?? '')
      }
      const hub = closingLinks(renderToStaticMarkup(FaqHubPage({ locale })))
      expect(hub).toEqual([expect.stringMatching(/^\/contact#inquiry/)])
      for (const topic of topics) {
        const links = closingLinks(
          renderToStaticMarkup(createElement(FaqTopicPage, { topic, locale })),
        )
        expect(links.filter((href) => inFooter.includes(href))).toEqual([])
        for (const guide of FAQ_GUIDES[topic.path] ?? []) expect(links).toContain(guide)
        for (const other of topics)
          expect(links.includes(other.path), other.path).toBe(other.path !== topic.path)
      }
    }
  })

  it('GlossaryPage resolves all 7 commercial buyer-page links without error in EN and RU', () => {
    const enHtml = renderToStaticMarkup(GlossaryPage({ locale: 'en' }))
    const ruHtml = renderToStaticMarkup(GlossaryPage({ locale: 'ru' }))
    for (const page of FAMILY_PAGES) {
      expect(enHtml, `EN /glossary missing ${page.path}`).toContain(`href="${page.path}"`)
      expect(enHtml).toContain(page.heading.replace(/,\s*$/, ''))
      const ruPage = buyerPageRu(page.path)
      expect(ruHtml, `RU /glossary missing ${page.path}`).toContain(`href="${page.path}"`)
      expect(ruHtml).toContain(ruPage?.name)
    }
  })

  /*
   * D75 (owner, 31 Dec 2026): 16 of the 19 to 24 links that closed a buyer page stood again in the footer
   * directly below. The footer is the one place that lists every range, so it must list them all.
   */
  it('a buyer page leaves the other ranges to the footer, which lists every one of them', () => {
    const inFooter = new Set(SITE_FOOTER_MADE.map((link) => link.href))
    for (const page of FAMILY_PAGES) expect(inFooter, page.path).toContain(page.path)
    for (const [pages, locale] of [
      [FAMILY_PAGES, 'en'],
      [FAMILY_PAGES_RU, 'ru'],
    ] as const) {
      for (const page of pages) {
        const html = renderToStaticMarkup(
          createElement(FamilyLanding, {
            page,
            products: ACTIVE_PRODUCTS,
            settings: TEST_SETTINGS,
            locale,
          }),
        )
        const own = new Set(page.makes.map((entry) => entry.href))
        const others = [...html.matchAll(/href="(?:\/ru)?(\/[a-z-]+-manufacturer)"/g)]
          .map((match) => match[1])
          .filter((href) => !own.has(href))
        expect(others, `${locale} ${page.path}`).toEqual([])
      }
    }
  })

  it('FamilyGroup renders contextual product-line links for matching families in EN and RU', () => {
    for (const family of FAMILIES) {
      const productLines = PRODUCT_LINE_PAGES.filter((line) => line.category === family.name)
      const page = familyPageFor(family)
      const enHtml = renderToStaticMarkup(
        createElement(FamilyGroup, {
          entry: family,
          page,
          productLines,
          products: [],
          soon: false,
          start: 0,
          locale: 'en',
        }),
      )
      const ruHtml = renderToStaticMarkup(
        createElement(FamilyGroup, {
          entry: family,
          page,
          productLines,
          products: [],
          soon: false,
          start: 0,
          locale: 'ru',
        }),
      )
      for (const line of productLines) {
        expect(enHtml, `EN ${family.slug} missing ${line.path}`).toContain(`href="${line.path}"`)
        expect(enHtml).toContain(line.label)
        expect(ruHtml, `RU ${family.slug} missing ${line.path}`).toContain(`href="${line.path}"`)
        expect(ruHtml).toContain(PRODUCT_LINE_LABELS_RU[line.path])
      }
    }
  })
})
