/** Lowercase URL-safe slug: letters/digits separated by single hyphens. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(value: string): boolean {
  return SLUG_PATTERN.test(value)
}

/**
 * Normalise arbitrary input (QR typos, trailing slashes, uppercase) into a
 * candidate slug. Returns null when nothing slug-like remains.
 */
export function normalizeSlug(value: string): string | null {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug.length > 0 && isValidSlug(slug) ? slug : null
}

/**
 * The website folder the garment pages live in: `wear-run.com/products/<product>/<colour>`.
 *
 * Owner decision 2026-09-28, when the viewer moved off `viewer.wear-run.help` onto the
 * website's own domain. The CATEGORY is deliberately NOT in the address: it is an editable
 * dropdown ("Used for grouping only.", `apps/cms/src/collections/Products.ts`), so an edit
 * would break every printed QR tag for that garment, and Google's own starter guide says
 * words in a URL "have hardly any effect beyond appearing in breadcrumbs".
 */
export const GARMENT_PATH_PREFIX = '/products'

/**
 * The Russian garment pages' folder: `wear-run.com/ru/products/<product>/<colour>` (owner,
 * 2026-11-16: the Russian page's own words around the garment; its name and colours stay as the
 * team types them). The same Latin slugs as the English page, like every `/ru` twin on the site.
 */
export const RU_GARMENT_PATH_PREFIX = '/ru/products'

/** The garment folder a path is in: Russian, English, or none (the old viewer host's bare shape). */
export function garmentPathPrefix(
  pathname: string,
): '' | typeof GARMENT_PATH_PREFIX | typeof RU_GARMENT_PATH_PREFIX {
  if (pathname.startsWith(`${RU_GARMENT_PATH_PREFIX}/`)) return RU_GARMENT_PATH_PREFIX
  if (pathname.startsWith(`${GARMENT_PATH_PREFIX}/`)) return GARMENT_PATH_PREFIX
  return ''
}

/**
 * True for a path inside a garment folder (`/products/<product>[/<colour>]` or its `/ru` twin),
 * never the listing itself.
 */
export function isGarmentPagePath(pathname: string): boolean {
  return garmentPathPrefix(pathname) !== ''
}

/**
 * Parse a viewer path into product + colourway slugs.
 *
 * Two shapes are valid, each with or without the `/products` folder in front:
 *   /n001/navy          → { productSlug: 'n001', colourSlug: 'navy' }
 *   /n001               → { productSlug: 'n001', colourSlug: null }
 *   /products/n001/navy → { productSlug: 'n001', colourSlug: 'navy' }
 *
 * The bare shape is the one printed on the tags before 2026-09-28; `viewer.wear-run.help`
 * serves it until the move and forwards it for ever after, so it must keep parsing.
 *
 * `colourSlug: null` means "no colour was requested", which the server answers
 * with the default colour and NOT the retired-colourway notice — nothing was
 * retired. Before this, /n001 rendered the "reference unavailable" page for a
 * product that was published and working, which is what a tag printed with only
 * the product code, or a buyer trimming the URL, actually produces.
 *
 * A two-segment path whose colour segment is unparseable stays a hard null: a
 * mangled colour is a broken link, not an unspecified one.
 */
export function parseViewerPath(
  pathname: string,
): { productSlug: string; colourSlug: string | null } | null {
  // The Russian folder first: `/ru/products/x/y` read bare would be three segments, a null.
  const russian = pathname.startsWith(`${RU_GARMENT_PATH_PREFIX}/`)
  const all = (russian ? pathname.slice(RU_GARMENT_PATH_PREFIX.length) : pathname)
    .split('/')
    .filter(Boolean)
  // The folder name alone is the website's listing page, never a garment called "products".
  const segments = !russian && `/${all[0]}` === GARMENT_PATH_PREFIX ? all.slice(1) : all
  if (segments.length < 1 || segments.length > 2) return null
  const productSlug = normalizeSlug(decodeSegment(segments[0]!))
  if (!productSlug) return null
  if (segments.length === 1) return { productSlug, colourSlug: null }
  const colourSlug = normalizeSlug(decodeSegment(segments[1]!))
  if (!colourSlug) return null
  return { productSlug, colourSlug }
}

/**
 * One path segment, decoded — or '' when it cannot be, which every caller reads as "no slug".
 *
 * ⚠️ `decodeURIComponent` THROWS on a malformed escape (a lone `%`, or `%E0%A4%A`): MDN, "URIError".
 * Before the health check of 2026-12-03 the throw escaped `parseViewerPath`, which runs ahead of
 * any try/catch in the viewer Worker, so `/products/rxps/wine%` answered Cloudflare's bare
 * plain-text 500 instead of the branded not-found page (reproduced live that day). A QR scanner
 * or chat app that clips a link mid-escape produces exactly that. A mangled segment is a broken
 * link, so it gets the same answer as any other unparseable one.
 */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return ''
  }
}

/**
 * The public API path for a viewer route, as BOTH the app and the viewer's Worker ask for it.
 *
 * `colourSlug: null` drops the colour segment rather than sending it empty or stringified:
 * `/n001/null` and `/n001/` are both read by the API as a mangled colour and 404.
 *
 * ⚠️ ONE FUNCTION FOR BOTH SIDES, AND THAT IS THE POINT (2026-09-27). The Worker sends a
 * `Link: rel=preload` for this URL so the browser starts the request while the app's
 * JavaScript is still downloading. A preload is reused only when the app later asks for
 * the IDENTICAL URL; a one-character difference makes the phone download the payload
 * twice, silently, which is slower than no hint at all.
 */
export function viewerApiPath(productSlug: string, colourSlug: string | null): string {
  return colourSlug === null
    ? `/api/public/viewer/${encodeURIComponent(productSlug)}`
    : `/api/public/viewer/${encodeURIComponent(productSlug)}/${encodeURIComponent(colourSlug)}`
}

/**
 * A garment page's path. `prefix` is `GARMENT_PATH_PREFIX` on the website (its Russian twin on a
 * Russian page) and `''` on the
 * old viewer host, so a colour change keeps the visitor on the address shape they arrived on.
 */
export function buildViewerPath(
  productSlug: string,
  colourSlug: string,
  prefix: '' | typeof GARMENT_PATH_PREFIX | typeof RU_GARMENT_PATH_PREFIX = '',
): string {
  return `${prefix}/${productSlug}/${colourSlug}`
}

/**
 * Colour addresses that moved. On 24 Dec 2026 the owner replaced the Training Trouser with a new
 * design in five other colours and chose where each old link opens; lilac has no natural match.
 *
 * ⚠️ ONLY ON THE OWNER'S WORD: a colour address is printed on tags. A `Map`, so that a path like
 * `/products/constructor/name` cannot find a built-in property of a plain object.
 */
const MOVED_COLOURS: ReadonlyMap<string, string> = new Map([
  ['r-tt/heather-grey', 'ash'],
  ['r-tt/charcoal', 'black'],
  ['r-tt/royal-blue', 'navy'],
  ['r-tt/crimson', 'burgundy'],
  ['r-tt/lilac', 'forest-green'],
])

/** A colour's address today: the new one if it moved, else the same. */
export function currentColourSlug(productSlug: string, colourSlug: string): string {
  return MOVED_COLOURS.get(`${productSlug}/${colourSlug}`) ?? colourSlug
}

/**
 * The canonical lowercase, trailing-slash-free path for a parseable viewer route, preserving its
 * garment folder prefix (`/products`, `/ru/products`, or `''`) and whether a colourway was named.
 * A colour that moved (`MOVED_COLOURS`) is answered with its new address, so an old link takes one hop.
 * Returns null when the path is not a parseable viewer route.
 */
export function canonicalViewerPath(pathname: string): string | null {
  const route = parseViewerPath(pathname)
  if (!route) return null
  const prefix = garmentPathPrefix(pathname)
  if (route.colourSlug === null) return `${prefix}/${route.productSlug}`
  return `${prefix}/${route.productSlug}/${currentColourSlug(route.productSlug, route.colourSlug)}`
}
