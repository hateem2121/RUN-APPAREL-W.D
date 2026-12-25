import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CaseStudyIndex } from '../../components/site/CaseStudyPage'
import { FilmWatchPage } from '../../components/site/FilmWatchPage'
import { PressPage } from '../../components/site/PressPage'
import { ProductCardItem } from '../../components/site/ProductCardItem'
import { ProofShowcase } from '../../components/site/ProofShowcase'
import type { CaseStudyView } from '../caseStudyPublic'
import { filmWatchAt } from '../filmWatch'
import type { JournalPostView } from '../journalPublic'
import { PRODUCT_DESCRIPTIONS_RU } from '../productDescriptions.ru'
import type { ProductCard } from '../projectPublic'
import { englishLangAttr, englishLinkLangAttrs, resolveLocalizedText } from './langAttr'

const route = { path: '/ru' }
vi.mock('next/navigation', () => ({ usePathname: () => route.path }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

describe('langAttr helpers (WCAG 2.2 SC 3.1.2, Technique H58)', () => {
  it('returns lang="en" only on Russian routes', () => {
    expect(englishLangAttr('ru')).toEqual({ lang: 'en' })
    expect(englishLangAttr(true)).toEqual({ lang: 'en' })
    expect(englishLangAttr('en')).toEqual({})
    expect(englishLangAttr(false)).toEqual({})
  })

  it('returns lang="en" and hrefLang="en" only on Russian routes', () => {
    expect(englishLinkLangAttrs('ru')).toEqual({ lang: 'en', hrefLang: 'en' })
    expect(englishLinkLangAttrs(true)).toEqual({ lang: 'en', hrefLang: 'en' })
    expect(englishLinkLangAttrs('en')).toEqual({})
    expect(englishLinkLangAttrs(false)).toEqual({})
  })

  it('resolves localized text and tags English fallbacks on Russian routes', () => {
    expect(resolveLocalizedText('ru', 'Sportswear', 'Спортивная одежда')).toEqual({
      text: 'Спортивная одежда',
    })
    expect(resolveLocalizedText('ru', 'Custom Line', undefined)).toEqual({
      text: 'Custom Line',
      lang: 'en',
    })
    expect(resolveLocalizedText('ru', '', undefined)).toEqual({ text: '' })
    expect(resolveLocalizedText('en', 'Sportswear', 'Спортивная одежда')).toEqual({
      text: 'Sportswear',
    })
  })
})

describe('CMS components tag English parts on Russian routes', () => {
  it('ProofShowcase tags <dd> specs and fallback garment type with lang="en" on /ru', () => {
    route.path = '/ru'
    const html = renderToStaticMarkup(
      createElement(
        ProofShowcase,
        {
          product: {
            slug: 'r-cch',
            productName: 'CAPSULE CORE HOODIE',
            productCode: 'R-CCH',
            posterUrl: '/poster.webp',
            posterAlt: 'CAPSULE CORE HOODIE',
            colours: [],
            model: null,
          },
          details: {
            type: 'Unmapped Garment Type',
            typeLang: 'en',
            rows: [
              ['Ткань', '420 GSM French Terry', true],
              ['Посадка', 'Свободная посадка', false],
            ],
          },
          garmentPages: '/ru/products',
          actions: null,
          cue: null,
        } as unknown as Parameters<typeof ProofShowcase>[0],
        null,
      ),
    )

    expect(html).toContain('<span lang="en">Unmapped Garment Type</span>')
    expect(html).toContain('<dd lang="en">420 GSM French Terry</dd>')
    // A value with its Russian is Russian, and says so by saying nothing (25 Dec 2026).
    expect(html).toContain('<dd>Свободная посадка</dd>')
    // Russian label must not inherit lang="en" from its container.
    expect(html).toContain('<p class="proof__label">Эта модель')
    expect(html).toContain('<dt>Ткань</dt>')
  })

  it('PressPage tags English news links with lang="en" and hrefLang="en" on /ru/press', () => {
    const news: JournalPostView[] = [
      {
        slug: 'factory-expansion',
        path: '/journal/factory-expansion',
        title: 'Factory expands solar capacity',
        publishedAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
        category: 'Company news',
        description: 'Solar update',
        body: [],
        share: null,
        readingMinutes: 2,
      } as unknown as JournalPostView,
    ]
    const ruHtml = renderToStaticMarkup(
      createElement(PressPage, { companyName: 'RUN APPAREL (PVT) LTD', news, locale: 'ru' }),
    )
    expect(ruHtml).toMatch(
      /<a href="\/journal\/factory-expansion" lang="en" hrefLang="en">Factory expands solar capacity<\/a>/,
    )
    expect(ruHtml).toContain('<span class="label"> на английском</span>')

    const enHtml = renderToStaticMarkup(
      createElement(PressPage, { companyName: 'RUN APPAREL (PVT) LTD', news, locale: 'en' }),
    )
    expect(enHtml).toContain(
      '<a href="/journal/factory-expansion">Factory expands solar capacity</a>',
    )
  })

  it('CaseStudyIndex tags English study.facts spans with lang="en" on /ru/case-studies', () => {
    const studies: CaseStudyView[] = [
      {
        slug: 'club-kit-run',
        path: '/case-studies/club-kit-run',
        title: 'Custom match kits for a regional league',
        description: 'Three match jerseys produced in four weeks.',
        publishedAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
        facts: [
          { label: 'Quantity', value: '600 pieces' },
          { label: 'Lead time', value: '4 weeks' },
        ],
        images: [
          { url: 'https://media.wear-run.com/a.jpg', alt: 'Cut panels', width: 4, height: 3 },
        ],
        share: null,
        story: [],
        quote: null,
        garments: [],
        clientName: null,
      } as unknown as CaseStudyView,
    ]
    const ruHtml = renderToStaticMarkup(createElement(CaseStudyIndex, { studies, locale: 'ru' }))
    expect(ruHtml).toContain('<span lang="en">600 pieces</span>')
    expect(ruHtml).toContain('<span lang="en">4 weeks</span>')
    // The picture's words too: a Russian voice read "Cut panels" as Russian until 23 Dec 2026.
    expect(ruHtml).toMatch(/<img[^>]* alt="Cut panels" lang="en"/)
    const enHtml = renderToStaticMarkup(createElement(CaseStudyIndex, { studies }))
    expect(enHtml).toMatch(/<img[^>]* alt="Cut panels"(?! lang)/)
    expect(ruHtml).toContain('<span>на английском</span>')
  })

  it('ProductCardItem tags fallback English description & category with lang="en", omits it for Russian matches', () => {
    route.path = '/ru/products'
    const fallbackCard = {
      slug: 'rxps',
      productName: 'VELOCITY SUIT',
      productCode: 'RXPS',
      category: 'Unmapped Category',
      shortDescription: 'Updated English copy not yet translated.',
      colours: [],
      posterUrl: null,
      posterAlt: '',
      model: null,
    } as unknown as ProductCard

    const fallbackHtml = renderToStaticMarkup(
      createElement(ProductCardItem, { product: fallbackCard, index: 0, locale: 'ru' }),
    )
    expect(fallbackHtml).toContain('<span lang="en">· Unmapped Category</span>')
    expect(fallbackHtml).toContain(
      '<p class="product-card__desc" lang="en">Updated English copy not yet translated.</p>',
    )

    const rxpsEntry = PRODUCT_DESCRIPTIONS_RU.rxps
    expect(rxpsEntry).toBeDefined()
    if (!rxpsEntry) return

    const matchedCard = {
      ...fallbackCard,
      category: 'Sportswear',
      shortDescription: rxpsEntry.en,
    } as unknown as ProductCard

    const matchedHtml = renderToStaticMarkup(
      createElement(ProductCardItem, { product: matchedCard, index: 0, locale: 'ru' }),
    )
    expect(matchedHtml).toContain('<span>· Спортивная одежда</span>')
    expect(matchedHtml).toContain(`<p class="product-card__desc">${rxpsEntry.ru}</p>`)
  })

  it('FilmWatchPage tags fallback English description with lang="en" and omits it for Russian matches', () => {
    const kaizen = filmWatchAt('/videos/kaizen-360')
    expect(kaizen).toBeDefined()
    if (!kaizen) return

    route.path = `/ru${kaizen.path}`
    const fallbackHtml = renderToStaticMarkup(
      createElement(FilmWatchPage, {
        page: kaizen,
        locale: 'ru',
        cards: [
          {
            slug: kaizen.slug,
            shortDescription: 'New English ball description without Russian match.',
            updatedAt: null,
            colours: [],
          } as unknown as ProductCard,
        ],
      }),
    )
    expect(fallbackHtml).toContain(
      '<p class="site-lede" lang="en">New English ball description without Russian match.</p>',
    )

    const matchedEntry = PRODUCT_DESCRIPTIONS_RU[kaizen.slug]
    expect(matchedEntry).toBeDefined()
    if (!matchedEntry) return
    const matchedHtml = renderToStaticMarkup(
      createElement(FilmWatchPage, {
        page: kaizen,
        locale: 'ru',
        cards: [
          {
            slug: kaizen.slug,
            shortDescription: matchedEntry.en,
            updatedAt: null,
            colours: [],
          } as unknown as ProductCard,
        ],
      }),
    )
    expect(matchedHtml).toContain(`<p class="site-lede">${matchedEntry.ru}</p>`)
  })
})
