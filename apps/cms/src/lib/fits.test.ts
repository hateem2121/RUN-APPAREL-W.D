import { existsSync, statSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SampleBoard } from '../components/site/SampleBoard'
import { FITS } from './fits'
import { fitSamples } from './samples'

/**
 * What would have to break for these to fail: a fit with no drawing or no words, a garment counted under
 * the wrong shape or under two, or a board that shows a fit none of its garments has.
 */
const counts = (...fits: string[]) =>
  Object.fromEntries(
    fitSamples(fits.map((garmentFit) => ({ garmentFit })))
      .filter((fit) => fit.count > 0)
      .map((fit) => [fit.id, fit.count]),
  )

describe('the drawn fits', () => {
  it('have a drawing, a name and words in both languages', () => {
    for (const locale of ['en', 'ru'] as const)
      for (const fit of fitSamples([], locale)) {
        expect(fit.name, fit.id).toBeTruthy()
        expect(fit.words, fit.id).toBeTruthy()
        expect(/[а-я]/i.test(`${fit.words}`), fit.id).toBe(locale === 'ru')
      }
    // A phone asks for every drawing on the page, so each stays as light as a photo.
    for (const { id } of FITS)
      for (const [width, most] of [
        [320, 30_720],
        [640, 61_440],
      ])
        expect(statSync(`public/materials/${id}-${width}.webp`).size, id).toBeLessThan(Number(most))
    expect(existsSync('public/materials/boxy-fit.svg'), 'an old drawing is back').toBe(false)
  })

  it('count each garment once, by the more exact word of its fit', () => {
    expect(counts('Relaxed athletic fit', 'Athletic tapered fit', 'Modern athletic fit')).toEqual({
      'relaxed-fit': 1,
      'tapered-fit': 1,
      'athletic-fit': 1,
    })
    expect(counts('Aero race fit', 'Streamlined aero fit', 'Slim tapered fit')).toEqual({
      'race-fit': 2,
      'tapered-fit': 1,
    })
    expect(counts('Skinny fit', 'Athletic regular', 'Flexible compression fit')).toEqual({
      'compression-fit': 1,
      'regular-fit': 1,
      'slim-fit': 1,
    })
  })

  it('leave out what names no shape: a skirt’s belt, a ball’s size, a contoured cut', () => {
    expect(
      counts(
        'Compression belt, conical skirt',
        'Size 5, 69 cm circumference (68.5–69.5 cm)',
        'Contoured, female-specific cut',
        '',
      ),
    ).toEqual({})
  })

  it('stand on the board only when a garment has them', () => {
    const board = (garmentFit: string) =>
      renderToStaticMarkup(
        createElement(SampleBoard, {
          samples: [],
          fits: fitSamples([{ garmentFit }]),
          total: 1,
          guideTitle: () => 'Guide',
        }),
      )
    expect(board('Boxy fit')).toContain('/materials/boxy-fit-320.webp')
    expect(board('Boxy fit')).not.toContain('race-fit')
    expect(board('High-impact support')).toBe('')
  })
})
