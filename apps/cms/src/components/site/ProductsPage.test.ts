import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { EMPTY_FOOTER, type ProductCard, type PublicSiteSettings } from '../../lib/projectPublic'
import { PRODUCTS_TITLE } from '../../lib/pageDescriptions'
import { PRODUCTS_TITLE_RU } from '../../lib/pageDescriptions.ru'
import { SITE_ORIGIN } from '../../lib/seo'
import { ProductsPageView } from './ProductsPage'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

let mockedProducts: ProductCard[] = []

vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => mockedProducts,
}))

const jsonLdBlocksIn = (html: string): Record<string, unknown>[] =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1] ?? '{}') as Record<string, unknown>,
  )

const renderProducts = async (locale: 'en' | 'ru') =>
  renderToStaticMarkup(
    (await ProductsPageView({ searchParams: Promise.resolve({}), locale })) as ReactElement,
  )

describe('ProductsPageView BreadcrumbList JSON-LD', () => {
  it('emits BreadcrumbList unconditionally in EN and RU even when the catalogue is empty', async () => {
    mockedProducts = []
    const enBlocks = jsonLdBlocksIn(await renderProducts('en'))
    expect(enBlocks).toEqual([
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Products', item: `${SITE_ORIGIN}/products` },
        ],
      },
    ])

    const ruBlocks = jsonLdBlocksIn(await renderProducts('ru'))
    expect(ruBlocks).toEqual([
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: `${SITE_ORIGIN}/ru` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Продукция',
            item: `${SITE_ORIGIN}/ru/products`,
          },
        ],
      },
    ])
  })

  it('emits both BreadcrumbList and ItemList when products are present', async () => {
    mockedProducts = [
      {
        slug: 'rxps',
        defaultColourSlug: 'wine',
        productName: 'Velocity Performance Tee',
        productCode: 'R-XPS',
        category: 'Sportswear',
        garmentType: 'Soccer Jersey',
        shortDescription: '',
        posterUrl: null,
        posterAlt: '',
        colourNames: ['Wine'],
        colours: [],
        updatedAt: null,
      } as unknown as ProductCard,
    ]
    const enTypes = jsonLdBlocksIn(await renderProducts('en')).map((block) => block['@type'])
    expect(enTypes).toEqual(['BreadcrumbList', 'CollectionPage', 'ItemList'])
    const ruTypes = jsonLdBlocksIn(await renderProducts('ru')).map((block) => block['@type'])
    expect(ruTypes).toEqual(['BreadcrumbList', 'CollectionPage', 'ItemList'])
  })

  // NEGATIVE CONTROL: stripping JSON-LD scripts from the rendered HTML is caught.
  it('negative control: detects when BreadcrumbList is missing from the rendered HTML', async () => {
    mockedProducts = []
    const html = await renderProducts('en')
    const stripped = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
    expect(jsonLdBlocksIn(html).some((block) => block['@type'] === 'BreadcrumbList')).toBe(true)
    expect(jsonLdBlocksIn(stripped).some((block) => block['@type'] === 'BreadcrumbList')).toBe(
      false,
    )
  })
})

describe('ProductsPageView data for the page and its list (24 Dec 2026)', () => {
  it('names the page as a collection, in its language, and ties the list to it', async () => {
    mockedProducts = [
      {
        slug: 'rxps',
        productName: 'X-MILO PRO SKIN-SUIT',
        productCode: 'R-XPS',
        garmentType: "Women's Cycling Skinsuit",
        category: 'Teamwear & Uniforms',
        shortDescription: '',
        fabricComposition: '',
        gsm: '',
        garmentFit: '',
        performanceFeatures: [],
        defaultColourSlug: 'wine',
        colours: [{ slug: 'wine', name: 'Claret', swatch: null, image: null }],
      } as unknown as ProductCard,
    ]
    for (const [locale, url, name] of [
      ['en', `${SITE_ORIGIN}/products`, PRODUCTS_TITLE],
      ['ru', `${SITE_ORIGIN}/ru/products`, PRODUCTS_TITLE_RU],
    ] as const) {
      const blocks = jsonLdBlocksIn(await renderProducts(locale))
      expect(blocks.find((block) => block['@type'] === 'CollectionPage')).toMatchObject({
        '@id': `${url}#page`,
        url,
        name,
        inLanguage: locale,
      })
      expect(blocks.find((block) => block['@type'] === 'ItemList')).toMatchObject({
        numberOfItems: 1,
        mainEntityOfPage: { '@id': `${url}#page` },
      })
    }
  })
})
