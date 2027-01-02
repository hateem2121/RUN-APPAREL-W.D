import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ABOUT_PAGE } from './aboutPages'
import { BYLINES } from './bylines'
import { FAMILY_PAGES } from './familyPages'
import { guideSamples } from './samples'
import { GUIDES } from './guides'
import { materialPictures } from './materialPictures'
import { PAGE_DATES } from './pageDates'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// `vi.hoisted`, not a bare `const`: vi.mock's factory is hoisted above module scope, so
// a plain `const getCloudflareContext = vi.fn()` is in its temporal dead zone when the
// factory runs ("Cannot access 'getCloudflareContext' before initialization").
const { getCloudflareContext } = vi.hoisted(() => ({ getCloudflareContext: vi.fn() }))
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext }))

import { sectionIds } from '../components/site/GuidePage'
import { parseSearchVisibility, robotsFor, searchVisibility } from './searchVisibility'
import { sitemapFor } from './sitemapEntries'

/**
 * The switch that keeps a beta out of search engines. Owner decision 2026-09-06: a
 * deploy-time setting, not an admin field, and hidden until the owner calls it final.
 *
 * ⚠️ FAILS CLOSED. Every branch here is a way the site could become indexable by
 * accident — a missing var, a typo, a wrong case — and every one must resolve to hidden.
 */
describe('parseSearchVisibility', () => {
  it.each([undefined, null, '', 'hidden', 'HIDDEN', 'Visible', 'visible ', 'true', 1])(
    'treats %j as hidden',
    (raw) => {
      expect(parseSearchVisibility(raw)).toBe('hidden')
    },
  )

  it('opens only on the exact word', () => {
    expect(parseSearchVisibility('visible')).toBe('visible')
  })
})

describe('searchVisibility reads the Worker first, then the process, then fails closed', () => {
  beforeEach(() => {
    getCloudflareContext.mockReset()
    delete process.env.SITE_INDEXING
  })

  it('takes the Worker binding when there is one', async () => {
    getCloudflareContext.mockResolvedValue({ env: { SITE_INDEXING: 'visible' } })
    process.env.SITE_INDEXING = 'hidden'
    expect(await searchVisibility()).toBe('visible')
  })

  it('falls back to the process when there is no Worker context (next start, tests)', async () => {
    getCloudflareContext.mockRejectedValue(new Error('no cloudflare context'))
    process.env.SITE_INDEXING = 'visible'
    expect(await searchVisibility()).toBe('visible')
  })

  it('is hidden when nothing says otherwise', async () => {
    getCloudflareContext.mockRejectedValue(new Error('no cloudflare context'))
    expect(await searchVisibility()).toBe('hidden')
  })
})

/**
 * A garment's entry, whatever comes before it. These tests used to skip "the first five";
 * the buyer pages joined the list on 2026-09-30, and a count like that breaks on every page
 * added.
 */
const isGarment = (url: string): boolean => new URL(url).pathname.startsWith('/products/')
/** The Russian twin of a garment's entry (2026-11-16). */
const isRussianGarment = (url: string): boolean => new URL(url).pathname.startsWith('/ru/products/')

describe('what the switch does', () => {
  it('hidden means noindex; visible means the layout declares nothing', () => {
    // `undefined`, not `{ index: true }`: declaring index in the layout broke the 404's
    // own noindex after hydration (measured 2026-09-05, recorded in layout.tsx).
    expect(robotsFor('hidden')).toEqual({ index: false })
    expect(robotsFor('visible')).toBeUndefined()
  })

  it('hidden means an empty sitemap; visible lists the site pages on the given origin', () => {
    expect(sitemapFor('hidden', 'https://wear-run.com')).toEqual([])
    /*
     * The ENGLISH pages, pinned exactly. Since the Russian section (2026-11-15) every one of them
     * is followed by its /ru twin; `russian` below proves the twins mirror this list one for one,
     * so this pin still fails on a page added or dropped in either language.
     */
    const urls = sitemapFor('visible', 'https://wear-run.com').map((e) => e.url)
    const isRussian = (url: string) => /^https:\/\/wear-run\.com\/ru(\/|$)/.test(url)
    const english = urls.filter((url) => !isRussian(url))
    const russian = urls.filter(isRussian)
    expect(russian).toEqual(
      english.map((url) =>
        url === 'https://wear-run.com'
          ? 'https://wear-run.com/ru'
          : url.replace('https://wear-run.com/', 'https://wear-run.com/ru/'),
      ),
    )
    expect(english).toEqual([
      'https://wear-run.com',
      'https://wear-run.com/products',
      'https://wear-run.com/custom-teamwear-manufacturer',
      'https://wear-run.com/custom-activewear-manufacturer',
      'https://wear-run.com/custom-outerwear-manufacturer',
      'https://wear-run.com/private-label-casual-wear-manufacturer',
      'https://wear-run.com/custom-sports-accessories-manufacturer',
      'https://wear-run.com/custom-soccer-ball-manufacturer',
      'https://wear-run.com/custom-football-kit-manufacturer',
      'https://wear-run.com/custom-american-football-uniform-manufacturer',
      'https://wear-run.com/custom-leggings-and-sports-bra-manufacturer',
      'https://wear-run.com/custom-hoodie-and-tracksuit-manufacturer',
      'https://wear-run.com/custom-sublimation-sportswear-manufacturer',
      'https://wear-run.com/low-moq-sportswear-manufacturer',
      'https://wear-run.com/guides',
      'https://wear-run.com/guides/how-a-private-label-order-works',
      'https://wear-run.com/guides/3d-garment-reference',
      'https://wear-run.com/guides/minimum-order-and-samples',
      'https://wear-run.com/guides/garment-printing-methods',
      'https://wear-run.com/guides/sportswear-fabrics-and-weights',
      'https://wear-run.com/guides/private-label-packaging',
      'https://wear-run.com/guides/shipping-and-import-duties',
      'https://wear-run.com/guides/cost-to-start-an-activewear-brand',
      'https://wear-run.com/guides/pakistan-vs-china-vs-turkey',
      'https://wear-run.com/guides/how-soccer-balls-are-made',
      'https://wear-run.com/guides/how-we-write-our-guides',
      'https://wear-run.com/guides/how-to-vet-a-clothing-manufacturer',
      'https://wear-run.com/guides/clothing-labels',
      'https://wear-run.com/guides/apparel-trims',
      'https://wear-run.com/guides/sportswear-fibers',
      'https://wear-run.com/guides/yarn-count-and-denier',
      'https://wear-run.com/guides/sportswear-pattern-making',
      'https://wear-run.com/guides/stitch-and-seam-types',
      'https://wear-run.com/guides/outerwear-and-waterproof-fabrics',
      'https://wear-run.com/guides/dyeing-and-color-matching',
      'https://wear-run.com/guides/garment-cutting',
      'https://wear-run.com/guides/sportswear-compliance-by-market',
      'https://wear-run.com/guides/apparel-manufacturing-machinery',
      'https://wear-run.com/guides/apparel-design-software',
      'https://wear-run.com/guides/how-to-order-team-kits',
      'https://wear-run.com/guides/apparel-manufacturing-technology',
      'https://wear-run.com/guides/tech-pack-template',
      'https://wear-run.com/guides/aql-inspection',
      'https://wear-run.com/guides/fabric-and-garment-testing',
      'https://wear-run.com/guides/what-sportswear-buyers-ask',
      'https://wear-run.com/policies',
      'https://wear-run.com/policies/workplace-conduct',
      'https://wear-run.com/policies/health-and-safety',
      'https://wear-run.com/policies/health-and-vaccination',
      'https://wear-run.com/policies/equal-opportunity',
      'https://wear-run.com/policies/labor-rights',
      'https://wear-run.com/policies/quality',
      'https://wear-run.com/policies/environmental',
      'https://wear-run.com/careers',
      'https://wear-run.com/community',
      'https://wear-run.com/press',
      // The about and factory pages (the about-factory build, 2026-10-09), in `COMPANY_PATHS`' order.
      'https://wear-run.com/about',
      'https://wear-run.com/inside-the-factory',
      'https://wear-run.com/faq',
      'https://wear-run.com/faq/orders-and-samples',
      'https://wear-run.com/faq/quality-and-certifications',
      'https://wear-run.com/faq/shipping-and-importing',
      'https://wear-run.com/faq/fabrics-and-printing',
      'https://wear-run.com/faq/working-with-us',
      'https://wear-run.com/glossary',
      'https://wear-run.com/journal',
      'https://wear-run.com/case-studies',
      // The soccer balls' film watch pages (owner, 11 Dec 2026).
      'https://wear-run.com/videos/kaizen-360',
      'https://wear-run.com/videos/maxfly-360',
      'https://wear-run.com/videos/kura-360',
      'https://wear-run.com/videos/orbx-360',
      'https://wear-run.com/videos/toro-360',
      'https://wear-run.com/videos/orbx-how-it-is-made',
      'https://wear-run.com/contact',
      'https://wear-run.com/privacy',
      'https://wear-run.com/terms',
    ])
  })

  /**
   * THE GARMENTS JOINED THE SITEMAP ON 2026-09-28, when they moved onto the site's own
   * host at /products/<product>/<colour>. Until then they lived on viewer.wear-run.help,
   * and a sitemap may only speak for the host that serves it.
   *
   * ONE ENTRY PER GARMENT SINCE 2026-10-08 (owner: "list 40 garments"), at its default colour —
   * the first addressable row — and never the colourless /products/<product>, which is the
   * default colour's page under a second address. The other colours stay their own canonical
   * pages and stay linked; they are just not offered twice as often as the garment itself.
   */
  it('lists each garment once, at its default colour, when visible, and none when hidden', () => {
    const garments = [
      { slug: 'rxps', defaultColourSlug: 'wine', colours: [{ slug: 'wine' }, { slug: 'navy' }] },
      { slug: 'r-xmp', colours: [{ slug: 'black' }, { slug: 'olive' }] },
    ]
    expect(sitemapFor('hidden', 'https://wear-run.com', garments)).toEqual([])
    expect(
      sitemapFor('visible', 'https://wear-run.com', garments)
        .map((e) => e.url)
        .filter(isGarment),
    ).toEqual([
      'https://wear-run.com/products/rxps/wine',
      'https://wear-run.com/products/r-xmp/black',
    ])
  })

  it('follows the default colour it is given, and lists a garment with no colour not at all', () => {
    const entries = sitemapFor('visible', 'https://wear-run.com', [
      { slug: 'rxps', defaultColourSlug: 'navy', colours: [{ slug: 'navy' }, { slug: 'wine' }] },
      { slug: 'empty', colours: [] },
    ]).filter((e) => isGarment(e.url))
    expect(entries.map((e) => e.url)).toEqual(['https://wear-run.com/products/rxps/navy'])
  })

  /*
   * 2026-09-30: what Google actually reads in a sitemap. It ignores `changefreq` and
   * `priority` (its own documentation says so) and uses `lastmod`, and an image entry is how
   * it finds a picture the page only draws with JavaScript, which is every garment picture.
   * Measured live that day: 205 garment pages listed, 0 dates, 0 pictures.
   */
  it('carries every colour’s picture on the garment’s one entry, and the date it last changed', () => {
    const garments = [
      {
        slug: 'rxps',
        updatedAt: '2026-09-28T10:15:00.000Z',
        colours: [
          { slug: 'wine', image: { url: 'https://media.wear-run.com/rxps-wine-render.webp' } },
          { slug: 'navy', image: null },
          { slug: 'lime', image: { url: 'https://media.wear-run.com/rxps-lime-render.webp' } },
          { slug: 'blush', image: { url: 'https://media.wear-run.com/rxps-wine-render.webp' } },
        ],
      },
    ]
    const entries = sitemapFor('visible', 'https://wear-run.com', garments).filter((e) =>
      isGarment(e.url),
    )
    expect(entries).toHaveLength(1)
    // A colour with no picture adds none, and a picture two colours share is listed once.
    expect(entries[0]?.images).toEqual([
      'https://media.wear-run.com/rxps-wine-render.webp',
      'https://media.wear-run.com/rxps-lime-render.webp',
    ])
    expect(entries[0]?.lastModified).toEqual(new Date('2026-09-28T10:15:00.000Z'))
  })

  it('lists no picture field at all when no colour has one', () => {
    const [entry] = sitemapFor('visible', 'https://wear-run.com', [
      { slug: 'rxps', colours: [{ slug: 'wine', image: null }, { slug: 'navy' }] },
    ]).filter((e) => isGarment(e.url))
    expect(entry).not.toHaveProperty('images')
  })

  /*
   * ⚠️ A DATE NOBODY UPDATES IS WORSE THAN NONE (the rule this file has carried since the
   * sitemap was written), so a date appears ONLY when the database supplied a real one. A
   * missing or malformed value must produce no `lastModified` at all, never "now": a sitemap
   * that says every page changed today teaches a crawler to ignore the field site-wide.
   */
  it('states no date when the garment has none, and never invents one', () => {
    const entries = sitemapFor('visible', 'https://wear-run.com', [
      { slug: 'a', colours: [{ slug: 'x' }] },
      { slug: 'b', updatedAt: null, colours: [{ slug: 'x' }] },
      { slug: 'c', updatedAt: 'not a date', colours: [{ slug: 'x' }] },
    ]).filter((e) => isGarment(e.url))
    expect(entries).toHaveLength(3)
    for (const entry of entries) expect(entry).not.toHaveProperty('lastModified')
  })

  it('lists a picture only when it is an absolute https address a crawler can fetch', () => {
    const [relative, plain] = sitemapFor('visible', 'https://wear-run.com', [
      { slug: 'a', colours: [{ slug: 'x', image: { url: '/api/media/file/a.webp' } }] },
      { slug: 'b', colours: [{ slug: 'x', image: { url: 'http://media.wear-run.com/b.webp' } }] },
    ]).filter((e) => isGarment(e.url))
    expect(relative).not.toHaveProperty('images')
    expect(plain).not.toHaveProperty('images')
  })

  /*
   * Next writes the address into the XML as it is, unescaped. A single `&` would make the
   * whole file malformed, and a malformed sitemap offers a crawler nothing at all.
   */
  it('leaves out a picture whose address would break the XML, and keeps the page', () => {
    const entries = sitemapFor('visible', 'https://wear-run.com', [
      {
        slug: 'a',
        colours: [{ slug: 'x', image: { url: 'https://media.wear-run.com/a.webp?w=1&h=2' } }],
      },
      {
        slug: 'b',
        colours: [{ slug: 'x', image: { url: 'https://media.wear-run.com/b <1>.webp' } }],
      },
    ]).filter((e) => isGarment(e.url))
    expect(entries.map((e) => e.url)).toEqual([
      'https://wear-run.com/products/a/x',
      'https://wear-run.com/products/b/x',
    ])
    for (const entry of entries) expect(entry).not.toHaveProperty('images')
  })
})

/**
 * The Journal and the case studies (2026-10-07): both hubs are listed from day one (owner: "Show
 * them right away"), and each published page with the database's own date.
 */
describe('the Journal and case studies in the sitemap', () => {
  const ORIGIN = 'https://wear-run.com'
  const urls = (content: Parameters<typeof sitemapFor>[3]) =>
    sitemapFor('visible', ORIGIN, [], content).map((entry) => entry.url)

  it('lists both hubs, and nothing under them, while nothing is published', () => {
    for (const empty of [urls({ posts: [], caseStudies: [] }), urls(undefined)]) {
      expect(empty).toContain(`${ORIGIN}/journal`)
      expect(empty).toContain(`${ORIGIN}/case-studies`)
      expect(empty.some((url) => /\/(journal|case-studies)\/./.test(url))).toBe(false)
    }
  })

  it('lists the hub and every published post with its own date once one is published', () => {
    const entries = sitemapFor('visible', ORIGIN, [], {
      posts: [{ path: '/journal/made-properly', updatedAt: '2026-10-09T10:00:00.000Z' }],
      caseStudies: [{ path: '/case-studies/club-kit', updatedAt: 'not a date' }],
    })
    const post = entries.find((entry) => entry.url === `${ORIGIN}/journal/made-properly`)
    expect(post?.lastModified).toEqual(new Date('2026-10-09T10:00:00.000Z'))
    expect(entries.map((entry) => entry.url)).toEqual(
      expect.arrayContaining([
        `${ORIGIN}/journal`,
        `${ORIGIN}/case-studies`,
        `${ORIGIN}/case-studies/club-kit`,
      ]),
    )
    // An unreadable date is no date, never "now".
    const study = entries.find((entry) => entry.url === `${ORIGIN}/case-studies/club-kit`)
    expect(study).not.toHaveProperty('lastModified')
  })

  it('lists nothing at all while the site is hidden', () => {
    expect(
      sitemapFor('hidden', ORIGIN, [], {
        posts: [{ path: '/journal/a', updatedAt: null }],
        caseStudies: [],
      }),
    ).toEqual([])
  })
})

/**
 * 2026-10-08: the guides, the policies and the careers page state when their words last changed,
 * from their bylines (`bylines.ts`, kept true by `bylines.test.ts`). Since 2026-10-26 every other
 * page does too, from `pageDates.ts` (kept true by `pageDates.test.ts`), and a page that shows
 * garments or posts takes the newest one's date when it is later.
 */
describe('the dated website pages', () => {
  const entries = sitemapFor('visible', 'https://wear-run.com')
  const at = (path: string) => entries.find((entry) => entry.url === `https://wear-run.com${path}`)

  it('date every guide, policy and careers by the last change to their words', () => {
    for (const [path, byline] of Object.entries(BYLINES)) {
      expect(at(path)?.lastModified, path).toEqual(new Date(byline.changed.on))
    }
  })

  it('date every other page by its page date, the hubs included', () => {
    for (const [path, date] of Object.entries(PAGE_DATES)) {
      const url = path === '/' ? '' : path
      expect(at(url)?.lastModified, path).toEqual(new Date(date.on))
    }
    for (const entry of entries) expect(entry.lastModified, entry.url).toBeInstanceOf(Date)
  })

  it('take a newer garment’s date on the home page, /products and its own buyer page only', () => {
    const later = '2099-01-01T00:00:00.000Z'
    const dated = sitemapFor('visible', 'https://wear-run.com', [
      { slug: 'kit', category: 'Outerwear', updatedAt: later, colours: [{ slug: 'black' }] },
    ])
    const on = (path: string) => dated.find((entry) => entry.url === `https://wear-run.com${path}`)
    for (const path of ['', '/products', '/custom-outerwear-manufacturer']) {
      expect(on(path)?.lastModified, path).toEqual(new Date(later))
    }
    expect(on('/custom-teamwear-manufacturer')?.lastModified).toEqual(
      new Date(PAGE_DATES['/custom-teamwear-manufacturer']?.on ?? ''),
    )
  })

  // 10 Dec 2026: the home page and the seven buyer pages show the clients' words (ClientQuotes.tsx),
  // so a saved quote changes their words; the hub and every other page keep their own date.
  it('take a newer quote’s date on the home page and every buyer page only', () => {
    const later = '2099-01-01T00:00:00.000Z'
    const dated = sitemapFor('visible', 'https://wear-run.com', [], {
      quotes: [{ updatedAt: later }],
    })
    const on = (path: string) => dated.find((entry) => entry.url === `https://wear-run.com${path}`)
    for (const path of ['', ...FAMILY_PAGES.map((page) => page.path)]) {
      expect(on(path)?.lastModified, path || '/').toEqual(new Date(later))
    }
    expect(on('/ru/custom-teamwear-manufacturer')?.lastModified).toEqual(new Date(later))
    for (const path of ['/products', '/case-studies', '/contact']) {
      expect(on(path)?.lastModified, path).toEqual(new Date(PAGE_DATES[path]?.on ?? ''))
    }
    // An older quote moves nothing.
    const older = sitemapFor('visible', 'https://wear-run.com', [], {
      quotes: [{ updatedAt: '2020-01-01T00:00:00.000Z' }],
    })
    expect(older.find((entry) => entry.url === 'https://wear-run.com')?.lastModified).toEqual(
      new Date(PAGE_DATES['/']?.on ?? ''),
    )
  })

  it('keep the page date when every garment and post is older', () => {
    const earlier = '2020-01-01T00:00:00.000Z'
    const dated = sitemapFor(
      'visible',
      'https://wear-run.com',
      [{ slug: 'kit', category: 'Outerwear', updatedAt: earlier, colours: [{ slug: 'black' }] }],
      { posts: [{ path: '/journal/a', updatedAt: earlier }] },
    )
    const on = (path: string) => dated.find((entry) => entry.url === `https://wear-run.com${path}`)
    expect(on('/products')?.lastModified).toEqual(new Date(PAGE_DATES['/products']?.on ?? ''))
    expect(on('/journal')?.lastModified).toEqual(new Date(PAGE_DATES['/journal']?.on ?? ''))
  })
})

describe('the Russian section in the sitemap (2026-11-15)', () => {
  const origin = 'https://wear-run.com'
  const garment = {
    slug: 'rxps',
    category: 'Teamwear & Uniforms',
    defaultColourSlug: 'wine',
    colours: [{ slug: 'wine' }],
    updatedAt: '2026-11-01T00:00:00.000Z',
  }
  const visible = sitemapFor('visible', origin, [garment], {
    posts: [{ path: '/journal/a-post', updatedAt: '2026-11-01T00:00:00.000Z' }],
  })
  const at = (url: string) => visible.find((entry) => entry.url === url)

  it('lists every website page twice, the Russian one under /ru with the same pair', () => {
    const pair = {
      en: `${origin}/contact`,
      ru: `${origin}/ru/contact`,
      'x-default': `${origin}/contact`,
    }
    expect(at(`${origin}/contact`)?.alternates?.languages).toEqual(pair)
    expect(at(`${origin}/ru/contact`)?.alternates?.languages).toEqual(pair)
    expect(at(`${origin}/ru`)?.alternates?.languages).toMatchObject({
      en: origin,
      ru: `${origin}/ru`,
    })
    expect(at(`${origin}/ru/guides/aql-inspection`)).toBeDefined()
    expect(at(`${origin}/ru/custom-teamwear-manufacturer`)).toBeDefined()
    expect(at(`${origin}/ru/journal`)).toBeDefined()
  })

  it('gives every Russian static page its own Russian date, never inheriting English', () => {
    const bare = sitemapFor('visible', origin)
    const bareAt = (url: string) => bare.find((entry) => entry.url === url)
    for (const [path, date] of Object.entries(PAGE_DATES)) {
      const ruUrl = path === '/' ? `${origin}/ru` : `${origin}/ru${path}`
      expect(bareAt(ruUrl)?.lastModified, ruUrl).toEqual(new Date(date.ru.on))
    }
    for (const [path, byline] of Object.entries(BYLINES)) {
      const ruUrl = `${origin}/ru${path}`
      expect(bareAt(ruUrl)?.lastModified, ruUrl).toEqual(new Date(byline.changedRu.on))
    }
    // Negative control: /products has a newer English date than Russian, and Russian must NOT copy it.
    expect(bareAt(`${origin}/products`)?.lastModified).toEqual(
      new Date(PAGE_DATES['/products']?.on ?? ''),
    )
    expect(bareAt(`${origin}/ru/products`)?.lastModified).toEqual(
      new Date(PAGE_DATES['/products']?.ru.on ?? ''),
    )
    expect(bareAt(`${origin}/ru/products`)?.lastModified).not.toEqual(
      bareAt(`${origin}/products`)?.lastModified,
    )
    // Dynamic items (garment, post, quote) still advance /ru/* when newer than the Russian words date.
    const later = '2099-01-01T00:00:00.000Z'
    const withItems = sitemapFor(
      'visible',
      origin,
      [{ slug: 'kit', category: 'Outerwear', updatedAt: later, colours: [{ slug: 'black' }] }],
      { posts: [{ path: '/journal/a', updatedAt: later }] },
    )
    const itemAt = (url: string) => withItems.find((entry) => entry.url === url)
    expect(itemAt(`${origin}/ru/products`)?.lastModified).toEqual(new Date(later))
    expect(itemAt(`${origin}/ru/custom-outerwear-manufacturer`)?.lastModified).toEqual(
      new Date(later),
    )
    expect(itemAt(`${origin}/ru/journal`)?.lastModified).toEqual(new Date(later))
    // An unrelated buyer page keeps its Russian static date.
    expect(itemAt(`${origin}/ru/custom-teamwear-manufacturer`)?.lastModified).toEqual(
      new Date(PAGE_DATES['/custom-teamwear-manufacturer']?.ru.on ?? ''),
    )
  })

  it('gives no Russian twin to a post', () => {
    expect(at(`${origin}/ru/journal/a-post`)).toBeUndefined()
    expect(at(`${origin}/journal/a-post`)?.alternates).toBeUndefined()
  })

  it('lists each garment’s Russian page right after its English one, with the same pair (owner, 2026-11-16)', () => {
    const colours = [{ slug: 'wine', image: { url: 'https://media.wear-run.com/a.webp' } }]
    const entries = sitemapFor('visible', origin, [
      { slug: 'rxps', defaultColourSlug: 'wine', colours },
    ]).filter((entry) => isGarment(entry.url) || isRussianGarment(entry.url))
    const pair = {
      en: `${origin}/products/rxps/wine`,
      ru: `${origin}/ru/products/rxps/wine`,
      'x-default': `${origin}/products/rxps/wine`,
    }
    expect(entries.map((entry) => entry.url)).toEqual([pair.en, pair.ru])
    for (const entry of entries) expect(entry.alternates?.languages).toEqual(pair)
    expect(entries[1]?.images).toEqual(entries[0]?.images)
  })

  it('lists neither language while the site is hidden', () => {
    expect(sitemapFor('hidden', origin, [garment])).toEqual([])
  })
})

describe('CMS page images in the sitemap', () => {
  const origin = 'https://wear-run.com'

  // Live, 30 Dec 2026: the 12 product-line pages listed 682 pictures they do not show, left out 260 they
  // do, and took the date of garments that are not on them, because the sitemap went by family alone.
  it('gives a product-line page the pictures and the date of the garments it shows', () => {
    const garment = (slug: string, category: string, garmentType: string, day: number) => ({
      slug,
      category,
      garmentType,
      updatedAt: `2099-01-0${day}T00:00:00.000Z`,
      colours: [{ slug: 'wine', image: { url: `https://media.wear-run.com/${slug}.webp` } }],
    })
    const garments = [
      garment('soccer', 'Teamwear & Uniforms', 'Soccer Jersey', 1),
      garment('gridiron', 'Teamwear & Uniforms', "Men's American Football Jersey", 2),
      garment('tracksuit', 'Teamwear & Uniforms', "Men's Tracksuit", 3),
      garment('hoodie', 'Casual Wear', 'Crop Hoodie', 4),
      garment('jacket', 'Casual Wear', 'Leather Jacket', 5),
    ]
    const entries = sitemapFor('visible', origin, garments)
    for (const [path, shown, day] of [
      ['/custom-football-kit-manufacturer', ['soccer'], 1],
      ['/custom-american-football-uniform-manufacturer', ['gridiron'], 2],
      // Across families: the teamwear tracksuit stands on the casual page's hoodie line.
      ['/custom-hoodie-and-tracksuit-manufacturer', ['tracksuit', 'hoodie'], 4],
    ] as const)
      for (const url of [`${origin}${path}`, `${origin}/ru${path}`]) {
        const entry = entries.find((each) => each.url === url)
        expect(entry?.images, url).toEqual(
          shown.map((slug) => `https://media.wear-run.com/${slug}.webp`),
        )
        expect(entry?.lastModified, url).toEqual(new Date(`2099-01-0${day}T00:00:00.000Z`))
      }
    // The family's own page still has every garment of the family, and its factory photo.
    const family = entries.find((each) => each.url === `${origin}/custom-teamwear-manufacturer`)
    expect(family?.images).toHaveLength(4)
    expect(family?.lastModified).toEqual(new Date('2099-01-03T00:00:00.000Z'))
  })

  it('lists the pictures a page shows, each once and safe in XML, and never a share card', () => {
    const garments = [
      {
        slug: 'rxps',
        category: 'Teamwear & Uniforms',
        defaultColourSlug: 'wine',
        colours: [
          { slug: 'wine', image: { url: 'https://media.wear-run.com/rxps-wine.webp' } },
          { slug: 'navy', image: { url: 'https://media.wear-run.com/rxps-navy.webp' } },
        ],
      },
    ]
    const entries = sitemapFor('visible', origin, garments, {
      posts: [
        {
          path: '/journal/factory-tour',
          updatedAt: '2026-12-01T00:00:00.000Z',
          hero: { url: 'https://media.wear-run.com/journal-hero.webp' },
        },
      ],
      caseStudies: [
        {
          path: '/case-studies/club-kit',
          updatedAt: '2026-12-02T00:00:00.000Z',
          images: [
            { url: 'https://media.wear-run.com/case-1.webp' },
            { url: 'https://media.wear-run.com/case-1.webp' },
            { url: 'https://media.wear-run.com/bad.webp?w=1&h=2' },
          ],
        },
      ],
    })
    const at = (url: string) => entries.find((entry) => entry.url === url)

    // A share card is words on a plain ground, drawn for link previews: no visitor sees it on the page.
    for (const entry of entries) {
      if (isGarment(entry.url) || isRussianGarment(entry.url) || !entry.images) continue
      expect(entry.images.length, entry.url).toBeGreaterThan(0)
      expect(new Set(entry.images).size, `duplicate images on ${entry.url}`).toBe(
        entry.images.length,
      )
      for (const image of entry.images) {
        expect(image.startsWith('https://'), `${entry.url}: ${image}`).toBe(true)
        expect(image, entry.url).not.toContain('/share/')
        expect(image, `${entry.url}: ${image}`).not.toMatch(/[&<>"'\s]/)
      }
    }

    // /inside-the-factory carries factory photos; /about carries every photo it shows.
    expect(at(`${origin}/inside-the-factory`)?.images).toEqual(
      expect.arrayContaining([
        `${origin}/factory/exterior-1600.webp`,
        `${origin}/factory/cutting-1600.webp`,
      ]),
    )
    expect(at(`${origin}/about`)?.images).toEqual(
      expect.arrayContaining([
        `${origin}/factory/works-front-wide-3200.webp`,
        `${origin}/factory/portrait-ghafuree-1156.webp`,
      ]),
    )

    // 25 Dec 2026: /about listed 3 of the 19 pictures it shows, the factory page three it does not
    // show, and the guides that do show them none. Each page's own source says what it draws.
    const aboutSource = readFileSync(
      join(import.meta.dirname, '../components/site/AboutPage.tsx'),
      'utf8',
    )
    const slugsOf = (url: string) =>
      (at(url)?.images ?? []).flatMap(
        (image) => /\/factory\/(.+)-\d+\.webp$/.exec(image)?.[1] ?? [],
      )
    for (const url of [`${origin}/about`, `${origin}/ru/about`]) {
      const listed = slugsOf(url)
      for (const [, slug] of aboutSource.matchAll(/picture=\{pictureOf\('([a-z-]+)'/g))
        expect(listed, `${url}: ${slug}`).toContain(slug)
      for (const { photo } of [...ABOUT_PAGE.floor.figures, ...ABOUT_PAGE.people.generations])
        expect(listed, `${url}: ${photo}`).toContain(photo)
      for (const { id } of ABOUT_PAGE.whatWeMake.links)
        expect(listed, `${url}: make-${id}`).toContain(`make-${id}`)
      expect(new Set(listed).size, url).toBe(listed.length)
    }
    for (const slug of ['pattern-screen', 'design-class', 'lab-samples-ai'])
      expect(slugsOf(`${origin}/inside-the-factory`), slug).not.toContain(slug)
    for (const guide of GUIDES) {
      const shown = guide.sections.flatMap(({ photo }) => (photo ? [photo] : []))
      expect(slugsOf(`${origin}${guide.path}`), guide.path).toEqual([...new Set(shown)])
    }

    // A product-line page carries its garments.
    expect(at(`${origin}/custom-teamwear-manufacturer`)?.images).toEqual(
      expect.arrayContaining([
        'https://media.wear-run.com/rxps-wine.webp',
        'https://media.wear-run.com/rxps-navy.webp',
      ]),
    )

    // An article lists its own pictures once, and drops the one unsafe in XML (`?w=1&h=2`).
    expect(at(`${origin}/journal/factory-tour`)?.images).toEqual([
      'https://media.wear-run.com/journal-hero.webp',
    ])
    expect(at(`${origin}/case-studies/club-kit`)?.images).toEqual([
      'https://media.wear-run.com/case-1.webp',
    ])

    // A film's page lists its still, in both languages.
    expect(at(`${origin}/videos/kaizen-360`)?.images).toEqual([
      'https://media.wear-run.com/kaizen-2026-12-24-360-still.webp',
    ])
    expect(at(`${origin}/ru/videos/kaizen-360`)?.images).toEqual([
      'https://media.wear-run.com/kaizen-2026-12-24-360-still.webp',
    ])
  })

  /*
   * The material and fit pictures (owner, 2 Jan 2027: "Add all 113"). None was listed, on any of the pages
   * that show them. A page lists the files it shows, and no others.
   */
  it('lists the material and fit pictures each page shows, in both languages', () => {
    const worn = { shortDescription: 'A hoodie with mesh panels.', garmentFit: 'Compression' }
    const garment = (words: object) => ({
      slug: 'rxps',
      category: 'Teamwear & Uniforms',
      garmentType: 'Hoodie',
      colours: [{ slug: 'wine' }],
      ...words,
    })
    const materialsOf = (path: string, words: object = worn) =>
      (
        sitemapFor('visible', origin, [garment(words)], {
          materials: materialPictures(origin, [garment(words)]),
        }).find((entry) => entry.url === `${origin}${path}`)?.images ?? []
      ).flatMap((image) => /\/materials\/(.+)\.webp$/.exec(image)?.[1] ?? [])

    for (const path of ['/custom-teamwear-manufacturer', '/ru/custom-teamwear-manufacturer'])
      expect(materialsOf(path), path).toEqual(['mesh-640', 'compression-fit-640'])
    // This page leaves the fits out, so its entry does too.
    expect(materialsOf('/low-moq-sportswear-manufacturer')).toEqual(['mesh-640'])
    // NEGATIVE CONTROL: a garment that names none of them adds nothing.
    expect(materialsOf('/custom-teamwear-manufacturer', {})).toEqual([])

    const all = new Set<string>()
    for (const guide of GUIDES) {
      const shown = sectionIds(guide).flatMap((id, index) =>
        guideSamples(guide.path, id, index).flatMap((each) =>
          each.photo ? [`${each.id}-640`] : [],
        ),
      )
      const listed = materialsOf(guide.path)
      expect([...listed].sort(), guide.path).toEqual([...new Set(shown)].sort())
      for (const file of listed) all.add(file)
    }
    // The real sitemap passes them in, and no page's layout carries them (18,212 KiB of an 18,000 budget).
    const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8')
    expect(read('../app/sitemap.ts')).toContain(
      'materials: materialPictures(SITE_ORIGIN, garments)',
    )
    // Every page's layout imports this one, so it may hold no page's words at all.
    expect(read('searchVisibility.ts').match(/from '[^']+'/g)).toEqual([
      "from '@opennextjs/cloudflare'",
      "from 'next'",
    ])
    expect(read('sitemapEntries.ts')).not.toMatch(
      /from '\.\/(?:materials|guideLayout|fits|samples|materialPictures)'/,
    )
    for (const file of ['materialPictures.ts', 'materials.ts', 'guideLayout.ts', 'sampleBoard.ts'])
      expect(read(file), `${file} carries the Russian glossary into the sitemap`).not.toMatch(
        /from '\.\/(?:glossary\.ru|samples)'/,
      )

    // The glossary shows the small file, and no large one.
    const glossary = materialsOf('/ru/glossary')
    expect(glossary.length).toBeGreaterThan(30)
    for (const file of glossary) {
      expect(file).toMatch(/-320$/)
      all.add(file)
    }
    for (const file of all)
      expect(
        existsSync(join(import.meta.dirname, `../../public/materials/${file}.webp`)),
        file,
      ).toBe(true)
  })
})
