import {
  colourNameRu,
  isBall,
  DEFAULT_SITE_SETTINGS,
  EMPTY_FOOTER,
  type FooterHours,
  type FooterSettings,
  type ViewerSiteSettings,
} from '@run-apparel/shared'
import { isAddressableColourway } from './colourwayAccess'
import { FAMILIES } from './families'
import { onSiteMedia } from './siteMedia'

/**
 * Pure projections for the public marketing pages.
 *
 * WHY THESE ARE SEPARATE FROM content.ts. `apps/cms/vitest.config.ts` excludes
 * "bootstrap + I/O shells with no branch of their own" from coverage and says the
 * honest way to raise the number is an integration suite, not a wider include
 * pattern. The rules below are neither bootstrap nor I/O: they decide what a buyer
 * sees, they have real branches, and they are exactly the logic that would silently
 * rot. So they live here, take plain objects, and are unit-tested — while content.ts
 * stays a thin Payload wrapper around them.
 */

/*
 * The footer's types and its default copy live in @run-apparel/shared (siteFooter.ts) since
 * visual audit VA-31 (2026-10-02): the garment pages draw the same footer, from the same
 * projection. Re-exported here so the website's code and tests keep one import path.
 */
export { EMPTY_FOOTER, type FooterSettings }

/**
 * The shared settings the viewer also uses, plus the tab icon only the public site needs.
 * Kept as an EXTENSION rather than added to ViewerSiteSettings in packages/shared: that type
 * is the viewer's API contract, and the viewer has no tab icon to set. Widening it would
 * push a field into the public viewer payload that nothing there reads.
 */
export interface PublicSiteSettings extends ViewerSiteSettings {
  /** Owner-uploaded tab icon. `null` falls back to the built-in mark in public/. */
  logoUrl: string | null
  logoMimeType: string | null
  /**
   * Required here: the website always projects one. Optional on ViewerSiteSettings since the
   * garment pages joined it (VA-31), because an API answer cached before then has none.
   */
  footer: FooterSettings
  /**
   * Each family card's list on the home page (D44), by family slug, in the CMS's order; a family
   * with none is absent. Read from the `familyLists` group (`globals/SiteSettings.ts`).
   */
  familyLists: Readonly<Record<string, readonly string[]>>
}

/**
 * What every public page falls back to when D1 cannot be read — and the ONLY settings the
 * 404 renders, because that page reads no database on purpose (`src/app/not-found.tsx`).
 * One definition, so the footer on a broken link is exactly the footer `getSiteSettings()`
 * serves during an outage. It lives here and not in content.ts because content.ts imports
 * Payload, and the 404 must not.
 */
export const FALLBACK_SITE_SETTINGS: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  // No list rather than a typed copy of the CMS's: an outage shows the cards without one.
  familyLists: {},
}

/**
 * The `familyLists` group (D44): each family's array of `{ name }` rows, by the family's slug. Blank
 * rows are dropped; a family whose list is empty is left out, and its card shows none.
 */
export function projectFamilyLists(
  doc: Record<string, unknown> | null | undefined,
): Record<string, string[]> {
  const group =
    doc?.familyLists && typeof doc.familyLists === 'object'
      ? (doc.familyLists as Record<string, unknown>)
      : {}
  const lists: Record<string, string[]> = {}
  for (const family of FAMILIES) {
    const rows = group[family.listField]
    const names = (Array.isArray(rows) ? rows : [])
      .map((row) => text((row as { name?: unknown } | null)?.name))
      .filter(Boolean)
    if (names.length > 0) lists[family.slug] = names
  }
  return lists
}

const DAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

function projectHours(capacity: Record<string, unknown> | null): FooterHours | null {
  const first = DAY_INDEX[text(capacity?.hoursFirstDay)]
  const last = DAY_INDEX[text(capacity?.hoursLastDay)]
  const open = text(capacity?.hoursOpen)
  const close = text(capacity?.hoursClose)
  if (first === undefined || last === undefined) return null
  if (!CLOCK.test(open) || !CLOCK.test(close)) return null
  return { firstDay: first, lastDay: last, open, close }
}

export function projectFooter(doc: Record<string, unknown> | null | undefined): FooterSettings {
  const copy = (key: 'ctaLabel' | 'ctaQuestion' | 'ctaSubline' | 'ctaPromise') =>
    text(doc?.[key]) || EMPTY_FOOTER[key]
  const capacity =
    doc?.capacity && typeof doc.capacity === 'object'
      ? (doc.capacity as Record<string, unknown>)
      : null
  const rows = (value: unknown): Record<string, unknown>[] =>
    Array.isArray(value)
      ? value.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      : []
  return {
    ctaLabel: copy('ctaLabel'),
    ctaQuestion: copy('ctaQuestion'),
    ctaSubline: copy('ctaSubline'),
    ctaPromise: copy('ctaPromise'),
    capacity: {
      moq: text(capacity?.moq),
      leadTime: text(capacity?.leadTime),
      hours: projectHours(capacity),
    },
    worksCoordinates: text(doc?.worksCoordinates),
    certifications: rows(doc?.certifications)
      .map((r) => text(r.name))
      .filter(Boolean),
    socialLinks: rows(doc?.socialLinks)
      .map((r) => ({ label: text(r.label), url: text(r.url) }))
      .filter((r) => r.label && /^https:\/\/\S+$/.test(r.url)),
  }
}

/** One card on the public product gallery. */
export interface ProductCard {
  slug: string
  productName: string
  productCode: string
  category: string
  /**
   * The plain type ("Men's Cycling Bib Shorts"), `''` when none is typed. Not drawn on the card: it
   * lists a Teamwear garment under its sport (`lib/sports.ts`, polish S7).
   */
  garmentType: string
  shortDescription: string
  /** Technical specifications for machine-readable documents (llms-full.txt) */
  fabricComposition?: string
  gsm?: string
  garmentFit?: string
  /**
   * The product's "Special features", one short phrase each, in row order; `[]` when none. №03 lists
   * them under its garment (D43), read as `endpoints/projectViewer.ts` reads them for the viewer.
   */
  performanceFeatures?: string[]
  /** Poster for the card. `null` renders the drawn placeholder, never a broken image. */
  posterUrl: string | null
  posterAlt: string
  /** The colourway the card links to — the first addressable one, i.e. the default. */
  defaultColourSlug: string
  /** Colour names, in row order. Each colour's swatch rides on `colours`. */
  colourNames: string[]
  /** One swipeable picture per addressable colourway, in row order. */
  colours: CardColour[]
  /**
   * When the product was last saved, as the database wrote it; `null` when it holds no
   * readable date. The sitemap's `lastmod` (2026-09-30): never invented, never "now".
   */
  updatedAt: string | null
  /**
   * The default colour's 3D model, for the home page's live garment (2026-09-29), framed and
   * coloured as the viewer shows it. `null` keeps the still poster — never a URL a visitor
   * cannot fetch.
   */
  model: LiveModel | null
}

/** What the home page needs to render a garment the way `endpoints/projectViewer.ts` serves it. */
export interface LiveModel {
  url: string
  /** The default colour's variant inside a single-GLB product; `null` in per-colour mode. */
  variantId: string | null
  /**
   * Every colour's variant inside a single-GLB product, by colour slug, for №03's colour dots
   * (polish D2): a dot switches the live garment to it. Empty in per-colour mode, where a colour
   * is another file, not a variant to switch to in place; a colour with no variant name is absent.
   */
  variants: Readonly<Record<string, string>>
  camera: { orbit: string; target: string; fieldOfView: string }
}

/**
 * One colour on a gallery card: the studio render where the colour has one, else its 3D
 * poster (owner's call, 2026-09-28). `image: null` draws the placeholder for that colour.
 */
export interface CardColour {
  slug: string
  /** As the page shows it: a ball's colour is Russian on a Russian page (`cardsRu`). */
  name: string
  /** The CMS's own name, where `name` is Russian: for the team's inbox and an English search. */
  nameEn?: string
  /**
   * The colour's swatch, `#rrggbb`, painted into its dot on the card (visual audit VA-30,
   * owner-approved 2026-10-01) — the same `hexSwatch` the garment page paints its swatches
   * with. `null` when the row has none or holds anything but a colour code; the dot then
   * draws an empty ring rather than a guessed colour.
   */
  swatch: string | null
  image: { url: string; alt: string; kind: 'render' | 'poster' } | null
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/**
 * Merge a saved `site-settings` global over the shared defaults, field by field.
 *
 * Field by field rather than `doc ?? DEFAULT`, because a global saved once with one
 * blank optional field should fall back for that value alone rather than discard
 * every other value the owner did fill in.
 */
export function mergeSiteSettings(
  doc: Record<string, unknown> | null | undefined,
): PublicSiteSettings {
  // The text fields only: the footer is an object with its own projection, below.
  const pick = (key: Exclude<keyof ViewerSiteSettings, 'footer'>): string =>
    text(doc?.[key]) || DEFAULT_SITE_SETTINGS[key]
  // Populated only at depth >= 1. At depth 0 Payload leaves an upload as a bare row
  // id, which is a number, not a URL — rendering it would emit a broken icon link.
  const logo = doc?.logo
  const logoDoc =
    logo && typeof logo === 'object' ? (logo as { url?: unknown; mimeType?: unknown }) : null
  return {
    logoUrl: onSiteMedia(text(logoDoc?.url)) || null,
    logoMimeType: text(logoDoc?.mimeType) || null,
    companyName: pick('companyName'),
    email: pick('email'),
    whatsappNumber: pick('whatsappNumber'),
    temporaryWordmark: pick('temporaryWordmark'),
    footerLine: pick('footerLine'),
    legalLine: pick('legalLine'),
    footer: projectFooter(doc),
    familyLists: projectFamilyLists(doc),
  }
}

/** The cards as a Russian page shows them: the balls' colours in Russian, garments' as they are. */
export const cardsRu = (cards: readonly ProductCard[]): ProductCard[] =>
  cards.map((card) =>
    isBall(card.garmentType)
      ? {
          ...card,
          colourNames: card.colourNames.map((name) => colourNameRu(name, card.garmentType)),
          colours: card.colours.map((colour) => ({
            ...colour,
            name: colourNameRu(colour.name, card.garmentType),
            nameEn: colour.name,
          })),
        }
      : card,
  )

/**
 * Project one product document into a gallery card, or `null` if the viewer could not
 * serve it.
 *
 * ⚠️ RETURNING null IS THE POINT. `buildViewerResponse` 404s a published product with
 * no addressable colourway, and both use `isAddressableColourway` so they cannot
 * disagree. A looser rule here would advertise a garment whose detail page refuses to
 * load, with both sides green — the only symptom a buyer clicking a card and meeting
 * "[ REFERENCE UNAVAILABLE ]".
 *
 * `hexSwatch` IS PROJECTED SINCE 2026-10-02, onto each card colour as `swatch` (visual audit
 * VA-30, owner-approved). It was held back because its field description said "Buyers never
 * see it" — which had stopped being true: the garment pages paint every swatch from it, and
 * all 200 live colours carry one. So the gallery's dots showed grey where every other screen
 * showed the colour. The description now says where buyers see it (colourways.ts).
 */
export function toProductCard(
  product: Record<string, unknown> | null | undefined,
): ProductCard | null {
  if (!product) return null
  const slug = text(product.slug)
  if (!slug) return null

  const colourways = (Array.isArray(product.colourways) ? product.colourways : []).filter(
    (colour): colour is Record<string, unknown> =>
      !!colour &&
      typeof colour === 'object' &&
      isAddressableColourway(colour as Record<string, unknown>),
  )
  if (colourways.length === 0) return null

  const productName = text(product.productName) || slug
  const poster = pickPoster(product, colourways[0]?.posterPreview)

  return {
    slug,
    productName,
    productCode: text(product.productCode),
    category: text(product.category),
    garmentType: text(product.garmentType),
    shortDescription: text(product.shortDescription),
    fabricComposition: text(product.fabricComposition),
    gsm: text(product.gsm),
    garmentFit: text(product.garmentFit),
    performanceFeatures: (Array.isArray(product.performanceFeatures)
      ? product.performanceFeatures
      : []
    )
      .map((row) => text((row as { feature?: unknown } | null)?.feature))
      .filter(Boolean),
    posterUrl: poster.url,
    posterAlt: poster.alt || `${productName}, 3D product reference`,
    defaultColourSlug: text(colourways[0]?.slug),
    colourNames: colourways.map((colour) => text(colour.displayName) || text(colour.slug)),
    colours: colourways.map((colour, index) =>
      toCardColour(colour, productName, index === 0 ? product.posterFallback : undefined),
    ),
    model: pickModel(product, colourways),
    updatedAt: Number.isNaN(Date.parse(text(product.updatedAt))) ? null : text(product.updatedAt),
  }
}

/**
 * The default colour's model, chosen exactly as `endpoints/projectViewer.ts` chooses it: one
 * GLB on the product in single mode (with the colour picked by its variant name), one per
 * colour in `separate-glb-per-colour` mode. The camera defaults are that file's, so an unset
 * product frames the same on both pages. The URL goes through the same public-host rewrite and
 * the same refusal of Payload-relative URLs as the posters (`isPubliclyFetchable` below).
 */
function pickModel(
  product: Record<string, unknown>,
  colourways: readonly Record<string, unknown>[],
): LiveModel | null {
  const defaultColour = colourways[0]
  const separate = product.variantMode === 'separate-glb-per-colour'
  const holder = separate ? defaultColour?.glbAsset : product.glbAsset
  if (!holder || typeof holder !== 'object') return null
  const url = onSiteMedia(text((holder as { url?: unknown }).url))
  if (!isPubliclyFetchable(url)) return null
  const variants: Record<string, string> = {}
  if (!separate) {
    for (const colour of colourways) {
      const slug = text(colour.slug)
      const variant = text(colour.variantId)
      if (slug && variant) variants[slug] = variant
    }
  }
  return {
    url,
    variantId: separate ? null : text(defaultColour?.variantId) || null,
    variants,
    camera: {
      orbit: text(product.frontCameraOrbit) || '0deg 82deg 105%',
      target: text(product.cameraTarget) || 'auto auto auto',
      fieldOfView: text(product.defaultFieldOfView) || '30deg',
    },
  }
}

/**
 * ⚠️ ONLY THE DEFAULT COLOUR MAY BORROW `posterFallback`. It is one picture of the garment
 * in one colour; under any other colour's name it would label that colour with somebody
 * else's picture. The other colours draw the placeholder instead.
 *
 * ⚠️ THE RENDER IS HEAVY, ON THE OWNER'S SAY-SO. Measured 2026-09-28 on media.wear-run.help:
 * `r-mrp-magenta-render.webp` 516,234 B and `rxps-wine-render.webp` 700,668 B, against
 * 34,118 B for the same colour's poster. The owner chose the full render over a smaller
 * card copy; `CardGallery` loads only the picture a visitor is looking at.
 */
function toCardColour(
  colour: Record<string, unknown>,
  productName: string,
  fallback: unknown,
): CardColour {
  const name = text(colour.displayName) || text(colour.slug)
  // The CMS refuses anything else on save (colourways.ts); checked again here because the
  // value lands in a style attribute, and a row saved before that rule could hold anything.
  const swatch = /^#[0-9a-fA-F]{6}$/.test(text(colour.hexSwatch)) ? text(colour.hexSwatch) : null
  const kinds: Array<[unknown, 'render' | 'poster']> = [
    [colour.renderImage, 'render'],
    [colour.posterPreview, 'poster'],
    [fallback, 'poster'],
  ]
  for (const [candidate, kind] of kinds) {
    if (!candidate || typeof candidate !== 'object') continue
    const media = candidate as { url?: unknown; alt?: unknown }
    const url = onSiteMedia(text(media.url))
    if (!isPubliclyFetchable(url)) continue
    return {
      slug: text(colour.slug),
      name,
      swatch,
      image: { url, alt: text(media.alt) || `${productName} in ${name}`, kind },
    }
  }
  return { slug: text(colour.slug), name, swatch, image: null }
}

/**
 * The card image: the default colourway's poster, else the product-level fallback.
 *
 * ⚠️ THE URL IS ABSOLUTE ONLY WHEN `PUBLIC_MEDIA_BASE_URL` IS SET. Measured against the
 * local D1 on 2026-09-04: with that wrangler var absent (as under `next dev`), the
 * r2Storage plugin's `generateFileURL` does not fire and Payload emits its own relative
 * `/api/media/file/<name>` route. Correct locally; in production it would put every
 * gallery poster on the uncached Payload API route instead of media.wear-run.help, so
 * `publicSite.test.ts` asserts the var at its source in wrangler.jsonc.
 *
 * A depth-0 read leaves these as numeric IDs rather than objects — that is not a
 * poster, and it must not be rendered as one.
 */
function pickPoster(
  product: Record<string, unknown>,
  colourPoster: unknown,
): { url: string | null; alt: string } {
  for (const candidate of [colourPoster, product.posterFallback]) {
    if (!candidate || typeof candidate !== 'object') continue
    const media = candidate as { url?: unknown; alt?: unknown }
    const url = onSiteMedia(text(media.url))
    if (isPubliclyFetchable(url)) return { url, alt: text(media.alt) }
  }
  return { url: null, alt: '' }
}

/**
 * ⚠️ A PAYLOAD-RELATIVE MEDIA URL IS NOT A POSTER — IT IS A 403 (audit FA-O-10).
 *
 * `Media.read` is `isAuthenticated` and must stay that way: relaxing it re-opens the
 * anonymous enumeration of `/api/media` that FA-O-08 credits as fixed, and breaks the
 * assertion in `e2e/notfound.spec.ts` whose comment records that the two branches have
 * met before. So the fix is on this side — never hand a public page a URL it is not
 * allowed to fetch.
 *
 * Measured 2026-09-07, anonymous, on the real build:
 *
 *   GET /api/media/file/n001-navy-poster-1.webp   ->  403 application/json
 *   the live public API's poster                  ->  https://media.wear-run.help/…webp
 *
 * Production sets `PUBLIC_MEDIA_BASE_URL`, so `@payloadcms/storage-r2`'s
 * `generateFileURL` fires and every URL is absolute. Without it — `next dev`, a Worker
 * deployed with the var missing, or any environment nobody thought about — Payload emits
 * its own `/api/media/file/<name>` route instead, and the gallery renders an `<img>` that
 * every visitor is refused.
 *
 * ⚠️ THE FAILURE IS INVISIBLE WITHOUT THIS, WHICH IS WHY IT IS WORTH A FUNCTION.
 * `ProductPoster` swaps in the designed placeholder once the image errors, so the page
 * looks deliberate either way — after a wasted round trip, only where JavaScript runs,
 * and with a broken image in the window before hydration. Refusing the URL up front gets
 * the same designed placeholder server-rendered, with no request at all.
 */
function isPubliclyFetchable(url: string): url is string {
  return url.startsWith('https://') || url.startsWith('http://')
}
