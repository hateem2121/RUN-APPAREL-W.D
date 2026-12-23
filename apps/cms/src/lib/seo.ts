import {
  GARMENT_PATH_PREFIX,
  PAGE_TITLE_BRAND,
  PAGE_TITLE_MAX,
  RU_GARMENT_PATH_PREFIX,
} from '@run-apparel/shared'
import type { Metadata } from 'next'
import { bylineFor } from './bylines'
import { GUIDES_INDEX } from './guides'
import { hasRussianTwin, type Locale, ruPath } from './locale'
import { SHARE_IMAGE, shareCardFor, shareImageUrl } from './shareImages'

/**
 * Canonical origin for the public site — `wear-run.com` since the domain move of
 * 2026-09-28 (it was `wear-run.help`, which now forwards every path here).
 *
 * Overridable so a preview deploy does not advertise production URLs to crawlers — a
 * wrong canonical is worse than none, because it points Google at a page this deployment
 * is not serving.
 */
export const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_ORIGIN ?? 'https://wear-run.com').replace(
  /\/$/,
  '',
)

/**
 * Machine-readable site index alternate link emitted in HTML `<head>` across public pages.
 * Included in both root layouts and `buildMetadata()` because Next.js App Router replaces
 * `metadata.alternates` wholesale when a child page defines `alternates`.
 */
export const LLMS_TXT_ALTERNATE: NonNullable<NonNullable<Metadata['alternates']>['types']> = {
  'text/markdown': [{ url: `${SITE_ORIGIN}/llms.txt`, title: 'LLM Site Index' }],
}

/**
 * Where the garment pages live: `<SITE_ORIGIN>/products/<product>/<colour>`, the address
 * printed on the QR tags since 2026-09-28. Cards and CTAs link here.
 *
 * ⚠️ IT WAS `viewer.wear-run.help` (a separate host, and `VIEWER_ORIGIN`) until the domain
 * move. The pages are still drawn by the viewer Worker — worker.mjs forwards them to it —
 * but they are pages of THIS site now, one folder below the /products listing.
 */
export const GARMENT_PAGES = `${SITE_ORIGIN}${GARMENT_PATH_PREFIX}`

/**
 * The Russian garment pages' folder, `<SITE_ORIGIN>/ru/products/<product>/<colour>` (owner,
 * 2026-11-16): the same Latin slugs, drawn by the viewer Worker like the English ones. A Russian
 * page's cards and links go here, so a buyer who reads Russian stays in Russian.
 */
const GARMENT_PAGES_RU = `${SITE_ORIGIN}${RU_GARMENT_PATH_PREFIX}`

/** The garment folder for a page's language (absolute, no trailing slash). */
export function garmentPagesFor(locale: Locale = 'en'): string {
  return locale === 'ru' ? GARMENT_PAGES_RU : GARMENT_PAGES
}

/**
 * The site's name, as `og:site_name`, the home page's `<title>` and (since 2026-10-08) the
 * WebSite and Organization structured data all give it. Google's site-name guide (updated
 * 2025-12-10) reads those together and asks for one short, common name rather than "Ltd".
 */
export const SITE_NAME = 'RUN APPAREL'

/**
 * The social preview card each page shares (polish X14): its page type's own, from
 * `shareImages.ts`.
 *
 * ⚠️ THE PAGES ONCE PROMISED A PICTURE AND DID NOT SUPPLY IT. `twitter.card` was set to
 * `summary_large_image` — an explicit undertaking to provide a large picture — with no
 * image anywhere in the metadata. Measured 2026-09-05: `og:image` and `twitter:image`
 * both absent from all three pages, so every link shared to WhatsApp, LinkedIn or
 * Slack rendered as a bare grey box. Promising a picture and omitting it is worse than
 * declaring `summary`.
 *
 * 1200x630 is the ratio every major platform crops to. The 1200x1500 garment posters in
 * `apps/viewer/public/og/` are portrait link-preview cards for individual colourways and
 * are NOT interchangeable with this. Until polish X14 every page named `og-default.png`,
 * which still showed the address of before the domain move; it stays in `public/`, unchanged,
 * for the links already shared. Regenerate the cards with
 * `apps/cms/scripts/gen-share-images.mjs` after a page's label or headline changes.
 */
function shareImage(path: string, locale: Locale = 'en') {
  const card = shareCardFor(path, locale)
  return {
    url: shareImageUrl(card, SITE_ORIGIN),
    width: SHARE_IMAGE.width,
    height: SHARE_IMAGE.height,
    alt: card.alt,
    type: SHARE_IMAGE.type,
  }
}

/**
 * The title a search result shows for a page: its `metaTitle` when it has one, else its `title`.
 *
 * ⚠️ TWO FIELDS, BECAUSE ONE NAME FEEDS FOUR PLACES. A hub's `title` is also its breadcrumb, its
 * footer link and its `llms.txt` line ("FAQ", "Policies"), where a long name crowds the row. The
 * site check of 2026-10-26 found eleven results reading only "FAQ | RUN APPAREL" and the like;
 * the owner approved a descriptive title for each that day, for the `<title>` alone.
 */
export function metaTitleOf(page: { readonly title: string; readonly metaTitle?: string }): string {
  return page.metaTitle ?? page.title
}

/**
 * Build page metadata with a canonical URL and matching social tags.
 *
 * WHY A HELPER RATHER THAN PER-PAGE OBJECTS. The viewer learned this the hard way: OG
 * tags that exist in one place and not another produce link previews that are right on
 * some pages and generic on others, and nothing fails. One builder means a new page
 * cannot forget the canonical, and `path` is the only thing a page has to get right.
 */
export function buildMetadata({
  title,
  description,
  path,
  locale = 'en',
  image,
}: {
  title: string
  description: string
  /** Root-relative, leading slash, e.g. `/products`. ALWAYS the English path, for both languages. */
  path: string
  /** `ru` for a page of the Russian section: its canonical becomes `/ru…` (lib/locale.ts). */
  locale?: Locale
  /** Optional share picture override (e.g. a video still); defaults to `shareCardFor(path, locale)`. */
  image?: { url: string; width: number; height: number; alt: string; type?: string }
}): Metadata {
  const at = (pagePath: string) => `${SITE_ORIGIN}${pagePath === '/' ? '' : pagePath}`
  const url = at(locale === 'ru' ? ruPath(path) : path)
  // Russian pages serve their own Cyrillic share card under /share/ru/ with Russian alt text.
  const picture = image ? { ...image } : shareImage(path, locale)
  /*
   * hreflang (Russian section, 2026-11-15; editorial articles updated 2026-12-20).
   * Bilingual twins carry the full en + ru + x-default set. English-only editorial routes
   * (/journal/* and /case-studies/*, per locale.ts hub-only decision) emit self-referencing
   * en + x-default alternates instead of omitting hreflang, while og:locale:alternate remains
   * emitted only when a Russian twin exists.
   */
  const hasTwin = hasRussianTwin(path)
  const languages = hasTwin
    ? { en: at(path), ru: at(ruPath(path)), 'x-default': at(path) }
    : { en: at(path), 'x-default': at(path) }
  /*
   * A buyer guide is an Open Graph `article` (guides audit, 2026-11-24: all 60 guide pages said
   * `website`). ogp.me, read 2026-11-24: `article:published_time` is "when the article was first
   * published", `article:modified_time` "when the article was last changed", and
   * `article:author` a profile, so it is sent only for a named person, as that person's page here.
   * The dates are the byline's own (bylines.ts), the same ones the page prints and its JSON-LD
   * carries. Decided here, from the path, so no guide page can forget it.
   */
  const byline = path.startsWith(`${GUIDES_INDEX.path}/`) ? bylineFor(path, locale) : undefined
  const kind = byline
    ? {
        type: 'article' as const,
        publishedTime: byline.published,
        modifiedTime: byline.changed.on,
        ...(byline.author.kind === 'person'
          ? {
              authors: [
                at(
                  locale === 'ru' && hasRussianTwin(byline.author.path)
                    ? ruPath(byline.author.path)
                    : byline.author.path,
                ),
              ],
            }
          : {}),
      }
    : { type: 'website' as const }
  /*
   * ⚠️ THE BRAND GOES WHEN THE WHOLE WOULD NOT FIT (look-and-feel audit, 28 Nov 2026). Both layouts add
   * ` | RUN APPAREL` (`template`), and 13 pages then ran past the 60 characters a search result shows
   * (10 Russian guides and policies, two case studies, a journal post), so the result cut them. The
   * owner's rule for garment titles (15 Nov 2026, `garmentPageTitle`) is to lose the brand, which is
   * beside every result anyway, before any word that says what the page is; the website follows it.
   * `absolute` is Next's way past the template.
   */
  const branded = `${title} | ${PAGE_TITLE_BRAND}`
  return {
    title: branded.length <= PAGE_TITLE_MAX ? title : { absolute: title },
    description,
    alternates: { canonical: url, languages, types: LLMS_TXT_ALTERNATE },
    openGraph: {
      ...kind,
      siteName: SITE_NAME,
      title,
      description,
      url,
      /*
       * ⚠️ `en_US`, AND `en_GB` WAS ACTIVELY WRONG RATHER THAN MERELY VAGUE (audit FA-Q-06).
       * The owner decided on AMERICAN spelling on 2026-09-04 — "colorway", "color",
       * "customization", "inquiry" — because colorway is the higher-volume search term in
       * the US and Canada, the largest target market. This tag told a crawler the opposite
       * of what the page says. `docs/CUSTOMISATION-COPY-2026-09-04.md` logged it as open;
       * the marketing site was built after and inherited the value rather than resolving it.
       */
      locale: locale === 'ru' ? 'ru_RU' : 'en_US',
      // The other language, where there is one (ogp.me: `og:locale:alternate`, "other locales this
      // page is available in"; the language audit of 2026-11-15 found it on no page).
      ...(hasTwin ? { alternateLocale: locale === 'ru' ? 'en_US' : 'ru_RU' } : {}),
      images: [picture],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [{ url: picture.url, alt: picture.alt }],
    },
  }
}

/**
 * Link previewers (WhatsApp, LinkedIn, Slack) require JPEG/PNG rather than WebP
 * (`shareImages.ts`, `.claude/rules/viewer-headers.md`). Returns false for `.webp` URLs
 * so article metadata falls back to the hub's committed JPEG share card.
 */
export function isSocialPreviewImage(url: string): boolean {
  try {
    return !new URL(url, SITE_ORIGIN).pathname.toLowerCase().endsWith('.webp')
  } catch {
    return !/\.webp(?:[?#]|$)/i.test(url)
  }
}

function articleFallbackPath(path: string): string {
  if (path.startsWith('/journal/')) return '/journal'
  if (path.startsWith('/case-studies/')) return '/case-studies'
  return path
}

/**
 * A Journal post's or a case study's metadata (PLAN.md T8): `buildMetadata`'s canonical and
 * tags, as an Open Graph `article` with its published and modified times and author (Next's
 * generateMetadata docs, 16.4.0, updated 2026-08-19), sharing its OWN picture — at least
 * 1200 × 630, which the collection enforces — on X's large card. Pinterest's article pins and
 * LinkedIn's previews read exactly these. With no usable (non-WebP) picture it falls back to
 * the hub's committed JPEG share card.
 *
 * `feed` adds `<link rel="alternate" type="application/rss+xml">` (T9).
 */
export function buildArticleMetadata({
  title,
  description,
  path,
  image,
  publishedTime,
  modifiedTime,
  authors,
  feed,
}: {
  title: string
  description: string
  path: string
  image: { url: string; width: number; height: number; alt: string } | null
  publishedTime: string
  modifiedTime: string
  authors: string[]
  feed?: { title: string; path: string }
}): Metadata {
  const base = buildMetadata({ title, description, path })
  const usable = image && isSocialPreviewImage(image.url) ? { ...image } : null
  const fallback = shareImage(articleFallbackPath(path))
  const picture = usable ?? fallback
  return {
    ...base,
    alternates: {
      ...base.alternates,
      ...(feed
        ? {
            types: {
              ...base.alternates?.types,
              'application/rss+xml': [{ url: `${SITE_ORIGIN}${feed.path}`, title: feed.title }],
            },
          }
        : {}),
    },
    openGraph: {
      ...base.openGraph,
      type: 'article',
      publishedTime,
      modifiedTime,
      authors,
      images: [picture],
    },
    twitter: {
      ...base.twitter,
      card: 'summary_large_image',
      images: [{ url: picture.url, alt: picture.alt }],
    },
  }
}

/**
 * The feed link alone, for a page that is not an article (the Journal hub): the same
 * `alternates.types` entry `buildArticleMetadata` adds.
 */
export function withFeed(metadata: Metadata, feed: { title: string; path: string }): Metadata {
  return {
    ...metadata,
    alternates: {
      ...metadata.alternates,
      types: {
        ...metadata.alternates?.types,
        'application/rss+xml': [{ url: `${SITE_ORIGIN}${feed.path}`, title: feed.title }],
      },
    },
  }
}
