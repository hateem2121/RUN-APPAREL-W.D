import {
  COLOUR_FAMILIES,
  COLOUR_NAME_STYLES,
  type ViewerApiSuccess,
  type ViewerColourway,
  type ViewerMediaAsset,
} from '@run-apparel/shared'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { WORDS_RU } from '../src/lib/words.ru'
import { COLOUR_NAMES_RU, translateColourNameRu } from './colourNames.ru'
import type { OgCard } from './og-cards'
import { MAX_DESCRIPTION, REWRITTEN_META, buildPreview } from './preview'
import { PREVIEW_RU } from './preview.ru'
import { hasEnglishWords } from './specs.ru'

/**
 * The link-preview decisions, tested on plain objects.
 *
 * Everything here is a SILENT failure in production. A card that names the wrong
 * colour, a canonical URL pointing at a colourway that 404s, or an og:image
 * declared as JPEG while serving WebP all render a perfect-looking page and a
 * wrong link — and nobody unfurls a link on purpose to check. Same class as the
 * poster and artwork bugs in CLAUDE.md, and the reason scripts/og.test.ts exists.
 */

/**
 * Repeat until stable. One pass is not enough: removing a comment can splice a
 * fresh `<!--` out of the text either side of it, and the survivor could then
 * satisfy the very assertion this strip exists to protect — a false PASS, not a
 * false failure. (CodeQL js/incomplete-multi-character-sanitization.)
 */
function stripComments(source: string): string {
  let previous: string
  let current = source
  do {
    previous = current
    current = current.replace(/<!--[\s\S]*?-->/g, '')
  } while (current !== previous)
  return current
}

const ORIGIN = 'https://viewer.wear-run.help'

const CARDS: Record<string, OgCard> = {
  'n001/wine': { width: 1200, height: 630, hash: 'a1b2c3d4e5', source: 'render' },
  'n001/blush': { width: 1200, height: 630, hash: 'f6a7b8c9d0', source: 'snapshot' },
}

/** Shaped from the real live payload for n001/wine, captured 2026-08-08. */
/**
 * Hoisted out of the factory 2026-08-21, when `ViewerColourway.poster` became
 * nullable. Several tests below build a variant by spreading the default poster
 * and changing one field; spreading `colourway().poster` now spreads a
 * `ViewerMediaAsset | null`, which TypeScript widens into all-optional properties
 * and rejects. A named non-null constant says what those tests mean — "the normal
 * poster, but with X different" — without scattering `!` assertions.
 */
const BASE_POSTER: ViewerMediaAsset = {
  url: 'https://media.wear-run.help/n001-wine-poster.webp',
  alt: 'Velocity Performance Skinsuit in Wine',
  width: 1200,
  height: 1500,
  mimeType: 'image/webp',
}

function colourway(overrides: Partial<ViewerColourway> = {}): ViewerColourway {
  return {
    variantId: 'N001-WINE',
    displayName: 'Wine',
    slug: 'wine',
    sequence: 1,
    poster: { ...BASE_POSTER },
    render: null,
    glbUrl: null,
    glbBytes: null,
    isDefault: true,
    altText: 'Velocity Performance Skinsuit in Wine',
    hexSwatch: '#825353',
    ...overrides,
  }
}

function payload(overrides: {
  product?: Partial<ViewerApiSuccess['product']>
  colourways?: ViewerColourway[]
  selectedColourway?: ViewerColourway
  related?: ViewerApiSuccess['related']
}): ViewerApiSuccess {
  const colourways = overrides.colourways ?? [
    colourway(),
    colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false }),
    colourway({ displayName: 'Lime', slug: 'lime', sequence: 3, isDefault: false }),
  ]
  return {
    product: {
      productCode: 'N001',
      slug: 'n001',
      productName: 'Velocity Performance Skinsuit',
      shortDescription: '',
      garmentType: '',
      category: 'Sportswear',
      variantMode: 'single-glb-variants',
      glbUrl: 'https://media.wear-run.help/cycling-all-colours-optimized-4.glb',
      glbBytes: 3_839_756,
      posterFallback: null,
      fabricComposition: '80% recycled polyester / 20% elastane',
      gsm: '160 GSM',
      performanceFeatures: [],
      garmentFit: 'Race fit',
      customisationIntroHtml: '',
      customisationSteps: [],
      camera: {
        frontCameraOrbit: '0deg 82deg 105%',
        backCameraOrbit: '180deg 82deg 105%',
        sideCameraOrbit: '90deg 82deg 105%',
        cameraTarget: 'auto auto auto',
        defaultFieldOfView: '30deg',
      },
      retiredMessage: '',
      ...overrides.product,
    },
    colourways,
    selectedColourway: overrides.selectedColourway ?? colourways[0]!,
    requestedColourwayUnavailable: false,
    fallbackMessage: null,
    siteSettings: {
      companyName: 'RUN APPAREL',
      email: 'hello@wear-run.help',
      whatsappNumber: '',
      temporaryWordmark: 'RUN',
      footerLine: '',
      legalLine: '',
    },
    related: overrides.related,
  }
}

const build = (p: ViewerApiSuccess) => buildPreview(p, { origin: ORIGIN, cards: CARDS })

describe('buildPreview — title', () => {
  /**
   * 2026-10-25 (owner's plan): the card's title is the page's own title without the brand,
   * as Meta asks ("without any branding such as your site name"). It led with the product
   * code until then; the code moved to the front of the description (tested below).
   */
  it('is the page title without the brand, for a garment with a garment type', () => {
    // Not the main colour: its 54-character title keeps the colour and loses the brand (the rules
    // for a longer one are tested under "the page title search engines show").
    const preview = build(
      payload({
        product: { garmentType: 'Cycling Skinsuit' },
        selectedColourway: colourway({ isDefault: false }),
      }),
    )
    expect(preview.title).toBe('Velocity Performance Skinsuit — Cycling Skinsuit, Wine')
    expect(preview.title).toBe(preview.pageTitle)
    expect(preview.title).not.toContain('RUN APPAREL')
    expect(preview.title).not.toContain('N001')
  })

  it('keeps the code-led title for a garment with no garment type yet, like its page title', () => {
    // NEGATIVE CONTROL for the case above: same payload, no type.
    expect(build(payload({})).title).toBe('N001 Velocity Performance Skinsuit — Wine')
  })

  it('names the colour the visitor will actually see, not the one they asked for', () => {
    // A QR tag printed with a colourway that has since been retired resolves to
    // the default. A card naming the dead colour would promise something the page
    // never shows.
    const colourways = [colourway(), colourway({ displayName: 'Blush', slug: 'blush' })]
    const p = payload({ colourways, selectedColourway: colourways[0]! })
    p.requestedColourwayUnavailable = true
    expect(build(p).title).toContain('Wine')
  })

  it('degrades to the product alone when a colourway has no display name', () => {
    const only = colourway({ displayName: '' })
    expect(build(payload({ colourways: [only], selectedColourway: only })).title).toBe(
      'N001 Velocity Performance Skinsuit',
    )
  })
})

/*
 * THE PAGE'S OWN <title> IS NOT THE LINK-PREVIEW TITLE (2026-09-30). A shared link leads
 * with the code a buyer quotes back; a search result needs to say what the garment IS.
 * The rules are tested in packages/shared/src/pageTitle.test.ts; this pins that the Worker
 * passes the right values to them, and that the two titles stay separate.
 */
describe('buildPreview — the page title search engines show', () => {
  it('says the garment type when the owner has typed one, and ends with the brand', () => {
    const preview = build(
      payload({
        product: { garmentType: 'Tee' },
        selectedColourway: colourway({ isDefault: false }),
      }),
    )
    expect(preview.pageTitle).toBe('Velocity Performance Skinsuit — Tee, Wine | RUN APPAREL')
    // …and the link preview says the same, without the brand (2026-10-25).
    expect(preview.title).toBe(preview.pageTitle.replace(/ \| RUN APPAREL$/, ''))
  })

  // 62 characters with its colour: the main colour's page loses the colour (owner, 2026-11-15);
  // another colour's page, still over 60 without the brand, loses the type and keeps its colour
  // (owner, 15 Nov evening), so the two titles stay different (AC-11).
  it('drops the colour on the main colour’s page, the type on another', () => {
    const product = { garmentType: "Women's Cycling Skinsuit" }
    const main = build(payload({ product }))
    expect(main.pageTitle).toBe("Velocity Performance Skinsuit — Women's Cycling Skinsuit")
    // The card is the page title without the brand, always (the post-deploy gate holds it to that).
    expect(main.title).toBe(main.pageTitle)
    const other = build(
      payload({
        product,
        selectedColourway: colourway({ displayName: 'Blush', slug: 'blush', isDefault: false }),
      }),
    )
    expect(other.pageTitle).toBe('Velocity Performance Skinsuit — Blush | RUN APPAREL')
    expect(other.title).toBe('Velocity Performance Skinsuit — Blush')
    expect(other.pageTitle).not.toBe(main.pageTitle)
  })

  it('keeps the code-led title, with the brand, for a garment with no type yet', () => {
    expect(build(payload({})).pageTitle).toBe(
      'N001 Velocity Performance Skinsuit — Wine | RUN APPAREL',
    )
  })

  it('names the colour that LOADS, as every other field here does', () => {
    const preview = build(
      payload({
        product: { garmentType: 'Tee' },
        selectedColourway: colourway({ displayName: 'Blush', slug: 'blush' }),
      }),
    )
    expect(preview.pageTitle).toContain('Tee, Blush')
  })

  it('gives each colour of one garment a different title', () => {
    const titles = ['Wine', 'Blush', 'Lime'].map(
      (displayName) => build(payload({ selectedColourway: colourway({ displayName }) })).pageTitle,
    )
    expect(new Set(titles).size).toBe(3)
  })
})

describe('buildPreview — description', () => {
  it('is built from the garment’s own specs, not a fixed sentence', () => {
    const { description } = build(payload({}))
    expect(description).toBe(
      'Race fit · 80% recycled polyester / 20% elastane, 160 GSM. ' +
        'Shown in Wine. See all 3 colorways in 3D.',
    )
  })

  /**
   * ⚠️ THE COLOUR WAS ABSENT UNTIL 2026-09-05, AND IT WAS AN SEO DEFECT RATHER THAN
   * a wording preference. Measured across all 55 live pages: 55 unique titles and
   * only **11 unique descriptions** — a garment's five colourway pages all carried
   * byte-identical text while each declared itself canonical, so Google saw five
   * near-duplicates per garment.
   */
  it('names the colourway, so a garment’s five pages are not five duplicates', () => {
    const first = colourway({ slug: 'wine', displayName: 'Wine' })
    const second = colourway({ slug: 'lime', displayName: 'Lime' })
    const all = [first, second]
    const a = build(payload({ colourways: all, selectedColourway: first })).description
    const b = build(payload({ colourways: all, selectedColourway: second })).description
    expect(a).toContain('Wine')
    expect(b).toContain('Lime')
    expect(a, 'two colourways of one garment still describe themselves identically').not.toBe(b)
  })

  it('describes the colourway that will LOAD, not the one that was asked for', () => {
    // A QR tag pointing at a retired colour resolves to the default one. Describing
    // the requested colour would name something the visitor never sees — the same
    // reasoning that puts `selectedColourway` in the canonical URL.
    const live = colourway({ slug: 'wine', displayName: 'Wine' })
    const retired = colourway({ slug: 'ochre', displayName: 'Ochre' })
    const { description } = build(payload({ colourways: [live], selectedColourway: live }))
    expect(description).toContain('Wine')
    expect(description).not.toContain(retired.displayName)
  })

  it('leads with the product code once the code has left the title (2026-10-25)', () => {
    const typed = build(payload({ product: { garmentType: "Women's Cycling Skinsuit" } }))
    expect(typed.description).toBe(
      'N001 · Race fit · 80% recycled polyester / 20% elastane, 160 GSM. ' +
        'Shown in Wine. See all 3 colorways in 3D.',
    )
    // NEGATIVE CONTROL: with no type the title carries the code, so it is not said twice.
    expect(build(payload({})).description.startsWith('Race fit')).toBe(true)
  })

  it('never returns an empty description, however little the CMS holds', () => {
    // Garment #2 arrives with these fields blank. A blank og:description makes a
    // platform fall back to scraping the page — which is a JavaScript shell.
    const bare = build(
      payload({
        product: { category: '' as never, garmentFit: '', fabricComposition: '', gsm: '' },
      }),
    ).description
    expect(bare).toBe('Shown in Wine. See all 3 colorways in 3D.')
  })

  it('promises no 3D for a garment marked "3D coming soon" (2026-10-08)', () => {
    const soon = payload({ product: { glbUrl: null, glbBytes: null, modelComingSoon: true } })
    const description = build(soon).description
    expect(description).toContain('See all 3 colorways. 3D view coming soon.')
    expect(description).not.toContain('in 3D')
    // NEGATIVE CONTROL: without the flag the same payload keeps today's wording.
    expect(build(payload({})).description).toContain('See all 3 colorways in 3D.')
    const one = colourway()
    const single = payload({
      product: { glbUrl: null, glbBytes: null, modelComingSoon: true },
      colourways: [one],
      selectedColourway: one,
    })
    expect(build(single).description).toContain('3D view coming soon.')
    expect(build(single).description).not.toMatch(/rotate and zoom/i)
  })

  it('says "this reference" rather than "all 1 colourways"', () => {
    const one = colourway()
    expect(build(payload({ colourways: [one], selectedColourway: one })).description).toContain(
      'Rotate and zoom this reference in 3D.',
    )
  })

  it('truncates the specs on a word boundary rather than mid-word', () => {
    const long = build(
      payload({ product: { fabricComposition: 'Recycled polyester '.repeat(30) } }),
    ).description
    expect(long.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    // The specs are what gives way (2026-11-07): the colour sentence and the tail stay whole.
    expect(long.endsWith(' Shown in Wine. See all 3 colorways in 3D.')).toBe(true)
    const specs = long.slice(0, long.indexOf(' Shown in Wine.'))
    expect(specs.endsWith('…')).toBe(true)
    // The cut lands after a whole word, so the visible text never reads
    // "…polyeste…". Everything before the ellipsis is complete words.
    expect(specs.slice(0, -1).trimEnd()).toMatch(/\w$/)
  })

  /**
   * ⚠️ THE KAIZEN BALL, 2026-11-07. Its spec ("Size 5, 69 cm circumference … 0.6 mm Vimini-textured
   * PU cover / 3 mm EPDM foam laminate / 4 mm EPDM foam panel patch / Thread-wound …") filled the
   * 160 characters on its own, and the old whole-line cut dropped "Shown in <colour>." — so its five
   * colour pages were byte-identical again, red in uptime.yml's live-copy check from 2026-10-29.
   * The colour test above could never see it: its specs are short. This fixture is the real shape.
   */
  it('keeps each colour named when the specs alone fill the line', () => {
    const orange = colourway({ slug: 'orange', displayName: 'Orange' })
    const pink = colourway({ slug: 'pink', displayName: 'Pink' })
    const all = [orange, pink]
    const product = {
      garmentType: 'Hybrid soccer ball',
      productCode: 'R-KZN',
      garmentFit: 'Size 5, 69 cm circumference (68.5–69.5 cm)',
      fabricComposition:
        '0.6 mm Vimini-textured PU cover / 3 mm EPDM foam laminate / 4 mm EPDM foam panel patch / Thread-wound butyl bladder',
      gsm: '',
    }
    const a = build(payload({ product, colourways: all, selectedColourway: orange })).description
    const b = build(payload({ product, colourways: all, selectedColourway: pink })).description
    expect(a.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(b.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(a).toContain('Shown in Orange.')
    expect(b).toContain('Shown in Pink.')
    expect(a, 'two colours of a long-spec garment describe themselves identically').not.toBe(b)
    expect(a.startsWith('R-KZN · Size 5')).toBe(true)
  })

  /**
   * Owner decision 2026-09-16 (FI-01): 15 of the 80 live pages ran 161-176 characters, so
   * the end of each was cut off in search results. The owner chose "both changes": drop the
   * leading category, and close with the shorter sentence. The category is still in the
   * page's structured data.
   */
  it('leaves the category out of the description', () => {
    expect(build(payload({})).description).not.toContain('Sportswear')
  })

  it('fits the longest live garment whole, without cutting it', () => {
    const colourways = [
      colourway({ displayName: 'Bottle Green / Mint', slug: 'bottle-green' }),
      colourway({ displayName: 'Terracotta', slug: 'terracotta', sequence: 2, isDefault: false }),
      colourway({ displayName: 'Coral', slug: 'coral', sequence: 3, isDefault: false }),
      colourway({ displayName: 'Beige', slug: 'beige', sequence: 4, isDefault: false }),
      colourway({ displayName: 'Powder Blue', slug: 'powder-blue', sequence: 5, isDefault: false }),
    ]
    const { description } = build(
      payload({
        product: {
          category: 'Teamwear & Uniforms',
          garmentFit: 'Contoured, masculine-specific cut',
          fabricComposition: '95% Polyester / 5% Spandex',
          gsm: '220-260 GSM',
        },
        colourways,
        selectedColourway: colourways[0]!,
      }),
    )
    expect(description).toBe(
      'Contoured, masculine-specific cut · 95% Polyester / 5% Spandex, 220-260 GSM. ' +
        'Shown in Bottle Green / Mint. See all 5 colorways in 3D.',
    )
    expect(description.length).toBeLessThanOrEqual(160)
  })

  it('never exceeds 160 characters, whatever the CMS holds', () => {
    const long = build(
      payload({
        product: {
          garmentFit: 'Contoured fit '.repeat(20),
          fabricComposition: 'Recycled polyester '.repeat(30),
        },
      }),
    ).description
    expect(long.length).toBeLessThanOrEqual(160)
  })
})

describe('buildPreview — url and canonicalUrl', () => {
  it('keeps url per-colourway for og:url while consolidating canonicalUrl onto the default colourway', () => {
    const colourways = [
      colourway({ displayName: 'Wine', slug: 'wine', isDefault: true }),
      colourway({ displayName: 'Lime', slug: 'lime', sequence: 2, isDefault: false }),
    ]
    const preview = build(payload({ colourways, selectedColourway: colourways[1]! }))
    expect(preview.url).toBe('https://viewer.wear-run.help/n001/lime')
    expect(preview.canonicalUrl).toBe('https://viewer.wear-run.help/n001/wine')
  })

  it('resolves "/n001" to the default colourway for both url and canonicalUrl', () => {
    // The API answers a colourless request with the default colour, so both
    // og:url and canonicalUrl name it.
    const preview = build(payload({}))
    expect(preview.url).toBe('https://viewer.wear-run.help/n001/wine')
    expect(preview.canonicalUrl).toBe('https://viewer.wear-run.help/n001/wine')
  })

  it('points both url and canonicalUrl at the default colourway when the requested one is retired', () => {
    const colourways = [
      colourway({ displayName: 'Wine', slug: 'wine', isDefault: true }),
      colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false }),
    ]
    const p = payload({ colourways, selectedColourway: colourways[0]! })
    p.requestedColourwayUnavailable = true
    // NOT the slug from the URL — that one 404s at the API.
    const preview = buildPreview(p, {
      origin: 'https://wear-run.com',
      cards: CARDS,
      prefix: '/products',
    })
    expect(preview.url).toBe('https://wear-run.com/products/n001/wine')
    expect(preview.canonicalUrl).toBe('https://wear-run.com/products/n001/wine')
    expect(preview.alternates).toEqual({
      en: 'https://wear-run.com/products/n001/wine',
      ru: 'https://wear-run.com/ru/products/n001/wine',
    })
  })

  it('falls back to colourways[0] when no row is marked isDefault, and to selectedColourway when colourways is empty', () => {
    const first = colourway({ displayName: 'Wine', slug: 'wine', isDefault: false })
    const second = colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false })
    const noFlag = buildPreview(
      payload({ colourways: [first, second], selectedColourway: second }),
      { origin: 'https://wear-run.com', cards: CARDS, prefix: '/products' },
    )
    expect(noFlag.url).toBe('https://wear-run.com/products/n001/blush')
    expect(noFlag.canonicalUrl).toBe('https://wear-run.com/products/n001/wine')
    expect(noFlag.alternates).toBeNull()

    const emptyList = buildPreview(payload({ colourways: [], selectedColourway: second }), {
      origin: 'https://wear-run.com',
      cards: CARDS,
      prefix: '/products',
    })
    expect(emptyList.url).toBe('https://wear-run.com/products/n001/blush')
    expect(emptyList.canonicalUrl).toBe('https://wear-run.com/products/n001/blush')
    expect(emptyList.alternates).toEqual({
      en: 'https://wear-run.com/products/n001/blush',
      ru: 'https://wear-run.com/ru/products/n001/blush',
    })
  })

  // On wear-run.com the page lives at /products/<product>/<colour> (2026-09-28).
  // Default colourway is self-canonical with hreflang; non-default points canonical to default
  // and omits hreflang while keeping og:url, og:title, og:description, and og:image specific to
  // the selected colourway.
  it('consolidates non-default /products colourways to default canonicalUrl and omits alternates', () => {
    const blush = colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false })
    const defaultPreview = buildPreview(payload({}), {
      origin: 'https://wear-run.com',
      cards: CARDS,
      prefix: '/products',
    })
    expect(defaultPreview.url).toBe('https://wear-run.com/products/n001/wine')
    expect(defaultPreview.canonicalUrl).toBe('https://wear-run.com/products/n001/wine')
    expect(defaultPreview.alternates).toEqual({
      en: 'https://wear-run.com/products/n001/wine',
      ru: 'https://wear-run.com/ru/products/n001/wine',
    })
    expect(defaultPreview.image!.url).toBe('https://wear-run.com/og/n001/wine.jpg?v=a1b2c3d4e5')

    const nonDefaultPreview = buildPreview(payload({ selectedColourway: blush }), {
      origin: 'https://wear-run.com',
      cards: CARDS,
      prefix: '/products',
    })
    expect(nonDefaultPreview.url).toBe('https://wear-run.com/products/n001/blush')
    expect(nonDefaultPreview.canonicalUrl).toBe('https://wear-run.com/products/n001/wine')
    expect(nonDefaultPreview.alternates).toBeNull()
    expect(nonDefaultPreview.title).toContain('Blush')
    expect(nonDefaultPreview.description).toContain('Shown in Blush.')
    expect(nonDefaultPreview.image!.url).toBe('https://wear-run.com/og/n001/blush.jpg?v=f6a7b8c9d0')
  })
})

describe('buildPreview — image', () => {
  it('prefers the shipped JPEG card, with the manifest’s real dimensions', () => {
    const image = build(payload({})).image!
    expect(image.url).toBe('https://viewer.wear-run.help/og/n001/wine.jpg?v=a1b2c3d4e5')
    expect(image.type).toBe('image/jpeg')
    expect(image.width).toBe(1200)
    expect(image.height).toBe(630)
  })

  it('gives each card the address of its own bytes, so an app that stored the old one fetches again', () => {
    const blush = colourway({ displayName: 'Blush', slug: 'blush' })
    const url = build(payload({ selectedColourway: blush })).image!.url
    expect(url).toBe('https://viewer.wear-run.help/og/n001/blush.jpg?v=f6a7b8c9d0')
    // NEGATIVE CONTROL: a card regenerated with other bytes gets another address.
    const changed = buildPreview(payload({ selectedColourway: blush }), {
      origin: ORIGIN,
      cards: { ...CARDS, 'n001/blush': { ...CARDS['n001/blush']!, hash: '0000000000' } },
    })
    expect(changed.image!.url).not.toBe(url)
  })

  it('falls back to the colourway’s own poster when no card was generated', () => {
    // Garment #2 before anyone runs `pnpm og:cards`. The right garment in the
    // right colour on the platforms that take WebP beats a polished card of a
    // different garment on all of them.
    const colourways = [colourway({ displayName: 'Butter', slug: 'butter' })]
    const image = build(payload({ colourways, selectedColourway: colourways[0]! })).image!
    expect(image.url).toBe('https://media.wear-run.help/n001-wine-poster.webp')
    expect(image.type).toBe('image/webp')
  })

  it('declares the poster’s ACTUAL type, never index.html’s hard-coded jpeg', () => {
    // index.html ships `og:image:type content="image/jpeg"` for its static card.
    // Overwriting the URL without the type would tell every crawler the WebP
    // bytes are a JPEG — which some of them act on.
    const only = colourway({
      slug: 'butter',
      poster: { ...BASE_POSTER, mimeType: 'image/png' },
    })
    expect(build(payload({ colourways: [only], selectedColourway: only })).image!.type).toBe(
      'image/png',
    )
  })

  it('returns null rather than an unrelated garment when there is nothing to show', () => {
    // index.ts then REMOVES the image tags. A card with no picture is worse
    // looking; a card showing N001 for a different garment is false.
    const only = colourway({
      slug: 'butter',
      poster: { ...BASE_POSTER, url: '' },
    })
    expect(build(payload({ colourways: [only], selectedColourway: only })).image).toBeNull()
  })

  it('returns no image, and does not throw, for a colourway with NO poster at all', () => {
    /**
     * ⚠️ REGRESSION TEST FOR A LIVE 404 ON 2026-08-21. `poster` was non-nullable
     * until that day, and projectViewer.ts enforced it by DROPPING any colourway
     * without one — so detaching a garment's five posters left zero colourways and
     * the public endpoint 404'd a published product. Making it nullable is only
     * half the fix; this pins the other half, which is that everything downstream
     * copes. A poster-less colourway must yield a card with no picture, never a
     * crash and never a different garment's photograph.
     */
    const only = colourway({ slug: 'butter', displayName: 'Butter', poster: null })
    const built = build(payload({ colourways: [only], selectedColourway: only }))
    expect(built.image).toBeNull()
    // The rest of the card still works — the visitor keeps title and description.
    expect(built.title).toBeTruthy()
  })

  it('keys cards by product AND colour so two garments cannot collide', () => {
    const only = colourway({ slug: 'wine' })
    const p = payload({ product: { slug: 'n002' }, colourways: [only], selectedColourway: only })
    // 'n002/wine' is not in the manifest even though 'n001/wine' is.
    expect(build(p).image!.url).toContain('media.wear-run.help')
  })

  it('falls back through altText to a composed alt', () => {
    const only = colourway({
      altText: '',
      displayName: 'Butter',
      slug: 'butter',
      poster: { ...BASE_POSTER, alt: '' },
    })
    expect(build(payload({ colourways: [only], selectedColourway: only })).image!.alt).toBe(
      'Velocity Performance Skinsuit in Butter',
    )
  })
})

/*
 * THE WORDS A SEARCH ROBOT READS ON A GARMENT PAGE (2026-09-30).
 *
 * Measured live that day, fetching /products/rxps/wine as Googlebot: the head was complete
 * (title, description, structured data) and the body held NO heading, NO picture and NO
 * sentence, because every visible word is drawn by JavaScript. Google runs JavaScript, late;
 * Bing runs little; the AI answer engines robots.txt invites run none. So the robot-only
 * copy of the page now carries the garment's own words inside `#root`, where the app
 * replaces them the moment it starts.
 *
 * ⚠️ ONLY WHAT THE PAGE ITSELF SHOWS. Showing a robot text a visitor never sees is cloaking,
 * which search engines penalise. Every value below is one the loaded page prints: the name,
 * the colour, the owner's description, the four specification lines and the colour list.
 */
describe('buildPreview — the readable page body for robots', () => {
  const SITE = 'https://wear-run.com'
  const onSite = (p: ViewerApiSuccess) =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix: '/products' }).bodyHtml

  const full = () =>
    payload({
      product: {
        shortDescription: 'A women’s performance cycling skinsuit.',
        performanceFeatures: ['Moisture management', 'Four-way stretch'],
      },
    })

  it('has exactly one heading, and it is the garment’s name', () => {
    const html = onSite(full())
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1)
    expect(html).toContain('<h1>Velocity Performance Skinsuit</h1>')
  })

  it('names the colour that loads, the code, the family and the description', () => {
    const html = onSite(full())
    expect(html).toContain('Shown in Wine.')
    expect(html).toContain('N001')
    expect(html).toContain('Sportswear')
    expect(html).toContain('A women’s performance cycling skinsuit.')
  })

  it('lists the specifications the page shows, and skips an empty one', () => {
    const html = onSite(full())
    expect(html).toContain(
      '<dt>Fabric composition</dt><dd>80% recycled polyester / 20% elastane</dd>',
    )
    expect(html).toContain('<dt>Weight</dt><dd>160 GSM</dd>')
    expect(html).toContain('<dt>Fit</dt><dd>Race fit</dd>')
    expect(html).toContain(
      '<dt>Performance features</dt><dd>Moisture management, Four-way stretch</dd>',
    )
    const bare = onSite(payload({ product: { gsm: '', garmentFit: '  ' } }))
    expect(bare).not.toContain('<dt>Weight</dt>')
    expect(bare).not.toContain('<dt>Fit</dt>')
    expect(bare).not.toContain('<dd></dd>')
  })

  it('shows the picture of this colour, with its description and real size', () => {
    const html = onSite(full())
    expect(html).toContain('<img src="https://wear-run.com/og/n001/wine.jpg?v=a1b2c3d4e5"')
    expect(html).toContain('alt="Velocity Performance Skinsuit in Wine"')
    expect(html).toContain('width="1200" height="630"')
    const none = onSite(
      payload({ product: { slug: 'zzz' }, selectedColourway: colourway({ poster: null }) }),
    )
    expect(none).not.toContain('<img')
  })

  it('lists every colourway as plain text without sibling links so crawlers do not index variants', () => {
    const html = onSite(full())
    expect(html).toContain('<h2>Colorways</h2><ul><li>Wine</li><li>Blush</li><li>Lime</li></ul>')
    // NEGATIVE CONTROL: no <a href> links to any colourway URL inside the colourways list.
    expect(html).not.toContain('href="https://wear-run.com/products/n001/wine"')
    expect(html).not.toContain('href="https://wear-run.com/products/n001/blush"')
    expect(html).not.toContain('href="https://wear-run.com/products/n001/lime"')
  })

  it('links back to the catalogue, the category and the contact page, on the website only', () => {
    const html = onSite(full())
    expect(html).toContain('<a href="https://wear-run.com/products">All products</a>')
    // The category's own page since polish S5 (2026-10-04), not the /products filter.
    expect(html).toContain(
      '<a href="https://wear-run.com/custom-activewear-manufacturer">Sportswear</a>',
    )
    expect(html).toContain('<a href="https://wear-run.com/contact">Contact RUN APPAREL</a>')
    // The old viewer host only forwards; it has no catalogue or contact page of its own.
    const old = build(full()).bodyHtml
    expect(old).not.toContain('All products')
    expect(old).not.toContain('/contact')
  })

  // "More from this category" (polish S6), as the page draws it.
  const related = [
    {
      slug: 'r-xmp',
      colourSlug: 'black',
      productName: 'X-Max Pro',
      productCode: 'R-XMP',
      imageUrl: null,
    },
    {
      slug: 'r-cch',
      colourSlug: 'wine',
      productName: 'Coach <b>Jacket',
      productCode: 'R-CCH',
      imageUrl: null,
    },
  ]

  it('links the garments "More from this category" shows, and the category’s gallery, on the website only', () => {
    const html = onSite(payload({ related }))
    expect(html).toContain(
      '<h2>More Sportswear in 3D.</h2><ul><li><a href="https://wear-run.com/products/r-xmp/black">X-Max Pro</a></li>',
    )
    // CMS text, escaped like every other line here.
    expect(html).toContain(
      '<li><a href="https://wear-run.com/products/r-cch/wine">Coach &lt;b&gt;Jacket</a></li>',
    )
    expect(html).toContain(
      '<p><a href="https://wear-run.com/custom-activewear-manufacturer">See all sportswear in 3D</a></p>',
    )
    // Before the links to the website's other pages, as the section sits before the contact one.
    expect(html.indexOf('More Sportswear in 3D.')).toBeLessThan(html.indexOf('All products'))
    expect(build(payload({ related })).bodyHtml).not.toContain('More Sportswear')
  })

  /*
   * The soccer-ball page beside "See all", for robots as for people (owner, 2026-11-15): a ball's
   * garment page was one of the places the soccer page had 0 links from (Googlebot fetch that day).
   */
  it('links a ball’s own page beside "See all", and no other garment’s', () => {
    const ball = { category: 'Sports Accessories' as const, garmentType: 'Pro Match Soccer Ball' }
    const html = onSite(payload({ related, product: ball }))
    expect(html).toContain(
      '<p><a href="https://wear-run.com/custom-sports-accessories-manufacturer">See all sports accessories in 3D</a> · <a href="https://wear-run.com/custom-soccer-ball-manufacturer">Custom soccer balls</a></p>',
    )
    // The Kaizen is the only accessory (live, 2026-11-15: `related` []), so the block is drawn for
    // a ball with no other garment too (owner's choice that day): its heading and both links, no list.
    for (const none of [undefined, []]) {
      expect(onSite(payload({ related: none, product: ball }))).toContain(
        '<h2>More Sports Accessories in 3D.</h2><p><a href="https://wear-run.com/custom-sports-accessories-manufacturer">See all sports accessories in 3D</a> · <a href="https://wear-run.com/custom-soccer-ball-manufacturer">Custom soccer balls</a></p>',
      )
    }
    // A cap in the same category, and a garment in another, carry no ball link.
    const cap = onSite(payload({ related, product: { ...ball, garmentType: 'Baseball cap' } }))
    expect(cap).not.toContain('custom-soccer-ball-manufacturer')
    expect(onSite(payload({ related }))).not.toContain('custom-soccer-ball-manufacturer')
  })

  it('links a ball’s 360° film watch page on the website when its film colourway is offered', () => {
    const kaizen = payload({
      product: {
        slug: 'kaizen',
        productName: 'KAIZEN',
        category: 'Sports Accessories',
        garmentType: 'Pro Match Soccer Ball',
      },
      colourways: [colourway({ slug: 'orange', displayName: 'Blaze Orange' })],
    })
    const enHtml = onSite(kaizen)
    expect(enHtml).toContain(
      '<p><a href="https://wear-run.com/videos/kaizen-360">Watch it on its own page</a></p>',
    )
    const ruHtml = buildPreview(kaizen, {
      origin: SITE,
      cards: CARDS,
      prefix: '/ru/products',
    }).bodyHtml
    expect(ruHtml).toContain(
      '<p><a href="https://wear-run.com/ru/videos/kaizen-360">Смотреть на отдельной странице</a></p>',
    )
    // Negative controls: no watch link on the legacy viewer host, for a non-film product,
    // or when the film's colourway is absent from payload.colourways.
    expect(build(kaizen).bodyHtml).not.toContain('/videos/kaizen-360')
    expect(onSite(payload({}))).not.toContain('/videos/')
    const wrongColour = payload({
      product: { slug: 'kaizen', productName: 'KAIZEN', category: 'Sports Accessories' },
      colourways: [colourway({ slug: 'blue', displayName: 'Blue' })],
    })
    expect(onSite(wrongColour)).not.toContain('/videos/kaizen-360')
  })

  it('says nothing of other garments when the answer carries none', () => {
    for (const none of [undefined, []]) {
      const html = onSite(payload({ related: none }))
      expect(html).not.toContain('More Sportswear')
      expect(html).not.toContain('See all')
    }
  })

  it('escapes CMS text, so a description cannot inject markup', () => {
    const html = onSite(
      payload({
        product: {
          productName: 'Tee <b>& "co"',
          shortDescription: '</div><script>alert(1)</script>',
        },
      }),
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<b>')
    expect(html).toContain('Tee &lt;b&gt;&amp; &quot;co&quot;')
    expect(html).toContain('&lt;/div&gt;&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  /**
   * The garment's own customization section (CustomisationSection.tsx), owner 2026-10-26 (site
   * check). Live on R-XPS, the phrase "custom cycling skinsuit manufacturer" was only inside the
   * `#viewer-payload` JSON: the copy for robots printed the description and the facts and left out
   * the section the visitor reads below them. The fields are the ones the page prints, so this is
   * the page's own text and not cloaking. Invented words in the live copy's shape.
   */
  describe('the customization section', () => {
    const custom = () =>
      payload({
        product: {
          customisationIntroHtml:
            '<div class="payload-richtext"><p>We work as a custom cycling skinsuit manufacturer ' +
            'for brands &amp; teams. Test orders start at 50 pieces.</p></div>',
          customisationSteps: [
            { number: 1, title: 'START WHERE YOU ARE', body: 'A tech pack, a sample or a sketch.' },
            { number: 2, title: 'LOCK THE SPECIFICATION', body: 'We fix the knit, fit and pad.' },
          ],
        },
      })

    it('prints the intro the page shows, as visible text', () => {
      const html = onSite(custom())
      expect(html).toContain(
        '<p>We work as a custom cycling skinsuit manufacturer for brands &amp; teams. ' +
          'Test orders start at 50 pieces.</p>',
      )
      expect(html).toContain('<h2>From idea to production.</h2>')
      // Text, not the CMS's markup: no wrapper div or class reaches the robots' copy.
      expect(html).not.toContain('payload-richtext')
    })

    it('prints every step, in the order the page lists them, with its number kept', () => {
      const html = onSite(custom())
      expect(html).toContain(
        '<ol><li value="1"><h3>START WHERE YOU ARE</h3><p>A tech pack, a sample or a sketch.</p></li>' +
          '<li value="2"><h3>LOCK THE SPECIFICATION</h3><p>We fix the knit, fit and pad.</p></li></ol>',
      )
    })

    it('sits after the facts and before "More from this category", as on the page', () => {
      const html = onSite(
        payload({
          product: {
            ...custom().product,
            performanceFeatures: ['Four-way stretch'],
          },
          related: [
            {
              slug: 'r-xmp',
              colourSlug: 'black',
              productName: 'X-Max Pro',
              productCode: 'R-XMP',
              imageUrl: null,
            },
          ],
        }),
      )
      expect(html.indexOf('<dl>')).toBeLessThan(html.indexOf('From idea to production.'))
      expect(html.indexOf('From idea to production.')).toBeLessThan(
        html.indexOf('More Sportswear in 3D.'),
      )
    })

    it('is on the website and the old viewer host alike, like the description', () => {
      expect(build(custom()).bodyHtml).toContain('custom cycling skinsuit manufacturer')
    })

    it('escapes what the CMS typed, in the intro and in a step', () => {
      const html = onSite(
        payload({
          product: {
            customisationIntroHtml:
              '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p><script>alert(2)</script>',
            customisationSteps: [{ number: 1, title: '<b>X</b>', body: '"quoted" & <i>raw</i>' }],
          },
        }),
      )
      expect(html).not.toContain('<script')
      expect(html).not.toContain('<b>X')
      expect(html).not.toContain('<i>')
      expect(html).toContain('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
      expect(html).toContain('<h3>&lt;b&gt;X&lt;/b&gt;</h3>')
      expect(html).toContain('&quot;quoted&quot; &amp; &lt;i&gt;raw&lt;/i&gt;')
    })

    it('says nothing when the owner wrote neither: no heading, no list, no stock sentence', () => {
      const html = onSite(payload({}))
      expect(html).not.toContain('From idea to production')
      expect(html).not.toContain('<ol>')
      // The page's stock fallback sentence is the same on every garment; it is not a robot's copy.
      expect(html).not.toContain('Send us a finished design')
    })

    it('skips a step with no words and keeps the rest', () => {
      const html = onSite(
        payload({
          product: {
            customisationSteps: [
              { number: 1, title: '  ', body: '' },
              { number: 2, title: 'SAMPLE', body: 'Approve it.' },
            ],
          },
        }),
      )
      expect(html).toContain('<ol><li value="2"><h3>SAMPLE</h3><p>Approve it.</p></li></ol>')
      expect(html).not.toContain('value="1"')
    })
  })

  it('states no price, like the structured data beside it', () => {
    expect(onSite(full())).not.toMatch(/price|\$|USD|PKR/i)
  })

  it('says nothing it cannot back: no description line when the owner wrote none', () => {
    const html = onSite(payload({}))
    expect(html).not.toContain('<p></p>')
    expect(html).toContain('<h1>Velocity Performance Skinsuit</h1>')
  })
})

describe('the tags index.ts rewrites still exist in index.html', () => {
  /**
   * THE POINT OF THIS TEST. HTMLRewriter treats a selector that matches nothing
   * as a no-op, not an error. Delete one `<meta>` from index.html and the Worker
   * keeps returning 200 while silently ceasing to set that value on every link it
   * touches — no exception, no log, no failing test anywhere else in this repo.
   */
  const html = stripComments(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8'),
  )

  it.each(REWRITTEN_META)('index.html declares %s', (key) => {
    expect(html).toMatch(new RegExp(`<meta\\s+(?:property|name)="${key}"`, 'i'))
  })

  /*
   * The post-deploy check proves the rewrite ran by the title no longer being this static
   * one (scripts/smoke-viewer-preview.mjs, STATIC_TITLE). If the static title is reworded
   * and that copy is not, every rewritten page "differs" and the check can never fail.
   */
  it('has the static title the post-deploy check compares against', () => {
    const staticTitle = html.match(/<title>([^<]+)<\/title>/i)?.[1] ?? ''
    const smoke = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '..',
        '..',
        '..',
        'scripts',
        'smoke-viewer-preview.mjs',
      ),
      'utf8',
    )
    expect(staticTitle).not.toBe('')
    expect(smoke).toContain(`const STATIC_TITLE = '${staticTitle}'`)
  })

  /*
   * The page says American spelling ("colorway", "color", "customization"), and the website's
   * own cards say en_US (apps/cms/src/lib/seo.ts, FA-Q-06). The garment pages said en_GB until
   * 2026-10-26 (owner, site check): the same site telling a crawler two languages. The Open
   * Graph protocol (ogp.me, read 2026-10-26) gives the format as language_TERRITORY, default en_US.
   */
  it('declares og:locale as en_US, like the website, and nothing in it says en_GB', () => {
    expect(html).toMatch(/<meta\s+property="og:locale"\s+content="en_US"\s*\/>/i)
    expect(html).not.toMatch(/en_GB|en-GB/i)
  })

  // The robot-readable body is appended INSIDE this element, where the app replaces it.
  it('has the #root element the Worker appends the readable body to', () => {
    expect(html).toMatch(/<div id="root">/)
  })

  it('has a <title> and a description for the Worker to overwrite', () => {
    expect(html).toMatch(/<title>[^<]+<\/title>/i)
    expect(html).toMatch(/<meta\s+name="description"/i)
  })
})

/**
 * ⚠️ NO PRODUCT LABEL FOR CRAWLERS (D38, owner 2026-10-11). Until then a garment page called itself
 * a schema.org ProductGroup, its colour a Product with an `Offer` that had no price (D10). Google
 * uses Product markup only to show a price or a rating and needs one of them (product snippets and
 * merchant listings, docs read 2026-10-11), so Search Console reported 2 errors and 7 warnings on
 * every garment (rxps/wine, crawled 2026-09-30) and the label earned nothing. A crawler still gets
 * the breadcrumbs (below) and the page's own words (`buildCrawlerBody`, above).
 */
describe('no product label for crawlers (D38)', () => {
  /** Every structured-data block the preview carries, parsed. */
  const blocks = (preview: ReturnType<typeof buildPreview>) =>
    Object.entries(preview)
      .filter(([key, value]) => /jsonld/i.test(key) && typeof value === 'string')
      .map(([, value]) => JSON.parse(value as string) as unknown)
  /** Every key anywhere in a parsed block. */
  const keys = (value: unknown): string[] =>
    value && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, inner]) => [key, ...keys(inner)])
      : []
  /** Every `@type` anywhere in a parsed block. */
  const types = (value: unknown): string[] =>
    value && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, inner]) =>
          key === '@type' ? [String(inner)] : types(inner),
        )
      : []

  it.each([
    ['the website', '/products', ['BreadcrumbList', 'ListItem', 'WebPage']],
    ['the old viewer host', '', []],
  ] as const)(
    '%s: breadcrumbs and WebPage at most, never a Product, ProductGroup or Offer',
    (_host, prefix, expected) => {
      const preview = buildPreview(payload({}), { origin: ORIGIN, cards: CARDS, prefix })
      expect(Object.keys(preview).filter((key) => /jsonld/i.test(key))).toEqual([
        'breadcrumbJsonLd',
        'webPageJsonLd',
      ])
      expect([...new Set(blocks(preview).flatMap(types))].sort()).toEqual([...expected])
    },
  )

  it('states no price anywhere in the structured data (D10 stands)', () => {
    const preview = buildPreview(payload({}), { origin: ORIGIN, cards: CARDS, prefix: '/products' })
    const priceKeys = blocks(preview)
      .flatMap(keys)
      .filter((key) => /price/i.test(key))
    expect(priceKeys, 'a price reached the structured data').toEqual([])
  })

  /*
   * The two tests above read the preview object, and a crawler's page is more than that: `index.ts`
   * appends the `<head>` blocks with HTMLRewriter, which Vitest cannot run, and index.html is the
   * page every visitor gets. A product block typed into either would pass them, so this reads both
   * sources and the page's own words (review of 2026-10-11). With this, the blocks read above are
   * every block the page carries, and the no-price test covers the whole page.
   */
  it('index.ts appends breadcrumbs and WebPage only; index.html and the words carry none', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const worker = readFileSync(join(here, 'index.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    const appended = [...worker.matchAll(/application\/ld\+json">\$\{([^}]*)\}/g)].map(
      (match) => match[1],
    )
    expect(appended, 'the blocks index.ts appends').toEqual([
      'preview.breadcrumbJsonLd',
      'preview.webPageJsonLd',
    ])
    expect(worker.match(/application\/ld\+json/g) ?? [], 'a block built another way').toHaveLength(
      2,
    )
    const page = stripComments(readFileSync(join(here, '..', 'index.html'), 'utf8'))
    expect(page).not.toMatch(/ld\+json/i)
    const preview = buildPreview(payload({}), { origin: ORIGIN, cards: CARDS, prefix: '/products' })
    expect(preview.bodyHtml).not.toMatch(/ld\+json/i)
  })
})

/**
 * The garment's place on the website, for search results (domain move, 2026-09-28). The
 * category is deliberately NOT in the address — it is an editable dropdown and the address
 * is printed on QR tags — so it lives here, as data, pointing at the category's own page
 * (polish S5, 2026-10-04; it was the /products family filter).
 */
describe('buildPreview — breadcrumbs on the website', () => {
  const SITE = 'https://wear-run.com'
  const onSite = (p: ViewerApiSuccess) =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix: '/products' })

  it('walks Home › Products › the category › the garment, ending at the canonical URL', () => {
    const preview = onSite(payload({}))
    const data = JSON.parse(preview.breadcrumbJsonLd ?? 'null')
    expect(data['@type']).toBe('BreadcrumbList')
    expect(
      data.itemListElement.map((item: { position: number; name: string; item: string }) => [
        item.position,
        item.name,
        item.item,
      ]),
    ).toEqual([
      [1, 'Home', `${SITE}/`],
      [2, 'Products', `${SITE}/products`],
      [3, 'Sportswear', `${SITE}/custom-activewear-manufacturer`],
      [4, 'Velocity Performance Skinsuit', preview.canonicalUrl],
    ])
  })

  it('uses the default colourway canonicalUrl as the final breadcrumb item on non-default colourways', () => {
    const blush = colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false })
    const preview = onSite(payload({ selectedColourway: blush }))
    const data = JSON.parse(preview.breadcrumbJsonLd ?? 'null')
    expect(preview.url).toBe(`${SITE}/products/n001/blush`)
    expect(preview.canonicalUrl).toBe(`${SITE}/products/n001/wine`)
    expect(data.itemListElement.at(-1).item).toBe(`${SITE}/products/n001/wine`)
    expect(data.itemListElement.at(-1).item).not.toBe(preview.url)
  })

  /*
   * Moved here with D38 (2026-10-11), when the product block it used to guard went: CMS text is in
   * this block too, and a `</script>` in a garment's name would close the tag on the live page and
   * run whatever followed.
   */
  it('escapes < so a garment name cannot break out of the script block', () => {
    const hostile = 'Tee</script><script>alert(1)</script>'
    const block = onSite(payload({ product: { productName: hostile } })).breadcrumbJsonLd ?? ''
    expect(block).not.toContain('</script>')
    expect(block).not.toContain('<script')
    expect(block).toContain('\\u003c/script>')
    // … while the name round-trips intact, so escaping has not corrupted it.
    expect(JSON.parse(block).itemListElement.at(-1).name).toBe(hostile)
  })

  it('sends each category to its own page, and one with no page to the family filter', () => {
    const categoryStep = (category: string) =>
      JSON.parse(
        onSite(payload({ product: { category: category as never } })).breadcrumbJsonLd ?? 'null',
      ).itemListElement[2].item
    expect(categoryStep('Teamwear & Uniforms')).toBe(`${SITE}/custom-teamwear-manufacturer`)
    expect(categoryStep('Sports Accessories')).toBe(
      `${SITE}/custom-sports-accessories-manufacturer`,
    )
  })

  it('skips the category step when a garment has none, rather than inventing one', () => {
    const data = JSON.parse(
      onSite(payload({ product: { category: '' as never } })).breadcrumbJsonLd ?? 'null',
    )
    expect(data.itemListElement.map((item: { name: string }) => item.name)).toEqual([
      'Home',
      'Products',
      'Velocity Performance Skinsuit',
    ])
    expect(data.itemListElement.at(-1).position).toBe(3)
  })

  // The old viewer host only forwards; a breadcrumb there would name a site it is not on.
  it('says nothing on the old viewer host', () => {
    expect(build(payload({})).breadcrumbJsonLd).toBeNull()
  })
})

describe('buildPreview — WebPage JSON-LD on the website', () => {
  const SITE = 'https://wear-run.com'
  const onSite = (p: ViewerApiSuccess, prefix: '/products' | '/ru/products' = '/products') =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix })

  it('links EN and RU garment pages to #organization without emitting Product or Offer', () => {
    const enPreview = onSite(payload({}))
    const enData = JSON.parse(enPreview.webPageJsonLd ?? 'null')
    expect(enData).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${SITE}/products/n001/wine#page`,
      url: `${SITE}/products/n001/wine`,
      name: enPreview.pageTitle,
      description: enPreview.description,
      inLanguage: 'en',
      publisher: { '@id': `${SITE}/#organization` },
      about: { '@id': `${SITE}/#organization` },
    })

    const ruPreview = onSite(payload({}), '/ru/products')
    const ruData = JSON.parse(ruPreview.webPageJsonLd ?? 'null')
    expect(ruData).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${SITE}/ru/products/n001/wine#page`,
      url: `${SITE}/ru/products/n001/wine`,
      name: ruPreview.pageTitle,
      description: ruPreview.description,
      inLanguage: 'ru',
      publisher: { '@id': `${SITE}/#organization` },
      about: { '@id': `${SITE}/#organization` },
    })

    for (const raw of [enPreview.webPageJsonLd ?? '', ruPreview.webPageJsonLd ?? '']) {
      expect(raw).not.toMatch(/"@type"\s*:\s*"(Product|ProductGroup|Offer)"/)
    }
  })

  it('consolidates non-default colourways onto canonicalUrl', () => {
    const blush = colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false })
    const preview = onSite(payload({ selectedColourway: blush }))
    const data = JSON.parse(preview.webPageJsonLd ?? 'null')
    expect(data['@id']).toBe(`${SITE}/products/n001/wine#page`)
    expect(data.url).toBe(`${SITE}/products/n001/wine`)
  })

  it('escapes < so hostile product copy cannot break out of the script tag', () => {
    const hostile = 'Tee</script><script>alert(1)</script>'
    const block = onSite(payload({ product: { productName: hostile } })).webPageJsonLd ?? ''
    expect(block).not.toContain('</script>')
    expect(block).not.toContain('<script')
    expect(block).toContain('\\u003c/script>')
    expect(JSON.parse(block).name).toContain(hostile)
  })

  it('omits WebPage JSON-LD on the old viewer host', () => {
    expect(build(payload({})).webPageJsonLd).toBeNull()
  })
})

/**
 * THE RUSSIAN COPY (owner, 2026-11-16): `/ru/products/<product>/<colour>` gets the page's own words
 * in Russian and keeps the garment's CMS text as typed. Each assertion here fails if the Russian
 * prefix is dropped on the way in (the page would then describe itself as the English page).
 */
describe('buildPreview — the Russian garment page', () => {
  const SITE = 'https://wear-run.com'
  const ru = (p: ViewerApiSuccess) =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix: '/ru/products' })
  const en = (p: ViewerApiSuccess) =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix: '/products' })
  const CYRILLIC = /[Ѐ-ӿ]/

  it('names itself Russian, canonical at its own address, paired with its English twin on the default colourway', () => {
    const preview = ru(payload({}))
    expect(preview.lang).toBe('ru')
    expect(preview.url).toBe(`${SITE}/ru/products/n001/wine`)
    expect(preview.canonicalUrl).toBe(`${SITE}/ru/products/n001/wine`)
    expect(preview.alternates).toEqual({
      en: `${SITE}/products/n001/wine`,
      ru: `${SITE}/ru/products/n001/wine`,
    })
    // The English page carries the same pair, so the two point at each other.
    expect(en(payload({})).alternates).toEqual(preview.alternates)
    expect(en(payload({})).lang).toBe('en')
  })

  it('consolidates non-default Russian colourways onto the Russian default canonicalUrl and omits alternates', () => {
    const blush = colourway({ displayName: 'Blush', slug: 'blush', sequence: 2, isDefault: false })
    const preview = ru(payload({ selectedColourway: blush }))
    expect(preview.lang).toBe('ru')
    expect(preview.url).toBe(`${SITE}/ru/products/n001/blush`)
    expect(preview.canonicalUrl).toBe(`${SITE}/ru/products/n001/wine`)
    expect(preview.alternates).toBeNull()
    expect(preview.title).toContain('Blush')
    expect(preview.description).toContain('Расцветка: Нежно-розовый.')
    expect(preview.image!.url).toBe(`${SITE}/og/n001/blush.jpg?v=f6a7b8c9d0`)
    const trail = JSON.parse(preview.breadcrumbJsonLd ?? '{}') as {
      itemListElement: { name: string; item: string }[]
    }
    expect(trail.itemListElement.at(-1)?.item).toBe(`${SITE}/ru/products/n001/wine`)
  })

  it('the old viewer host, which only forwards, declares no language pair', () => {
    expect(buildPreview(payload({}), { origin: ORIGIN, cards: CARDS }).alternates).toBeNull()
  })

  it('describes the page in Russian with translated specs, GSM as г/м², and Russian colourway within 160 chars', () => {
    const preview = ru(payload({}))
    expect(preview.description).toMatch(CYRILLIC)
    expect(preview.description).toContain('Расцветка: Винный.')
    expect(preview.description).toContain('Гоночная посадка')
    expect(preview.description).toContain('80% переработанный полиэстер / 20% эластан')
    expect(preview.description).toContain('160\u00a0г/м²')
    expect(preview.description).not.toMatch(/Race fit|recycled polyester|elastane|GSM|Wine/)
    expect(preview.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(en(payload({})).description).not.toMatch(CYRILLIC)
  })

  it('keeps the Russian colourway named when long specs force truncation within 160 chars', () => {
    const claret = colourway({ slug: 'wine', displayName: 'Claret Red' })
    const puck = colourway({
      slug: 'black',
      displayName: 'Puck Black',
      sequence: 2,
      isDefault: false,
    })
    const product = {
      garmentType: 'Cycling Skinsuit',
      productCode: 'R-XPS',
      garmentFit: 'Athletic fit with ergonomic panel design',
      fabricComposition: 'Shell: 100% Textured Woven Polyester / Lining: 100% Polyester Taffeta',
      gsm: '220-260 GSM',
    }
    const a = ru(
      payload({ product, colourways: [claret, puck], selectedColourway: claret }),
    ).description
    const b = ru(
      payload({ product, colourways: [claret, puck], selectedColourway: puck }),
    ).description
    expect(a.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(b.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(a).toContain('Расцветка: Бордовый кларет.')
    expect(b).toContain('Расцветка: Шайба чёрный.')
    expect(a).not.toBe(b)
  })

  it('titles the page with the Russian garment type when it has one', () => {
    const p = payload({ product: { garmentType: 'Soccer Jersey', productName: 'Strike Jersey' } })
    expect(ru(p).pageTitle).toContain('Футбольное джерси')
    expect(en(p).pageTitle).toContain('Soccer Jersey')
  })

  // Owner, 29 Nov 2026 ("titles only"): a type with a short title form uses it, so this page's
  // title is 59 characters, not the 69 measured live with «Мужской флисовый пуловер с молнией до груди».
  it('titles the page with the short Russian type where the full one runs it past 60', () => {
    const p = payload({
      product: {
        garmentType: "Men's Half-Zip Fleece Pullover",
        productName: 'CRIMSON STRIDE PULLOVER',
      },
    })
    expect(ru(p).pageTitle).toContain('Флисовый пуловер, молния до груди')
    expect(ru(p).pageTitle).not.toContain('молнией до груди')
    expect(en(p).pageTitle).toContain("Men's Half-Zip Fleece Pullover")
  })

  it('walks the Russian pages in its breadcrumbs and its robot body', () => {
    const preview = ru(payload({}))
    const trail = JSON.parse(preview.breadcrumbJsonLd ?? '{}') as {
      itemListElement: { name: string; item: string }[]
    }
    expect(trail.itemListElement.map((step) => step.name)).toEqual([
      'Главная',
      'Продукция',
      'Спортивная одежда',
      'Velocity Performance Skinsuit',
    ])
    for (const step of trail.itemListElement) expect(step.item).toContain(`${SITE}/ru`)
    expect(preview.bodyHtml).toContain(
      '<h2>Расцветки</h2><ul><li>Винный</li><li>Нежно-розовый</li><li>Лаймовый</li></ul>',
    )
    expect(preview.bodyHtml).not.toContain(`href="${SITE}/ru/products/n001/blush"`)
    expect(preview.bodyHtml).toContain(`href="${SITE}/ru/contact"`)
    expect(preview.bodyHtml).not.toContain(`href="${SITE}/contact"`)
  })

  // The one CMS text with an approved Russian (owner, 2026-11-21); the CMS sends '' on a mismatch.
  it('gives a robot the Russian description on the Russian page only, else the English', () => {
    const product = {
      shortDescription: 'A race-fit skinsuit.',
      shortDescriptionRu: 'Стартовый комбинезон.',
    }
    expect(ru(payload({ product })).bodyHtml).toContain('<p>Стартовый комбинезон.</p>')
    expect(ru(payload({ product })).bodyHtml).not.toContain('A race-fit skinsuit.')
    expect(en(payload({ product })).bodyHtml).toContain('<p>A race-fit skinsuit.</p>')
    // NEGATIVE CONTROL: no Russian (or an answer cached before the field) → the English, tagged lang="en".
    const english = { shortDescription: 'A race-fit skinsuit.', shortDescriptionRu: '' }
    expect(ru(payload({ product: english })).bodyHtml).toContain(
      '<p lang="en">A race-fit skinsuit.</p>',
    )
  })

  it('translates known crawler spec values on Russian pages, with no lang="en" on English pages', () => {
    // Since #884 these fixture values have Russian translations, so they carry no lang="en";
    // values with no translation keep it (the "unmapped bespoke English specs" test below).
    const ruBody = ru(payload({})).bodyHtml
    expect(ruBody).toContain(
      `<dt>${PREVIEW_RU.fabricComposition}</dt><dd>80% переработанный полиэстер / 20% эластан</dd>`,
    )
    expect(ruBody).toContain(`<dt>${PREVIEW_RU.weight}</dt><dd>160 г/м²</dd>`)
    expect(ruBody).toContain(`<dt>${PREVIEW_RU.fit}</dt><dd>Гоночная посадка</dd>`)

    // NEGATIVE CONTROL: English page emits plain <dd> without redundant lang="en".
    const enBody = en(payload({})).bodyHtml
    expect(enBody).toContain('<dt>Fit</dt><dd>Race fit</dd>')
    expect(enBody).not.toContain('lang="en"')
  })

  it('leads Russian meta descriptions with Russian sentences and truncates long specs before dropping the colour', () => {
    const normal = ru(payload({})).description
    expect(normal.startsWith('Расцветка: Винный. Все расцветки (3) в\u00a03D.')).toBe(true)
    expect(normal).toContain(
      'Гоночная посадка · 80% переработанный полиэстер / 20% эластан, 160\u00a0г/м².',
    )
    expect(normal.length).toBeLessThanOrEqual(MAX_DESCRIPTION)

    const longSpecs =
      '0.6 mm Korean PU outer cover / 3 mm EPDM foam laminate / 4-ply polyester-cotton backing / butyl bladder with air-lock valve for match play'
    const wine = ru(
      payload({
        product: { fabricComposition: longSpecs, gsm: '430 g', garmentFit: 'FIFA Quality Pro' },
        selectedColourway: colourway({ displayName: 'Wine', slug: 'wine' }),
      }),
    ).description
    const blush = ru(
      payload({
        product: { fabricComposition: longSpecs, gsm: '430 g', garmentFit: 'FIFA Quality Pro' },
        selectedColourway: colourway({ displayName: 'Blush', slug: 'blush' }),
      }),
    ).description
    expect(wine.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(blush.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    expect(wine).toContain('Расцветка: Винный.')
    expect(blush).toContain('Расцветка: Нежно-розовый.')
    expect(wine).not.toBe(blush)
  })

  // 29 Nov 2026 (AI-mistake audit): a shared link's card and the robot copy described the picture
  // in English on the Russian page, "<name> in <colour>" or the CMS's English description.
  it('describes the picture in Russian with translated colourway on the Russian page, and as typed on the English one', () => {
    const card = ru(payload({}))
    expect(card.image!.alt).toBe('Velocity Performance Skinsuit, расцветка Винный')
    expect(card.bodyHtml).toContain('alt="Velocity Performance Skinsuit, расцветка Винный"')
    // With no card drawn yet the poster is used, and its English description is skipped too.
    const butter = colourway({ displayName: 'Butter', slug: 'butter' })
    const poster = ru(payload({ colourways: [butter], selectedColourway: butter }))
    expect(poster.image!.url).toBe(BASE_POSTER.url)
    expect(poster.image!.alt).toBe('Velocity Performance Skinsuit, расцветка Сливочный')
    // A colour with no name yet: the garment's name alone, never a dangling «, расцветка».
    const unnamed = colourway({ displayName: '', slug: 'unnamed' })
    expect(ru(payload({ colourways: [unnamed], selectedColourway: unnamed })).image!.alt).toBe(
      'Velocity Performance Skinsuit',
    )
    // NEGATIVE CONTROL: the English page keeps the CMS's own words.
    expect(en(payload({})).image!.alt).toBe('Velocity Performance Skinsuit in Wine')
    expect(en(payload({})).image!.alt).not.toMatch(CYRILLIC)
  })

  it('covers every base colour family and all four category palettes in COLOUR_NAMES_RU', () => {
    for (const family of COLOUR_FAMILIES) {
      const result = translateColourNameRu(family)
      expect(result.translated, `missing Russian for base colour "${family}"`).toBe(true)
      expect(result.text).toMatch(CYRILLIC)
    }
    for (const [category, palette] of Object.entries(COLOUR_NAME_STYLES)) {
      for (const displayName of Object.values(palette)) {
        const result = translateColourNameRu(displayName)
        expect(
          result.translated,
          `missing Russian for ${category} colourway "${displayName}"`,
        ).toBe(true)
        expect(result.text).toMatch(CYRILLIC)
        expect(COLOUR_NAMES_RU[displayName.toLowerCase()]).toBeTruthy()
      }
    }
    // Compound colourway names separated by '/' translate each half.
    expect(translateColourNameRu('Bottle Green / Mint')).toEqual({
      text: 'Бутылочный зеленый / Мятный',
      translated: true,
    })
  })

  it('emits Russian specs, colourway link labels, and standard customisation copy in buildCrawlerBody', () => {
    const p = payload({
      product: {
        shortDescription: 'A cycling skinsuit.',
        shortDescriptionRu: 'Велокомбинезон.',
        garmentFit: 'Race fit',
        fabricComposition: '80% recycled polyester / 20% elastane',
        gsm: '160 GSM',
        performanceFeatures: ['Moisture management', 'Four-way stretch'],
        customisationIntroHtml:
          '<p>Send us a finished design, a tech pack, artwork, a reference image — or simply an idea. Our team develops it with you into a production-ready garment.</p>',
        customisationSteps: [
          {
            number: 1,
            title: 'SHARE YOUR STARTING POINT',
            body: 'A finished design, a tech pack, artwork, a reference image, or simply an idea — every project starts from wherever you are.',
          },
          {
            number: 2,
            title: 'DEFINE THE PRODUCT',
            body: 'Together we lock the fabric, color, fit, trims and performance details around your brief.',
          },
        ],
      },
      colourways: [
        colourway({ slug: 'wine', displayName: 'Claret Red' }),
        colourway({ slug: 'black', displayName: 'Puck Black', sequence: 2, isDefault: false }),
      ],
    })
    const html = ru(p).bodyHtml
    expect(html).toContain('<p>Расцветка: Бордовый кларет.</p>')
    expect(html).toContain(
      '<dt>Состав ткани</dt><dd>80% переработанный полиэстер / 20% эластан</dd>',
    )
    expect(html).toContain('<dt>Плотность</dt><dd>160\u00a0г/м²</dd>')
    expect(html).toContain('<dt>Посадка</dt><dd>Гоночная посадка</dd>')
    expect(html).toContain(
      '<dt>Функциональные свойства</dt><dd>Отвод влаги, Эластичность в четырёх направлениях</dd>',
    )
    expect(html).toContain('<li>Бордовый кларет</li>')
    expect(html).toContain('<li>Шайба чёрный</li>')
    expect(html).toContain('<h2>От идеи до производства.</h2>')
    expect(html).toContain('<h3>ПОДЕЛИТЕСЬ ИСХОДНЫМИ МАТЕРИАЛАМИ</h3>')
    expect(html).toContain('<h3>ОПРЕДЕЛИТЕ ХАРАКТЕРИСТИКИ ИЗДЕЛИЯ</h3>')
    expect(html).not.toContain('lang="en"')
  })

  it('wraps unmapped bespoke English specs, colourways, and customisation paragraphs in lang="en" (with negative control)', () => {
    const p = payload({
      product: {
        shortDescription: 'Bespoke English description.',
        shortDescriptionRu: 'Описание на русском.',
        garmentFit: 'Bespoke sculpted silhouette',
        fabricComposition: '92% Proprietary Tri-Blend / 8% Silver Thread',
        gsm: '210 heavy weave',
        performanceFeatures: ['Moisture management', 'Custom laser-perforated gusset'],
        customisationIntroHtml:
          '<p>We work as a bespoke motorsport suit manufacturer for factory teams.</p>',
        customisationSteps: [
          {
            number: 1,
            title: 'BESPOKE TELEMETRY BRIEF',
            body: 'Send FIA homologation drawings for approval.',
          },
        ],
      },
      colourways: [
        colourway({ slug: 'custom-one', displayName: 'Solar Flare Metallic' }),
        colourway({ slug: 'wine', displayName: 'Wine', sequence: 2, isDefault: false }),
      ],
    })
    const html = ru(p).bodyHtml
    expect(html).toContain('<p>Расцветка: <span lang="en">Solar Flare Metallic</span>.</p>')
    expect(html).toContain(
      '<dt>Состав ткани</dt><dd lang="en">92% Proprietary Tri-Blend / 8% Silver Thread</dd>',
    )
    expect(html).toContain('<dt>Плотность</dt><dd lang="en">210 heavy weave</dd>')
    expect(html).toContain('<dt>Посадка</dt><dd lang="en">Bespoke sculpted silhouette</dd>')
    expect(html).toContain(
      '<dt>Функциональные свойства</dt><dd>Отвод влаги, <span lang="en">Custom laser-perforated gusset</span></dd>',
    )
    expect(html).toContain('<li lang="en">Solar Flare Metallic</li>')
    expect(html).toContain('<li>Винный</li>')
    expect(html).toContain(
      '<p lang="en">We work as a bespoke motorsport suit manufacturer for factory teams.</p>',
    )
    expect(html).toContain('<h3 lang="en">BESPOKE TELEMETRY BRIEF</h3>')
    expect(html).toContain('<p lang="en">Send FIA homologation drawings for approval.</p>')

    // Helper: extracts text inside spec values, colourway links, and customisation blocks
    // that is NOT inside an element carrying lang="en".
    const untaggedEnglishLeakage = (bodyHtml: string): string[] => {
      const doc = new DOMParser().parseFromString(bodyHtml, 'text/html')
      const leaks: string[] = []
      const targets = doc.querySelectorAll('dl dd, ul a, ol h3, ol p, article > p')
      for (const el of Array.from(targets)) {
        if (el.closest('[lang="en"]')) continue
        // Skip brand/product code/contact link paragraphs
        const text = Array.from(el.childNodes)
          .filter(
            (node) =>
              node.nodeType === Node.TEXT_NODE ||
              (node.nodeType === Node.ELEMENT_NODE &&
                (node as Element).getAttribute('lang') !== 'en'),
          )
          .map((node) => node.textContent ?? '')
          .join(' ')
          .replace(/RUN APPAREL|N001/g, '')
          .trim()
        if (hasEnglishWords(text)) leaks.push(text)
      }
      return leaks
    }

    // Properly tagged Russian body has zero untagged English leakage.
    expect(untaggedEnglishLeakage(html)).toEqual([])

    // NEGATIVE CONTROL: stripping lang="en" from an unmapped English value causes the check to fail.
    const leakedHtml = html.replace(
      '<dd lang="en">Bespoke sculpted silhouette</dd>',
      '<dd>Bespoke sculpted silhouette</dd>',
    )
    expect(untaggedEnglishLeakage(leakedHtml)).toContain('Bespoke sculpted silhouette')
  })

  it('says the picture the way the garment page itself says it', () => {
    expect(PREVIEW_RU.imageAlt('Strike Jersey', 'Navy')).toBe(
      WORDS_RU.garmentInColour('Strike Jersey', 'Navy'),
    )
  })
})

/**
 * WHAT ROBOTS AND LINK CARDS READ, WORD FOR WORD (29 Nov 2026 mutation audit). fallow 3.50.0
 * changed this file in its 60 most telling ways and 15 changes passed every test above: the
 * Russian robot copy's "Fit" and "See all" could turn English, the English heading Russian, a
 * one-colour card could offer "See all 1 colorways", and the contact link could lose the
 * company's name. Each test below fails on at least one of them (re-run from apps/viewer:
 * `fallow mutation worker/preview.ts`). Four are left, because no page could show them: `> 0`
 * turned to `!= 0` on two counts that are never negative; an empty `<p>` for a garment with
 * neither family nor code; and a garment with no category, which the CMS refuses to save
 * (`required: true` in Products.ts).
 */
describe('buildPreview — what robots and link cards read, word for word', () => {
  const SITE = 'https://wear-run.com'
  const ru = (p: ViewerApiSuccess) =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix: '/ru/products' })
  const en = (p: ViewerApiSuccess) =>
    buildPreview(p, { origin: SITE, cards: CARDS, prefix: '/products' })
  const only = colourway()
  const oneColour = (product: Partial<ViewerApiSuccess['product']> = {}) =>
    payload({ product, colourways: [only], selectedColourway: only })
  const related = [
    {
      slug: 'r-xmp',
      colourSlug: 'black',
      productName: 'X-Max Pro',
      productCode: 'R-XMP',
      imageUrl: null,
    },
  ]

  it('labels the garment by family and code, and names the colour that loads', () => {
    // A search robot reads these two lines before anything else on the garment's page.
    const body = en(payload({})).bodyHtml
    expect(body).toContain('<p>Sportswear / N001</p>')
    expect(body).toContain('<p>Shown in Wine.</p>')
  })

  it('heads the colour list in each page’s own language, and lists none for one colour', () => {
    expect(en(payload({})).bodyHtml).toContain('<h2>Colorways</h2>')
    expect(ru(payload({})).bodyHtml).not.toContain('Colorways')
    // A garment made in one colour has no other colour pages to point a robot at.
    expect(en(oneColour()).bodyHtml).not.toContain('Colorways')
  })

  it('gives the Russian robot copy its colour line, fact labels and "see all" link in Russian', () => {
    const body = ru(payload({ related })).bodyHtml
    expect(body).toContain(`<p>${PREVIEW_RU.shownIn('Винный')}</p>`)
    expect(body).not.toContain('Shown in')
    expect(body).toContain(`<dt>${PREVIEW_RU.fit}</dt>`)
    expect(body).not.toContain('<dt>Fit</dt>')
    expect(body).toContain(PREVIEW_RU.seeAllIn('Спортивная одежда'))
    expect(body).not.toContain('See all')
  })

  it('names the company in the contact link, and RUN APPAREL when the setting is blank', () => {
    const named = payload({})
    named.siteSettings = { ...named.siteSettings, companyName: 'RUN APPAREL (PRIVATE) LIMITED' }
    expect(en(named).bodyHtml).toContain('Contact RUN APPAREL (PRIVATE) LIMITED</a>')
    const blank = payload({})
    blank.siteSettings = { ...blank.siteSettings, companyName: '  ' }
    expect(en(blank).bodyHtml).toContain('Contact RUN APPAREL</a>')
  })

  it('never offers "See all 1 colorways" on a one-colour garment whose 3D is coming soon', () => {
    const card = en(oneColour({ modelComingSoon: true })).description
    expect(card).toContain('3D view coming soon.')
    expect(card).not.toContain('See all')
  })

  it('ends the Russian card in Russian, for one colour or several, 3D now or soon', () => {
    const several = ru(payload({ product: { modelComingSoon: true } })).description
    const oneSoon = ru(oneColour({ modelComingSoon: true })).description
    const oneNow = ru(oneColour()).description
    expect(several).toContain(PREVIEW_RU.colourwaysComingSoon(3))
    expect(oneSoon).toContain(PREVIEW_RU.comingSoon)
    expect(oneNow).toContain(PREVIEW_RU.rotateIn3d)
    // NEGATIVE CONTROL: none of the English endings reaches a Russian card.
    for (const card of [several, oneSoon, oneNow])
      expect(card).not.toMatch(/coming soon|Rotate and zoom|See all/)
  })

  it('uses projected Russian customisation intro and steps on /ru and tags unmatched English fallback with lang="en"', () => {
    const withProjected = ru(
      payload({
        product: {
          customisationIntroHtml: '<p>English custom intro.</p>',
          customisationIntroHtmlRu: '<p>Русское введение по кастомизации.</p>',
          customisationSteps: [
            { number: 1, title: 'START WHERE YOU ARE', body: 'Bring your tech pack.' },
          ],
          customisationStepsRu: [
            { number: 1, title: 'С ЧЕГО НАЧАТЬ', body: 'Принесите ваш техпак.' },
          ],
        },
      }),
    ).bodyHtml
    expect(withProjected).toContain('Русское введение по кастомизации.')
    expect(withProjected).toContain('С ЧЕГО НАЧАТЬ')
    expect(withProjected).toContain('Принесите ваш техпак.')
    expect(withProjected).not.toContain('English custom intro.')
    expect(withProjected).not.toContain('lang="en">Bring your tech pack.')

    const fallback = ru(
      payload({
        product: {
          customisationIntroHtml: '<p>Unmapped English intro.</p>',
          customisationSteps: [
            { number: 1, title: 'UNMAPPED STEP', body: 'Unmapped English body.' },
          ],
        },
      }),
    ).bodyHtml
    expect(fallback).toContain('<p lang="en">Unmapped English intro.</p>')
    expect(fallback).toContain('lang="en">UNMAPPED STEP')
    expect(fallback).toContain('lang="en">Unmapped English body.')
  })
})
