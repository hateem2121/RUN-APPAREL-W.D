import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fitSamples, samplesOf } from '../../lib/samples'
import { garmentPagesFor } from '../../lib/seo'
import { SampleBoard } from './SampleBoard'

/**
 * A buyer page's sample cards: each count opens onto the garments it counted, and the large picture
 * says what it is (Loop, 2 Jan 2027; the owner's words "Picture of …"). The tile's own picture stays
 * silent, as its button is named by the words beside it.
 */
const garment = (slug: string, fabricComposition: string) => ({
  slug,
  productName: slug.toUpperCase(),
  defaultColourSlug: 'wine',
  fabricComposition,
})

const GARMENTS = [
  garment('n001', '100% polyester'),
  garment('n002', 'Cotton interlock'),
  garment('n003', 'Polyester and elastane'),
]

const drawn = (locale: 'en' | 'ru') =>
  renderToStaticMarkup(
    createElement(SampleBoard, {
      samples: samplesOf(GARMENTS, locale).filter((sample) => sample.id === 'polyester'),
      total: GARMENTS.length,
      guideTitle: () => 'Guide',
      locale,
    }),
  )

describe('a sample card', () => {
  it('links the very garments it counted, closed behind the count', () => {
    const html = drawn('en')
    expect(html).toContain('<summary>2 of 3 products</summary>')
    expect(html).toContain(`href="${garmentPagesFor('en')}/n001/wine"`)
    expect(html).toContain(`href="${garmentPagesFor('en')}/n003/wine"`)
    expect(html).not.toContain('n002')
    expect(html).not.toContain('<details open')
  })

  it('links the Russian garment pages from the Russian card', () => {
    expect(drawn('ru')).toContain(`href="${garmentPagesFor('ru')}/n001/wine"`)
  })

  it('links the garments of a fit too', () => {
    const html = renderToStaticMarkup(
      createElement(SampleBoard, {
        samples: [],
        fits: fitSamples(
          GARMENTS.map((each) => ({ ...each, garmentFit: 'Relaxed fit' })),
          'en',
        ),
        total: GARMENTS.length,
        guideTitle: () => 'Guide',
      }),
    )
    expect(html).toContain('<summary>3 of 3 products</summary>')
    expect(html).toContain(`href="${garmentPagesFor('en')}/n002/wine"`)
  })

  it('describes the large picture only', () => {
    expect(drawn('en').match(/alt="[^"]*"/g)).toEqual(['alt=""', 'alt="Picture of Polyester"'])
    expect(drawn('ru')).toContain('alt="Изображение: Полиэстер"')
  })
})
