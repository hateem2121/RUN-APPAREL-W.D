import { getCloudflareContext } from '@opennextjs/cloudflare'
import { buildViewerPath, GARMENT_PATH_PREFIX } from '@run-apparel/shared'
import type { Metadata, MetadataRoute } from 'next'
import { ABOUT_PAGE } from './aboutPages'
import { bylineFor } from './bylines'
import { COMPANY_PATHS } from './companyPages'
import {
  ABOUT_HERO_PHOTO,
  aboutHeroSrc,
  CONTACT_HERO_PHOTO,
  contactHeroSrc,
  FACTORY_PHOTOS,
  type FactoryPhoto,
  factoryPhotoSrc,
  factoryPhotoWidths,
  GUIDES_ONLY,
  HERO_PHOTO,
  heroPhotoSrc,
  MAKE_PICTURE_WIDTHS,
  OFF_HOME_PAGE,
  WHOLE_PHOTOS,
  wholePhoto,
} from './factoryPhotos'
import { FAMILY_PAGES, type FamilyPage, garmentsOn, orderPhotoSlug } from './familyPages'
import { FAQ_PATHS } from './faqs'
import {
  FILM_SECONDS,
  FILM_UPLOAD_DATE,
  FILM_WATCH_PAGES,
  type FilmWatch,
  filmWatchWords,
} from './filmWatch'
import { FIT_GUIDE, FITS } from './fits'
import { GLOSSARY_INDEX, GLOSSARY_TERMS } from './glossary'
import { GUIDE_SAMPLES } from './guideLayout'
import { GUIDE_PATHS, GUIDES } from './guides'
import { hasRussianTwin, type Locale, ruPath } from './locale'
import { ALL_MATERIALS } from './materials'
import { pageDateFor } from './pageDates'
import type { ProductCard } from './content'
import { sampleBoardOf } from './sampleBoard'
import { POLICY_PATHS } from './policies'

/**
 * Whether search engines may index the public site.
 *
 * Owner decision 2026-09-06: the site launches as a beta on its real address and stays
 * OUT of search results until the owner calls it final. The switch is a deploy-time
 * setting — `vars.SITE_INDEXING` in wrangler.jsonc — because the owner asked for one
 * that cannot be flipped by a click in the admin. Flipping it is a code change, a PR
 * and a deploy, and the value is read at request time so no rebuild is needed.
 *
 * ⚠️ FAILS CLOSED. Only the exact word `visible` opens the site. Unset, blank, a typo
 * or a wrong case all mean hidden, so a Worker deployed without the var, or a local
 * server that never sees wrangler's vars, can never advertise a half-finished site.
 */
export type SearchVisibility = 'hidden' | 'visible'

export function parseSearchVisibility(raw: unknown): SearchVisibility {
  return raw === 'visible' ? 'visible' : 'hidden'
}

/**
 * The Worker's own bindings first, then the process (`next start` for the browser
 * suite, vitest), then hidden. Same order payload.config.ts uses for its vars.
 */
export async function searchVisibility(): Promise<SearchVisibility> {
  const context = await getCloudflareContext({ async: true }).catch(() => null)
  const fromWorker = (context?.env as Record<string, unknown> | undefined)?.SITE_INDEXING
  return parseSearchVisibility(fromWorker ?? process.env.SITE_INDEXING)
}

/**
 * `undefined` when visible, deliberately — NOT `{ index: true }`. Declaring `index`
 * in the layout replaced the 404 page's own `noindex` after hydration (measured
 * 2026-09-05; the account is in layout.tsx). A crawler indexes by default; only the
 * hidden case needs saying.
 */
export function robotsFor(visibility: SearchVisibility): Metadata['robots'] | undefined {
  return visibility === 'hidden' ? { index: false } : undefined
}

/**
 * The site's own pages, then one entry per garment colour.
 *
 * ⚠️ THE GARMENTS JOINED ON 2026-09-28. Until then they lived on viewer.wear-run.help with
 * its own sitemap, and a sitemap may only speak for the host that serves it. Since the
 * domain move they are pages of this host, at `/products/<product>/<colour>`. Each colour
 * page is its own canonical URL (the viewer Worker writes it); the colourless
 * `/products/<product>` is the default colour's page under a second address and is
 * deliberately not listed. Built from the live catalogue, so a new garment is offered to
 * crawlers the moment it is published — the hand-kept viewer sitemap it replaces had
 * silently missed 45 of 55 garment pages once (2026-09-04).
 *
 * ⚠️ `lastModified` IS A MEASURED DATE OR NOTHING (2026-09-30). This file used to say "no
 * `lastModified`: a date nobody updates is worse than none", and that still holds for the pages
 * with no honest date. The guides, policies and careers have one since 2026-10-08: the time
 * their words last changed, from `bylines.ts`, whose test fails when the words move without
 * it. Every other page of the site has one since 2026-10-26, from `pageDates.ts`, held the same
 * way; a page that also shows garments or posts takes the newest one's date when it is later. A
 * garment's is the database's own: the
 * product's `updatedAt`, which Payload moves on every save. Google reads `lastmod` to decide
 * what to fetch again and ignores `changefreq` and `priority` outright, so until this day
 * the sitemap said nothing Google uses about 205 pages. A missing or unreadable date emits
 * no field, never "now".
 *
 * ⚠️ ONE ENTRY PER GARMENT SINCE 2026-10-08, AT ITS DEFAULT COLOUR (owner: "list 40
 * garments"). Search Console that day: 208 addresses "Discovered – currently not indexed",
 * most of them colour pages that differ from their siblings by one word. Google's sitemap
 * guide (updated 2026-07-08): "choose the URL you prefer and include that in the sitemap
 * instead of all URLs that lead to the same content". The other colours keep working, stay
 * their own canonical, and stay linked: /products links all 200 and each garment page's robot
 * copy links its colours (both measured that day). The default colour is the first addressable
 * row (`ProductCard.defaultColourSlug`), so this follows row order and never reorders it.
 *
 * ⚠️ EVERY COLOUR'S PICTURE RIDES ON THAT ONE ENTRY. A garment page draws its picture with
 * JavaScript, so its raw HTML holds no `<img>` (measured 2026-09-30: 0 on
 * /products/rxps/wine). An image entry is how Google Images finds it, and a page may carry up
 * to 1,000 (Google's image-sitemap guide, updated 2025-12-10). Only an absolute https address
 * is listed, and a colour with no picture adds none.
 *
 * ⚠️ A NEW PUBLIC PAGE MUST BE ADDED HERE OR IT IS NEVER OFFERED TO A CRAWLER, and
 * nothing about that is visible: the page works, every test passes, and it is simply
 * never listed. `/privacy` and `/terms` joined on 2026-09-07, in the commit after the one
 * that created them, because the file was held by concurrent work.
 *
 * The legal pages carry a low priority and `yearly` deliberately. They must be findable —
 * a privacy notice nobody can reach is not much of a notice — but they are not what this
 * site is for, and a crawler that treats them as important is spending its budget wrongly.
 */
/** With the words its buyer pages' sample card is drawn from (`sampleBoard.ts`). */
export interface SitemapGarment
  extends Partial<
    Pick<
      ProductCard,
      'shortDescription' | 'fabricComposition' | 'performanceFeatures' | 'garmentFit'
    >
  > {
  slug: string
  /** The first addressable colour, in row order; absent → the first listed colour. */
  defaultColourSlug?: string
  /** The product's `updatedAt` as the database wrote it. Absent or unreadable: no date. */
  updatedAt?: string | null
  /** The family's name (`Family.name`) and the garment's type, which say the buyer pages it stands on. */
  category?: string
  garmentType?: string
  colours: ReadonlyArray<{ slug: string; image?: { url: string } | null }>
}

/**
 * ⚠️ NEXT WRITES AN IMAGE ADDRESS INTO THE XML UNESCAPED (read in next 16's
 * `resolve-route-data.js`, 2026-09-30: `<image:loc>${image}</image:loc>`). One `&` in one
 * picture's address would make the WHOLE sitemap malformed, and a crawler then reads none
 * of its 205 pages. So an address carrying a character XML reserves is left out: losing one
 * picture entry is nothing beside losing the file. Escaping it here instead would turn into
 * double escaping the day Next starts doing it.
 */
function isListablePicture(url: string): boolean {
  return url.startsWith('https://') && !/[&<>"'\s]/.test(url)
}

function listablePictures(urls: ReadonlyArray<string | null | undefined>): string[] {
  return [
    ...new Set(
      urls.filter((url): url is string => typeof url === 'string' && isListablePicture(url)),
    ),
  ]
}

/** The materials with a picture; the rest of the library has none to list. */
const PHOTOGRAPHED: ReadonlySet<string> = new Set(
  ALL_MATERIALS.filter((entry) => entry.photo).map((entry) => entry.id),
)

function withImages(urls: ReadonlyArray<string | null | undefined>): { images?: string[] } {
  const pictures = listablePictures(urls)
  return pictures.length > 0 ? { images: pictures } : {}
}

function widestFactoryPhotoUrl(origin: string, photo: FactoryPhoto): string {
  const widest = Math.max(...factoryPhotoWidths(photo))
  return `${origin}${factoryPhotoSrc(photo, widest)}`
}

function widestWholePhotoUrl(origin: string, slug: string): string {
  const photo = wholePhoto(slug)
  const widest = Math.max(...photo.widths)
  return `${origin}/factory/${photo.slug}-${widest}.webp`
}

/** A photo by its slug, uncut when the owner's whole file exists, as `AboutPage.tsx` picks it. */
function photoUrl(origin: string, slug: string): string | undefined {
  if (WHOLE_PHOTOS.some((photo) => photo.slug === slug)) return widestWholePhotoUrl(origin, slug)
  const photo = FACTORY_PHOTOS.find((each) => each.slug === slug)
  return photo && widestFactoryPhotoUrl(origin, photo)
}

/**
 * A page's `lastModified`: the time its words last changed, from its byline (2026-10-08) or, for a
 * page with none, `pageDates.ts` (2026-10-26), both kept true by their tests. A page that also
 * shows garments or posts takes the newest one's date when it is later. A page with no readable
 * date states none.
 */
function wordsChanged(
  path: string,
  items: ReadonlyArray<string | null | undefined> = [],
  locale: Locale = 'en',
): { lastModified?: Date } {
  const dates = [bylineFor(path, locale)?.changed.on ?? pageDateFor(path, locale)?.on, ...items]
    .map(realDate)
    .filter((date): date is Date => date !== null)
  if (dates.length === 0) return {}
  return { lastModified: new Date(Math.max(...dates.map((date) => date.getTime()))) }
}

function realDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : new Date(time)
}

/** A published Journal post or case study: its address, the database's date, and its pictures. */
export interface SitemapArticle {
  path: string
  updatedAt?: string | null
  hero?: { url: string } | null
  images?: ReadonlyArray<{ url: string } | null>
}

function articlePictures(article: SitemapArticle): string[] {
  return listablePictures([article.hero?.url, ...(article.images ?? []).map((image) => image?.url)])
}

/**
 * ⚠️ THE HUB IS LISTED EVEN EMPTY (owner, 2026-10-07: "Show them right away"). It was listed
 * only with its first published page while an empty hub carried `noindex` (T5); both hubs are
 * indexable from day one now, and a sitemap must list what the pages allow. Each published page
 * carries its own `updatedAt` and the pictures it shows.
 */
function articleEntries(
  origin: string,
  hub: string,
  articles: ReadonlyArray<SitemapArticle> = [],
): MetadataRoute.Sitemap {
  return [
    {
      url: `${origin}${hub}`,
      changeFrequency: 'weekly',
      priority: 0.6,
      ...wordsChanged(
        hub,
        articles.map((article) => article.updatedAt),
      ),
      ...withImages(articles.flatMap((article) => articlePictures(article))),
    },
    ...articles.map((article) => {
      const changed = realDate(article.updatedAt)
      return {
        url: `${origin}${article.path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
        ...(changed ? { lastModified: changed } : {}),
        ...withImages(articlePictures(article)),
      }
    }),
  ]
}

export function sitemapFor(
  visibility: SearchVisibility,
  origin: string,
  garments: ReadonlyArray<SitemapGarment> = [],
  content: {
    posts?: ReadonlyArray<SitemapArticle>
    caseStudies?: ReadonlyArray<SitemapArticle>
    /**
     * The clients' words the home page and the buyer pages show (`clientQuotes`, 10 Dec 2026): a
     * save of one changes those pages' words, so its date dates them too, as a garment's does.
     */
    quotes?: ReadonlyArray<{ updatedAt?: string | null }>
  } = {},
): MetadataRoute.Sitemap {
  if (visibility === 'hidden') return []
  const quoted = (content.quotes ?? []).map((quote) => quote.updatedAt)
  const saved = garments.map((garment) => garment.updatedAt)
  const allGarmentPictures = garments.flatMap((garment) =>
    garment.colours.map((colour) => colour.image?.url),
  )
  /** The file a page shows: the large one in a sample card, the small one beside a glossary term. */
  const materialUrls = (ids: readonly string[], width: 320 | 640) =>
    ids
      .filter((id) => FITS.some((fit) => fit.id === id) || PHOTOGRAPHED.has(id))
      .map((id) => `${origin}/materials/${id}-${width}.webp`)
  const familyPictures = (page: FamilyPage) => {
    const orderPhoto = orderPhotoSlug(page)
    const shown = garmentsOn(page, garments)
    const { samples, fits } = sampleBoardOf(page, shown)
    return [
      ...(orderPhoto ? [widestWholePhotoUrl(origin, orderPhoto)] : []),
      ...shown.flatMap((garment) => garment.colours.map((colour) => colour.image?.url)),
      ...materialUrls(
        [...samples, ...fits].map((sample) => sample.id),
        640,
      ),
    ]
  }
  const homeFactoryPictures = FACTORY_PHOTOS.filter((photo) => !OFF_HOME_PAGE.has(photo.slug)).map(
    (photo) => widestFactoryPhotoUrl(origin, photo),
  )
  const factoryPagePictures = FACTORY_PHOTOS.filter((photo) => !GUIDES_ONLY.has(photo.slug)).map(
    (photo) => widestFactoryPhotoUrl(origin, photo),
  )
  const aboutPictures = [
    // The front of the works: wide in the hero, tall beside the third generation.
    ...(['heroWide', 'heroTall'] as const).map(
      (shape) => `${origin}${aboutHeroSrc(shape, Math.max(...ABOUT_HERO_PHOTO.widths[shape]))}`,
    ),
    ...[
      ...ABOUT_PAGE.floor.figures.map(({ photo }) => photo),
      ...ABOUT_PAGE.people.generations.map(({ photo }) => photo),
      // Named in `AboutPage.tsx` itself; the test reads them there.
      'whole-old-ball',
      'whole-ball-stitching',
      'whole-lab',
    ].map((slug) => photoUrl(origin, slug)),
    ...ABOUT_PAGE.whatWeMake.links.map(
      ({ id }) => `${origin}/factory/make-${id}-${Math.max(...MAKE_PICTURE_WIDTHS)}.webp`,
    ),
  ]
  const guidePictures = (path: string) => [
    ...(GUIDES.find((guide) => guide.path === path)?.sections.map(
      ({ photo }) => photo && photoUrl(origin, photo),
    ) ?? []),
    ...materialUrls(
      [
        ...Object.entries(GUIDE_SAMPLES).flatMap(([at, ids]) =>
          at.startsWith(`${path}#`) ? ids : [],
        ),
        ...(path === FIT_GUIDE ? FITS.map((fit) => fit.id) : []),
      ],
      640,
    ),
  ]
  const contactHeroUrl = `${origin}${contactHeroSrc('heroWide', Math.max(...CONTACT_HERO_PHOTO.widths.heroWide))}`
  const companyPictures = (path: string) => {
    if (path === '/inside-the-factory') return factoryPagePictures
    return path === '/about' ? aboutPictures : []
  }
  const dynamicItems = new Map<string, ReadonlyArray<string | null | undefined>>([
    ['/', [...saved, ...quoted]],
    ['/products', saved],
    ...FAMILY_PAGES.map(
      (page) =>
        [
          page.path,
          [...garmentsOn(page, garments).map((garment) => garment.updatedAt), ...quoted],
        ] as const,
    ),
    ['/journal', (content.posts ?? []).map((article) => article.updatedAt)],
    ['/case-studies', (content.caseStudies ?? []).map((article) => article.updatedAt)],
    ...FILM_WATCH_PAGES.map(
      (page) =>
        [
          page.path,
          garments
            .filter((garment) => garment.slug === page.slug)
            .map((garment) => garment.updatedAt),
        ] as const,
    ),
  ])
  return withRussianTwins(
    origin,
    [
      {
        url: origin,
        changeFrequency: 'monthly',
        priority: 1,
        ...wordsChanged('/', dynamicItems.get('/')),
        ...withImages([
          `${origin}${heroPhotoSrc('heroWide', Math.max(...HERO_PHOTO.widths.heroWide))}`,
          ...homeFactoryPictures,
        ]),
      },
      {
        url: `${origin}/products`,
        changeFrequency: 'weekly',
        priority: 0.8,
        ...wordsChanged('/products', dynamicItems.get('/products')),
        ...withImages(allGarmentPictures),
      },
      // The buyer pages (2026-09-30), read from the list that holds their words, so a page
      // the owner approves is offered to crawlers in the same change that creates it.
      ...FAMILY_PAGES.map((page) => ({
        url: `${origin}${page.path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.8,
        ...wordsChanged(page.path, dynamicItems.get(page.path)),
        ...withImages(familyPictures(page)),
      })),
      ...GUIDE_PATHS.map((path) => ({
        url: `${origin}${path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
        ...wordsChanged(path),
        ...withImages(guidePictures(path)),
      })),
      // The policies hub and the approved policies (2026-10-07), from the list that holds
      // their words, so an approved policy is offered to crawlers in the same change.
      ...POLICY_PATHS.map((path) => ({
        url: `${origin}${path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
        ...wordsChanged(path),
      })),
      // The company pages — careers and community (2026-10-07), same reasoning.
      ...COMPANY_PATHS.map((path) => ({
        url: `${origin}${path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
        ...wordsChanged(path),
        ...withImages(companyPictures(path)),
      })),
      // The FAQ and the glossary (2026-10-07), from the lists that hold their words.
      ...[...FAQ_PATHS, GLOSSARY_INDEX.path].map((path) => ({
        url: `${origin}${path}`,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
        ...wordsChanged(path),
        ...(path === GLOSSARY_INDEX.path
          ? withImages(
              materialUrls(
                GLOSSARY_TERMS.map((term) => term.id),
                320,
              ),
            )
          : {}),
      })),
      ...articleEntries(origin, '/journal', content.posts),
      ...articleEntries(origin, '/case-studies', content.caseStudies),
      // The soccer balls' film watch pages (owner, 11 Dec 2026), each with its video entry. Dated by
      // their words (`pageDates.ts`) or, when later, the ball's own save: "The ball" is its description.
      ...FILM_WATCH_PAGES.map((page) => ({
        url: `${origin}${page.path}`,
        changeFrequency: 'yearly' as const,
        priority: 0.5,
        ...wordsChanged(page.path, dynamicItems.get(page.path)),
        ...withImages([page.film.still]),
        videos: filmSitemapVideos(page, 'en'),
      })),
      {
        url: `${origin}/contact`,
        changeFrequency: 'yearly',
        priority: 0.5,
        ...wordsChanged('/contact'),
        ...withImages([contactHeroUrl]),
      },
      {
        url: `${origin}/privacy`,
        changeFrequency: 'yearly',
        priority: 0.2,
        ...wordsChanged('/privacy'),
      },
      {
        url: `${origin}/terms`,
        changeFrequency: 'yearly',
        priority: 0.2,
        ...wordsChanged('/terms'),
      },
      ...garments.flatMap((garment) => {
        const colour = garment.defaultColourSlug || garment.colours[0]?.slug
        if (!colour) return []
        const changed = realDate(garment.updatedAt)
        const pictures = [
          ...new Set(
            garment.colours.map((each) => each.image?.url ?? '').filter(isListablePicture),
          ),
        ]
        return [
          {
            url: `${origin}${buildViewerPath(garment.slug, colour, GARMENT_PATH_PREFIX)}`,
            changeFrequency: 'monthly' as const,
            priority: 0.7,
            ...(changed ? { lastModified: changed } : {}),
            ...(pictures.length > 0 ? { images: pictures } : {}),
          },
        ]
      }),
    ],
    dynamicItems,
  )
}

/**
 * A watch page's video entry (Google's video sitemap guide, read 11 Dec 2026: `title`, `description`,
 * `thumbnail_loc` and a `content_loc` or `player_loc` are required; `duration` is in seconds, 1 to
 * 28800). The same words, picture and file as the page's VideoObject.
 *
 * ⚠️ NEXT WRITES THESE INTO THE XML UNESCAPED, as it does a picture's address (see
 * `isListablePicture`), so a `&` or `<` in a title would break the whole sitemap.
 * `filmWatch.test.ts` holds every field free of the characters XML reserves.
 */
function filmSitemapVideos(page: FilmWatch, locale: 'en' | 'ru') {
  const words = filmWatchWords(page, locale)
  return [
    {
      title: words.title,
      description: words.description,
      thumbnail_loc: page.film.still,
      content_loc: page.film.h264,
      duration: FILM_SECONDS,
      publication_date: FILM_UPLOAD_DATE,
    },
  ]
}

const FILM_WATCH_BY_PATH = new Map(FILM_WATCH_PAGES.map((page) => [page.path, page] as const))

/**
 * The Russian section (2026-11-15): every listed page that has a Russian twin (`hasRussianTwin`)
 * gains the hreflang pair, and its twin is listed right after it with the same pair and priority.
 * Static pages compute their own Russian `lastModified` from `bylines.ts`/`pageDates.ts` plus any
 * dynamic item dates, rather than copying English `lastModified`; 3D garment pages keep their
 * database `updatedAt`. Posts and case studies have no twin and pass through untouched.
 */
function withRussianTwins(
  origin: string,
  english: MetadataRoute.Sitemap,
  dynamicItems: ReadonlyMap<string, ReadonlyArray<string | null | undefined>>,
): MetadataRoute.Sitemap {
  return english.flatMap((entry) => {
    const path = entry.url.slice(origin.length) || '/'
    if (!hasRussianTwin(path)) return [entry]
    const at = (pagePath: string) => `${origin}${pagePath === '/' ? '' : pagePath}`
    const alternates = {
      languages: { en: at(path), ru: at(ruPath(path)), 'x-default': at(path) },
    }
    // A film's Russian page describes its video in Russian.
    const film = FILM_WATCH_BY_PATH.get(path)
    const hasStaticRuDate = Boolean(bylineFor(path, 'ru') || pageDateFor(path, 'ru'))
    const ruModified = hasStaticRuDate ? wordsChanged(path, dynamicItems.get(path), 'ru') : {}
    return [
      { ...entry, alternates },
      {
        ...entry,
        ...ruModified,
        url: at(ruPath(path)),
        alternates,
        ...(film ? { videos: filmSitemapVideos(film, 'ru') } : {}),
      },
    ]
  })
}
