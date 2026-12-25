import { describe, expect, it } from 'vitest'
import {
  PRODUCT_FILM_ORIGIN,
  PRODUCT_FILM_TYPES,
  PRODUCT_FILMS,
  productFilmFor,
} from './productFilms'
import { PRODUCT_FILM_BYTES } from './productFilms.measured'

/**
 * The film list and the sizes are typed by hand, so these hold them to what was handed over: a size for
 * every file, and no AV1 film (the one most visitors download) over 3.2 MB. That ceiling was 2 MB for
 * the films of November; the owner's films of 24 December are larger on purpose, TORO the largest.
 */
describe('PRODUCT_FILMS', () => {
  const measured = Object.entries(PRODUCT_FILM_BYTES)

  it('lists the five soccer balls, and measures exactly those', () => {
    expect(Object.keys(PRODUCT_FILMS).sort()).toEqual(['kaizen', 'kura', 'maxfly', 'orbx', 'toro'])
    expect(Object.keys(PRODUCT_FILM_BYTES).sort()).toEqual(Object.keys(PRODUCT_FILMS).sort())
  })

  it('carries a measured size for every file — a placeholder fails', () => {
    for (const [slug, film] of measured) {
      for (const [kind, bytes] of Object.entries(film))
        expect(bytes, `${slug} ${kind}`).toBeGreaterThan(10_000)
    }
  })

  it('keeps every AV1 film under 3.2 MB', () => {
    for (const [slug, film] of measured) expect(film.av1, slug).toBeLessThanOrEqual(3_200_000)
  })

  it('names each file after its product on the media host, over https', () => {
    expect(productFilmFor('kura')).toEqual({
      colourSlug: 'red-navy',
      av1: 'https://media.wear-run.com/kura-2026-12-24-360-av1.mp4',
      h264: 'https://media.wear-run.com/kura-2026-12-24-360-h264.mp4',
      still: 'https://media.wear-run.com/kura-2026-12-24-360-still.webp',
    })
    expect(PRODUCT_FILM_ORIGIN.startsWith('https://')).toBe(true)
  })

  it('declares the codec strings the files carry (AV1 Main L4.0 8-bit; H.264 High L4.2)', () => {
    expect(PRODUCT_FILM_TYPES.av1).toBe('video/mp4; codecs="av01.0.08M.08"')
    expect(PRODUCT_FILM_TYPES.h264).toBe('video/mp4; codecs="avc1.64002A"')
  })

  it('has no film for a product it does not list, including an inherited key', () => {
    expect(productFilmFor('rxps')).toBeUndefined()
    expect(productFilmFor('toString')).toBeUndefined()
  })
})
