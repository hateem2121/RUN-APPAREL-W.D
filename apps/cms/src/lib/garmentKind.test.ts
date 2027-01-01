import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ProductCardItem } from '../components/site/ProductCardItem'
import type { ProductCard } from './content'
import { garmentKind } from './garmentKind'
import { GARMENT_TYPE_RU } from './garmentTypes.ru'

/*
 * Every product card says what the garment is for (owner, 31 Dec 2026). To fail: the line leaves the
 * card, goes back inside the part that shows only while the card is open, or a type that names no use
 * ("Sweatshirt") stands alone.
 */
const kind = (garmentType: string, category: string, locale: 'en' | 'ru' = 'en') =>
  garmentKind({ garmentType, category }, locale)

describe('the line under a garment’s name', () => {
  it.each([
    // The type names its sport or use: it is enough.
    ["Women's Tennis Dress", 'Teamwear & Uniforms', "Women's Tennis Dress"],
    ["Men's Cycling Bib Shorts", 'Teamwear & Uniforms', "Men's Cycling Bib Shorts"],
    ["Men's Training Pants", 'Sportswear', "Men's Training Pants"],
    // It does not: the sport the site files it under, else its range.
    ['Neoprene Wetsuit', 'Teamwear & Uniforms', 'Neoprene Wetsuit · Water sports'],
    ['Sweatshirt', 'Sportswear', 'Sweatshirt · Sportswear'],
    ["Men's Leather Utility Jacket", 'Outerwear', "Men's Leather Utility Jacket · Outerwear"],
  ])('%s in %s', (type, category, text) => {
    expect(kind(type, category).text).toBe(text)
  })

  it('speaks Russian on a Russian page, and marks a type it has no Russian for as English', () => {
    expect(kind('Sweatshirt', 'Sportswear', 'ru').text).toBe('Свитшот · Спортивная одежда')
    expect(kind('Neoprene Wetsuit', 'Teamwear & Uniforms', 'ru').text).toBe(
      'Неопреновый гидрокостюм · Водные виды спорта',
    )
    expect(kind('Brand New Thing', 'Sportswear', 'ru')).toMatchObject({
      text: 'Brand New Thing',
      lang: 'en',
    })
  })

  it('no known type is left without a use', () => {
    for (const type of Object.keys(GARMENT_TYPE_RU)) {
      const { text } = kind(type, 'Casual Wear')
      expect(text, type).toMatch(
        / · |soccer|football|tennis|cycling|yoga|running|training|sports|scrimmage|lounge|commuter/i,
      )
    }
  })

  it('stands under the name, outside the part that opens, and the range is said once', () => {
    const product: ProductCard = {
      slug: 'r-ifs',
      productName: 'INDIGO FLOW SWEATSHIRT',
      productCode: 'R-IFS',
      category: 'Sportswear',
      garmentType: 'Sweatshirt',
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug: 'a',
      colourNames: [],
      colours: [],
      model: null,
      updatedAt: null,
    }
    const html = renderToStaticMarkup(createElement(ProductCardItem, { product, index: 0 }))
    const at = html.indexOf('class="product-card__type"')
    expect(at).toBeGreaterThan(html.indexOf('class="product-card__name"'))
    expect(at).toBeLessThan(html.indexOf('class="product-card__more"'))
    expect(html.match(/Sportswear/g)).toHaveLength(1)
  })
})
