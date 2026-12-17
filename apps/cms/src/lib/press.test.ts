import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FACTS, LINEAGE } from './companyFacts'
import { FACTORY_PHOTOS } from './factoryPhotos'
import {
  FAMILY_SINCE,
  PRESS_EMAIL,
  PRESS_FACTS,
  PRESS_PHOTOS,
  pressPhotoDownload,
  pressPhotoSizes,
} from './press'

/**
 * The press page's facts and downloads (PLAN.md D8). What would have to go wrong for a journalist
 * to read a blank fact or follow a dead download.
 */
const PUBLIC = join(import.meta.dirname, '..', '..', 'public')

describe('the press page’s facts', () => {
  it('every row has a value: a renamed FACTS label would leave one blank', () => {
    for (const row of PRESS_FACTS) {
      expect(row.value.trim(), row.label).not.toBe('')
      // `About ` with nothing after it is a blank too.
      expect(row.value, row.label).not.toMatch(
        /^About\s*$|^\s*pieces|^\s*sq f[et]|^\s*sq m|^\s*working/,
      )
    }
  })

  it('states the floor area in sq m, from FACTS (owner, 2026-10-09)', () => {
    const roof = PRESS_FACTS.find((row) => row.label === 'Under roof')
    const floor = FACTS.find((fact) => fact.value === '193,000')?.value
    expect(roof?.value).toBe(`${floor} sq m`)
    expect(roof?.value).not.toMatch(/sq\.?\s*ft/i)
  })

  it('the family year is read from LINEAGE, never typed twice', () => {
    expect(FAMILY_SINCE).toMatch(/^\d{4}$/)
    expect(LINEAGE).toContain(FAMILY_SINCE)
  })

  it('names no founding year (D8: the company names changed over time)', () => {
    expect(PRESS_FACTS.map((row) => row.label.toLowerCase())).not.toContain('founded')
  })

  it('the press address is the alias the owner named (2026-10-11: press@, no longer media@)', () => {
    expect(PRESS_EMAIL).toBe('press@wear-run.com')
  })
})

describe('the press page’s photo downloads', () => {
  it('offers every factory photo (owner, 2026-10-07: all of them, with consent)', () => {
    // All but the two small originals of 2026-12-09, too small to print (`PRESS_MIN_WIDTH`).
    // And the two guide pictures of 2026-12-10 that are not factory photos (`NOT_FOR_PRESS`).
    expect(PRESS_PHOTOS.map((photo) => photo.slug)).toEqual(
      FACTORY_PHOTOS.map((p) => p.slug).filter(
        (slug) =>
          !['embroidery', 'hand-inspection', 'design-class', 'lab-samples-ai'].includes(slug),
      ),
    )
  })

  for (const photo of PRESS_PHOTOS) {
    it(`${photo.slug}: "Download" is the largest file, and it exists`, () => {
      const file = pressPhotoDownload(photo)
      expect(existsSync(join(PUBLIC, file.href)), file.href).toBe(true)
      expect(file.width).toBeGreaterThanOrEqual(1200)
    })
  }
})

/*
 * The grid ends with every row full (visual audit, 17 Dec 2026: the last row three quarters full on
 * a computer, a tall photo alone on a phone). In cells: wide 2, tall 1, doubled tall 4; two columns
 * below 900px, four from 900px. The browser's own packing is measured by e2e/press.spec.ts.
 */
describe('the press photo grid', () => {
  const cells = { wide: 2, single: 1, double: 4 } as const
  const fills = (sizes: readonly (keyof typeof cells)[], columns: number) =>
    sizes.reduce((sum, size) => sum + cells[size], 0) % columns === 0 &&
    // On two columns a lone tall photo leaves half a row: the single ones must pair up.
    (columns !== 2 || sizes.filter((size) => size === 'single').length % 2 === 0)

  it('fills every row of the photos the page offers, on a phone and on a computer', () => {
    const sizes = pressPhotoSizes(PRESS_PHOTOS)
    expect(fills(sizes, 2), sizes.join(' ')).toBe(true)
    expect(fills(sizes, 4), sizes.join(' ')).toBe(true)
  })

  it('fills them for any mix of wide and tall photos with enough tall ones, doubling only tall ones', () => {
    for (let wide = 0; wide <= 14; wide++) {
      for (let tall = 3; tall <= 9; tall++) {
        const photos = [
          ...Array.from({ length: wide }, () => ({ shape: 'wide' as const })),
          ...Array.from({ length: tall }, () => ({ shape: 'single' as const })),
        ]
        const sizes = pressPhotoSizes(photos)
        expect(fills(sizes, 2) && fills(sizes, 4), `${wide} wide, ${tall} tall`).toBe(true)
        sizes.forEach((size, i) => {
          if (size === 'double') expect(photos[i]?.shape).toBe('single')
        })
      }
    }
  })
})
