import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { type Guide, GUIDES, guideAt } from '../../lib/guides'
import { GUIDES_RU } from '../../lib/guides.ru'
import { guideAtRu } from '../../lib/i18n/ruNames'
import type { Locale } from '../../lib/locale'
import type { LiveModel, ProductCard } from '../../lib/projectPublic'
import { GuidePage } from './GuidePage'
import { reachesForbidden, SRC, staticImports } from './staticImports.testkit'

/**
 * The site's live 3D garment inside two guides (owner, 2026-12-10): the fabrics guide turns a
 * garment whose surface is the fabric it names, and the 3D reference guide turns the kind of thing it
 * explains. `GuideLiveGarment.tsx` draws it; `GuideSection.live` (guides.ts) picks it.
 *
 * What would have to break for these to fail, each the way production would fail:
 *   - a guide that should turn a garment drawing none (its `live` gone, or the page not drawing it);
 *   - the Russian twin missing the garment, or turning a different one;
 *   - a garment placed beside words that do not name what it shows, or a caption with words the
 *     guide does not already have;
 *   - 3D code reaching a guide's page before the visitor moves: a static import of `LiveGarment`
 *     (and with it model-viewer's loader) anywhere a guide's page imports, or the model drawn by the
 *     server rather than after the first movement.
 */

/** Each live garment, with the words in its section that name what it shows (as `NAMED_BY`). */
const LIVE_NAMED_BY = [
  [
    '/guides/3d-garment-reference',
    'What it shows',
    'rxps',
    'The garment from every side, turned by hand.',
  ],
  [
    '/guides/sportswear-fabrics-and-weights',
    'Ten common fabrics',
    'r-afp',
    'Waffle, 160 to 220 GSM',
  ],
] as const

const liveSections = (guides: readonly Guide[]) =>
  guides.flatMap((guide) =>
    guide.sections.flatMap((section) =>
      section.live ? [[guide.path, section.heading, section.live.slug] as const] : [],
    ),
  )

describe('a guide turns a garment only beside words that name it (owner, 2026-12-10)', () => {
  it('turns exactly the garments listed, in the sections listed', () => {
    expect(liveSections(GUIDES)).toEqual(LIVE_NAMED_BY.map(([path, h, slug]) => [path, h, slug]))
  })

  for (const [path, heading, slug, words] of LIVE_NAMED_BY) {
    it(`${path}: "${heading}" names what ${slug} shows ("${words}")`, () => {
      const section = guideAt(path).sections.find((entry) => entry.heading === heading)
      if (!section) throw new Error(`${path} has no section "${heading}"`)
      expect(JSON.stringify(section.blocks)).toContain(words)
    })
  }

  it('one per guide at most, and never with a photo or a whole photo in its section', () => {
    for (const guide of [...GUIDES, ...GUIDES_RU]) {
      const live = guide.sections.filter((section) => section.live)
      expect(live.length, guide.path).toBeLessThanOrEqual(1)
      for (const section of live) {
        expect([section.photo, section.stage], `${guide.path}: ${section.heading}`).toEqual([
          undefined,
          undefined,
        ])
      }
    }
  })

  it('a caption adds no words: its "shows" is the guide’s own pick for that garment, or none', () => {
    for (const guide of [...GUIDES, ...GUIDES_RU]) {
      for (const section of guide.sections) {
        if (!section.live?.shows) continue
        const pick = guide.garments?.picks.find((entry) => entry.slug === section.live?.slug)
        expect(pick?.shows, `${guide.path}: ${section.heading}`).toBe(section.live.shows)
      }
    }
  })

  it('the Russian twin turns the same garment in the same section', () => {
    for (const [path, heading, slug] of LIVE_NAMED_BY) {
      const english = guideAt(path)
      const index = english.sections.findIndex((entry) => entry.heading === heading)
      const russian = guideAtRu(path)
      expect(russian.sections[index]?.live?.slug, path).toBe(slug)
      expect(russian.sections.filter((section) => section.live)).toHaveLength(1)
    }
  })
})

const MODEL: LiveModel = {
  url: 'https://media.wear-run.com/r-afp-2026-09-28-optimized.glb',
  variantId: 'Default Colorway',
  variants: {},
  camera: { orbit: '0deg 82deg 105%', target: 'auto auto auto', fieldOfView: '30deg' },
}

const card = (slug: string, over: Partial<ProductCard> = {}): ProductCard => ({
  slug,
  productName: slug.toUpperCase(),
  productCode: slug.toUpperCase(),
  category: 'Sportswear',
  garmentType: "Men's Training Pullover",
  shortDescription: '',
  posterUrl: `https://media.wear-run.com/${slug}-poster.webp`,
  posterAlt: `${slug} poster`,
  defaultColourSlug: 'petrol',
  colourNames: ['Petrol'],
  colours: [],
  model: MODEL,
  updatedAt: null,
  ...over,
})

const page = (path: string, locale: Locale, cards: readonly ProductCard[]) =>
  renderToStaticMarkup(
    createElement(GuidePage, {
      guide: locale === 'ru' ? guideAtRu(path) : guideAt(path),
      cards,
      locale,
    }),
  )

/** Every `<figure data-guide-live=…>` in a page, as markup. */
const figures = (html: string) =>
  html.match(/<figure\b[^>]*data-guide-live[\s\S]*?<\/figure>/g) ?? []

/** The `<section>` holding the figure, cut at the figure: what comes before it in that section. */
const sectionBefore = (html: string, figure: string) => {
  const at = html.indexOf(figure)
  return html.slice(html.lastIndexOf('<section', at), at)
}

describe('the guide page draws the garment, still first, 3D after the first movement', () => {
  for (const [path, heading, slug] of LIVE_NAMED_BY) {
    for (const locale of ['en', 'ru'] as const) {
      it(`${locale === 'ru' ? '/ru' : ''}${path}: one garment, ${slug}, under "${heading}"`, () => {
        const html = page(path, locale, [card(slug)])
        const found = figures(html)
        expect(found).toHaveLength(1)
        const figure = found[0] ?? ''
        expect(figure).toContain(`data-guide-live="${slug}"`)
        // Under that section's own heading, in the language of the page.
        const index = guideAt(path).sections.findIndex((entry) => entry.heading === heading)
        const shownHeading = (locale === 'ru' ? guideAtRu(path) : guideAt(path)).sections[index]
          ?.heading
        expect(sectionBefore(html, figure)).toContain(
          (shownHeading ?? '').split(/\s/)[0] ?? 'missing',
        )
        // The still is drawn by the server, lazily; the 3D layer waits, and holds no model yet.
        expect(figure).toMatch(/<img[^>]*loading="lazy"/)
        expect(figure).toContain('data-hero-garment="waiting"')
        expect(html).not.toContain('<model-viewer')
        expect(html).not.toContain('live-garment')
        // The caption links the garment's own page, in the page's language.
        expect(figure).toContain(`href="${locale === 'ru' ? '/ru' : ''}/products/${slug}/petrol"`)
      })
    }
  }

  it('a garment with no model keeps its still and no 3D layer', () => {
    const [path, , slug] = LIVE_NAMED_BY[1]
    const figure = figures(page(path, 'en', [card(slug, { model: null })]))[0] ?? ''
    expect(figure).toContain('<img')
    expect(figure).not.toContain('data-hero-garment')
  })

  it('a garment the catalogue no longer holds, or one with no picture, draws nothing', () => {
    const [path, , slug] = LIVE_NAMED_BY[0]
    expect(figures(page(path, 'en', []))).toEqual([])
    expect(figures(page(path, 'en', [card(slug, { posterUrl: null })]))).toEqual([])
  })

  /*
   * CI's database holds no r-afp, and the section still opened a heading column with nothing in it,
   * which `e2e/guides.spec.ts` read as a photo with no picture (10 Dec 2026, all three engines). With
   * the garment missing the section is a plain one: no more `spread__head` than the guide's photos.
   */
  it('a section whose garment is missing is laid out as a plain section', () => {
    const [path, , slug] = LIVE_NAMED_BY[0]
    const heads = (html: string) => (html.match(/class="spread__head"/g) ?? []).length
    const withGarment = heads(page(path, 'en', [card(slug)]))
    expect(heads(page(path, 'en', []))).toBe(withGarment - 1)
    expect(heads(page(path, 'en', [card(slug, { posterUrl: null })]))).toBe(withGarment - 1)
  })

  it('localizes the poster alt text on Russian guides and keeps card.posterAlt on English guides', () => {
    const [path, , slug] = LIVE_NAMED_BY[0]
    const renderCard = card(slug, {
      productName: 'X-MILO PRO',
      posterAlt: 'Studio render: X-MILO PRO in Petrol',
      colours: [
        {
          slug: 'petrol',
          name: 'Petrol',
          swatch: '#123456',
          image: {
            url: `https://media.wear-run.com/${slug}-render.webp`,
            alt: 'Studio render: X-MILO PRO in Petrol',
            kind: 'render',
          },
        },
      ],
    })
    const ruRenderFigure = figures(page(path, 'ru', [renderCard]))[0] ?? ''
    expect(ruRenderFigure).toContain('alt="X-MILO PRO, расцветка Petrol: студийный рендер"')
    expect(ruRenderFigure).not.toContain('Studio render:')

    const posterCard = card(slug, {
      productName: 'X-MILO PRO',
      posterAlt: 'X-MILO PRO in Petrol',
      colours: [
        {
          slug: 'petrol',
          name: 'Petrol',
          swatch: '#123456',
          image: {
            url: `https://media.wear-run.com/${slug}-poster.webp`,
            alt: 'X-MILO PRO in Petrol',
            kind: 'poster',
          },
        },
      ],
    })
    expect(figures(page(path, 'ru', [posterCard]))[0] ?? '').toContain(
      'alt="X-MILO PRO, расцветка Petrol"',
    )

    // Falls back to colourNames[0] when colours is empty.
    const namesOnlyCard = card(slug, {
      productName: 'X-MILO PRO',
      colours: [],
      colourNames: ['Petrol'],
    })
    expect(figures(page(path, 'ru', [namesOnlyCard]))[0] ?? '').toContain(
      'alt="X-MILO PRO, расцветка Petrol"',
    )

    // Falls back cleanly to productName when both colours and colourNames are empty.
    const bareCard = card(slug, {
      productName: 'X-MILO PRO',
      colours: [],
      colourNames: [],
    })
    expect(figures(page(path, 'ru', [bareCard]))[0] ?? '').toContain('alt="X-MILO PRO"')

    // NEGATIVE CONTROL: English guide keeps raw card.posterAlt.
    expect(figures(page(path, 'en', [renderCard]))[0] ?? '').toContain(
      'alt="Studio render: X-MILO PRO in Petrol"',
    )
  })

  it('reuses canonical RU_PROOF_WORDS.turnIn3d in HeroGarment instead of hardcoded Russian CTA', () => {
    const heroSource = readFileSync(join(SRC, 'components/site/HeroGarment.tsx'), 'utf8')
    expect(heroSource).toContain('RU_PROOF_WORDS.turnIn3d')
    expect(heroSource).not.toContain('Покрутить в 3D')
  })
})

/*
 * ⚠️ NO 3D CODE IN A GUIDE'S OWN SCRIPT. The walk over every static import from the guide routes
 * lives in `staticImports.testkit.ts`, shared with the case studies' test since 11 Dec 2026.
 */
describe('no 3D code reaches a guide before the first movement', () => {
  const routes = LIVE_NAMED_BY.flatMap(([path]) => [
    join(SRC, 'app/(frontend)', path, 'page.tsx'),
    join(SRC, 'app/(ru)/ru', path, 'page.tsx'),
  ])

  for (const route of routes) {
    it(`${route.slice(SRC.length + 1)} imports neither LiveGarment nor model-viewer`, () => {
      expect(existsSync(route)).toBe(true)
      expect(reachesForbidden(route)).toEqual([])
    })
  }

  // NEGATIVE CONTROL, run both ways: the same walk over the real files, with one planted static
  // import of `LiveGarment` in the guide's 3D figure, finds it; the import the buyer pages use
  // (`lazy(() => import('./LiveGarment'))`) is not a static import and is not followed.
  it('sees a planted static import, and does not follow a lazy one', () => {
    const figure = join(SRC, 'components/site/GuideLiveGarment.tsx')
    const planted = (file: string) =>
      file === figure
        ? `import { LiveGarment } from './LiveGarment'\n${readFileSync(file, 'utf8')}`
        : readFileSync(file, 'utf8')
    expect(reachesForbidden(routes[0] ?? '', planted).join('\n')).toContain(
      'components/site/GuideLiveGarment.tsx > components/site/LiveGarment.tsx',
    )
    expect(staticImports("const L = lazy(() =>\n  import('./LiveGarment'))")).toEqual([])
    expect(
      staticImports("import {\n  a,\n  b,\n} from './x'\nimport type { T } from './y'"),
    ).toEqual(['./x'])
  })
})
