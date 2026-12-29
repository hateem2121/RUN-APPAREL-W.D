import { faqTopicAt, faqTopicForGuide } from '../../lib/faqs'
import { GLOSSARY_INDEX } from '../../lib/glossary'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stripUntilStable } from '../../../../../scripts/strip-until-stable.mjs'
import { describe, expect, it, vi } from 'vitest'
import { FAMILY_PAGES } from '../../lib/familyPages'
import { FAMILY_PAGES_RU } from '../../lib/familyPages.ru'
import { FACTORY_PHOTOS, factoryPhotoWidths, wholePhoto } from '../../lib/factoryPhotos'
import { ruPhoto } from '../../lib/factoryPhotos.ru'
import {
  type Guide,
  GUIDES,
  GUIDES_INDEX,
  guideAt,
  guideLegalDate,
  legalLine,
  READ_NEXT,
  READ_NEXT_PAGE,
} from '../../lib/guides'
import { LIBRARY_GUIDES_RU } from '../../lib/guideLibrary.ru'
import { recommendedTemplateFor } from '../../lib/guideTopics'
import { GUIDES_RU } from '../../lib/guides.ru'
import { faqTopicTitleRu, GLOSSARY_TITLE_RU, guideAtRu, legalLineRu } from '../../lib/i18n/ruNames'
import { toolJumpLabel } from '../../lib/guideTools'
import { TEMPLATE_CATALOG, TEMPLATE_IDS } from '../../lib/templateCatalog'
import { TEMPLATE_NAMES_RU } from '../../lib/templateRequest.ru'
import { FALLBACK_SITE_SETTINGS, type ProductCard } from '../../lib/projectPublic'
import { HALF_COLUMN_SIZES } from './FactoryFigure'
import { FamilyLanding } from './FamilyLanding'
import {
  Block,
  blockKey,
  FIT_FROM_LETTERS,
  fitLetters,
  garmentPreview,
  GuidePage,
  guideClosingContext,
  guideTemplateId,
  guideToolId,
  isShortToken,
  isWideTable,
  LinkedWords,
  longestWord,
  MID_GUIDE_MIN_SECTIONS,
  midGuideAfterIndex,
  sectionIds,
  WholeWords,
  wordEm,
} from './GuidePage'

// Drawn directly here: `renderToStaticMarkup` cannot wait for a block that is a file of its own, as
// Next's server does (GuideInteractive.tsx). The browser tests read the built page.
vi.mock('./GuideInteractive', async () => ({
  ...(await import('./GuideTools')),
  ...(await import('./TemplateDownload')),
}))

/**
 * Polish X22 (audit of 3 October 2026): the guides were walls of text. What a visitor is given,
 * read as HTML: the printing guide's table, a factory photo beside the words that name it, and the
 * links at the end in two labelled groups instead of one cloud of chips under the quote button.
 *
 * The drawn half (a 320px phone, the photo in the left half on a computer, the groups side by side)
 * is `e2e/guides.spec.ts`.
 */

const render = (guide: Guide, cards: readonly ProductCard[] = []) =>
  renderToStaticMarkup(createElement(GuidePage, { guide, cards }))

/** Markup text as a reader gets it: React escapes "&" and the apostrophe. */
const text = (html: string) =>
  stripUntilStable(html, /<[^>]*>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim()

/** The `<section>` whose `<h2>` is `heading`, as markup. */
function sectionOf(html: string, heading: string): string {
  const found = [...html.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].find((match) =>
    text(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(match[1] ?? '')?.[1] ?? '').startsWith(heading),
  )
  if (!found) throw new Error(`no section headed "${heading}"`)
  return found[1] ?? ''
}

describe('the printing guide’s table is a real table (polish X22)', () => {
  const guide = guideAt('/guides/garment-printing-methods')
  const section = sectionOf(render(guide), 'Which method for your garment')
  const block = guide.sections
    .flatMap((entry) => entry.blocks)
    .find((entry) => entry.kind === 'table')

  /** Everything wrong with a table's markup, as sentences. */
  function problemsWith(html: string): string[] {
    if (block?.kind !== 'table') return ['the guide has no table']
    const problems: string[] = []
    const table = /<table\b[^>]*>([\s\S]*?)<\/table>/.exec(html)?.[1]
    if (!table) return ['no <table>']
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(table)?.[1]
    if (caption === undefined || text(caption) !== block.caption) problems.push('no caption')
    const columns = [...table.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((match) =>
      text(match[1] ?? ''),
    )
    if (columns.join(' | ') !== block.columns.join(' | ')) {
      problems.push(`column headers "${columns.join(' | ')}"`)
    }
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((match) => match[1] ?? '')
      .filter((row) => !row.includes('scope="col"'))
    if (rows.length !== block.rows.length) {
      problems.push(`${rows.length} body rows for ${block.rows.length}`)
    }
    for (const [index, row] of rows.entries()) {
      const head = /<th scope="row"[^>]*>([\s\S]*?)<\/th>/.exec(row)?.[1]
      const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((match) =>
        text(match[1] ?? ''),
      )
      const wanted = block.rows[index] ?? []
      if (head === undefined) problems.push(`row ${index + 1} has no row header`)
      else if (text(head) !== wanted[0]) problems.push(`row ${index + 1} is "${text(head)}"`)
      if (cells.join(' | ') !== wanted.slice(1).join(' | ')) {
        problems.push(`row ${index + 1}'s cells are "${cells.join(' | ')}"`)
      }
    }
    return problems
  }

  it('has a caption, a header per column, a row header per method, and the cells in order', () => {
    expect(problemsWith(section)).toEqual([])
  })

  // NEGATIVE CONTROL: the page before X22 (a paragraph), headers without `scope`, and a table
  // with no caption are each named.
  it('sees a missing table, a header without scope and a missing caption', () => {
    expect(problemsWith('<p>It depends on the fabric.</p>')).toEqual(['no <table>'])
    expect(problemsWith(section.replace(/ scope="(?:row|col)"/g, ''))).toContain(
      'row 1 has no row header',
    )
    expect(problemsWith(section.replace(/<caption\b[\s\S]*?<\/caption>/, ''))).toContain(
      'no caption',
    )
  })
})

describe('a factory photo beside the words that name it (polish X22)', () => {
  for (const guide of GUIDES) {
    for (const section of guide.sections.filter((entry) => entry.photo)) {
      it(`${guide.path}: "${section.heading}" draws ${section.photo} under its heading`, () => {
        const html = sectionOf(render(guide), section.heading)
        const photo = FACTORY_PHOTOS.find((entry) => entry.slug === section.photo)
        if (!photo) throw new Error(`no factory photo "${section.photo}"`)
        // In the heading's half, so the words keep the other half (`.spread`).
        const head = /<div class="spread__head">([\s\S]*?)<\/div><div class="spread__body">/.exec(
          html,
        )?.[1]
        expect(head, 'the photo is not in the heading’s half').toMatch(/<h2\b[\s\S]*<figure\b/)
        const img = /<img\b[^>]*>/.exec(head ?? '')?.[0] ?? ''
        // Every width the photo has, the larger ones for sharp screens included (polish X16).
        const widths = factoryPhotoWidths(photo)
        expect(widths.length, 'no widths for the photo').toBeGreaterThanOrEqual(2)
        expect(img).toContain(`alt="${photo.alt}"`)
        expect(img).toContain(`src="/factory/${photo.slug}-${widths[0]}.webp"`)
        expect(img).toContain(
          `srcSet="${widths.map((width) => `/factory/${photo.slug}-${width}.webp ${width}w`).join(', ')}"`,
        )
        // The heading's half is `.about`'s half: the same grid, the same 64px gap (site.css).
        expect(img).toContain(`sizes="${HALF_COLUMN_SIZES}"`)
        expect(img).toMatch(/ width="\d+" height="\d+"/)
        // Lazy, every one, the first section's included (2026-11-24; the describe below says why).
        expect(img).toContain('loading="lazy"')
        // No label under the photo (the owner, 2026-10-05: "remove all the image names"), except an AI
        // picture's disclosure (owner, 2026-12-10), which must be there and say only that.
        if (photo.aiLabel)
          expect(head).toContain(
            `<figcaption class="photo-figure__ai">${photo.aiLabel}</figcaption>`,
          )
        else expect(head, 'the photo carries a label').not.toMatch(/<figcaption\b/)
        expect(head).not.toContain(`>${photo.caption}<`)
      })
    }
  }

  it('draws no photo in a section that names none', () => {
    const guide = guideAt('/guides/3d-garment-reference')
    expect(render(guide)).not.toContain('photo-figure')
  })
})

/**
 * A page's first-screen picture is not lazy (web.dev "Optimize Largest Contentful Paint", updated
 * 31 Mar 2025: "Never lazy-load your LCP image"; `fetchpriority="high"` on that one image only).
 * On a guide that is the photo of its FIRST section; every photo further down stays lazy, and a
 * second high-priority image would take bandwidth from the first.
 */
describe('no guide photo is fetched early (2026-11-24; one was, 2026-10-24)', () => {
  /*
   * ⚠️ THE FIRST SPREAD IS NO LONGER ON THE FIRST SCREEN. Since "On this page" joined the hero
   * (2026-11-24) the hero measured 953 to 1,226px tall on a 390x844 phone and 989 to 1,385px at
   * 1440x900 on the local build, so a first section's photo starts below the fold, and fetching it
   * eager and high took bandwidth from the fonts for a picture nobody had reached. Measured live on
   * 23 Nov, three runs each: the three guides whose first spread has a photo had the photo as their
   * largest paint at a median 2.0 to 2.8 s, where the guides without one read 0.9 to 1.3 s. Every
   * guide photo is lazy now; the browser still fetches one as the reader nears it.
   */
  /** Every factory figure's `<img>` on the page, as its loading and priority attributes. */
  const figuresIn = (html: string) =>
    [...html.matchAll(/<img\b[^>]*class="photo-figure__img[^>]*>/g)].map((match) => ({
      loading: /\bloading="([^"]*)"/.exec(match[0])?.[1],
      priority: /\bfetchpriority="([^"]*)"/i.exec(match[0])?.[1],
    }))

  /** Everything wrong with a guide's photo loading, as sentences. */
  function problemsWith(html: string): string[] {
    return figuresIn(html).flatMap((figure, index) =>
      figure.loading === 'lazy' && !figure.priority
        ? []
        : [`figure ${index + 1} is loading=${figure.loading} priority=${figure.priority}`],
    )
  }

  const withPhotos = GUIDES.filter((guide) => guide.sections.some((section) => section.photo))

  it('has the guides with photos to look at', () => {
    expect(withPhotos.map((guide) => guide.path)).toEqual([
      '/guides/minimum-order-and-samples',
      '/guides/garment-printing-methods',
      '/guides/sportswear-fabrics-and-weights',
      '/guides/private-label-packaging',
      '/guides/shipping-and-import-duties',
      '/guides/cost-to-start-an-activewear-brand',
      // Five of the six guides given a photo on 10 Dec 2026 (the trims guide's is a section background).
      '/guides/pakistan-vs-china-vs-turkey',
      '/guides/how-we-write-our-guides',
      '/guides/sportswear-fibers',
      '/guides/sportswear-pattern-making',
      '/guides/dyeing-and-color-matching',
      '/guides/garment-cutting',
      '/guides/sportswear-compliance-by-market',
      '/guides/apparel-manufacturing-machinery',
      '/guides/apparel-design-software',
      '/guides/how-to-order-team-kits',
      '/guides/apparel-manufacturing-technology',
      '/guides/tech-pack-template',
      '/guides/aql-inspection',
      '/guides/fabric-and-garment-testing',
    ])
  })

  for (const guide of withPhotos) {
    it(`${guide.path}: every photo is lazy, none high priority`, () => {
      const html = render(guide)
      expect(figuresIn(html).length, 'no figures were found, so nothing was measured').toBe(
        guide.sections.filter((section) => section.photo).length,
      )
      expect(problemsWith(html)).toEqual([])
      // And React hoists no preload for a guide photo.
      expect(html).not.toMatch(/<link\b[^>]*rel="preload"[^>]*as="image"/)
    })
  }

  // NEGATIVE CONTROL, run both ways: the good page is clean, then an eager photo and a
  // high-priority photo are each named. Each plant is asserted to have landed first.
  it('sees an eager photo and a high-priority photo', () => {
    const html = render(guideAt('/guides/minimum-order-and-samples'))
    expect(figuresIn(html)).toHaveLength(1)
    expect(problemsWith(html)).toEqual([])
    const inImg = (page: string, edit: (img: string) => string) =>
      page.replace(/<img\b[^>]*photo-figure__img[^>]*>/, edit)
    const eager = inImg(html, (img) => img.replace('loading="lazy"', 'loading="eager"'))
    expect(eager, 'the planted eager photo did not land').not.toBe(html)
    expect(problemsWith(eager)).toEqual(['figure 1 is loading=eager priority=undefined'])
    const high = inImg(html, (img) =>
      img.replace('loading="lazy"', 'loading="lazy" fetchPriority="high"'),
    )
    expect(high, 'the planted priority did not land').not.toBe(html)
    expect(problemsWith(high)).toEqual(['figure 1 is loading=lazy priority=high'])
  })
})

/**
 * The links at the end of a guide (polish X22). The audit: "links to other guides and to product
 * families sit together in one cloud of 12 small 'filter' chips under the quote button". Now two
 * groups, each with its own heading, and every link that was there before is still there. A third,
 * "Answers" (the guide's FAQ topic, all the questions, the glossary), joined on 2026-10-07.
 */
describe('the end of a guide: three labelled groups, every link kept (polish X22, Task 3.4)', () => {
  const familyPaths = FAMILY_PAGES.map((page) => page.path)

  /** The `<nav>` named "More to read", its group headings, and each group's link targets. */
  function endOf(html: string) {
    const nav = /<nav class="see-also" aria-labelledby="more-to-read">([\s\S]*?)<\/nav>/.exec(
      html,
    )?.[1]
    if (!nav) return null
    const groups = [...nav.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)<\/ul>/g)].map(
      (match) => ({
        title: text(match[1] ?? ''),
        hrefs: [...(match[2] ?? '').matchAll(/href="([^"]*)"/g)].map((href) => href[1] ?? ''),
      }),
    )
    return { groups, chips: /filter-chip/.test(nav), all: [...nav.matchAll(/href="/g)].length }
  }

  /** Everything wrong with one guide's end links, as sentences. */
  function problemsWith(guide: Guide, html: string): string[] {
    const end = endOf(html)
    if (!end) return ['no "More to read" navigation']
    const problems: string[] = []
    if (end.chips) problems.push('still drawn as filter chips')
    const titles = end.groups.map((group) => group.title)
    if (titles.join(' | ') !== 'Read next | What we make | Answers') {
      problems.push(`groups "${titles.join(' | ')}"`)
    }
    // 2–3 guides with reasons, then all of them (owner, 2026-10-08), where every guide was listed;
    // a buyer page first where `READ_NEXT_PAGE` names one (owner, 2026-11-15).
    const lead = READ_NEXT_PAGE[guide.path]
    const guides = [...(lead ? [lead] : []), ...(READ_NEXT[guide.path] ?? []), GUIDES_INDEX.path]
    if (end.groups[0]?.hrefs.join(' ') !== guides.join(' ')) {
      problems.push(`the guides group links ${end.groups[0]?.hrefs.join(' ')}`)
    }
    if (end.groups[1]?.hrefs.join(' ') !== familyPaths.join(' ')) {
      problems.push(`the families group links ${end.groups[1]?.hrefs.join(' ')}`)
    }
    const answers = [faqTopicForGuide(guide.path) ?? '(no topic)', '/faq', '/glossary']
    if (end.groups[2]?.hrefs.join(' ') !== answers.join(' ')) {
      problems.push(`the answers group links ${end.groups[2]?.hrefs.join(' ')}`)
    }
    if (end.all !== guides.length + familyPaths.length + answers.length) {
      problems.push(
        `${end.all} links where ${guides.length + familyPaths.length + answers.length} were`,
      )
    }
    return problems
  }

  for (const guide of GUIDES) {
    it(`${guide.path}: the other guides and the families, each under its heading`, () => {
      expect(familyPaths.length, 'no family pages to look for').toBeGreaterThan(0)
      expect(problemsWith(guide, render(guide))).toEqual([])
    })
  }

  // NEGATIVE CONTROL: the end of a guide before X22, one row of chips under one title,
  // and dropping a productLine page from "What we make".
  it('sees the old chip cloud and a missing productLine page in What we make', () => {
    const guide = guideAt('/guides/garment-printing-methods')
    const old = `<nav class="see-also" aria-labelledby="more-to-read"><p class="subhead" id="more-to-read">More to read</p><div class="filter-bar filter-bar--titles">${[
      ...GUIDES.filter((entry) => entry.path !== guide.path).map((entry) => entry.path),
      GUIDES_INDEX.path,
      ...familyPaths,
    ]
      .map((path) => `<a class="filter-chip" href="${path}">x</a>`)
      .join('')}</div></nav>`
    const problems = problemsWith(guide, old)
    expect(problems).toContain('still drawn as filter chips')
    expect(problems).toContain('groups ""')

    const rendered = render(guide)
    expect(problemsWith(guide, rendered)).toEqual([])
    const withoutBall = rendered.replace(
      /<li><a href="\/custom-soccer-ball-manufacturer">[^<]*<\/a><\/li>/,
      '',
    )
    expect(withoutBall, 'the planted missing productLine page did not land').not.toBe(rendered)
    expect(problemsWith(guide, withoutBall).some((p) => p.startsWith('the families group'))).toBe(
      true,
    )
  })
})

/**
 * 2026-10-08: each "Read next" guide carries its own approved description as the reason, and the
 * 3D, printing and fabrics guides link reference garments from the live catalogue, by plain
 * anchors to each garment's default colour; a garment the catalogue does not hold is left out.
 */
describe('read-next reasons and reference garments (2026-10-08)', () => {
  const card = (slug: string, over: Partial<ProductCard> = {}): ProductCard =>
    ({
      slug,
      productName: `NAME ${slug}`,
      productCode: slug.toUpperCase(),
      category: 'Sportswear',
      garmentType: `Type ${slug}`,
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug: 'wine',
      colourNames: ['Wine'],
      colours: [],
      updatedAt: null,
      ...over,
    }) as ProductCard

  /*
   * The soccer-ball page had 2 links from the whole site (Screaming Frog, 2026-11-15), because every
   * site-wide list is built from the five families and that page is a product line. The owner
   * approved it first under the soccer guide's "Read next", in its own heading's words, with its own
   * description as the reason (2026-11-15), so the link adds no new claim.
   */
  it('puts the soccer-ball page first under the soccer guide’s Read next, in its own words', () => {
    const html = render(guideAt('/guides/how-soccer-balls-are-made'))
    expect(html).toContain('"@type":"HowTo"')
    expect(html).toContain('"@type":"HowToStep"')
    const group = /<h3\b[^>]*id="read-next"[^>]*>[\s\S]*?<\/h3>([\s\S]*?)<\/ul>/.exec(html)?.[1]
    const first = /<li\b[^>]*>([\s\S]*?)<\/li>/.exec(group ?? '')?.[1] ?? ''
    expect(first).toContain('href="/custom-soccer-ball-manufacturer"')
    expect(text(first)).toContain('Custom soccer balls')
    const ball = FAMILY_PAGES.find((page) => page.path === '/custom-soccer-ball-manufacturer')
    expect(ball, 'the soccer-ball page left FAMILY_PAGES').toBeDefined()
    expect(text(first)).toContain(text(ball?.description ?? '(none)'))
  })

  it('draws each read-next guide’s own description under its link', () => {
    const guide = guideAt('/guides/minimum-order-and-samples')
    const words = text(render(guide))
    for (const path of READ_NEXT[guide.path] ?? []) {
      expect(words).toContain(guideAt(path).description)
    }
  })

  it('links each pick the catalogue holds, to its default colour, with its type and what it shows', () => {
    const guide = guideAt('/guides/garment-printing-methods')
    const html = render(guide, [card('r-vpj'), card('r-au', { defaultColourSlug: 'bone' })])
    const section = sectionOf(html, 'Seen on our reference garments')
    expect(section).toContain('href="/products/r-vpj/wine"')
    expect(section).toContain('href="/products/r-au/bone"')
    expect(text(section)).toContain('Type r-vpj · Sublimation')
    // Not in the catalogue: left out, never linked dead.
    expect(section).not.toContain('r-mrp')
  })

  it('draws no garment section at all when none of its picks is in the catalogue', () => {
    const html = render(guideAt('/guides/garment-printing-methods'), [card('someone-else')])
    expect(html).not.toContain('Seen on our reference garments')
  })

  it('puts the garments right after the section the guide names', () => {
    const guide = guideAt('/guides/3d-garment-reference')
    const html = render(guide, [card('rxps'), card('r-ect'), card('r-pps')])
    const order = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => text(m[1] ?? ''))
    expect(order.indexOf('Turn one now')).toBe(order.indexOf('How to use one') + 1)
  })
})

describe('the comparison guide’s sources (2026-10-08)', () => {
  it('draws every source as a link out, with its date under it', () => {
    const guide = guideAt('/guides/pakistan-vs-china-vs-turkey')
    const section = sectionOf(render(guide), 'Sources')
    for (const source of guide.sources ?? []) {
      expect(section).toContain(`href="${source.url.replace(/&/g, '&amp;')}"`)
      expect(section).toContain(`dateTime="${source.date}"`)
    }
    expect(text(section)).toContain('Read October 8, 2026')
  })

  it('draws no Sources section on a guide that quotes none', () => {
    expect(render(guideAt('/guides/minimum-order-and-samples'))).not.toContain('>Sources<')
  })
})

/*
 * The buyer library's page parts (2026-11-06): links inside the words, the owner's legal line, wide
 * tables stacked, and headings that keep their words whole. Each with a planted case that must fail.
 */
describe('the buyer library’s page parts (2026-11-06)', () => {
  const card = (
    slug: string,
    defaultColourSlug = 'black',
    over: Partial<ProductCard> = {},
  ): ProductCard =>
    ({
      slug,
      productName: `NAME ${slug}`,
      productCode: slug.toUpperCase(),
      category: 'Sportswear',
      garmentType: `Type ${slug}`,
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug,
      colourNames: [],
      colours: [],
      updatedAt: null,
      ...over,
    }) as ProductCard

  it('links a phrase where it first appears, and leaves the words around it as they are', () => {
    const html = renderToStaticMarkup(
      createElement(LinkedWords, {
        text: 'Weight is in our fabrics guide; our fabrics guide has a table.',
        links: [{ phrase: 'our fabrics guide', href: '/guides/sportswear-fabrics-and-weights' }],
      }),
    )
    expect(html.match(/<a /g)).toHaveLength(1)
    expect(html).toContain('href="/guides/sportswear-fabrics-and-weights"')
    expect(text(html)).toBe('Weight is in our fabrics guide; our fabrics guide has a table.')
  })

  it('links a garment to its default colour from the catalogue, and draws plain words without it', () => {
    const link = { phrase: 'Apex Flex Pullover', href: '/products/r-afp' }
    const words = 'Our Apex Flex Pullover is waffle.'
    const linked = renderToStaticMarkup(
      createElement(LinkedWords, { text: words, links: [link], cards: [card('r-afp', 'stone')] }),
    )
    expect(linked).toContain('href="/products/r-afp/stone"')
    const unlinked = renderToStaticMarkup(
      createElement(LinkedWords, { text: words, links: [link] }),
    )
    expect(unlinked).not.toContain('<a ')
    expect(text(unlinked)).toBe(words)
  })

  it('links a garment to its Russian page from a Russian page (owner, 2026-11-16)', () => {
    const link = { phrase: 'Apex Flex Pullover', href: '/products/r-afp' }
    const html = renderToStaticMarkup(
      createElement(LinkedWords, {
        text: 'Our Apex Flex Pullover is waffle.',
        links: [link],
        cards: [card('r-afp', 'stone')],
        locale: 'ru',
      }),
    )
    expect(html).toContain('href="/ru/products/r-afp/stone"')
  })

  it('draws the owner’s legal line once under a guide’s title, and the fibers guide links its labels guide', () => {
    const html = render(guideAt('/guides/sportswear-compliance-by-market'))
    expect(html).toContain('class="guide-legal guide-legal--title"')
    expect(text(html)).toContain(
      'Laws and rules checked on 6 November 2026. Not legal or tax advice; confirm with your customs broker or adviser.',
    )
    // Directly under the title: after the h1, before the lede (owner, 29 Nov 2026).
    expect(html.indexOf('</h1>')).toBeLessThan(html.indexOf('guide-legal--title'))
    expect(html.indexOf('guide-legal--title')).toBeLessThan(html.indexOf('site-lede'))
    expect(render(guideAt('/guides/sportswear-fibers'))).toContain('href="/guides/clothing-labels"')
  })

  /*
   * The owner's rule of 29 Nov 2026 (it replaced his 5 Nov rule): the legal line appears once per
   * guide, and again only for a section checked on a different day. Measured on the live site that
   * day it stood 12 times on the labels guide. Every guide, in English and Russian, is drawn here.
   */
  const legalParagraphs = (html: string): string[] =>
    [...html.matchAll(/<p class="guide-legal[^"]*">([\s\S]*?)<\/p>/g)].map((match) =>
      text(match[1] ?? ''),
    )
  const repeatedLegalLines = (html: string): string[] => {
    const seen = new Map<string, number>()
    for (const line of legalParagraphs(html)) seen.set(line, (seen.get(line) ?? 0) + 1)
    return [...seen].filter(([, count]) => count > 1).map(([line]) => line)
  }
  const RU_GUIDES: readonly Guide[] = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]
  const drawn = (guide: Guide, locale: 'en' | 'ru') =>
    renderToStaticMarkup(createElement(GuidePage, { guide, cards: [], locale }))

  it('states the legal line at most once per checked date on every guide, in English and Russian', () => {
    const withTheLine = { en: 0, ru: 0 }
    for (const [locale, guides, line] of [
      ['en', GUIDES, legalLine],
      ['ru', RU_GUIDES, legalLineRu],
    ] as const) {
      for (const guide of guides) {
        const html = drawn(guide, locale)
        expect(repeatedLegalLines(html), `${locale} ${guide.path}`).toEqual([])
        const date = guideLegalDate(guide)
        if (date) {
          withTheLine[locale] += 1
          // The guide's own line is there, and it is the first one on the page.
          expect(legalParagraphs(html)[0], `${locale} ${guide.path}`).toBe(text(line(date)))
        } else {
          expect(legalParagraphs(html), `${locale} ${guide.path}`).toEqual([])
        }
      }
    }
    // Not vacuous: guides do carry the line, in both languages.
    expect(withTheLine).toEqual({ en: 12, ru: 12 })
  }, 20_000) // renders every EN + RU guide via renderToStaticMarkup: 586 ms alone, > 5 s under parallel `pnpm -r test:coverage`

  /*
   * Seen live on 25 Dec 2026: 12 Russian guides read "Проверено 5 ноября 2026 г.. Не является…",
   * because a Russian date already ends in a full stop.
   */
  it('never ends a Russian date with two full stops', () => {
    const twice = RU_GUIDES.filter((guide) => /г\.\s*\./.test(text(drawn(guide, 'ru'))))
    expect(twice.map((guide) => guide.path)).toEqual([])
    expect(legalLineRu('5 November 2026')).toBe(
      'Законы и правила проверены 5 ноября 2026 г. Это не юридическая и не налоговая консультация: уточните у своего таможенного брокера или консультанта.',
    )
  }, 20_000)

  /*
   * The same day 24 guide pages said "Checked on 5 November" over "Last checked December 25", and
   * the second is the day the words last changed. Every date now says what it stands for, in the
   * words the owner approved that day.
   */
  it('says what each date on a guide stands for', () => {
    const DATE_WORDS = {
      en: {
        guide: 'Laws and rules checked on ',
        section: 'Laws and rules in this section checked on ',
        label: 'Last updated',
      },
      ru: {
        guide: 'Законы и правила проверены ',
        section: 'Законы и правила в этом разделе проверены ',
        label: 'Обновлено',
      },
    } as const
    const inSections = { en: 0, ru: 0 }
    for (const [locale, guides] of [
      ['en', GUIDES],
      ['ru', RU_GUIDES],
    ] as const) {
      const words = DATE_WORDS[locale]
      for (const guide of guides) {
        const html = drawn(guide, locale)
        const at = `${locale} ${guide.path}`
        expect(html, at).toContain(`<dt>${words.label}</dt>`)
        expect(text(html), at).not.toMatch(/Last checked|Последняя проверка/)
        const [first, ...sections] = legalParagraphs(html)
        if (first) expect(first.startsWith(words.guide), `${at}: ${first}`).toBe(true)
        for (const line of sections) {
          inSections[locale] += 1
          expect(line.startsWith(words.section), `${at}: ${line}`).toBe(true)
        }
      }
    }
    // Not vacuous: the soccer ball sections of the shipping and compliance guides carry their own day.
    expect(inSections).toEqual({ en: 2, ru: 2 })
  }, 20_000)

  it('draws the labels guide’s line once where its sections held it many times', () => {
    const guide = guideAt('/guides/clothing-labels')
    const before = guide.sections
      .flatMap((section) => section.blocks)
      .filter((block) => block.kind === 'legal').length
    const after = legalParagraphs(drawn(guide, 'en')).length
    expect({ before, after }).toEqual({ before, after: 1 })
    expect(before).toBeGreaterThan(1)
  })

  it('keeps a section’s own line when its date differs from the guide’s, and only then', () => {
    const base = guideAt('/guides/sportswear-compliance-by-market')
    const date = guideLegalDate(base)
    const odd = '1 January 2026'
    const first = base.sections.findIndex((section) =>
      section.blocks.some((block) => block.kind === 'legal'),
    )
    const planted: Guide = {
      ...base,
      sections: base.sections.map((section, index) =>
        index === first
          ? {
              ...section,
              blocks: section.blocks.map((block) =>
                block.kind === 'legal' ? { ...block, checked: odd } : block,
              ),
            }
          : section,
      ),
    }
    expect(guideLegalDate(planted)).toBe(date)
    const lines = legalParagraphs(drawn(planted, 'en'))
    // The guide's own line, the planted one, and the ball section's (checked again 25 Dec 2026).
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain(`Laws and rules in this section checked on ${odd}.`)
    expect(repeatedLegalLines(drawn(planted, 'en'))).toEqual([])
  })

  it('takes the date most sections share, and the latest on a tie', () => {
    const at = (...dates: string[]) => ({
      sections: dates.map((checked) => ({
        heading: checked,
        blocks: [{ kind: 'legal' as const, checked }],
      })),
    })
    expect(guideLegalDate(at('5 November 2026', '6 November 2026', '6 November 2026'))).toBe(
      '6 November 2026',
    )
    expect(guideLegalDate(at('6 November 2026', '5 November 2026'))).toBe('6 November 2026')
    expect(guideLegalDate(at('5 November 2026', '6 November 2026'))).toBe('6 November 2026')
    expect(guideLegalDate({ sections: [] })).toBeNull()
  })

  it('negative control: the repeat check fails on a planted second same-date line, and passes without it', () => {
    const html = drawn(guideAt('/guides/clothing-labels'), 'en')
    expect(repeatedLegalLines(html)).toEqual([])
    const line = legalParagraphs(html)[0] ?? ''
    expect(line).not.toBe('')
    const planted = `${html}<p class="guide-legal">${line}</p>`
    expect(planted).not.toBe(html)
    expect(repeatedLegalLines(planted)).toEqual([line])
    // The Russian page is held to the same check.
    const ru = drawn(RU_GUIDES.find((g) => guideLegalDate(g)) ?? RU_GUIDES[0]!, 'ru')
    const ruLine = legalParagraphs(ru)[0] ?? ''
    expect(repeatedLegalLines(`${ru}<p class="guide-legal">${ruLine}</p>`)).toEqual([ruLine])
  })

  it('stacks every table with three or more columns', () => {
    const stacked = GUIDES.flatMap((guide) =>
      guide.sections
        .flatMap((section) => section.blocks)
        .flatMap((block) =>
          block.kind === 'table' && isWideTable(block) ? [`${guide.path}: ${block.caption}`] : [],
        ),
    )
    expect(stacked).toEqual([
      '/guides/how-a-private-label-order-works: Four order stages at a glance',
      '/guides/minimum-order-and-samples: Minimum orders and sample timing by order tier',
      '/guides/sportswear-fabrics-and-weights: The ten fabrics in GSM and ounces per square yard',
      '/guides/cost-to-start-an-activewear-brand: Inside the Excel workbook (RUN-APPAREL-costing-sheet.xlsx)',
      '/guides/pakistan-vs-china-vs-turkey: Sportswear import duties across six markets, by origin',
      '/guides/how-soccer-balls-are-made: Match ball and futsal ball limits',
      '/guides/how-soccer-balls-are-made: Ball size by age',
      '/guides/how-to-vet-a-clothing-manufacturer: What to ask for, and where to check it',
      '/guides/how-to-vet-a-clothing-manufacturer: Inside the Excel workbook (RUN-APPAREL-factory-checklist.xlsx)',
      '/guides/how-to-vet-a-clothing-manufacturer: The schemes side by side',
      '/guides/clothing-labels: What the label must carry, in five markets',
      '/guides/apparel-trims: Coil, molded plastic and metal zippers compared',
      '/guides/apparel-trims: Key trim test standards at a glance',
      '/guides/sportswear-fibers: What each fiber brings, and its cost next to polyester',
      '/guides/sportswear-fibers: The same fiber under US and EU names',
      '/guides/yarn-count-and-denier: Cotton count (Ne) in tex, decitex and denier',
      '/guides/yarn-count-and-denier: Denier in decitex and tex',
      '/guides/sportswear-pattern-making: Inside the Excel workbook (RUN-APPAREL-size-chart-template.xlsx)',
      '/guides/stitch-and-seam-types: Common stitch codes in sportswear tech packs',
      '/guides/stitch-and-seam-types: Overlock and flatlock seams in published studies',
      '/guides/dyeing-and-color-matching: Fiber, dye class and dye bath',
      '/guides/sportswear-compliance-by-market: Where each rule applies (read 6 November 2026)',
      '/guides/apparel-manufacturing-machinery: Machines on our floor, area by area',
      '/guides/apparel-design-software: Kinds of software, and the files they use',
      '/guides/how-to-order-team-kits: Soccer kit components, supply and minimums',
      '/guides/apparel-manufacturing-technology: Eight changes, what each means for your order, and where we stand',
      '/guides/tech-pack-template: Inside the Excel workbook (RUN-APPAREL-tech-pack-template.xlsx)',
      '/guides/aql-inspection: Single-sampling plan decision rule (NIST 6.2.3)',
      '/guides/aql-inspection: Defect classes under 48 CFR 46.101 and RUN APPAREL QC checklist examples',
      // C7 (held): four columns, and a guide's name in the last one is a word of 14 letters.
      '/guides/what-sportswear-buyers-ask: Inquiries that asked about each topic',
    ])
    const html = render(guideAt('/guides/sportswear-compliance-by-market'))
    expect(html).toContain('class="guide-table guide-table--stack"')
    expect(html).toContain('data-label="European Union"')
    // The fabrics guide's 3-column GSM table wraps in .guide-table-wrap with data-label and
    // explicit ARIA table roles so stacked mobile blocks keep screen reader table navigation.
    const fabrics = render(guideAt('/guides/sportswear-fabrics-and-weights'))
    expect(fabrics).toContain(
      '<div class="guide-table-wrap"><table class="guide-table guide-table--stack" role="table">',
    )
    expect(fabrics).toContain('<thead role="rowgroup"><tr role="row">')
    expect(fabrics).toContain('<th scope="col" role="columnheader">')
    expect(fabrics).toContain('<tbody role="rowgroup"><tr role="row">')
    expect(fabrics).toContain('<th scope="row" role="rowheader">')
    expect(fabrics).toContain('role="cell" data-label="GSM"')
    expect(fabrics).toContain('role="cell" data-label="Ounces per square yard"')
    // Two-column tables stay unstacked tables, with no labels and no explicit ARIA role overrides.
    const printing = render(guideAt('/guides/garment-printing-methods'))
    const printingTable = /<table\b[^>]*>[\s\S]*?<\/table>/.exec(printing)?.[0] ?? ''
    expect(printingTable).not.toBe('')
    expect(printingTable).not.toContain('guide-table--stack')
    expect(printingTable).not.toContain('data-label=')
    expect(printingTable).not.toMatch(/\brole="/)
  })

  // NEGATIVE CONTROL, run both ways: each reason to stack is seen, and a short table is left alone.
  /*
   * 10 Dec 2026: on a 320px phone the stitch guide's class table read "60" over "0", in English and
   * Russian: under 420px a cell may break anywhere (site.css), and the class column was squeezed.
   * What would have to break for this to fail: a short row heading losing its class, the class
   * spreading to headings that must still break, or the Russian twin left out.
   */
  it('keeps a short row heading such as a stitch class whole, in English and Russian', () => {
    const classes = ['100', '200', '300', '400', '500', '600']
    const ru = [...GUIDES_RU, ...LIBRARY_GUIDES_RU].find(
      (g) => g.path === '/guides/stitch-and-seam-types',
    )
    expect(ru).toBeDefined()
    for (const html of [
      render(guideAt('/guides/stitch-and-seam-types')),
      renderToStaticMarkup(
        createElement(GuidePage, { guide: ru as Guide, cards: [], locale: 'ru' }),
      ),
    ]) {
      for (const number of classes) {
        expect(html).toContain(`<th scope="row" class="guide-table__token">${number}</th>`)
      }
      // Its column heading too: once the column was only as wide as "600", «Класс» broke.
      expect(html).toMatch(/<th scope="col" class="guide-table__token">(Class|Класс)<\/th>/)
    }
    // NEGATIVE CONTROL: a heading with a space, or longer than six letters, may still break.
    expect(isShortToken('600')).toBe(true)
    expect(isShortToken('ISO 8')).toBe(false)
    expect(isShortToken('D1907/D1907M-12(2025)')).toBe(false)
    expect(isShortToken(undefined)).toBe(false)
  })

  it('stacks any table with three or more columns, and never two', () => {
    const table = (columns: string[], rows: string[][]) =>
      ({ kind: 'table', caption: 'x', columns, rows }) as const
    expect(isWideTable(table(['a', 'b', 'c'], [['x', 'y'.repeat(41), 'z']]))).toBe(true)
    expect(isWideTable(table(['a', 'b', 'c'], [['x', 'Polypropylene', 'z']]))).toBe(true)
    expect(isWideTable(table(['a', 'b', 'c'], [['Size 3', 'Under 7', '8 and under']]))).toBe(true)
    expect(isWideTable(table(['a', 'b'], [['x', 'y'.repeat(80)]]))).toBe(false)
  })

  it('keeps a hyphenated heading word whole, and fits a heading with a very long word', () => {
    const whole = renderToStaticMarkup(
      createElement(WholeWords, { text: 'What moisture-wicking means' }),
    )
    expect(whole).toBe('What <span class="whole-word">moisture-wicking</span> means')
    expect(renderToStaticMarkup(createElement(WholeWords, { text: 'Knit or woven' }))).toBe(
      'Knit or woven',
    )
    expect(longestWord('What moisture-wicking means')).toBe(16)
    const fitted = render(guideAt('/guides/apparel-manufacturing-technology'))
    expect(fitted).toContain('fit-heading')
    expect(fitted).toContain('--fit-letters:14')
    // A guide with no word that long carries neither.
    expect(longestWord(`${guideAt('/guides/garment-cutting').heading}`)).toBeLessThan(
      FIT_FROM_LETTERS,
    )
  })

  it('fits a heading by its widest word’s real width, not its letter count (TY-12, 6 Nov 2026)', () => {
    // "MEASUREMENTS" is 12 letters and 11.03em measured: two M's at 1.13em. At 12 "letters" of 0.9em
    // (10.8em) it split; its width with the 4% margin needs 12.75.
    expect(wordEm('measurements')).toBeCloseTo(11.03, 1)
    expect(fitLetters('Body measurements and garment measurements')).toBeGreaterThan(12.7)
    // NEGATIVE CONTROL: the rule that split it counted letters.
    expect(longestWord('Body measurements and garment measurements') * 0.9).toBeLessThan(
      wordEm('measurements'),
    )
    // A word of narrow letters never shrinks less than the letter count did.
    expect(fitLetters('specifications')).toBe(14)
    expect(fitLetters('What moisture-wicking means')).toBe(16)
    // An accented letter counts as its base letter; an unmeasured character as the widest, W.
    expect(wordEm('é')).toBeCloseTo(wordEm('e'), 5)
    expect(wordEm('þ')).toBeCloseTo(wordEm('w'), 5)
    // "ß" draws in capitals as "SS", as text-transform does, so it counts as two S's.
    expect(wordEm('ß')).toBeCloseTo(wordEm('ss'), 5)
    const fitted = render(guideAt('/guides/tech-pack-template'))
    expect(fitted).toContain(
      `--fit-letters:${fitLetters('Body measurements and garment measurements')}`,
    )
  })
})

/*
 * 29 Nov 2026 mutation audit (fallow 3.50.0 changed this file in 60 ways; the tests missed 22 of
 * them). Each test below is for a change a reader would notice and the tests above did not.
 */
describe('29 Nov 2026 mutation audit: what a reader of a guide gets', () => {
  const cardOf = (slug: string, over: Partial<ProductCard> = {}): ProductCard =>
    ({
      slug,
      productName: `NAME ${slug}`,
      productCode: slug.toUpperCase(),
      category: 'Sportswear',
      garmentType: null,
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug: 'wine',
      colourNames: ['Wine'],
      colours: [],
      updatedAt: null,
      ...over,
    }) as ProductCard
  const renderIn = (guide: Guide, locale: 'en' | 'ru', cards: readonly ProductCard[] = []) =>
    renderToStaticMarkup(createElement(GuidePage, { guide, cards, locale }))
  const CYRILLIC = /[Ѐ-ӿ]/

  /** The "More to read" navigation: its heading, and each group's title and links as a reader sees them. */
  function endLinks(html: string) {
    const nav = /<nav class="see-also"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? ''
    return {
      heading: text(/<p class="subhead" id="more-to-read">([\s\S]*?)<\/p>/.exec(nav)?.[1] ?? ''),
      groups: [...nav.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3><ul[^>]*>([\s\S]*?)<\/ul>/g)].map(
        (m) => ({
          title: text(m[1] ?? ''),
          links: [...(m[2] ?? '').matchAll(/<a href="([^"]*)">([\s\S]*?)<\/a>/g)].map((a) => ({
            href: a[1] ?? '',
            name: text(a[2] ?? ''),
          })),
        }),
      ),
    }
  }

  // A buyer who scrolls to the end of an English guide must be able to read where each link goes.
  // If a label went blank, the link would be an empty box that no one could choose.
  it('names every end link in English, the glossary and the FAQ topic included', () => {
    const path = '/guides/how-soccer-balls-are-made'
    const end = endLinks(render(guideAt(path)))
    const topic = faqTopicForGuide(path) ?? ''
    expect(end.heading).toBe('More to read')
    expect(end.groups.map((g) => g.title)).toEqual(['Read next', 'What we make', 'Answers'])
    expect(end.groups[0]?.links.at(-1)).toEqual({ href: '/guides', name: 'All guides' })
    expect(end.groups[2]?.links.map((l) => l.name)).toEqual([
      faqTopicAt(topic).title,
      'All questions',
      GLOSSARY_INDEX.title,
    ])
  })

  // A Russian buyer must not meet English labels at the end of a Russian guide: the heading, the
  // buyer page first under "Read next", the FAQ topic and the glossary are all in Russian.
  it('names every end link in Russian on a Russian guide', () => {
    const path = '/guides/how-soccer-balls-are-made'
    const end = endLinks(renderIn(guideAtRu(path), 'ru'))
    const topic = faqTopicForGuide(path) ?? ''
    expect(end.heading).toBe('Что ещё почитать')
    expect(end.groups.map((g) => g.title)).toEqual(['Читать дальше', 'Что мы производим', 'Ответы'])
    expect(end.groups[0]?.links[0]).toEqual({
      href: '/custom-soccer-ball-manufacturer',
      name: 'Футбольные мячи на заказ',
    })
    expect(end.groups[0]?.links.at(-1)?.name).toBe('Все руководства')
    expect(end.groups[1]?.links.map((l) => l.href)).toEqual(FAMILY_PAGES.map((page) => page.path))
    for (const link of end.groups[1]?.links ?? []) expect(link.name).toMatch(CYRILLIC)
    const answers = end.groups[2]?.links.map((l) => l.name)
    expect(answers).toEqual([faqTopicTitleRu(topic), 'Все вопросы', GLOSSARY_TITLE_RU])
    for (const name of answers ?? []) expect(name).toMatch(CYRILLIC)
  })

  // A Russian garment card or reference list names the garment's type in Russian; a type the
  // Russian list does not hold stays as the catalogue spells it, never blank. English pages keep
  // the catalogue's own words.
  it('names a garment type in Russian on a Russian page, and keeps an unlisted type as it is', () => {
    const bibs = cardOf('r-vpj', { garmentType: "Men's Cycling Bib Shorts" })
    const odd = cardOf('r-mrp', { garmentType: 'Zorbing Suit' })
    expect(garmentPreview(bibs, 'ru').text).toBe('Мужские велотрусы с лямками')
    expect(garmentPreview(odd, 'ru').text).toBe('Zorbing Suit')
    expect(garmentPreview(bibs, 'en').text).toBe("Men's Cycling Bib Shorts")
    expect(garmentPreview(cardOf('r-au'), 'ru').text).toBeUndefined()

    const path = '/guides/garment-printing-methods'
    const ru = text(sectionOf(renderIn(guideAtRu(path), 'ru', [bibs, odd]), 'На наших изделиях'))
    expect(ru).toContain('Мужские велотрусы с лямками · Сублимационная печать')
    expect(ru).toContain('Zorbing Suit · Шелкография')
    const en = text(sectionOf(renderIn(guideAt(path), 'en', [bibs, odd]), 'Seen on our'))
    expect(en).toContain("Men's Cycling Bib Shorts · Sublimation")
  })

  // The order steps are the guide's own picture of the process. If they sat among other words in
  // a section, the reader would lose either the steps or the words around them.
  it('draws the order steps and the words around them when a section holds both', () => {
    const base = guideAt('/guides/how-a-private-label-order-works')
    const planted: Guide = {
      ...base,
      sections: base.sections.map((section) =>
        section.blocks.length === 1 && section.blocks[0]?.kind === 'orderSteps'
          ? {
              ...section,
              blocks: [
                ...section.blocks,
                { kind: 'text' as const, text: 'After step four we send your sample.' },
              ],
            }
          : section,
      ),
    }
    const html = render(planted)
    expect(html).toContain('class="order-stages"')
    expect(text(html)).toContain('After step four we send your sample.')
    expect(html.indexOf('class="order-stages"')).toBeLessThan(
      html.indexOf('After step four we send your sample.'),
    )
    // The steps alone in a section are still drawn full width, as before.
    expect(render(base)).toContain('class="site-section order-section"')
    expect(html).not.toContain('class="site-section order-section"')
  })

  // A point is a titled short paragraph (the "what we make" lists), and a numbered list must stay
  // numbered: a reader following steps in order would lose the order if it became bullets.
  it('draws a point as a heading and its words, and an ordered list as a numbered list', () => {
    const point = renderToStaticMarkup(
      createElement(Block, {
        block: { kind: 'point', title: 'The packaging', text: 'Labels, tags and cartons.' },
      }),
    )
    expect(point).toContain('<h3 class="product-card__name prose__heading">The packaging</h3>')
    expect(point).toContain('<p>Labels, tags and cartons.</p>')
    const items = ['Send your artwork', 'Approve the sample']
    const numbered = renderToStaticMarkup(
      createElement(Block, { block: { kind: 'list', ordered: true, items } }),
    )
    const bullets = renderToStaticMarkup(createElement(Block, { block: { kind: 'list', items } }))
    expect(numbered).toMatch(/^<ol class="prose__list">/)
    expect(bullets).toMatch(/^<ul class="prose__list">/)
    expect(text(numbered)).toBe('Send your artworkApprove the sample')
    // The order steps drawn through a block are the home page's steps, in order.
    const steps = renderToStaticMarkup(createElement(Block, { block: { kind: 'orderSteps' } }))
    expect(steps).toContain('Stage 1')
    expect(steps).toContain('Send what you have')
  })

  // A section with a whole photo draws it as the screen's background with the heading and words
  // on it, in the page's language; a section without one is plain text under its heading.
  it('draws a stage section on its whole photo, in the page’s language, and others without one', () => {
    const path = '/guides/cost-to-start-an-activewear-brand'
    const guide = guideAt(path)
    const staged = guide.sections.find((section) => section.stage)
    if (!staged?.stage) throw new Error('the cost guide has no stage section')
    const en = render(guide)
    const ru = renderIn(guideAtRu(path), 'ru')
    const photo = wholePhoto(staged.stage)
    expect(en).toContain(`alt="${photo.alt}"`)
    expect(en).not.toContain(`alt="${ruPhoto(photo).alt}"`)
    expect(ru).toContain(`alt="${ruPhoto(photo).alt}"`)
    expect(ru).not.toContain(`alt="${photo.alt}"`)
    // The heading comes after the picture it sits on, in the same stage.
    const stageStart = en.indexOf('photo-stage__img')
    expect(stageStart).toBeGreaterThan(-1)
    expect(en.indexOf(staged.heading, stageStart)).toBeGreaterThan(stageStart)
    // A section with no photo has no photo half: its heading is not wrapped for one.
    const plain = sectionOf(render(guideAt('/guides/3d-garment-reference')), 'How to use one')
    expect(plain).not.toContain('spread__head')
  })

  // Every section's heading is a large display h2 a reader can link to, on every guide.
  it('draws each section heading as a display h2 carrying its own address', () => {
    const guide = guideAt('/guides/minimum-order-and-samples')
    const html = render(guide)
    for (const id of sectionIds(guide)) {
      expect(html, id).toMatch(new RegExp(`<h2 class="display display--section[ "][^>]*id="${id}"`))
    }
  })

  // React keys the page's blocks by their own words. A block with no key, or two with the same
  // key in one section, makes React drop or repeat a paragraph on screen.
  it('gives every block in every guide a key of its own within its section', () => {
    for (const guide of [...GUIDES, ...GUIDES_RU, ...LIBRARY_GUIDES_RU]) {
      for (const section of guide.sections) {
        const keys = section.blocks.map(blockKey)
        for (const key of keys) expect(key, `${guide.path}: ${section.heading}`).toBeTruthy()
        expect(new Set(keys).size, `${guide.path}: ${section.heading}`).toBe(keys.length)
      }
    }
  })

  it('emits WebApplication on the four calculator guides, DigitalDocument on the four template guides, and neither elsewhere', () => {
    const jsonLdTypes = (html: string): string[] =>
      [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
        (match) => (JSON.parse(match[1] ?? '{}') as { '@type'?: string })['@type'] ?? '',
      )

    const toolPaths = new Set([
      '/guides/sportswear-fabrics-and-weights',
      '/guides/shipping-and-import-duties',
      '/guides/how-soccer-balls-are-made',
      '/guides/yarn-count-and-denier',
    ])
    const templatePaths = new Set([
      '/guides/tech-pack-template',
      '/guides/sportswear-pattern-making',
      '/guides/cost-to-start-an-activewear-brand',
      '/guides/how-to-vet-a-clothing-manufacturer',
    ])

    for (const guide of GUIDES) {
      const types = jsonLdTypes(render(guide))
      expect(types, guide.path).toContain('BreadcrumbList')
      expect(types, guide.path).toContain('Article')
      expect(types.includes('WebApplication'), `EN WebApplication ${guide.path}`).toBe(
        toolPaths.has(guide.path),
      )
      expect(types.includes('DigitalDocument'), `EN DigitalDocument ${guide.path}`).toBe(
        templatePaths.has(guide.path),
      )
    }

    for (const path of [...toolPaths, ...templatePaths]) {
      const types = jsonLdTypes(renderIn(guideAtRu(path), 'ru'))
      expect(types.includes('WebApplication'), `RU WebApplication ${path}`).toBe(
        toolPaths.has(path),
      )
      expect(types.includes('DigitalDocument'), `RU DigitalDocument ${path}`).toBe(
        templatePaths.has(path),
      )
    }
  }, 20_000) // renders every EN guide + 8 RU guides via renderToStaticMarkup: 347 ms alone, > 5 s under parallel `pnpm -r test:coverage`
})

describe('mid-guide CTA band on guides with 4+ sections', () => {
  const renderIn = (guide: Guide, locale: 'en' | 'ru') =>
    renderToStaticMarkup(createElement(GuidePage, { guide, cards: [], locale }))

  it('places the mid-guide CTA band after section 2 (index 1) when 4+ sections exist', () => {
    expect(MID_GUIDE_MIN_SECTIONS).toBe(4)
    expect(midGuideAfterIndex(3)).toBe(-1)
    expect(midGuideAfterIndex(4)).toBe(1)
    expect(midGuideAfterIndex(5)).toBe(1)
    expect(midGuideAfterIndex(7)).toBe(1)
    expect(midGuideAfterIndex(10)).toBe(1)
  })

  it('renders the mid-guide CTA band with Start a conversation and Request a sample on every 4+ section guide (en and ru)', () => {
    const sets: readonly [readonly Guide[], 'en' | 'ru', string, string][] = [
      [GUIDES, 'en', 'Start a conversation', 'Request a sample'],
      [[...GUIDES_RU, ...LIBRARY_GUIDES_RU], 'ru', 'Обсудить проект', 'Запросить образец'],
    ]
    for (const [guides, locale, primaryLabel, sampleLabel] of sets) {
      for (const guide of guides) {
        const html = renderIn(guide, locale)
        const { inquiryHref, categoryLink } = guideClosingContext(guide.path, locale)
        const midMatch =
          /<section class="site-section guide-mid-cta"[^>]*>([\s\S]*?)<\/section>/.exec(html)
        if (guide.sections.length >= MID_GUIDE_MIN_SECTIONS) {
          expect(midMatch, `${locale} ${guide.path} missing mid-guide CTA`).not.toBeNull()
          const midHtml = midMatch?.[1] ?? ''
          expect(midHtml).toContain(
            `class="btn btn--primary" href="${inquiryHref}">${primaryLabel}</a>`,
          )
          expect(midHtml).toContain(
            `class="btn btn--ghost" href="/contact#inquiry-subject-samples">${sampleLabel}</a>`,
          )
          expect(midHtml).toContain('data-contact-place="mid-guide"')
          if (categoryLink) {
            expect(midHtml).toContain(
              `class="btn btn--ghost" href="${categoryLink.href}">${categoryLink.label}</a>`,
            )
          }
          // Mid-guide CTA sits after section 2 and before the last section.
          const ids = sectionIds(guide)
          const midId = ids[midGuideAfterIndex(guide.sections.length)] ?? ''
          const lastId = ids.at(-1) ?? ''
          expect(html.indexOf('guide-mid-cta')).toBeGreaterThan(html.indexOf(`id="${midId}"`))
          expect(html.indexOf('guide-mid-cta')).toBeLessThan(html.indexOf(`id="${lastId}"`))
        } else {
          expect(midMatch, `${locale} ${guide.path} should omit mid-guide CTA`).toBeNull()
        }
      }
    }
  }, 20_000) // renders every EN + RU guide via renderToStaticMarkup: 755 ms alone, > 5 s under parallel `pnpm -r test:coverage`

  it('links /guides/how-soccer-balls-are-made hero, mid-guide and closing CTAs to sports-accessories and the soccer ball category page (en and ru)', () => {
    const enHtml = renderIn(guideAt('/guides/how-soccer-balls-are-made'), 'en')
    expect(
      enHtml.split('class="btn btn--primary" href="/contact#inquiry-family-sports-accessories"')
        .length - 1,
    ).toBe(3)
    expect(
      enHtml.split(
        'class="btn btn--ghost" href="/custom-soccer-ball-manufacturer">Custom soccer balls</a>',
      ).length - 1,
    ).toBe(3)

    const ruHtml = renderIn(guideAtRu('/guides/how-soccer-balls-are-made'), 'ru')
    expect(
      ruHtml.split('class="btn btn--primary" href="/contact#inquiry-family-sports-accessories"')
        .length - 1,
    ).toBe(3)
    expect(
      ruHtml.split(
        'class="btn btn--ghost" href="/custom-soccer-ball-manufacturer">Футбольные мячи на заказ</a>',
      ).length - 1,
    ).toBe(3)
  })

  it('falls back to /contact#inquiry with no category link on editorial guides without a buyer page', () => {
    const ctx = guideClosingContext('/guides/how-we-write-our-guides', 'en')
    expect(ctx).toEqual({ inquiryHref: '/contact#inquiry', categoryLink: null })
  })

  // NEGATIVE CONTROL: a guide with fewer than 4 sections omits the mid-guide CTA band.
  it('omits the mid-guide CTA band on a guide with fewer than 4 sections', () => {
    const base = guideAt('/guides/sportswear-fabrics-and-weights')
    const shortGuide: Guide = { ...base, sections: base.sections.slice(0, 3) }
    const html = renderIn(shortGuide, 'en')
    expect(html).not.toContain('guide-mid-cta')
    // Bottom SiteClosing still renders once with Request a sample.
    expect(html.split('href="/contact#inquiry-subject-samples"').length - 1).toBe(1)
  })
})

describe('above-the-fold hero commercial actions, template jump links, and calculator quote CTA', () => {
  const renderIn = (guide: Guide, locale: 'en' | 'ru') =>
    renderToStaticMarkup(createElement(GuidePage, { guide, cards: [], locale }))

  const heroActionHtml = (html: string) =>
    /<div class="guide-intro__action">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? ''

  it('renders Start a conversation and matching category link inside .guide-intro__action on every guide (en and ru)', () => {
    const sets: readonly [readonly Guide[], 'en' | 'ru', string][] = [
      [GUIDES, 'en', 'Start a conversation'],
      [[...GUIDES_RU, ...LIBRARY_GUIDES_RU], 'ru', 'Обсудить проект'],
    ]
    for (const [guides, locale, primaryLabel] of sets) {
      for (const guide of guides) {
        const html = renderIn(guide, locale)
        const actionHtml = heroActionHtml(html)
        const { inquiryHref, categoryLink } = guideClosingContext(guide.path, locale)
        expect(actionHtml, `${locale} ${guide.path} missing hero action row`).not.toBe('')
        expect(actionHtml, `${locale} ${guide.path} missing hero primary CTA`).toContain(
          `<a class="btn btn--primary" href="${inquiryHref}">${primaryLabel}</a>`,
        )
        if (categoryLink) {
          expect(actionHtml, `${locale} ${guide.path} missing hero category link`).toContain(
            `<a class="btn btn--ghost" href="${categoryLink.href}">${categoryLink.label}</a>`,
          )
        } else {
          expect(actionHtml, `${locale} ${guide.path} should omit category link`).not.toContain(
            'class="btn btn--ghost"',
          )
        }
        // Hero action row stays before OnThisPage so mobile visitors see commercial paths above the TOC.
        expect(html.indexOf('guide-intro__action')).toBeLessThan(html.indexOf('guide-toc'))
      }
    }
  }, 20_000)

  it('renders a hero ghost jump link to #template-download beside commercial actions on all four template guides (en and ru)', () => {
    for (const id of TEMPLATE_IDS) {
      const entry = TEMPLATE_CATALOG[id]
      const enGuide = guideAt(entry.page)
      const ruGuide = guideAtRu(entry.page)
      expect(guideTemplateId(enGuide)).toBe(id)
      expect(guideTemplateId(ruGuide)).toBe(id)

      const enAction = heroActionHtml(renderIn(enGuide, 'en'))
      expect(enAction).toContain(
        `<a class="btn btn--ghost" href="#template-download">Jump to the free ${entry.name}<span aria-hidden="true"> ↓</span></a>`,
      )

      const ruAction = heroActionHtml(renderIn(ruGuide, 'ru'))
      expect(ruAction).toContain(
        `<a class="btn btn--ghost" href="#template-download">Перейти к форме: ${TEMPLATE_NAMES_RU[id]}<span aria-hidden="true"> ↓</span></a>`,
      )
    }
  })

  it('renders a hero ghost jump link to #<tool> beside commercial actions on all four calculator guides (en and ru)', () => {
    const calculatorGuides = [
      ['/guides/sportswear-fabrics-and-weights', 'gsm-converter'],
      ['/guides/shipping-and-import-duties', 'cbm-calculator'],
      ['/guides/how-soccer-balls-are-made', 'ball-size-lookup'],
      ['/guides/yarn-count-and-denier', 'yarn-count-converter'],
    ] as const

    for (const [path, expectedTool] of calculatorGuides) {
      const enGuide = guideAt(path)
      const ruGuide = guideAtRu(path)
      expect(guideToolId(enGuide)).toBe(expectedTool)
      expect(guideToolId(ruGuide)).toBe(expectedTool)

      const enAction = heroActionHtml(renderIn(enGuide, 'en'))
      expect(enAction).toContain(
        `<a class="btn btn--ghost" href="#${expectedTool}">${toolJumpLabel(expectedTool, 'en')}<span aria-hidden="true"> ↓</span></a>`,
      )

      const ruAction = heroActionHtml(renderIn(ruGuide, 'ru'))
      expect(ruAction).toContain(
        `<a class="btn btn--ghost" href="#${expectedTool}">${toolJumpLabel(expectedTool, 'ru')}<span aria-hidden="true"> ↓</span></a>`,
      )
    }
  })

  it('omits jump links on guides with neither a download block nor a tool block while keeping hero commercial actions', () => {
    const templatePages = new Set(TEMPLATE_IDS.map((id) => TEMPLATE_CATALOG[id].page))
    for (const guide of GUIDES) {
      if (templatePages.has(guide.path) || guideToolId(guide) !== null) continue
      expect(guideTemplateId(guide)).toBeNull()
      expect(guideToolId(guide)).toBeNull()
      const actionHtml = heroActionHtml(renderIn(guide, 'en'))
      expect(actionHtml, `${guide.path} should render hero commercial actions`).toContain(
        'class="btn btn--primary"',
      )
      expect(actionHtml, `${guide.path} should not render a jump link`).not.toContain('href="#')
    }
  }, 20_000)

  it('renders a quote ghost CTA inside all four calculator panels', () => {
    const calculatorGuides = [
      '/guides/sportswear-fabrics-and-weights',
      '/guides/shipping-and-import-duties',
      '/guides/how-soccer-balls-are-made',
      '/guides/yarn-count-and-denier',
    ]
    for (const path of calculatorGuides) {
      const html = renderIn(guideAt(path), 'en')
      expect(html, `${path} missing calculator quote CTA`).toContain(
        '<div class="guide-tool__action"><a class="btn btn--ghost" href="/contact#inquiry-subject-quote">Request a quote</a></div>',
      )
    }
  })

  it('renders a contextual cross-guide template callout on all 26 non-template guides (en and ru) and omits it on template guides', () => {
    const templatePages = new Set(TEMPLATE_IDS.map((id) => TEMPLATE_CATALOG[id].page))
    let nonTemplateCount = 0

    for (const guide of GUIDES) {
      const enHtml = renderIn(guide, 'en')
      const ruHtml = renderIn(guideAtRu(guide.path), 'ru')

      if (templatePages.has(guide.path)) {
        expect(enHtml, `${guide.path} should not render cross-guide callout`).not.toContain(
          'guide-template-callout',
        )
        expect(ruHtml, `ru ${guide.path} should not render cross-guide callout`).not.toContain(
          'guide-template-callout',
        )
        continue
      }

      nonTemplateCount += 1
      const recId = recommendedTemplateFor(guide.path)
      const entry = TEMPLATE_CATALOG[recId]

      expect(enHtml, `${guide.path} missing callout`).toContain('guide-template-callout')
      expect(enHtml, `${guide.path} missing ghost button`).toContain(
        `<a class="btn btn--ghost" href="${entry.page}#template-download">Request the free template`,
      )
      expect(ruHtml, `ru ${guide.path} missing callout`).toContain('guide-template-callout')
      expect(ruHtml, `ru ${guide.path} missing ghost button`).toContain(
        `<a class="btn btn--ghost" href="${entry.page}#template-download">Запросить бесплатный шаблон`,
      )
    }

    expect(nonTemplateCount).toBe(26)
  }, 20_000)

  it('renders semantic shared GuideTable markup on all 7 FamilyLanding pages in EN and RU', () => {
    for (const [locale, pages] of [
      ['en', FAMILY_PAGES],
      ['ru', FAMILY_PAGES_RU],
    ] as const) {
      for (const page of pages) {
        const html = renderToStaticMarkup(
          createElement(FamilyLanding, {
            page,
            products: [],
            settings: FALLBACK_SITE_SETTINGS,
            locale,
          }),
        )
        expect(html, `${locale} ${page.path} semantic table`).toContain(
          '<table class="guide-table">',
        )
        expect(html, `${locale} ${page.path} two-column table stays unstacked`).not.toContain(
          'guide-table--stack',
        )
        expect(html, `${locale} ${page.path} caption`).toContain(
          `<caption class="product-card__name">${(page.specTable?.caption ?? '').replaceAll('&', '&amp;')}</caption>`,
        )
        expect(html, `${locale} ${page.path} col header`).toContain('<th scope="col">')
        expect(html, `${locale} ${page.path} row header`).toContain('<th scope="row">')
      }
    }
    // Negative control: omitting specTable renders no table markup.
    const { specTable: _omitted, ...withoutTable } = FAMILY_PAGES[0]!
    const htmlWithout = renderToStaticMarkup(
      createElement(FamilyLanding, {
        page: withoutTable,
        products: [],
        settings: FALLBACK_SITE_SETTINGS,
        locale: 'en',
      }),
    )
    expect(htmlWithout).not.toContain('<table')
  })

  it('renders inline links inside point blocks in EN and RU, and drops them when links are omitted', () => {
    // IntentLink uses usePathname() for the /ru prefix at request time, so under
    // renderToStaticMarkup (no router pathname) both locales render the base href.
    const expectedLinks: ReadonlyArray<readonly [string, string, string, string]> = [
      [
        '/guides/sportswear-fabrics-and-weights',
        '/custom-teamwear-manufacturer',
        'team jerseys',
        'командных джерси',
      ],
      [
        '/guides/sportswear-fabrics-and-weights',
        '/custom-teamwear-manufacturer',
        'team uniforms',
        'командной формы',
      ],
      [
        '/guides/clothing-labels',
        '/custom-activewear-manufacturer',
        'garment made in Pakistan',
        'изделии, сшитом в Пакистане',
      ],
      [
        '/guides/apparel-trims',
        '/custom-activewear-manufacturer',
        'elastic fabrics',
        'эластичных тканей',
      ],
      ['/guides/apparel-trims', '/custom-soccer-ball-manufacturer', 'ball’s valve', 'ниппель мяча'],
      [
        '/guides/dyeing-and-color-matching',
        '/custom-teamwear-manufacturer',
        'Polyester takes disperse dyes',
        'Полиэстер красят дисперсными красителями',
      ],
      [
        '/guides/dyeing-and-color-matching',
        '/custom-activewear-manufacturer',
        'wicking methods',
        'капиллярного впитывания (wicking)',
      ],
      [
        '/guides/minimum-order-and-samples',
        '/low-moq-sportswear-manufacturer',
        'smaller test run, 50 pieces per style',
        'пробной партии в 50 шт. на модель',
      ],
      [
        '/guides/cost-to-start-an-activewear-brand',
        '/low-moq-sportswear-manufacturer',
        'first-order test run',
        'пробной партией',
      ],
      [
        '/guides/garment-printing-methods',
        '/custom-sublimation-sportswear-manufacturer',
        'all-over designs',
        'сплошной запечатки',
      ],
      [
        '/guides/garment-printing-methods',
        '/custom-sublimation-sportswear-manufacturer',
        'Full sublimation',
        'Полная сублимация',
      ],
      [
        '/guides/garment-printing-methods',
        '/custom-american-football-uniform-manufacturer',
        'Aggressor football jersey',
        'Футбольное джерси Aggressor',
      ],
      [
        '/guides/sportswear-fabrics-and-weights',
        '/custom-hoodie-and-tracksuit-manufacturer',
        'hoodies, sweatshirts and sweatpants',
        'худи, свитшотов и спортивных брюк',
      ],
      [
        '/guides/sportswear-fabrics-and-weights',
        '/custom-hoodie-and-tracksuit-manufacturer',
        'jackets, hoodies and pullovers',
        'курток, худи и пуловеров',
      ],
      [
        '/guides/sportswear-pattern-making',
        '/custom-leggings-and-sports-bra-manufacturer',
        'compression leggings',
        'компрессионных леггинсов',
      ],
      [
        '/guides/stitch-and-seam-types',
        '/custom-leggings-and-sports-bra-manufacturer',
        'flat, elastic seams in activewear',
        'плоских эластичных швов в спортивной одежде',
      ],
      [
        '/guides/how-to-order-team-kits',
        '/custom-football-kit-manufacturer',
        'kit for clubs, academies and schools',
        'форму для клубов, академий и школ',
      ],
    ]

    for (const [path, href, enPhrase, ruPhrase] of expectedLinks) {
      const enHtml = render(guideAt(path))
      expect(enHtml, `en ${path} -> ${enPhrase}`).toContain(`href="${href}">${enPhrase}</a>`)

      const ruHtml = renderToStaticMarkup(
        createElement(GuidePage, {
          guide: guideAtRu(path),
          cards: [],
          locale: 'ru',
        }),
      )
      expect(ruHtml, `ru ${path} -> ${ruPhrase}`).toContain(`href="${href}">${ruPhrase}</a>`)
    }

    // Negative control: rendering a point block without links produces plain text with no <a>.
    const pointHtml = renderToStaticMarkup(
      createElement(Block, {
        block: {
          kind: 'point',
          title: 'Interlock, 155 to 220 GSM',
          text: 'Used for premium tees, polo shirts and team jerseys.',
        },
        cards: [],
      }),
    )
    expect(pointHtml).not.toContain('<a ')
  })
})
