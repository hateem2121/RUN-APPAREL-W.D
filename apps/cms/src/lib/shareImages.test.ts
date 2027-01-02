import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GARMENT_TYPES } from '../../../../scripts/apply-garment-types.mjs'
import {
  FAMILY_PAGE_SOURCES,
  PUBLIC_PAGE_SOURCES,
  VIDEO_PAGE_SOURCES,
} from '../../publicViewerHeaders.mjs'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import { CASE_STUDIES_HUB_RU } from './caseStudies.ru'
import { CAREERS_PAGE_RU, COMMUNITY_PAGE_RU, PRESS_PAGE_RU } from './companyPages.ru'
import { CONTACT_HERO_PHOTO, FACTORY_PHOTOS, WHOLE_PHOTOS } from './factoryPhotos'
import { CONTACT_HERO_PHOTO_ALT_RU } from './factoryPhotos.ru'
import { FAMILIES } from './families'
import { FAMILY_PAGES } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { FAQ_INDEX_RU, FAQ_TOPICS_RU } from './faqs.ru'
import { FILM_WATCH_PAGES, filmWatchWords } from './filmWatch'
import { GLOSSARY_INDEX_RU } from './glossary.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES, GUIDES_INDEX } from './guides'
import { GUIDES_INDEX_RU, GUIDES_RU } from './guides.ru'
import { JOURNAL_HUB_RU } from './journal.ru'
import { POLICIES_INDEX_RU, POLICIES_RU } from './policies.ru'
import { SITE_ORIGIN } from './seo'
import {
  SHARE_CARDS,
  SHARE_CARDS_RU,
  SHARE_IMAGE,
  type ShareCard,
  shareCardFingerprint,
  shareCardFor,
  shareImageUrl,
} from './shareImages'
import DRAWN from './shareImages.drawn.json'

/**
 * Polish X14 (audit of 3 October 2026; the owner's answer Q11: "fix the address, and one picture
 * per page type"). Every website page shared one picture, made on 8 September before the move to
 * wear-run.com, which still showed `wear-run.help`. Now each page type has its own, made by
 * `scripts/gen-share-images.mjs` from files already in the repository.
 *
 * What would have to break for these to fail: a page with no picture or the wrong one, a file
 * missing or not 1200x630, a card that names the old address, words that are not the page's own,
 * a garment shown on another family's card, or the old picture changed under the links that
 * already point at it.
 */

const CMS = join(import.meta.dirname, '..', '..')
const REPO = join(CMS, '..', '..')
const PUBLIC = join(CMS, 'public')
/** The viewer's card manifest, as text: which colours' garment cards are drawn from a render. */
const OG_CARDS_TEXT = readFileSync(join(REPO, 'apps', 'viewer', 'worker', 'og-cards.ts'), 'utf8')
const hasRender = (colour: string) => {
  const at = OG_CARDS_TEXT.indexOf(`'${colour}': {`)
  return (
    at !== -1 &&
    OG_CARDS_TEXT.slice(at, OG_CARDS_TEXT.indexOf('}', at)).includes("source: 'render'")
  )
}
const FRONTEND = join(CMS, 'src', 'app', '(frontend)')

/** The committed catalogue: each product's `category`, as imported into the CMS. */
const CATALOGUE: { slug: string; category: string }[] = JSON.parse(
  readFileSync(join(REPO, 'scripts', 'catalogue-products.json'), 'utf8'),
).products

/**
 * A JPEG's width and height, read from its frame header (SOF0-SOF15, less the three markers in
 * that range that are not frames), or null when the bytes are not a JPEG.
 */
function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  const u16 = (at: number) => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0)
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1] ?? 0
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: u16(at + 5), width: u16(at + 7) }
    }
    at += 2 + u16(at + 2)
  }
  return null
}

/** The page types the owner named (Q11), each with a picture of its own. */
// A `:slug` source is many pages, each a Journal post or case study sharing its own CMS picture
// (`buildArticleMetadata`); only its hub has a card here.
// English pages only: a Russian twin (2026-11-15) shares its English twin's picture, because
// `buildMetadata` is always given the English path (`seo.test.ts`).
// The soccer balls' film watch pages (2026-12-11) are not a page type the owner named either: like
// privacy and terms they share the home page's card, below.
const OWN_PICTURE = PUBLIC_PAGE_SOURCES.filter(
  (path) =>
    !['/privacy', '/terms'].includes(path) && !path.includes(':') && !/^\/ru(\/|$)/.test(path),
)

const cardWords = (card: ShareCard) => [card.label, card.heading, card.accent].join(' ')

describe('every website page shares a picture of its own type (X14, Q11)', () => {
  it('the home page, products, contact, each category page, the guides index, each guide, the policies hub, each policy, careers and community: one each', () => {
    const files = OWN_PICTURE.map((path) => shareCardFor(path).file)
    // 1 home + products + contact + 4 category + guides index + 9 guides + policies hub
    // + 7 policies + careers + community + press + the FAQ hub + 5 FAQ topics + the glossary
    // + the Journal's and the case studies' hubs. (9 guides since 2026-10-08: the cost guide
    // and the country comparison. +2 on 2026-10-09: the about and factory pages. +2 on 2026-11-05:
    // the soccer-ball guide and the page on how the guides are written, wave 1 of the library.
    // +15 on 2026-11-06: the buyer library's new guides, waves 2 to 12. +1 the same day: the tech
    // pack guide with its template, C1. +3 on 2026-11-06: the held guides, C2, C3 and C7. +1 on
    // 2026-12-06: the football kit page, four soccer tops. +5 wave-1 product-line/capability pages.)
    // + 4 video watch pages (2026-12-20: dedicated JPEG share cards replacing WebP stills).)
    // + 1 on 2027-01-02: the long ORBX film.
    expect(OWN_PICTURE).toHaveLength(74)
    expect(new Set(files).size, 'two page types share a picture').toBe(OWN_PICTURE.length)
  })

  it('privacy and terms, which the owner did not name, share the home page’s', () => {
    expect(shareCardFor('/privacy')).toEqual(shareCardFor('/'))
    expect(shareCardFor('/terms')).toEqual(shareCardFor('/'))
  })

  it('the film watch pages each have their own dedicated JPEG share card', () => {
    expect(VIDEO_PAGE_SOURCES).toHaveLength(6)
    for (const page of FILM_WATCH_PAGES) {
      const card = shareCardFor(page.path)
      expect(card.file).toBe(`videos-${page.slug}-360.jpg`)
      expect(card).toMatchObject({
        label: '[ 360° film ]',
        heading: `${page.ball},`,
        accent: 'turning 360°',
      })
    }
  })

  for (const path of PUBLIC_PAGE_SOURCES) {
    it(`${path}: a 1200x630 JPEG under 300 KB, in public/share`, () => {
      const card = shareCardFor(path)
      const file = join(PUBLIC, SHARE_IMAGE.folder, card.file)
      expect(existsSync(file), `${card.file} was never made`).toBe(true)
      const bytes = readFileSync(file)
      expect(jpegSize(bytes)).toEqual({ width: SHARE_IMAGE.width, height: SHARE_IMAGE.height })
      // WhatsApp shows no picture for a larger one (reported in vercel/next.js discussion 60366).
      expect(bytes.length).toBeLessThan(300 * 1024)
    })
  }

  // NEGATIVE CONTROL for the reader: the old PNG, and a JPEG header planted at another size.
  it('reads a frame header, and refuses what is not a JPEG', () => {
    expect(jpegSize(readFileSync(join(PUBLIC, 'og-default.png')))).toBeNull()
    const planted = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x02, 0x74,
      0x04, 0xb0, 0x03, 0x01,
    ])
    expect(jpegSize(planted)).toEqual({ width: 1200, height: 628 })
  })
})

describe('the address on every card is the site’s own (X14)', () => {
  it('wear-run.com, the host the pages are served from', () => {
    expect(SHARE_IMAGE.host).toBe('wear-run.com')
    expect(new URL(SITE_ORIGIN).host).toBe(SHARE_IMAGE.host)
  })

  it('no card says wear-run.help, the address the old picture showed', () => {
    for (const path of PUBLIC_PAGE_SOURCES) {
      const card = shareCardFor(path)
      expect(`${cardWords(card)} ${card.alt}`).not.toMatch(/wear-run\.help/)
      expect(card.alt).toContain(SHARE_IMAGE.host)
    }
  })

  // Live pages and the platforms' caches point at it, so it stays exactly as it was.
  it('keeps og-default.png, byte for byte', () => {
    const bytes = readFileSync(join(PUBLIC, 'og-default.png'))
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      'cc108fb7deb3fa5ffc40bbc954ebb677e669a35172b52e60f8667b0f7dacfd1b',
    )
  })
})

describe('each card carries its page’s own words', () => {
  /*
   * The words in the FILE, not only in this module: on 30 Dec 2026 nineteen files were older than their
   * page, and the activewear one still offered 50 pieces per style for 250, with every test here green.
   */
  it('and its file was drawn with them', () => {
    const now = Object.fromEntries(
      [...SHARE_CARDS, ...SHARE_CARDS_RU].map((card) => [card.file, shareCardFingerprint(card)]),
    )
    expect(
      now,
      'redraw them: tools/asset-pipeline/node_modules/.bin/tsx apps/cms/scripts/gen-share-images.mjs --only=<files>, then raise CARD_VERSION',
    ).toEqual(DRAWN)
  })

  it('a category page: its eyebrow, heading and accent', () => {
    for (const page of FAMILY_PAGES) {
      expect(shareCardFor(page.path)).toMatchObject({
        label: page.eyebrow,
        heading: page.heading,
        accent: page.headingAccent,
      })
    }
  })

  it('a guide: "[ Buyer guide ]" and its heading; the index its own', () => {
    for (const guide of GUIDES) {
      expect(shareCardFor(guide.path)).toMatchObject({
        label: '[ Buyer guide ]',
        heading: guide.heading,
        accent: guide.headingAccent,
      })
    }
    expect(shareCardFor(GUIDES_INDEX.path)).toMatchObject({
      label: '[ Buyer guides ]',
      heading: GUIDES_INDEX.heading,
      accent: GUIDES_INDEX.headingAccent,
    })
  })

  // These words are written in the pages' markup, so the page's source is where to look.
  const SOURCES: [string, string][] = [
    // The gallery's and the contact page's markup moved into components on 2026-11-15, so /ru
    // draws the same pages; their words are read where they are.
    ['/products', join(FRONTEND, '..', '..', 'components', 'site', 'ProductsPage.tsx')],
    ['/contact', join(FRONTEND, '..', '..', 'components', 'site', 'ContactPage.tsx')],
    ['/guides', join(FRONTEND, 'guides', 'page.tsx')],
    ['/guides/garment-printing-methods', join(CMS, 'src', 'components', 'site', 'GuidePage.tsx')],
  ]
  for (const [path, source] of SOURCES) {
    it(`${path}: its label and headline are in the page’s own markup`, () => {
      const card = shareCardFor(path)
      const markup = readFileSync(source, 'utf8')
        .replace(/&rsquo;/g, '’')
        .replace(/&nbsp;/g, ' ')
      expect(markup).toContain(card.label)
      if (path === '/products' || path === '/contact') {
        expect(markup).toContain(card.heading)
        expect(markup).toContain(card.accent)
      }
    })
  }

  it('the home card keeps the words of the picture it replaces, and only its address changes', () => {
    const home = shareCardFor('/')
    expect(home).toMatchObject({
      label: '[ B2B apparel manufacturer · Sialkot, PK ]',
      heading: 'Made to order.',
      accent: 'Made properly.',
    })
  })
})

describe('the pictures on a card come from the repository, and say what they show', () => {
  const garmentsOf = (path: string) => {
    const picture = shareCardFor(path).picture
    return picture.kind === 'garments' ? picture.garments : []
  }
  const categoryOf = (colour: string) =>
    CATALOGUE.find((product) => product.slug === colour.split('/')[0])?.category

  // 2026-10-25: the garments are drawn from the owner's uploaded renders, read when the cards are
  // drawn; a colour still on its 3D snapshot would put the old picture back on the card.
  it('every garment is a live colour with an uploaded render, named by its approved garment type', () => {
    const all = OWN_PICTURE.flatMap(garmentsOf)
    expect(all.length, 'no card shows a garment').toBeGreaterThan(0)
    for (const garment of all) {
      expect(hasRender(garment.colour), `${garment.colour} has no render`).toBe(true)
      const slug = garment.colour.split('/')[0] ?? ''
      expect(garment.type, garment.colour).toBe(GARMENT_TYPES[slug as keyof typeof GARMENT_TYPES])
    }
  })

  // NEGATIVE CONTROL: the render check refuses a colour that is not in the manifest at all.
  it('sees a colour with no render', () => {
    expect(hasRender('r-zzz/none')).toBe(false)
    expect(hasRender('rxps/wine')).toBe(true)
  })

  it('a category page shows four of its own family’s garments', () => {
    for (const page of FAMILY_PAGES.filter((entry) => entry.familySlug !== 'sports-accessories')) {
      const family = FAMILIES.find((entry) => entry.slug === page.familySlug)
      const garments = garmentsOf(page.path)
      expect(garments, page.path).toHaveLength(4)
      for (const garment of garments) {
        expect(categoryOf(garment.colour), `${page.path}: ${garment.colour}`).toBe(family?.name)
      }
    }
    expect(FAMILY_PAGES.map((page) => page.path)).toEqual(FAMILY_PAGE_SOURCES)
  })

  it('products shows one garment from each family that has a page', () => {
    const shown = garmentsOf('/products').map((garment) => categoryOf(garment.colour))
    // A family's own page, once: a product line page (the football kit page, 2026-12-06) is a
    // second page of a family that already has one, not another family.
    const families = FAMILY_PAGES.filter(
      (page) => page.familySlug !== 'sports-accessories' && !page.productLine,
    ).map((page) => FAMILIES.find((family) => family.slug === page.familySlug)?.name)
    expect([...shown].sort()).toEqual([...families].sort())
  })

  // NEGATIVE CONTROL: the category check names a garment planted on the wrong family's card.
  it('sees a garment of another family', () => {
    expect(categoryOf('r-kmj/lime')).toBe('Outerwear')
    expect(categoryOf('r-kmj/lime')).not.toBe('Casual Wear')
  })

  it('the contact card is the contact page’s own photo', () => {
    expect(shareCardFor('/contact').picture).toEqual({ kind: 'photo', photo: 'contact-hero' })
    expect(shareCardFor('/contact').alt).toContain(CONTACT_HERO_PHOTO.alt.slice(1, 40))
  })

  it('each alt text says the card’s words and what else is in the picture', () => {
    for (const path of OWN_PICTURE) {
      const card = shareCardFor(path)
      expect(card.alt, path).toContain(card.heading)
      expect(card.alt, path).toContain(card.accent)
      // The balls are named, not typed ("The Kaizen, MaxFly… soccer balls").
      for (const garment of garmentsOf(path).filter(({ type }) => !/ball$/i.test(type))) {
        expect(card.alt, path).toContain(garment.type.toLowerCase())
      }
    }
  })

  // The owner, 30 Dec 2026: "try using image in them as visuals attract more audience". Never a picture
  // made by AI (shown only with its label), and never the 3D software's name.
  it('no card has words alone, and its photo is one of ours that needs no label', () => {
    const photos = [...FACTORY_PHOTOS, ...WHOLE_PHOTOS]
    for (const { file, picture } of [...SHARE_CARDS, ...SHARE_CARDS_RU]) {
      expect(picture.kind, file).not.toBe('words')
      if (picture.kind !== 'factory') continue
      const photo = photos.find(({ slug }) => slug === picture.photo)
      expect(photo, `${file}: ${picture.photo}`).toBeDefined()
      expect(photo?.aiLabel, file).toBeUndefined()
    }
    // The control: there are labelled pictures, so the check above can see one.
    expect(photos.some(({ aiLabel }) => aiLabel)).toBe(true)
  })

  it('the sports accessories card shows four balls, as the other ranges show four garments', () => {
    for (const locale of ['en', 'ru'] as const) {
      const { picture, alt } = shareCardFor('/custom-sports-accessories-manufacturer', locale)
      const balls = picture.kind === 'garments' ? picture.garments : []
      expect(balls).toHaveLength(4)
      for (const { type } of balls) expect(type).toMatch(/Soccer Ball$/)
      for (const name of ['Kaizen', 'MaxFly', 'KURA', 'ORBX']) expect(alt).toContain(name)
    }
  })

  /*
   * 2026-11-15: the factory page's card read "Inside the factory RUN APPAREL, wear-run.com." to a
   * screen reader and a link preview, because its headline has no full stop and the brand was
   * glued straight on. Every sentence before the brand ends as a sentence.
   */
  it('ends the words before the brand as a sentence, so the brand never runs into them', () => {
    for (const path of OWN_PICTURE) {
      expect(shareCardFor(path).alt, path).not.toMatch(/[^.!?…] RUN APPAREL, /)
    }
    // NEGATIVE CONTROL: the factory card's old words are caught.
    expect('Inside the factory RUN APPAREL, wear-run.com.').toMatch(/[^.!?…] RUN APPAREL, /)
  })
})

describe('a card whose picture changed, or LinkedIn kept small, gets a new address', () => {
  /*
   * Post Inspector, 2026-10-07/08: LinkedIn stored some cards from its FIRST fetch at 160 or 480 px
   * wide and showed them stretched and blurry, although every file is 1200 x 630 (LinkedIn help
   * a521928: at least 1200 x 627, under 5 MB). Inspecting again never replaced the copy; a new
   * address did: /community went from `shrink_160` to `shrink_1280_800` once it was `?v=2`.
   */
  // The five garment cards moved up one on 2026-10-25, when they were redrawn from the renders.
  const REFETCHED = {
    '/community': 3,
    '/press': 3,
    '/faq': 3,
    '/products': 3,
    '/': 3,
    '/custom-teamwear-manufacturer': 3,
    '/custom-activewear-manufacturer': 3,
    '/custom-outerwear-manufacturer': 2,
    '/private-label-casual-wear-manufacturer': 3,
    '/policies/equal-opportunity': 3,
    '/low-moq-sportswear-manufacturer': 2,
    '/guides/apparel-trims': 2,
  }

  for (const [path, version] of Object.entries(REFETCHED)) {
    it(`${path}: ?v=${version}, so a stored copy is fetched again`, () => {
      expect(shareImageUrl(shareCardFor(path), SITE_ORIGIN)).toBe(
        `${SITE_ORIGIN}/share/${shareCardFor(path).file}?v=${version}`,
      )
    })
  }

  it('a Russian card has its own number, and a page with no card the home card’s', () => {
    const address = (path: string) => shareImageUrl(shareCardFor(path, 'ru'), SITE_ORIGIN)
    expect(address('/custom-activewear-manufacturer')).toMatch(/\/ru\/custom-activewear.*\?v=2$/)
    expect(address('/privacy')).toBe(address('/'))
    expect(address('/contact')).toBe(`${SITE_ORIGIN}/share/ru/contact.jpg`)
  })

  it('a card whose picture did not change keeps its plain address, so it is not fetched again', () => {
    for (const path of [
      '/contact',
      '/custom-football-kit-manufacturer',
      '/custom-hoodie-and-tracksuit-manufacturer',
    ]) {
      expect(shareImageUrl(shareCardFor(path), SITE_ORIGIN), path).toBe(
        `${SITE_ORIGIN}/share/${shareCardFor(path).file}`,
      )
    }
  })
})

describe('Russian Cyrillic share cards in public/share/ru/', () => {
  it('generates one unique Russian card per page type and falls back to ru/home.jpg for legal pages', () => {
    expect(SHARE_CARDS_RU).toHaveLength(OWN_PICTURE.length)
    const files = OWN_PICTURE.map((path) => shareCardFor(path, 'ru').file)
    expect(new Set(files).size).toBe(OWN_PICTURE.length)
    expect(shareCardFor('/privacy', 'ru')).toEqual(shareCardFor('/', 'ru'))
    expect(shareCardFor('/terms', 'ru')).toEqual(shareCardFor('/', 'ru'))
    for (const page of FILM_WATCH_PAGES) {
      const words = filmWatchWords(page, 'ru')
      expect(shareCardFor(page.path, 'ru')).toMatchObject({
        file: `ru/videos-${page.slug}-360.jpg`,
        label: `[ ${words.crumbFilm} ]`,
        heading: `${page.ball}:`,
        accent: 'обзор 360°',
      })
    }
  })

  for (const path of OWN_PICTURE) {
    it(`/ru${path === '/' ? '' : path}: 1200x630 JPEG under 300 KB in public/share/ru with Cyrillic copy`, () => {
      const card = shareCardFor(path, 'ru')
      expect(card.file.startsWith('ru/')).toBe(true)
      const file = join(PUBLIC, SHARE_IMAGE.folder, card.file)
      expect(existsSync(file), `${card.file} was never made`).toBe(true)
      const bytes = readFileSync(file)
      expect(jpegSize(bytes)).toEqual({ width: SHARE_IMAGE.width, height: SHARE_IMAGE.height })
      expect(bytes.length).toBeLessThan(300 * 1024)
      expect(card.label).toMatch(/[Ѐ-ӿ]/)
      expect(`${card.heading} ${card.accent}`).toMatch(/[Ѐ-ӿ]/)
      expect(card.alt).toMatch(/[Ѐ-ӿ]/)
      expect(card.alt).toContain(SHARE_IMAGE.host)
      expect(card.alt).not.toMatch(/[^.!?…] RUN APPAREL, /)
    })
  }

  it('matches every Russian page module’s eyebrow, heading, accent and contact photo alt', () => {
    expect(shareCardFor('/contact', 'ru').alt).toContain(CONTACT_HERO_PHOTO_ALT_RU.slice(1, 40))
    for (const page of FAMILY_PAGES_RU) {
      expect(shareCardFor(page.path, 'ru'), page.path).toMatchObject({
        label: page.eyebrow,
        heading: page.heading,
        accent: page.headingAccent,
      })
    }
    expect(shareCardFor(GUIDES_INDEX_RU.path, 'ru')).toMatchObject({
      label: '[ Руководства для заказчиков ]',
      heading: GUIDES_INDEX_RU.heading,
      accent: GUIDES_INDEX_RU.headingAccent,
    })
    for (const guide of [...GUIDES_RU, ...LIBRARY_GUIDES_RU]) {
      expect(shareCardFor(guide.path, 'ru'), guide.path).toMatchObject({
        label: '[ Руководство для заказчика ]',
        heading: guide.heading,
        accent: guide.headingAccent,
      })
    }
    expect(shareCardFor(POLICIES_INDEX_RU.path, 'ru')).toMatchObject({
      label: '[ Политики ]',
      heading: POLICIES_INDEX_RU.heading,
      accent: POLICIES_INDEX_RU.headingAccent,
    })
    for (const policy of POLICIES_RU) {
      expect(shareCardFor(policy.path, 'ru'), policy.path).toMatchObject({
        label: '[ Политика ]',
        heading: policy.heading,
        accent: policy.headingAccent,
      })
    }
    for (const page of [CAREERS_PAGE_RU, COMMUNITY_PAGE_RU, PRESS_PAGE_RU]) {
      expect(shareCardFor(page.path, 'ru'), page.path).toMatchObject({
        label: page.eyebrow,
        heading: page.heading,
        accent: page.headingAccent,
      })
    }
    expect(shareCardFor(ABOUT_PAGE_RU.path, 'ru')).toMatchObject({
      label: '[ О нас ]',
      heading: ABOUT_PAGE_RU.hero.partLeft,
      accent: `${ABOUT_PAGE_RU.hero.partRight} ${ABOUT_PAGE_RU.hero.accent}.`.toLowerCase(),
    })
    expect(shareCardFor(FACTORY_PAGE_RU.path, 'ru')).toMatchObject({
      label: '[ Внутри фабрики ]',
      heading: FACTORY_PAGE_RU.hero.heading,
      accent: FACTORY_PAGE_RU.hero.accent,
    })
    expect(shareCardFor(FAQ_INDEX_RU.path, 'ru')).toMatchObject({
      label: '[ Вопросы и ответы ]',
      heading: FAQ_INDEX_RU.heading,
      accent: FAQ_INDEX_RU.headingAccent,
    })
    for (const topic of FAQ_TOPICS_RU) {
      expect(shareCardFor(topic.path, 'ru'), topic.path).toMatchObject({
        label: '[ Вопросы и ответы ]',
        heading: topic.heading,
        accent: topic.headingAccent,
      })
    }
    expect(shareCardFor(GLOSSARY_INDEX_RU.path, 'ru')).toMatchObject({
      label: '[ Глоссарий ]',
      heading: GLOSSARY_INDEX_RU.heading,
      accent: GLOSSARY_INDEX_RU.headingAccent,
    })
    expect(shareCardFor('/journal', 'ru')).toMatchObject({
      label: JOURNAL_HUB_RU.eyebrow,
      heading: JOURNAL_HUB_RU.heading,
      accent: JOURNAL_HUB_RU.headingAccent,
    })
    expect(shareCardFor('/case-studies', 'ru')).toMatchObject({
      label: CASE_STUDIES_HUB_RU.eyebrow,
      heading: CASE_STUDIES_HUB_RU.heading,
      accent: CASE_STUDIES_HUB_RU.headingAccent,
    })
  })
})
