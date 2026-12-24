import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  AVIF_QUALITY,
  cropBox,
  SHAPES,
  SOURCES,
  WHOLE_SOURCES,
} from '../../../scripts/build-factory-photos.mjs'
import {
  ABOUT_HERO_SOURCES,
  CONTACT_HERO_SOURCES,
  HERO_SOURCES,
  STEP_CROPS,
  STEP_VIEW,
  stepCrop,
} from '../../../scripts/build-factory-photos.mjs'
import { AboutSection } from './components/site/AboutSection'
import { PhotoStage } from './components/site/PhotoStage'
import { FULL_COLUMN_SIZES } from './components/site/FactoryFigure'
import { OrderSteps } from './components/site/OrderSteps'
import { ABOUT_PAGE } from './lib/aboutPages'
import {
  ABOUT_HERO_PHOTO,
  ABOUT_PORTRAITS,
  AI_LABEL,
  aboutHeroSrc,
  CONTACT_HERO_PHOTO,
  contactHeroSrc,
  STEP_CROP_ASPECT,
  STEP_CROP_WIDTHS,
  stepPhotoSrc,
  FACTORY_PHOTO_ASPECT,
  FACTORY_PHOTO_WIDTHS,
  FACTORY_PHOTOS,
  factoryPhotoFileWidths,
  factoryPhotoImage,
  factoryPhotoWidths,
  HERO_PHOTO,
  HERO_SHAPES,
  heroPhotoSrc,
  OFF_HOME_PAGE,
  WHOLE_PHOTOS,
  wholePhoto,
  wholePhotoImage,
} from './lib/factoryPhotos'
import { ORDER_PHASES } from './lib/orderProcess'
import { hintAt, pickedWidth } from './sizesAt'

/**
 * OI-3 — the home page's factory photos. What would have to break for these to fail: a file
 * the page asks for is missing or the wrong shape (a broken picture, or a stretched one), or the
 * script and the page drift apart (the next rebuild writes files the page does not name).
 *
 * Until 2026-10-02 a strip of all ten photos closed the home page, and two more checks here
 * held its grid: that no row had a hole at 2 columns and at 4, with a negative control. The
 * owner removed the strip (visual audit VA-29), so the order of the list lays nothing out any
 * more and those two went with it; the files, their sizes and the script's agreement stay.
 */

const DIR = join(import.meta.dirname, '../public/factory')

/**
 * Width and height from a WebP's own header — lossy (VP8), lossless (VP8L) or extended (VP8X).
 * Through a DataView, not Buffer's read methods: this package types `Buffer` from the Workers
 * types, which do not declare them.
 */
function webpSize(file: Uint8Array): { width: number; height: number } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const ascii = (start: number) => String.fromCharCode(...file.subarray(start, start + 4))
  const uint24 = (at: number) => view.getUint16(at, true) | (view.getUint8(at + 2) << 16)
  if (ascii(0) !== 'RIFF' || ascii(8) !== 'WEBP') throw new Error('not a WebP file')
  const chunk = ascii(12)
  if (chunk === 'VP8X') return { width: uint24(24) + 1, height: uint24(27) + 1 }
  if (chunk === 'VP8 ') {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    const bits = view.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  throw new Error(`unknown WebP chunk ${chunk}`)
}

describe('the factory photos (OI-3)', () => {
  it('every picture the page names exists, at each of its widths, at its tile shape', () => {
    const wrong: string[] = []
    for (const photo of FACTORY_PHOTOS) {
      for (const width of factoryPhotoFileWidths(photo)) {
        const file = `${photo.slug}-${width}.webp`
        let size: { width: number; height: number }
        try {
          size = webpSize(readFileSync(join(DIR, file)))
        } catch (error) {
          wrong.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
          continue
        }
        const height = Math.round(width / FACTORY_PHOTO_ASPECT[photo.shape])
        if (size.width !== width || size.height !== height) {
          wrong.push(
            `${file} is ${size.width}x${size.height}, the page reserves ${width}x${height}`,
          )
        }
      }
    }
    expect(wrong, 'rebuild with scripts/build-factory-photos.mjs').toEqual([])
  })

  it('no picture sits in public/factory that the page does not show', () => {
    const named = new Set([
      ...FACTORY_PHOTOS.flatMap((photo) =>
        factoryPhotoFileWidths(photo).map((width) => `${photo.slug}-${width}.webp`),
      ),
      ...HERO_SHAPES.flatMap((shape) =>
        HERO_PHOTO.widths[shape].map((width) =>
          heroPhotoSrc(shape, width).slice('/factory/'.length),
        ),
      ),
      ...HERO_SHAPES.flatMap((shape) =>
        CONTACT_HERO_PHOTO.widths[shape].map((width) =>
          contactHeroSrc(shape, width).slice('/factory/'.length),
        ),
      ),
      // The /about hero's crops (the about-factory build, 2026-10-09).
      ...HERO_SHAPES.flatMap((shape) =>
        ABOUT_HERO_PHOTO.widths[shape].map((width) =>
          aboutHeroSrc(shape, width).slice('/factory/'.length),
        ),
      ),
      // The whole pictures (2026-11-05): the two portraits and the four buyer pages' photos.
      ...WHOLE_PHOTOS.flatMap((photo) =>
        photo.widths.map((width) => `${photo.slug}-${width}.webp`),
      ),
      // The phone crops' AVIF twins, which both pages offer first (2026-09-29).
      ...HERO_PHOTO.widths.heroTall.flatMap((width) => [
        heroPhotoSrc('heroTall', width, 'avif').slice('/factory/'.length),
        contactHeroSrc('heroTall', width, 'avif').slice('/factory/'.length),
      ]),
      ...ABOUT_HERO_PHOTO.widths.heroTall.map((w) => aboutHeroSrc('heroTall', w, 'avif').slice(9)),
      // The order steps' own crops (2026-11-11).
      ...FACTORY_PHOTOS.flatMap((photo) =>
        (['phone', 'card'] as const).flatMap((kind) =>
          (STEP_CROP_WIDTHS[photo.slug]?.[kind] ?? []).map((w) =>
            stepPhotoSrc(photo, kind, w).slice(9),
          ),
        ),
      ),
      // The wide crops' AVIF twins (4 Nov 2026).
      ...HERO_PHOTO.widths.heroWide.map((w) => heroPhotoSrc('heroWide', w, 'avif').slice(9)),
      ...CONTACT_HERO_PHOTO.widths.heroWide.map((w) =>
        contactHeroSrc('heroWide', w, 'avif').slice(9),
      ),
      ...ABOUT_HERO_PHOTO.widths.heroWide.map((w) => aboutHeroSrc('heroWide', w, 'avif').slice(9)),
    ])
    expect(readdirSync(DIR).filter((file) => !named.has(file))).toEqual([])
  })

  it('the build script and the page list the same pictures, shapes, sizes and order', () => {
    expect(SOURCES.map(({ slug, shape }) => ({ slug, shape }))).toEqual(
      FACTORY_PHOTOS.map(({ slug, shape }) => ({ slug, shape })),
    )
    for (const shape of ['wide', 'single'] as const) {
      expect(SHAPES[shape].widths).toEqual([...FACTORY_PHOTO_WIDTHS[shape]])
      expect(SHAPES[shape].aspect).toBe(FACTORY_PHOTO_ASPECT[shape])
    }
    // A photo whose original is too narrow for its shape's widest file lists its own (polish X16).
    expect(SOURCES.map((source) => source.widths ?? SHAPES[source.shape].widths)).toEqual(
      FACTORY_PHOTOS.map((photo) => [...factoryPhotoWidths(photo)]),
    )
    // The full-width files (2026-10-26) are written exactly where the page offers them.
    expect(SOURCES.map((source) => source.fullWidths ?? [])).toEqual(
      FACTORY_PHOTOS.map((photo) => [...(photo.fullWidths ?? [])]),
    )
  })

  /*
   * ⚠️ NEVER AN UPSCALE (polish X16, 2026-10-05): a file wider than the original's crop is more
   * bytes with no more detail in it. Each source records its original's size, measured on the
   * owner's files; the script refuses to run when an original no longer has that size, so the
   * record cannot drift from the file it describes.
   */
  it('writes no file wider than its original holds, at the crop the page shows', () => {
    const tooWide = (
      sources: readonly {
        slug: string
        shape: keyof typeof SHAPES
        focus: [number, number]
        original: [number, number]
        widths?: number[]
        fullWidths?: number[]
      }[],
    ) =>
      sources.flatMap((source) => {
        const shape = SHAPES[source.shape]
        const box = cropBox(...source.original, shape.aspect, source.focus)
        return [...(source.widths ?? shape.widths), ...(source.fullWidths ?? [])]
          .filter((width) => width > box.width)
          .map((width) => `${source.slug}-${width}: the original's crop is ${box.width}px wide`)
      })
    expect(
      tooWide([...SOURCES, ...HERO_SOURCES, ...CONTACT_HERO_SOURCES, ...ABOUT_HERO_SOURCES]),
    ).toEqual([])
    // NEGATIVE CONTROL: the tagging floor's 1,280px original cannot give the wide shape's 1,600.
    const tagging = SOURCES.find((source) => source.slug === 'tagging')
    expect(tagging?.original).toEqual([1280, 896])
    expect(tooWide(tagging ? [{ ...tagging, widths: [640, 1200, 1600] }] : [])).toEqual([
      "tagging-1600: the original's crop is 1280px wide",
    ])
    // And a full-width file is held to the same crop: the exterior's 8:5 crop stops at 3,200.
    const exterior = SOURCES.find((source) => source.slug === 'exterior')
    expect(tooWide(exterior ? [{ ...exterior, fullWidths: [3600] }] : [])).toEqual([
      "exterior-3600: the original's crop is 3200px wide",
    ])
  })

  it('every picture has alt text and a caption, and they are not the same words', () => {
    for (const photo of FACTORY_PHOTOS) {
      expect(photo.alt.length, photo.slug).toBeGreaterThan(20)
      expect(photo.caption.length, photo.slug).toBeGreaterThan(3)
      expect(photo.alt.toLowerCase()).not.toContain(photo.caption.toLowerCase())
    }
  })

  /*
   * The home hero (owner, 2026-09-29: "Factory photo"). Two crops of the stitching floor —
   * 16:9 for wide screens, 4:5 for phones — so a phone never downloads a panorama to show
   * its middle third.
   */
  it('every hero file the page names exists at its declared size', () => {
    const wrong: string[] = []
    for (const shape of HERO_SHAPES) {
      for (const width of HERO_PHOTO.widths[shape]) {
        const file = heroPhotoSrc(shape, width).slice('/factory/'.length)
        let size: { width: number; height: number }
        try {
          size = webpSize(readFileSync(join(DIR, file)))
        } catch (error) {
          wrong.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
          continue
        }
        const height = Math.round(width / HERO_PHOTO.aspect[shape])
        if (size.width !== width || size.height !== height) {
          wrong.push(
            `${file} is ${size.width}x${size.height}, the page reserves ${width}x${height}`,
          )
        }
      }
    }
    expect(wrong, 'rebuild with scripts/build-factory-photos.mjs').toEqual([])
  })

  it('the build script writes the hero at the widths and ratios the page declares', () => {
    for (const shape of HERO_SHAPES) {
      const source = HERO_SOURCES.find((entry) => entry.shape === shape)
      expect(source, shape).toBeDefined()
      expect(source?.widths ?? SHAPES[shape].widths).toEqual([...HERO_PHOTO.widths[shape]])
      expect(SHAPES[shape].aspect).toBe(HERO_PHOTO.aspect[shape])
    }
  })

  /*
   * The hero is the first thing every visitor downloads (Largest Contentful Paint). 180 KB is
   * the budget for the 1280 and phone files; measured sizes are in the commit that built them.
   */
  it('the hero files a first visit downloads stay small', () => {
    for (const file of ['hero-wide-1280.webp', 'hero-tall-640.webp', 'hero-tall-1080.webp']) {
      expect(readFileSync(join(DIR, file)).byteLength, file).toBeLessThanOrEqual(180 * 1024)
    }
  })

  /*
   * The contact hero (owner, 2026-09-29: "the image in contact page must also be in the
   * background of hero section, similar to home page"). The showroom original is 2000x1400, so
   * the wide crop stops at 1920: a 2560 file would be an upscale, bytes with no detail in them.
   */
  it('every contact hero file the page names exists at its declared size', () => {
    const wrong: string[] = []
    for (const shape of HERO_SHAPES) {
      for (const width of CONTACT_HERO_PHOTO.widths[shape]) {
        const file = contactHeroSrc(shape, width).slice('/factory/'.length)
        let size: { width: number; height: number }
        try {
          size = webpSize(readFileSync(join(DIR, file)))
        } catch (error) {
          wrong.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
          continue
        }
        const height = Math.round(width / HERO_PHOTO.aspect[shape])
        if (size.width !== width || size.height !== height) {
          wrong.push(
            `${file} is ${size.width}x${size.height}, the page reserves ${width}x${height}`,
          )
        }
      }
    }
    expect(wrong, 'rebuild with scripts/build-factory-photos.mjs').toEqual([])
  })

  it('the build script writes the contact hero at the widths the page declares, never upscaled', () => {
    for (const shape of HERO_SHAPES) {
      const source = CONTACT_HERO_SOURCES.find((entry) => entry.shape === shape)
      expect(source, shape).toBeDefined()
      expect(source?.widths).toEqual([...CONTACT_HERO_PHOTO.widths[shape]])
      expect(Math.max(...CONTACT_HERO_PHOTO.widths[shape])).toBeLessThanOrEqual(2000)
    }
  })

  it('the contact hero files a first visit downloads stay small', () => {
    for (const file of [
      'contact-hero-wide-1280.webp',
      'contact-hero-tall-640.webp',
      'contact-hero-tall-1080.webp',
    ]) {
      expect(readFileSync(join(DIR, file)).byteLength, file).toBeLessThanOrEqual(180 * 1024)
    }
  })

  /*
   * The /about hero (the about-factory build, 2026-10-09): the building, in the home hero's two
   * crops. The exterior original is 3555x2000, so the 16:9 crop is the whole frame and the
   * widest file is no upscale.
   */
  it('every about hero file the page names exists at its declared size', () => {
    const wrong: string[] = []
    for (const shape of HERO_SHAPES) {
      for (const width of ABOUT_HERO_PHOTO.widths[shape]) {
        const file = aboutHeroSrc(shape, width).slice('/factory/'.length)
        let size: { width: number; height: number }
        try {
          size = webpSize(readFileSync(join(DIR, file)))
        } catch (error) {
          wrong.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
          continue
        }
        const height = Math.round(width / HERO_PHOTO.aspect[shape])
        if (size.width !== width || size.height !== height) {
          wrong.push(
            `${file} is ${size.width}x${size.height}, the page reserves ${width}x${height}`,
          )
        }
      }
    }
    expect(wrong, 'rebuild with scripts/build-factory-photos.mjs').toEqual([])
  })

  it('the build script writes the about hero at the widths the page declares, never upscaled', () => {
    for (const shape of HERO_SHAPES) {
      const source = ABOUT_HERO_SOURCES.find((entry) => entry.shape === shape)
      expect(source, shape).toBeDefined()
      expect(source?.widths ?? SHAPES[shape].widths).toEqual([...ABOUT_HERO_PHOTO.widths[shape]])
      expect(Math.max(...ABOUT_HERO_PHOTO.widths[shape])).toBeLessThanOrEqual(3555)
    }
  })

  it('the about hero files a first visit downloads stay small', () => {
    for (const file of [
      'about-hero-wide-1280.webp',
      'about-hero-tall-640.webp',
      'about-hero-tall-1080.webp',
    ]) {
      expect(readFileSync(join(DIR, file)).byteLength, file).toBeLessThanOrEqual(180 * 1024)
    }
  })

  it('the crop stays inside the picture, centred on the focus where it can be', () => {
    // A 2:1 panorama cut to 8:5 around its centre loses equal width from both sides.
    expect(cropBox(2000, 1000, 8 / 5, [0.5, 0.5])).toEqual({
      left: 200,
      top: 0,
      width: 1600,
      height: 1000,
    })
    // A focus at the very edge slides the box back inside rather than past it.
    expect(cropBox(1000, 2000, 4 / 5, [0.5, 1])).toEqual({
      left: 0,
      top: 750,
      width: 1000,
      height: 1250,
    })
  })
})

/*
 * ⚠️ A SHARP SCREEN GETS A FILE AS WIDE AS THE PICTURE ASKS (polish X16, 2026-10-05). The audit of
 * 3 October measured the home step photos 1.4 times stretched on sharp laptop screens; since polish
 * D4 the steps are cards up to 704 px wide, and the 4:5 files stopped at 800 px, so a 2x screen at
 * 1,920 px stretched them 1.76 times (1,408 px asked, 800 given). A bigger file may only come from a
 * bigger original: two originals are narrower than their shape's largest file (`ORIGINAL_LIMITS`),
 * and those two photos were the only ones short, each by what its original lacks.
 *
 * ⚠️ SINCE D42 (2026-10-16) EVERY STEP PHOTO IS HALF OF A FULL-SCREEN CARD, so a sharp laptop asks
 * up to 2,560 px of a file whose widest is 1,200–1,600. The owner chose the site's own photos for
 * the cards knowing that (options page, 2026-10-15: "soft on a 2x full screen"; no new originals).
 * So a step photo may fall short, but only while it is handed its WIDEST file, and never by more
 * than 2,560 against 1,200 (2.13 times): a width taken away, or a narrower file, still fails here.
 * Outside №04 only №01's ground may fall short, at its 1,600 px file, under its ink (D41, below).
 *
 * The check reads the page's own markup (№01 and №04, as the server sends them) and picks a file
 * the way both engines do: the smallest whose density reaches the screen's, else the largest
 * (Chromium `SelectionLogic` with `SrcsetSelectionMatchesImageSet` stable, WebKit
 * `pickBestImageCandidate`; both read 2026-10-05). The hint (`sizes`) is what the browser goes by,
 * and the browser suites hold every hint to the width really drawn (`e2e/orderTimeline.spec.ts`,
 * `e2e/homePicture.spec.ts`). What would have to break: a width removed, a hint that grew past
 * the files, or a new place that draws a photo larger than its files.
 */
describe('a sharp screen gets a file as wide as the picture asks (X16)', () => {
  /** Phones at 2x and 3x, tablets and computers at 2x: the widths a 1x screen asks are all covered. */
  const SCREENS: readonly (readonly [width: number, density: number])[] = [
    ...[360, 375, 390, 393, 412, 430].flatMap((width) => [
      [width, 2] as const,
      [width, 3] as const,
    ]),
    ...[744, 768, 820, 834, 1024, 1180, 1280, 1366, 1440, 1512, 1728, 1920, 2560].map(
      (width) => [width, 2] as const,
    ),
  ]

  /**
   * The photo files narrower than a sharp screen asks, slug → its widest. Two because the original
   * is. And since D41 (2026-10-16) the roof photo, as №01's ground: it spans the screen (`100vw`),
   * so a 2x laptop asks up to 2,880 px, but it shows through 70–90% ink (site.css `.about-ground`),
   * where a 1,600 px file's softness cannot be seen, and a wider one would roughly triple its
   * 122 KB for nothing a visitor sees. Its original (3,500 px) is the owner's and not in the
   * repository, so a wider file is a decision, not an oversight.
   */
  const ORIGINAL_LIMITS = { tagging: 1200, packing: 1200, 'solar-roof': 1600 }
  /**
   * The seam check is the owner's pick (2026-12-24): a real photo he confirmed, 888 px wide, over a sharper
   * picture made by AI. On the largest 2x screens it is drawn up to 2.9 times its widest file.
   */
  const SMALL_BY_CHOICE = { 'hand-inspection': 2560 / 882 }
  /** №01's ground (D41): the one photo outside №04 that may fall short, under its ink. */
  const GROUND = 'solar-roof'
  /** The eight step photos (D42): each may fall short on a big sharp screen, at its widest file. */
  const STEP_PHOTOS = new Set(
    ORDER_PHASES.flatMap((phase) => phase.steps.map((step) => step.photo)),
  )
  const widestOf = (slug: string) => {
    const photo = FACTORY_PHOTOS.find((entry) => entry.slug === slug)
    return photo ? Math.max(...factoryPhotoWidths(photo)) : 0
  }

  type Picture = { slug: string; srcset: string; sizes: string }

  /** Every picture a screen is handed fewer pixels than its hint asks for. */
  function shortfalls(pictures: readonly Picture[]) {
    const misses: { slug: string; screen: string; asks: number; gets: number }[] = []
    for (const picture of pictures) {
      for (const [width, density] of SCREENS) {
        const hint = hintAt(picture.sizes, width)
        const gets = pickedWidth(picture.srcset, hint, density)
        const asks = hint * density
        if (gets < asks - 0.5) {
          misses.push({ slug: picture.slug, screen: `${width}@${density}x`, asks, gets })
        }
      }
    }
    return misses
  }

  const imgTags = (html: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0])
  const attr = (tag: string, name: string) =>
    tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.replace(/&amp;/g, '&') ?? ''
  const pictures: Picture[] = [
    ...imgTags(renderToStaticMarkup(createElement(AboutSection))),
    ...imgTags(renderToStaticMarkup(createElement(OrderSteps))),
  ].map((tag) => ({
    slug: attr(tag, 'src').match(/^\/factory\/(.+)-\d+\.webp$/)?.[1] ?? attr(tag, 'src'),
    srcset: attr(tag, 'srcSet'),
    sizes: attr(tag, 'sizes'),
  }))

  // Nine since D41 (2026-10-16); since 2026-10-17 the stitching floor is the one left out (the
  // hero shows it) and №04's step 05 draws the front of the building.
  it('reads all nine photos off the page, each with its widths and its hint', () => {
    expect(pictures.map((picture) => picture.slug).sort()).toEqual(
      FACTORY_PHOTOS.map((photo) => photo.slug)
        .filter((slug) => slug !== 'stitching' && !OFF_HOME_PAGE.has(slug))
        .sort(),
    )
    for (const picture of pictures) {
      expect(picture.srcset, picture.slug).toMatch(/ \d+w$/)
      expect(picture.sizes, picture.slug).not.toBe('')
    }
  })

  it('leaves only the step photos and №01’s ground short, each at its widest file', () => {
    const misses = shortfalls(pictures)
    const said = misses.map(
      (miss) => `${miss.slug} at ${miss.screen}: asks ${miss.asks}, gets ${miss.gets}`,
    )
    expect(
      misses.filter((miss) => !STEP_PHOTOS.has(miss.slug) && miss.slug !== GROUND),
      `a photo that is neither a step's nor №01's ground falls short:\n${said.join('\n')}`,
    ).toEqual([])
    for (const miss of misses) {
      const widest =
        ORIGINAL_LIMITS[miss.slug as keyof typeof ORIGINAL_LIMITS] ?? widestOf(miss.slug)
      expect(miss.gets, `${miss.slug} at ${miss.screen} is not handed its widest file`).toBe(widest)
      // The ground shows through 70–90% ink (above); a step photo is never more than 2.13 times short.
      if (miss.slug === GROUND) continue
      expect(miss.asks / miss.gets, `${miss.slug} at ${miss.screen}`).toBeLessThanOrEqual(
        SMALL_BY_CHOICE[miss.slug as keyof typeof SMALL_BY_CHOICE] ?? 2560 / 1200,
      )
    }
    // Not vacuous: the cards really are wider than their files on a big sharp screen.
    expect(misses.map((miss) => miss.screen)).toContain('2560@2x')
  })

  // NEGATIVE CONTROL, both ways, on the half-page card №04 drew from X16 to D42 (its own hint): the
  // files it offered until X16 are short on a 2x computer, and the widths a tall photo has are not.
  it('sees a photo stretched on a sharp screen, and none when the widths reach', () => {
    const sizes =
      '(max-width: 399px) calc(100vw - 40px), (max-width: 899px) calc(90vw + 2px), ' +
      '(max-width: 1279px) calc(45vw - 31px), (max-width: 1439px) calc(50vw - 96px), ' +
      '(max-width: 1919px) 624px, 704px'
    const before = shortfalls([
      { slug: 'before', srcset: 'a-400.webp 400w, a-800.webp 800w', sizes },
    ])
    expect(before.map((miss) => miss.screen)).toContain('1920@2x')
    expect(
      shortfalls([
        {
          slug: 'after',
          srcset: 'a-400.webp 400w, a-800.webp 800w, a-1200.webp 1200w, a-1536.webp 1536w',
          sizes,
        },
      ]),
    ).toEqual([])
  })

  it('reads the forms of hint the site writes, and refuses one it cannot', () => {
    expect(hintAt('(max-width: 899px) calc(90vw + 2px), 704px', 834)).toBeCloseTo(752.6, 5)
    expect(hintAt('(max-width: 899px) calc(90vw + 2px), 704px', 1920)).toBe(704)
    expect(hintAt('(max-width: 399px) calc(100vw - 40px), 50vw', 390)).toBe(350)
    expect(() => hintAt('min(50vw, 400px)', 390)).toThrow(/cannot read/)
  })
})

/*
 * ⚠️ AN AVIF TWIN FOR EVERY PHONE HERO (2026-09-29). The hero photo is the largest paint on a
 * phone for both the home and the contact page. Measured: the AVIF crops are 36–43% lighter than
 * the WebP (hero-tall-1080 72.6 → 46.4 KB, contact-hero-tall-1080 51.0 → 30.1 KB) and look the
 * same behind the ink wash, and Lighthouse (mobile) gained 0.01 on each page. Phones are offered
 * the AVIF first; any browser without AVIF takes the WebP source after it.
 */
describe('phone heroes come in AVIF too', () => {
  const TALL = [...HERO_PHOTO.widths.heroTall]
  it('every tall hero crop has an AVIF twin, lighter than its WebP', () => {
    for (const w of TALL) {
      for (const [avif, webp] of [
        [heroPhotoSrc('heroTall', w, 'avif'), heroPhotoSrc('heroTall', w)],
        [contactHeroSrc('heroTall', w, 'avif'), contactHeroSrc('heroTall', w)],
        [aboutHeroSrc('heroTall', w, 'avif'), aboutHeroSrc('heroTall', w)],
      ]) {
        const a = join(DIR, (avif ?? '').slice('/factory/'.length))
        const b = join(DIR, (webp ?? '').slice('/factory/'.length))
        expect(existsSync(a), `${a} is missing`).toBe(true)
        expect(readFileSync(a).length).toBeLessThan(readFileSync(b).length)
        expect(String.fromCharCode(...readFileSync(a).subarray(4, 12))).toBe('ftypavif')
      }
    }
  })

  it('both pages offer phones the AVIF before the WebP', () => {
    for (const page of [
      'src/components/site/HomeHero.tsx',
      'src/components/site/ContactPage.tsx',
    ]) {
      const tsx = readFileSync(join(import.meta.dirname, '..', page), 'utf8')
      const avif = tsx.indexOf('type="image/avif"')
      expect(avif, `${page} offers no AVIF source`).toBeGreaterThan(-1)
      expect(avif, `${page} offers the WebP first`).toBeLessThan(
        tsx.indexOf("'heroTall', tall640)"),
      )
    }
  })
})

/*
 * The factory gallery's closing photo draws across the column (owner, 2026-10-26, "Building full
 * width"), where a 2x laptop asks 2,624 px and the wide shape's widest file is 1,600. Its wider
 * files are offered by that figure ONLY, so the home page's step 05, the same photo, downloads
 * nothing new. What would have to break: a `fullWidths` file removed, the full figure handed the
 * ordinary srcset, or the ordinary srcset growing the wide files.
 */
describe('the full-width gallery photo is sharp, and only it gets the wide files', () => {
  const exterior = FACTORY_PHOTOS.find((photo) => photo.slug === 'exterior')
  if (!exterior) throw new Error('the exterior photo is missing from FACTORY_PHOTOS')
  const WIDE_SCREENS = [900, 1024, 1180, 1280, 1366, 1440, 1512, 1728, 1920, 2560]
  const shortOn = (srcSet: string) =>
    WIDE_SCREENS.filter((width) => {
      const hint = hintAt(FULL_COLUMN_SIZES, width)
      return pickedWidth(srcSet, hint, 2) < hint * 2 - 0.5
    })

  it('every wide 2x screen gets a file at least as wide as the figure asks', () => {
    expect(shortOn(factoryPhotoImage(exterior, { full: true }).srcSet)).toEqual([])
  })

  it('NEGATIVE CONTROL: the ordinary files are short at full width', () => {
    expect(shortOn(factoryPhotoImage(exterior).srcSet)).toContain(1440)
  })

  it('the ordinary srcset (the home page step) offers none of the wide files', () => {
    const ordinary = factoryPhotoImage(exterior).srcSet
    for (const width of exterior.fullWidths ?? []) expect(ordinary).not.toContain(`-${width}.webp`)
    expect(exterior.fullWidths).toEqual([2400, 3200])
  })
})

/*
 * THE WIDE HEROES IN AVIF TOO (4 Nov 2026). Desktop screens were offered only the WebP, 48–284 KB
 * each, and a real desktop visit's largest paint that day was hero-wide-2560.webp. Encoded from the
 * originals at AVIF_QUALITY.heroWide, every wide crop scored at least its WebP's SSIM (luma, against
 * the original), and the eight weigh 838 KB against 1,043 KB. What would have to break: a file
 * missing or heavier than its WebP, a page no longer offering it, or the phone crops losing their
 * place before it.
 */
describe('wide heroes come in AVIF too', () => {
  const pairs = [
    ...HERO_PHOTO.widths.heroWide.map((w) => [
      heroPhotoSrc('heroWide', w, 'avif'),
      heroPhotoSrc('heroWide', w),
    ]),
    ...CONTACT_HERO_PHOTO.widths.heroWide.map((w) => [
      contactHeroSrc('heroWide', w, 'avif'),
      contactHeroSrc('heroWide', w),
    ]),
    ...ABOUT_HERO_PHOTO.widths.heroWide.map((w) => [
      aboutHeroSrc('heroWide', w, 'avif'),
      aboutHeroSrc('heroWide', w),
    ]),
  ]

  // 12 since 18 Dec 2026: home and contact gained 1,440 and 1,600 (theme F, heroBytes.test.ts).
  it('every wide crop has an AVIF twin, lighter than its WebP', () => {
    expect(pairs).toHaveLength(12)
    for (const [avif, webp] of pairs) {
      const a = join(DIR, (avif ?? '').slice('/factory/'.length))
      const b = join(DIR, (webp ?? '').slice('/factory/'.length))
      expect(existsSync(a), `${a} is missing`).toBe(true)
      expect(readFileSync(a).length, a).toBeLessThan(readFileSync(b).length)
      expect(String.fromCharCode(...readFileSync(a).subarray(4, 12))).toBe('ftypavif')
    }
  })

  it('the build script makes them at the measured quality, and the phone crops at theirs', () => {
    expect(AVIF_QUALITY).toEqual({ heroTall: 45, heroWide: 55 })
  })

  it('all three pages offer the wide AVIF after the phone sources and before the <img>', () => {
    for (const [page, src] of [
      ['src/components/site/HomeHero.tsx', 'heroPhotoSrc'],
      ['src/components/site/ContactPage.tsx', 'contactHeroSrc'],
      ['src/components/site/AboutPage.tsx', 'aboutHeroSrc'],
    ] as const) {
      const tsx = readFileSync(join(import.meta.dirname, '..', page), 'utf8')
      // Home and contact list every width through `wide('avif')` since 18 Dec 2026 (theme F).
      const wide = Math.max(
        tsx.indexOf(`${src}('heroWide', wide1280, 'avif')`),
        tsx.indexOf("srcSet={wide('avif')}"),
      )
      expect(wide, `${page} offers no wide AVIF`).toBeGreaterThan(-1)
      expect(wide, `${page}: a phone source must come first`).toBeGreaterThan(
        tsx.indexOf(`${src}('heroTall', tall640)`),
      )
      expect(wide, `${page}: the AVIF must come before the <img>`).toBeLessThan(
        tsx.indexOf('className="site-hero__img"'),
      )
    }
  })
})

/*
 * THE WHOLE PICTURES (owner, 2026-11-05: "I do not want the images to be cut"). What would have to
 * break for these to fail: a file written to a tidy 4:5 or 8:5 instead of the original's own shape
 * (the picture is cut again, and nothing on the page looks wrong until someone notices a missing
 * hand), a file missing, an upscale, a stage that crops in CSS, or the portraits' alt text drifting
 * from the name the timeline prints.
 */
describe('the whole pictures are never cut (2026-11-05)', () => {
  /** True when a file of `size` has the shape of an original `ratio`, within a pixel of rounding. */
  const hasShape = (size: { width: number; height: number }, ratio: readonly [number, number]) =>
    Math.abs(size.height - (size.width * ratio[1]) / ratio[0]) <= 1

  it('every file exists at the original’s own shape, not a tidy one', () => {
    for (const photo of WHOLE_PHOTOS) {
      for (const width of photo.widths) {
        const file = `${photo.slug}-${width}.webp`
        expect(existsSync(join(DIR, file)), file).toBe(true)
        const size = webpSize(readFileSync(join(DIR, file)))
        expect(size.width, file).toBe(width)
        expect(hasShape(size, photo.ratio), `${file} is ${size.width}x${size.height}`).toBe(true)
      }
    }
  })

  // NEGATIVE CONTROL: the check sees a cut file. The inspection photo's ordinary file is the 4:5
  // cut of a 0.81:1 original, so it does not have the whole picture's shape. (The screen-printing
  // pair was the control until its whole copy left the buyer pages, 2026-12-09.)
  it('sees a picture cut to 4:5', () => {
    const cut = webpSize(readFileSync(join(DIR, 'final-check-800.webp')))
    expect(cut.width / cut.height).toBeCloseTo(0.8, 2)
    expect(hasShape(cut, wholePhoto('whole-hand-inspection').ratio)).toBe(false)
    const whole = webpSize(readFileSync(join(DIR, 'whole-hand-inspection-888.webp')))
    expect(hasShape(whole, wholePhoto('whole-hand-inspection').ratio)).toBe(true)
  })

  it('the build script and the page list the same pictures, shapes and widths', () => {
    expect(
      WHOLE_SOURCES.map((source) => ({
        slug: source.slug,
        ratio: source.original,
        widths: source.widths,
      })),
    ).toEqual(
      WHOLE_PHOTOS.map((photo) => ({
        slug: photo.slug,
        ratio: [...photo.ratio],
        widths: [...photo.widths],
      })),
    )
  })

  it('writes no file wider than its original', () => {
    for (const photo of WHOLE_PHOTOS) {
      expect(Math.max(...photo.widths), photo.slug).toBeLessThanOrEqual(photo.ratio[0])
    }
  })

  it('draws a file’s srcset, a reserved size of the same shape and a hint wide enough', () => {
    for (const photo of WHOLE_PHOTOS) {
      const image = wholePhotoImage(photo)
      expect(image.src, photo.slug).toBe(`/factory/${photo.slug}-${photo.widths[0]}.webp`)
      expect(image.srcSet.split(', '), photo.slug).toHaveLength(photo.widths.length)
      expect(hasShape({ width: image.width, height: image.height }, photo.ratio), photo.slug).toBe(
        true,
      )
      expect(image.sizes, photo.slug).toMatch(
        /^\(max-width: 899px\) 100vw, min\(100vw, [\d.]+svh\)$/,
      )
    }
  })

  it('the portraits follow the timeline cards that name them, in the spelling the page prints', () => {
    const names = {
      'portrait-ghafuree': 'Allah Ditta Ghafuree',
      'portrait-sandal': 'M. Iqbal Sandal',
    } as const
    expect(ABOUT_PORTRAITS.map((portrait) => portrait.slug)).toEqual(Object.keys(names))
    for (const portrait of ABOUT_PORTRAITS) {
      const entry = ABOUT_PAGE.timeline.entries.find((card) => card.year === portrait.year)
      const name = names[portrait.slug]
      expect(entry?.body, `${portrait.year}: no card names ${name}`).toContain(name)
      expect(wholePhoto(portrait.slug).alt).toContain(name)
    }
  })

  /*
   * No picture whose own file says "made by AI" is shown without the label (owner, 2026-12-10 and
   * 2026-12-24). The originals never enter this repository, so the list is kept by hand: it was read from
   * the files' own marks on 2026-12-24, when the inspector (QC.png) had been shown for weeks as our floor.
   */
  it('labels every picture made by AI, and no longer uses the AI inspector', () => {
    const madeByAi = ['Stretch.jpeg', 'Fabric Going for Testing.png']
    const label = (slug: string) =>
      [...FACTORY_PHOTOS, ...WHOLE_PHOTOS].find((photo) => photo.slug === slug)?.aiLabel
    const sources = [...SOURCES, ...WHOLE_SOURCES]
    expect(sources.filter((source) => source.file === 'QC.png')).toEqual([])
    for (const file of madeByAi) {
      const slugs = sources.filter((source) => source.file === file).map((source) => source.slug)
      expect(slugs.length, `${file} is not used`).toBeGreaterThan(0)
      for (const slug of slugs) expect(label(slug), slug).toBe(AI_LABEL)
    }
  })

  it('a buyer photo has the alt text of the factory picture it is a whole copy of', () => {
    // Whole copies only: the three garment photos of 2026-12-09 have no cut twin.
    const copies = {
      'whole-hand-inspection': 'hand-inspection',
      'whole-stitching': 'stitching',
      'whole-tagging': 'tagging',
    } as const
    for (const [whole, cut] of Object.entries(copies)) {
      const alt = FACTORY_PHOTOS.find((photo) => photo.slug === cut)?.alt
      expect(alt, cut).toBeTruthy()
      expect(wholePhoto(whole).alt).toBe(alt)
    }
  })

  /** The stage's own CSS: between its heading comment and the next section's, plus about-factory.css. */
  const stageCss = () => {
    const css = readFileSync(join(import.meta.dirname, 'app/(frontend)/site.css'), 'utf8')
    const aboutFactory = readFileSync(
      join(import.meta.dirname, 'app/(frontend)/about-factory.css'),
      'utf8',
    )
    const from = css.indexOf("a whole photo as a screen's background")
    const to = css.indexOf('№02 the family cards')
    return `${css.slice(from, to)}\n${aboutFactory}`.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  it('the stage fits a picture whole in CSS, and never covers', () => {
    const css = stageCss()
    expect(css).toMatch(/\.photo-stage__img \{[^}]*object-fit: contain/)
    expect(css).not.toMatch(/object-fit:\s*cover/)
  })

  // NEGATIVE CONTROL: the CSS check sees a stage that crops.
  it('sees a stage that crops', () => {
    expect(`${stageCss()} .photo-stage__img { object-fit: cover; }`).toMatch(/object-fit:\s*cover/)
  })

  it('draws the picture lazily, sized, with its alt text and no caption', () => {
    const html = renderToStaticMarkup(
      createElement(PhotoStage, { photo: wholePhoto('portrait-ghafuree'), copy: 'year' }),
    )
    const img = html.match(/<img\b[^>]*>/)?.[0] ?? ''
    expect(img).toContain('loading="lazy"')
    expect(img).toContain('width="400"')
    expect(img).toContain('height="536"')
    expect(img).toContain('alt="Black-and-white portrait of Allah Ditta Ghafuree."')
    expect(html).not.toContain('<figcaption')
  })

  // ONE year over each picture, never a range (owner, 2026-11-05: "only keep a single year, no –").
  it('draws one four-digit year over each portrait, taken from its own card', () => {
    const single = (text: string) => /^\d{4}$/.test(text)
    for (const portrait of ABOUT_PORTRAITS) {
      expect(single(portrait.shownYear), `${portrait.slug}: "${portrait.shownYear}"`).toBe(true)
      // It is the card's own year: in its label, and for a range its first year.
      expect(portrait.year.startsWith(portrait.shownYear), portrait.slug).toBe(true)
    }
    expect(ABOUT_PORTRAITS.map((portrait) => portrait.shownYear)).toEqual(['1889', '1956'])
    // The card keeps its range: only the picture's year changed.
    expect(ABOUT_PORTRAITS[1]?.year).toBe('1956–1992')
    // NEGATIVE CONTROL: the check sees a range.
    expect(single('1956–1992')).toBe(false)
    expect(single('1956-1992')).toBe(false)
  })

  // The year's tone follows what it sits over (owner, 2026-11-05: "darken it"): Sandal's year is over
  // a bright wall, where the light one was half readable; Ghafuree's is over dark ground.
  it('draws Sandal’s year dark and Ghafuree’s light, the dark one in ink', () => {
    expect(ABOUT_PORTRAITS.map((portrait) => [portrait.slug, portrait.yearTone])).toEqual([
      ['portrait-ghafuree', 'light'],
      ['portrait-sandal', 'dark'],
    ])
    const dark = renderToStaticMarkup(
      createElement(
        PhotoStage,
        { photo: wholePhoto('portrait-sandal'), copy: 'year', tone: 'dark' },
        '1956–1992',
      ),
    )
    expect(dark).toMatch(/class="photo-stage__year photo-stage__year--dark" aria-hidden="true"/)
    const light = renderToStaticMarkup(
      createElement(PhotoStage, { photo: wholePhoto('portrait-ghafuree'), copy: 'year' }, '1889'),
    )
    expect(light).not.toContain('photo-stage__year--dark')
    const inkRule = (css: string) =>
      /\.photo-stage__year--dark \{[^}]*color:\s*color-mix\(in srgb, var\(--ink\)/.test(css)
    expect(inkRule(stageCss())).toBe(true)
    // NEGATIVE CONTROL: the check sees a dark year drawn in the paper colour again.
    expect(
      inkRule(
        '.photo-stage__year--dark { color: color-mix(in srgb, var(--text) 40%, transparent); }',
      ),
    ).toBe(false)
  })

  it('hides a portrait’s year from screen readers, and draws a buyer page’s words as text', () => {
    const portrait = renderToStaticMarkup(
      createElement(
        PhotoStage,
        { photo: wholePhoto('portrait-sandal'), copy: 'year' },
        '1956–1992',
      ),
    )
    expect(portrait).toMatch(/class="photo-stage__year" aria-hidden="true"/)
    const buyer = renderToStaticMarkup(
      createElement(PhotoStage, { photo: wholePhoto('whole-tagging') }, 'How an order works'),
    )
    expect(buyer).toMatch(/class="photo-stage__copy"/)
    expect(buyer).not.toContain('aria-hidden="true">How')
  })
})

/*
 * 2026-11-11 (owner: "use the originals", "Yes, tall copies"). The order steps' own crops and the
 * factory hero's 4:5 card. What would have to break for these to fail: a crop that shows a
 * DIFFERENT part of the photo than the card showed before (the promise was "same slice, sharper"),
 * a file missing or of another shape, or the page and the script listing different widths.
 */
describe('the step crops and the factory hero card (2026-11-11)', () => {
  type Box = { left: number; top: number; width: number; height: number }
  /** The part of `file` (in the original's pixels) a box of `ratio` shows, `cover`, at `across`. */
  const windowOf = (file: Box, ratio: number, across: number) => {
    const width = file.height * ratio
    return { left: file.left + (file.width - width) * across, width }
  }
  const sourceOf = (slug: string) => {
    const source = SOURCES.find((entry) => entry.slug === slug)
    if (!source) throw new Error(`no source ${slug}`)
    return source
  }
  const stepPhotos = FACTORY_PHOTOS.filter((photo) => photo.slug in STEP_CROP_WIDTHS)

  it('the page and the script give the same eight photos the same widths and the same focus', () => {
    expect(stepPhotos.map((photo) => photo.slug).sort()).toEqual(Object.keys(STEP_VIEW).sort())
    for (const photo of stepPhotos) {
      expect(STEP_VIEW[photo.slug as keyof typeof STEP_VIEW], photo.slug).toBe(
        (photo.focus?.[0] ?? 50) / 100,
      )
      for (const kind of ['phone', 'card'] as const) {
        const crop = stepCrop(sourceOf(photo.slug), kind)
        expect(STEP_CROP_WIDTHS[photo.slug]?.[kind] ?? null, `${photo.slug} ${kind}`).toEqual(
          crop?.widths ?? null,
        )
      }
    }
    expect(STEP_CROPS.phone.aspect).toBe(STEP_CROP_ASPECT.phone)
    expect(STEP_CROPS.card.aspect).toBe(STEP_CROP_ASPECT.card)
  })

  it('every step crop file exists at its width, at its crop’s shape, and none is an upscale', () => {
    const wrong: string[] = []
    for (const photo of stepPhotos) {
      for (const kind of ['phone', 'card'] as const) {
        const crop = stepCrop(sourceOf(photo.slug), kind)
        for (const width of STEP_CROP_WIDTHS[photo.slug]?.[kind] ?? []) {
          const file = stepPhotoSrc(photo, kind, width).slice('/factory/'.length)
          if (!crop || width > crop.box.width) wrong.push(`${file}: wider than its crop`)
          const size = webpSize(readFileSync(join(DIR, file)))
          const height = crop ? Math.round((width * crop.box.height) / crop.box.width) : -1
          if (size.width !== width || size.height !== height) {
            wrong.push(`${file} is ${size.width}x${size.height}, expected ${width}x${height}`)
          }
        }
      }
    }
    expect(wrong, 'rebuild with scripts/build-factory-photos.mjs').toEqual([])
  })

  it('a step crop shows the card exactly the window the old file showed, at every narrower card', () => {
    const misses: string[] = []
    for (const photo of stepPhotos) {
      const source = sourceOf(photo.slug)
      const file = cropBox(...source.original, SHAPES[source.shape].aspect, source.focus)
      const across = STEP_VIEW[photo.slug as keyof typeof STEP_VIEW]
      for (const kind of ['phone', 'card'] as const) {
        const crop = stepCrop(source, kind)
        if (!crop) continue
        // Its full height is the old file's, so a card no wider than the crop cuts only the sides.
        expect(crop.box.height, `${photo.slug} ${kind}`).toBe(file.height)
        expect(crop.box.top, `${photo.slug} ${kind}`).toBe(file.top)
        for (let ratio = 0.3; ratio <= STEP_CROPS[kind].aspect; ratio += 0.05) {
          const before = windowOf(file, ratio, across)
          const after = windowOf(crop.box, ratio, across)
          if (Math.abs(before.left - after.left) > 1) {
            misses.push(
              `${photo.slug} ${kind} at ${ratio.toFixed(2)}: ${before.left} → ${after.left}`,
            )
          }
        }
      }
    }
    expect(misses).toEqual([])
    // NEGATIVE CONTROL: a crop centred anywhere else shows another window, and this sees it.
    const showroom = sourceOf('showroom')
    const file = cropBox(...showroom.original, SHAPES.wide.aspect, showroom.focus)
    const crop = stepCrop(showroom, 'phone')
    const shifted = crop ? { ...crop.box, left: crop.box.left - 60 } : file
    expect(
      Math.abs(windowOf(file, 0.46, 0.9).left - windowOf(shifted, 0.46, 0.9).left),
    ).toBeGreaterThan(1)
  })
})
