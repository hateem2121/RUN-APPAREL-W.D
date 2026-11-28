import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dotsPath, landDots, maskFromBits } from '../../scripts/gen-world-map.mjs'
import { LAND_MASK, landPixel, landShare } from './landMask'

/**
 * The mask the contact globe draws from (`landMask.ts`) and the home page's dotted strip
 * (`public/world-map.svg`) are one land. The mask was copied out of cobe 2.0.1 on 28 Nov 2026 when
 * the globe stopped using that library; the strip, written from cobe's own copy before that, came
 * out byte for byte the same when `gen-world-map.mjs` was re-run from this one. This holds them
 * together from now on.
 */
describe('the land mask', () => {
  it('is the 256 x 128 mask, one bit a pixel', () => {
    expect(LAND_MASK.width).toBe(256)
    expect(LAND_MASK.height).toBe(128)
    expect(atob(LAND_MASK.bits)).toHaveLength((256 * 128) / 8)
  })

  it('draws exactly the dots of the committed home-page strip', () => {
    const svg = readFileSync(new URL('../../public/world-map.svg', import.meta.url), 'utf8')
    const committed = /<path d="([^"]+)"/.exec(svg)?.[1]
    const mask = maskFromBits(LAND_MASK.bits, LAND_MASK.width, LAND_MASK.height)
    expect(dotsPath(landDots(mask))).toBe(committed)
  })

  it('agrees with itself: the decoder in the page and the one in the script read the same bits', () => {
    const mask = maskFromBits(LAND_MASK.bits, LAND_MASK.width, LAND_MASK.height)
    for (let y = 0; y < LAND_MASK.height; y += 7) {
      for (let x = 0; x < LAND_MASK.width; x += 5)
        expect(landPixel(x, y), `${x},${y}`).toBe(mask.land(x, y))
    }
  })
})

describe('landShare', () => {
  it('is land in the middle of continents and sea in the middle of oceans', () => {
    for (const [lat, lon] of [
      [32.41, 74.46], // Sialkot
      [5, 20], // central Africa
      [-25, 134], // central Australia
      [50, 90], // Siberia
    ]) {
      expect(landShare(lat as number, lon as number), `${lat}, ${lon}`).toBeGreaterThan(0.5)
    }
    for (const [lat, lon] of [
      [0, -150],
      [-30, -20],
      [-35, 80],
    ]) {
      expect(landShare(lat as number, lon as number), `${lat}, ${lon}`).toBeLessThan(0.5)
    }
  })

  it('wraps round the date line instead of reading off the edge', () => {
    expect(landShare(65, 179.9)).toBeCloseTo(landShare(65, -179.9), 0)
  })

  it('blends between pixels: a coast has values between sea and land', () => {
    let between = 0
    for (let lon = -10; lon <= 0; lon += 0.25) {
      const share = landShare(43, lon) // across the Bay of Biscay onto Spain
      if (share > 0.05 && share < 0.95) between++
    }
    expect(between).toBeGreaterThan(0)
  })
})
