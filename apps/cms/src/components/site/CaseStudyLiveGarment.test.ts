import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CaseStudyView } from '../../lib/caseStudyPublic'
import type { CardColour, LiveModel, ProductCard } from '../../lib/projectPublic'
import { caseStudyRenders } from '../../lib/caseStudyRenders'
import { CaseStudyPage } from './CaseStudyPage'
import { reachesForbidden, SRC } from './staticImports.testkit'

/**
 * The case studies' live 3D garment (owner, 11 Dec 2026: "Both", the AQL diagram and 3D on the case
 * studies): the first related garment with a studio render turns in 3D over that render, exactly as
 * the guides' garment does (`GuideLiveGarment.test.ts`, 10 Dec).
 *
 * What would have to break for these to fail, each the way production would fail:
 *   - a case study that stops drawing the 3D garment, or draws it on more than one render;
 *   - the 3D drawn by the server, or inside the render's link (a drag would follow the link, and
 *     "Turn it in 3D" would be a button inside a link);
 *   - a garment the catalogue does not hold opening an empty column, or carrying the 3D (CI's
 *     database holds none of these garments: #643's first CI run failed on a missing r-afp);
 *   - the 3D arriving in another colour than the still it is laid over;
 *   - 3D code reaching the case study's page before the visitor moves (a static import).
 */

const model = (slug: string, variants: Record<string, string> = {}): LiveModel => ({
  url: `https://media.wear-run.com/${slug}-2026-09-28-optimized.glb`,
  variantId: 'Colorway 1',
  variants,
  camera: { orbit: '0deg 82deg 105%', target: 'auto auto auto', fieldOfView: '30deg' },
})

const colour = (garment: string, slug: string, kind: 'render' | 'poster'): CardColour => ({
  slug,
  name: slug,
  swatch: null,
  image: {
    url: `https://media.wear-run.com/${garment}-${slug}-${kind}.webp`,
    alt: `${kind} ${garment} ${slug}`,
    kind,
  },
})

/** A catalogue card with a render in its default colour and a model, as all five are live. */
const card = (slug: string, defaultColour: string, over: Partial<ProductCard> = {}): ProductCard =>
  ({
    slug,
    productName: slug.toUpperCase(),
    defaultColourSlug: defaultColour,
    colours: [colour(slug, defaultColour, 'render')],
    model: model(slug, { [defaultColour]: 'Colorway 1' }),
    ...over,
  }) as unknown as ProductCard

const study = (
  slug: string,
  garments: ReadonlyArray<readonly [string, string]>,
): CaseStudyView => ({
  slug,
  path: `/case-studies/${slug}`,
  title: slug,
  description: '',
  publishedAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-10T09:00:00.000Z',
  facts: [],
  story: [],
  clientName: null,
  quote: null,
  images: [],
  share: null,
  garments: garments.map(([garment, colourSlug]) => ({
    name: garment.toUpperCase(),
    href: `/products/${garment}/${colourSlug}`,
    slug: garment,
  })),
})

/*
 * The two case studies as published on 11 Dec 2026: their garments in the CMS's order and each
 * garment's default colour, read from the live pages' render links and from
 * `GET /api/public/viewer/<slug>` on cms.wear-run.help (all five single-GLB, with a model).
 */
const CASE_STUDIES = [
  [
    'dutch-sports-club-team-kits-and-windbreakers',
    [
      ['r-vpj', 'blue'],
      ['r-cvn', 'plum'],
      ['r-atw', 'turquoise'],
    ],
    'r-vpj',
  ],
  [
    'us-activewear-brand-hoodies-and-t-shirts',
    [
      ['r-cch', 'olive'],
      ['r-xmc', 'lilac'],
    ],
    'r-cch',
  ],
] as const

const draw = (view: CaseStudyView, cards: readonly ProductCard[]) =>
  renderToStaticMarkup(createElement(CaseStudyPage, { study: view, cards }))

/** Each render's `<li>`, as markup. */
const items = (html: string) =>
  html.match(/<li\b[^>]*>(?:(?!<\/li>)[\s\S])*?class="case-renders__link"[\s\S]*?<\/li>/g) ?? []

/** The slug of every render that turns in 3D. */
const turning = (html: string) =>
  [...html.matchAll(/data-case-live="([^"]+)"/g)].map((match) => match[1])

describe('each case study turns its first garment in 3D over its render (owner, 2026-12-11)', () => {
  for (const [slug, garments, expected] of CASE_STUDIES) {
    it(`${slug}: ${expected} turns, and only it`, () => {
      const cards = garments.map(([garment, colourSlug]) => card(garment, colourSlug))
      const html = draw(study(slug, garments), cards)
      expect(turning(html)).toEqual([expected])
      const drawn = items(html)
      expect(drawn).toHaveLength(garments.length)
      const live = drawn.find((item) => item.includes(`data-case-live="${expected}"`)) ?? ''
      // The still is the render, drawn by the server, lazily; the 3D layer waits for the first
      // movement and holds no model yet.
      expect(live).toMatch(/<img[^>]*loading="lazy"/)
      expect(live).toContain(`${expected}-${garments[0]?.[1]}-render.webp`)
      expect(live).toContain('data-hero-garment="waiting"')
      expect(html.match(/data-hero-garment=/g)).toHaveLength(1)
      expect(html).not.toContain('<model-viewer')
      expect(html).not.toContain('live-garment')
      // Outside the render's link: the link closes before the 3D layer opens.
      const link = live.slice(live.indexOf('<a '), live.indexOf('</a>'))
      expect(link).not.toContain('hero-garment')
      expect(live.indexOf('</a>')).toBeLessThan(live.indexOf('case-renders__live'))
    })
  }

  it('the 3D arrives in the render’s colour: another colour’s variant, else not on that garment', () => {
    const garments = [
      ['r-vpj', 'blue'],
      ['r-cvn', 'plum'],
    ] as const
    // r-vpj's default colour has no render; its magenta one does.
    const magentaOnly = (variants: Record<string, string>) =>
      card('r-vpj', 'blue', {
        colours: [colour('r-vpj', 'blue', 'poster'), colour('r-vpj', 'magenta', 'render')],
        model: model('r-vpj', variants),
      })
    const inOneGlb = caseStudyRenders(study('s', garments).garments, [
      magentaOnly({ blue: 'Colorway 1', magenta: 'Colorway 2' }),
      card('r-cvn', 'plum'),
    ])
    expect(inOneGlb.map((render) => render.model?.variantId ?? null)).toEqual(['Colorway 2', null])
    // A colour that is another file (no variant to switch to): the next garment turns instead.
    const perColourFile = caseStudyRenders(study('s', garments).garments, [
      magentaOnly({}),
      card('r-cvn', 'plum'),
    ])
    expect(perColourFile.map((render) => (render.model ? render.slug : null))).toEqual([
      null,
      'r-cvn',
    ])
  })
})

describe('a garment the catalogue does not hold leaves the page as it was', () => {
  const [slug, garments] = CASE_STUDIES[0]
  const view = study(slug, garments)
  const all = garments.map(([garment, colourSlug]) => card(garment, colourSlug))

  it('no catalogue at all: no renders, no note, no 3D', () => {
    for (const html of [
      draw(view, []),
      renderToStaticMarkup(createElement(CaseStudyPage, { study: view })),
    ]) {
      expect(html).not.toContain('case-renders')
      expect(html).not.toContain('data-hero-garment')
      expect(html).not.toContain('data-case-live')
    }
  })

  /*
   * The first garment missing (CI's database, or a garment unpublished): no column for it, empty
   * or otherwise, and every column drawn holds a picture. The 3D moves to the first garment the
   * catalogue does hold, as one of the case study's garments.
   */
  it('the first garment missing: no column for it, none empty, the 3D on the next', () => {
    const html = draw(view, all.slice(1))
    const drawn = items(html)
    expect(drawn).toHaveLength(garments.length - 1)
    for (const item of drawn)
      expect(item).toMatch(/<img[^>]*\bsrc="[^"]*media\.wear-run\.com\/r-[^"]*-render\.webp"/)
    // The garment links below the renders still list it (`LinkList`); its render is not drawn.
    expect(drawn.join('')).not.toContain('/products/r-vpj/')
    expect(turning(html)).toEqual(['r-cvn'])
  })

  it('a garment with a render and no model is a plain render, and nothing turns', () => {
    const html = draw(
      view,
      all.map((entry) => ({ ...entry, model: null })),
    )
    expect(items(html)).toHaveLength(garments.length)
    expect(html).not.toContain('data-hero-garment')
    expect(html).not.toContain('data-case-live')
    expect(html).not.toContain('case-renders__item--live')
  })
})

describe('no 3D code reaches a case study before the first movement', () => {
  const route = join(SRC, 'app/(frontend)/case-studies/[slug]/page.tsx')

  it('case-studies/[slug]/page.tsx imports neither LiveGarment nor model-viewer', () => {
    expect(existsSync(route)).toBe(true)
    expect(reachesForbidden(route)).toEqual([])
  })

  // NEGATIVE CONTROL, run both ways: the same walk over the real files, with one planted static
  // import of `LiveGarment` in the case study's page, finds it through the route.
  it('sees a static import planted in CaseStudyPage.tsx', () => {
    const page = join(SRC, 'components/site/CaseStudyPage.tsx')
    const planted = (file: string) =>
      file === page
        ? `import { LiveGarment } from './LiveGarment'\n${readFileSync(file, 'utf8')}`
        : readFileSync(file, 'utf8')
    expect(reachesForbidden(route, planted).join('\n')).toContain(
      'components/site/CaseStudyPage.tsx > components/site/LiveGarment.tsx',
    )
  })
})

/**
 * On a phone the turning garment takes the whole row (owner, 11 Dec 2026, after the live check at
 * 390px: 163px wide, the "Drag to turn" pill over its lower third). What would break it: the rule
 * dropped, moved out of the phone query, or narrowed to one column again.
 */
describe('the case-study 3D garment on a phone', () => {
  const css = readFileSync(join(SRC, 'app/(frontend)/editorial.css'), 'utf8')
  /** Every `@media (max-width: 559px)` block's body, braces balanced. */
  const phoneBlocks = (sheet: string) => {
    const blocks: string[] = []
    for (const match of sheet.matchAll(/@media \(max-width: 559px\)\s*\{/g)) {
      let depth = 1
      let at = (match.index ?? 0) + match[0].length
      const start = at
      while (depth > 0 && at < sheet.length) {
        if (sheet[at] === '{') depth++
        if (sheet[at] === '}') depth--
        at++
      }
      blocks.push(sheet.slice(start, at - 1))
    }
    return blocks
  }
  const spansRow = (sheet: string) =>
    phoneBlocks(sheet).some((block) =>
      /\.case-renders__item--live\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/.test(block),
    )

  it('spans the whole row below 560px', () => {
    expect(spansRow(css)).toBe(true)
  })

  // NEGATIVE CONTROL, run both ways: the same reader, with the rule taken out, says it is gone.
  it('sees the rule go when it is removed', () => {
    expect(spansRow(css.replace(/grid-column:\s*1\s*\/\s*-1;/g, ''))).toBe(false)
  })
})
