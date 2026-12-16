import {
  DEFAULT_SITE_SETTINGS,
  PRODUCT_LINE_LABELS_RU,
  PRODUCT_LINE_PAGES,
} from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ProductCard, PublicSiteSettings } from '../../lib/content'
import { FAMILIES } from '../../lib/families'
import { FAMILY_PAGES, familyPageFor } from '../../lib/familyPages'
import { FAMILY_PAGES_RU } from '../../lib/familyPages.ru'
import { FAQ_BUYER_PAGES, FAQ_TOPICS } from '../../lib/faqs'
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
  it('FaqHubPage links all 7 commercial buyer pages alongside /products in EN and RU', () => {
    const enHtml = renderToStaticMarkup(FaqHubPage({ locale: 'en' }))
    const ruHtml = renderToStaticMarkup(FaqHubPage({ locale: 'ru' }))
    for (const page of FAMILY_PAGES) {
      expect(enHtml, `EN /faq missing ${page.path}`).toContain(`href="${page.path}"`)
      expect(enHtml).toContain(page.heading.replace(/,\s*$/, ''))
      const ruPage = buyerPageRu(page.path)
      expect(ruPage, `missing RU buyer page for ${page.path}`).not.toBeNull()
      expect(ruHtml, `RU /faq missing ${page.path}`).toContain(`href="${page.path}"`)
      expect(ruHtml).toContain(ruPage?.name)
    }
    expect(enHtml).toContain('href="/products"')
    expect(ruHtml).toContain('href="/products"')
  })

  it('each FaqTopicPage renders its mapped buyer pages in "What we make" in EN and RU', () => {
    for (let i = 0; i < FAQ_TOPICS.length; i += 1) {
      const enTopic = FAQ_TOPICS[i]
      const ruTopic = FAQ_TOPICS_RU[i]
      if (!enTopic || !ruTopic) continue
      const enHtml = renderToStaticMarkup(
        createElement(FaqTopicPage, { topic: enTopic, locale: 'en' }),
      )
      const ruHtml = renderToStaticMarkup(
        createElement(FaqTopicPage, { topic: ruTopic, locale: 'ru' }),
      )
      expect(enHtml).toContain('What we make')
      expect(ruHtml).toContain('Что мы производим')
      for (const path of FAQ_BUYER_PAGES[enTopic.path] ?? []) {
        expect(enHtml, `EN ${enTopic.path} missing ${path}`).toContain(`href="${path}"`)
        expect(ruHtml, `RU ${ruTopic.path} missing ${path}`).toContain(`href="${path}"`)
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

  it('FamilyLanding "Other ranges" bar includes all other active families and both product-line pages in EN and RU', () => {
    for (let i = 0; i < FAMILY_PAGES.length; i += 1) {
      const enPage = FAMILY_PAGES[i]
      const ruPage = FAMILY_PAGES_RU[i]
      if (!enPage || !ruPage) continue
      const enHtml = renderToStaticMarkup(
        createElement(FamilyLanding, {
          page: enPage,
          products: ACTIVE_PRODUCTS,
          settings: TEST_SETTINGS,
          locale: 'en',
        }),
      )
      const ruHtml = renderToStaticMarkup(
        createElement(FamilyLanding, {
          page: ruPage,
          products: ACTIVE_PRODUCTS,
          settings: TEST_SETTINGS,
          locale: 'ru',
        }),
      )
      const enOtherRanges = enHtml.slice(enHtml.indexOf('id="other-ranges"'))
      const ruOtherRanges = ruHtml.slice(ruHtml.indexOf('id="other-ranges"'))

      expect(enOtherRanges, `EN ${enPage.path} must not link to itself`).not.toContain(
        `href="${enPage.path}"`,
      )
      expect(ruOtherRanges, `RU ${ruPage.path} must not link to itself`).not.toContain(
        `href="${ruPage.path}"`,
      )

      for (const target of FAMILY_PAGES) {
        if (target.path === enPage.path) continue
        expect(enOtherRanges, `EN ${enPage.path} missing ${target.path}`).toContain(
          `href="${target.path}"`,
        )
        expect(ruOtherRanges, `RU ${ruPage.path} missing ${target.path}`).toContain(
          `href="${target.path}"`,
        )
      }

      for (const line of PRODUCT_LINE_PAGES) {
        if (line.path === enPage.path) continue
        expect(enOtherRanges).toContain(line.label)
        expect(ruOtherRanges).toContain(PRODUCT_LINE_LABELS_RU[line.path])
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
