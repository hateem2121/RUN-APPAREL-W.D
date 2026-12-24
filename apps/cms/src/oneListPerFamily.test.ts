import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { categoryPath } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { WHOLE_PHOTOS } from './lib/factoryPhotos'
import { FAMILIES } from './lib/families'
import {
  FAMILY_PAGES,
  familyFilterForward,
  familyHref,
  familyIsSoon,
  familyPageFor,
  ORDER_PHOTO_BY_FAMILY,
  orderPhotoSlug,
} from './lib/familyPages'

/**
 * Polish S1–S4 (the owner's answers Q24–Q26, 2026-10-04): one page per job. A family's garments
 * were listed twice — on its buyer page and on its filtered gallery, `/products?family=<slug>` —
 * and the two linked to each other (visual audit VA-33). The buyer page is the family's ONLY list
 * now; the products page shows every family under a heading that opens it; the filter's addresses
 * forward there; and the buyer pages stopped copying the home page's numbers, factory photos and
 * a third telling of the order steps (audit X21).
 *
 * What would have to break for these to fail: a family link that leads anywhere but the family's
 * list, the garment pages and the website sending a category to different places, an old address
 * that no longer forwards, a page that builds a filter link again, or a buyer page that draws the
 * copied sections again. `e2e/oneListPerFamily.spec.ts` follows the links in a browser.
 */

const SRC = import.meta.dirname
// Comments are left out: these files' own comments quote the addresses they replaced.
const code = (file: string) =>
  readFileSync(join(SRC, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const family = (slug: string) => {
  const found = FAMILIES.find((entry) => entry.slug === slug)
  if (!found) throw new Error(`no family ${slug}`)
  return found
}

/** The families with a page, and the page each one's list now lives on. */
const LISTS = [
  ['sportswear', '/custom-activewear-manufacturer'],
  ['teamwear-uniforms', '/custom-teamwear-manufacturer'],
  ['casual-wear', '/private-label-casual-wear-manufacturer'],
  ['outerwear', '/custom-outerwear-manufacturer'],
  ['sports-accessories', '/custom-sports-accessories-manufacturer'],
] as const

describe('a family’s one list', () => {
  for (const [slug, path] of LISTS) {
    it(`${slug}: every link to the family opens ${path}`, () => {
      expect(familyHref(family(slug))).toBe(path)
      expect(familyPageFor(family(slug))?.path).toBe(path)
    })
  }

  // The garment pages build their trail and their "See all … in 3D" in packages/shared, which
  // cannot read `families.ts`: the two must send every category to the same place.
  it('the garment pages send each category where the website does', () => {
    for (const entry of FAMILIES) {
      expect(categoryPath(entry.name), entry.name).toBe(familyHref(entry))
    }
  })

  it('every page the families name is a buyer page the owner approved', () => {
    expect(LISTS.map(([slug]) => slug).sort()).toEqual(
      FAMILY_PAGES.filter((page) => !page.productLine)
        .map((page) => page.familySlug)
        .sort(),
    )
  })
})

// Polish F8 (Q21): "[ ask us ]" and "Ask what we make →", on the products page and the home page alike.
describe('a family says "[ ask us ]" only with no page and no garment', () => {
  it('never for a family with a page, even with no garment', () => {
    for (const [slug] of LISTS) expect(familyIsSoon(family(slug), 0), slug).toBe(false)
  })

  it('both pages decide it the same way, and read the same words', () => {
    for (const file of ['components/site/HomePage.tsx', 'components/site/ProductsPage.tsx']) {
      expect(code(file), file).toMatch(/familyIsSoon\(/)
    }
    // The products page draws its groups through FamilyGroup since 2026-10-11, so the words are there.
    const words = [code('components/site/FamilyGroup.tsx'), code('components/site/FamilyCard.tsx')]
    for (const source of words) {
      expect(source).toMatch(/\bFAMILY_SOON\.label\b/)
      expect(source).toMatch(/\bFAMILY_SOON\.ask\b/)
      expect(source).not.toMatch(/\[ soon \]|Ask what we make/)
    }
  })
})

describe('the old filter addresses forward (polish S3)', () => {
  for (const [slug, path] of LISTS) {
    it(`?family=${slug} forwards to ${path}`, () => {
      expect(familyFilterForward(slug)).toBe(path)
    })
  }

  it('?family=sports-accessories forwards to its page', () => {
    expect(familyFilterForward('sports-accessories')).toBe(
      '/custom-sports-accessories-manufacturer',
    )
  })

  it('an empty or unknown value forwards to the whole products page', () => {
    for (const value of [undefined, '', 'nonsense', 'Outerwear']) {
      expect(familyFilterForward(value), `${value}`).toBe('/products')
    }
  })

  it('the products page forwards every ?family= before it draws anything', () => {
    // The gallery moved into ProductsPage.tsx (2026-11-15) so /ru/products draws it too; the
    // forward is there, and it forwards a Russian address to the Russian page.
    const gallery = code('components/site/ProductsPage.tsx')
    expect(gallery).toMatch(/permanentRedirect\(\s*ru \? ruPath\(to\) : to\s*\)/)
    expect(gallery).toMatch(/const to = familyFilterForward\(/)
    const page = code('app/(frontend)/products/page.tsx')
    // The title no longer follows a filter: the page's metadata reads no search parameter.
    expect(page).toContain('export async function generateMetadata(): Promise<Metadata>')
  })
})

/** Every page and component the website draws, as source with its comments left out. */
function siteSources(): Array<[string, string]> {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(SRC, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(path)
    }
  }
  walk('app/(frontend)')
  walk('components/site')
  return files.map((file) => [file, code(file)])
}

const filterLinks = (sources: Array<[string, string]>) =>
  sources.filter(([, source]) => /\?family=/.test(source)).map(([file]) => file)

describe('nothing on the website links to a filter address any more', () => {
  it('no page or component builds a `?family=` link', () => {
    const sources = siteSources()
    expect(sources.length, 'the walk found no source').toBeGreaterThan(20)
    expect(filterLinks(sources)).toEqual([])
  })

  // NEGATIVE CONTROL: the same check sees a link planted in one file.
  it('sees a planted filter link', () => {
    const planted: Array<[string, string]> = [
      ['planted.tsx', "const href = '/products?family=outerwear'"],
    ]
    expect(filterLinks(planted)).toEqual(['planted.tsx'])
  })
})

describe('a buyer page copies nothing (polish S4)', () => {
  const landing = code('components/site/FamilyLanding.tsx')

  it('draws no numbers and no steps of its own', () => {
    expect(landing).not.toMatch(/<FactsBento\b/)
    expect(landing).not.toMatch(/page\.steps\b/)
  })

  // The owner's 2026-11-05 ruling reversed the "no factory photos" half of S4: ONE whole photo, the
  // order block's background, and only where `ORDER_PHOTO_BY_FAMILY` names one. No second one, and
  // never the cut `FactoryFigure` the guides use.
  it('draws one whole factory photo as the order block’s background, chosen by the family’s list', () => {
    expect(landing.match(/<PhotoStage\b/g)).toHaveLength(1)
    expect(landing).toContain('orderPhotoSlug(page)')
    expect(landing).not.toMatch(/<FactoryFigure\b/)
  })

  it('links the order guide instead, in the guide’s own words', () => {
    expect(landing).toContain("guideAt('/guides/how-a-private-label-order-works')")
    expect(landing).toMatch(/href=\{ORDER_GUIDE\.path\}/)
    expect(landing).toMatch(/ORDER_GUIDE\.title/)
  })

  // NEGATIVE CONTROL: the check sees the numbers drawn again, and a second photo.
  it('sees the numbers if they come back', () => {
    expect(`${landing}<FactsBento worksCoordinates={x} />`).toMatch(/<FactsBento\b/)
    expect(`${landing}<PhotoStage photo={p} />`.match(/<PhotoStage\b/g)).toHaveLength(2)
    expect(`${landing}<FactoryFigure photo={p} />`).toMatch(/<FactoryFigure\b/)
  })
})

/*
 * One different WHOLE factory photo as the order block's background on each of the four main buyer pages
 * (owner, 2026-11-05). What would
 * have to break for these to fail: a slug that names no file (a broken picture), two pages with the
 * same picture (the owner asked for different ones), a photo on the accessories or soccer ball page
 * (he chose four), or a page that loses its photo without a test noticing.
 */
describe('the photo beside "How an order works" (2026-11-05)', () => {
  const repeated = (slugs: readonly string[]) => slugs.filter((s, i) => slugs.indexOf(s) !== i)

  it('is named for exactly the four main families', () => {
    expect(Object.keys(ORDER_PHOTO_BY_FAMILY).sort()).toEqual([
      'casual-wear',
      'outerwear',
      'sportswear',
      'teamwear-uniforms',
    ])
  })

  it('names a photo the site has, for a family that has a page', () => {
    const known = new Set(WHOLE_PHOTOS.map((photo) => photo.slug))
    for (const [familySlug, photoSlug] of Object.entries(ORDER_PHOTO_BY_FAMILY)) {
      expect(known.has(photoSlug), `${familySlug}: no whole photo "${photoSlug}"`).toBe(true)
      expect(
        FAMILY_PAGES.some((page) => page.familySlug === familySlug && !page.productLine),
        `${familySlug} has no buyer page`,
      ).toBe(true)
    }
  })

  it('never gives two pages the same picture', () => {
    expect(repeated(Object.values(ORDER_PHOTO_BY_FAMILY))).toEqual([])
  })

  it('gives each page its own, and the accessories, soccer ball and football kit pages none', () => {
    const bySlug = Object.fromEntries(
      FAMILY_PAGES.map((page) => [page.path, orderPhotoSlug(page)] as const),
    )
    expect(bySlug).toEqual({
      '/custom-teamwear-manufacturer': 'whole-print-sweatshirt',
      '/custom-activewear-manufacturer': 'whole-stretch',
      '/custom-outerwear-manufacturer': 'whole-hand-inspection',
      '/private-label-casual-wear-manufacturer': 'whole-finished-hoodies',
      '/custom-sports-accessories-manufacturer': null,
      '/custom-soccer-ball-manufacturer': null,
      '/custom-football-kit-manufacturer': null,
      '/custom-american-football-uniform-manufacturer': null,
      '/custom-leggings-and-sports-bra-manufacturer': null,
      '/custom-hoodie-and-tracksuit-manufacturer': null,
      '/custom-sublimation-sportswear-manufacturer': null,
      '/low-moq-sportswear-manufacturer': null,
    })
  })

  // NEGATIVE CONTROL: the repeat check sees a picture used twice.
  it('sees a picture used on two pages', () => {
    expect(repeated(['whole-stitching', 'whole-tagging', 'whole-stitching'])).toEqual([
      'whole-stitching',
    ])
  })
})
