import type { ViewerRelatedGarment } from '@run-apparel/shared'
import type { Payload, PayloadRequest } from 'payload'
import { spoilKeptRender } from '../../pageCache.mjs'
import { COPY_KEY_HEADER } from '../../pageCopy.mjs'
import { isAddressableColourway } from '../lib/colourwayAccess'
import type { ProductCard } from '../lib/projectPublic'
import { onSiteMedia } from '../lib/siteMedia'

/**
 * "More from <category>" at the end of a garment page (polish S6, 2026-10-04; the owner's
 * four, Q27): other garments of the same category, sent with the garment's own answer.
 *
 * ⚠️ IN THE GARMENT'S ANSWER, NOT A SECOND REQUEST, AND READ BESIDE THE SETTINGS. The answer is
 * the slowest thing on a garment page (publicViewer.ts measured ~900 ms of D1 reads), so this
 * list is read at the same time as the site settings, never after them, and from a list kept
 * for a minute per isolate: a warm isolate answers from memory. A second request from the page
 * would have needed its own cross-site headers, caching rules and robots entry.
 *
 * ⚠️ NOT `lib/content.ts`'s list, though it is the same query: that module is `server-only`,
 * which throws outside Next, and this file is loaded with the Payload config by the CLI that
 * runs the deploy's migrations.
 */

/** How many cards: the owner's four (Q27, 2026-10-04). */
export const RELATED_COUNT = 4

/**
 * Only the fields needed to build "More from <category>" cards. Excludes `glbAsset` (both
 * product-level and per-colourway), specification fields, and unused colourway metadata so D1
 * never hydrates 200 GLB media relations on a cache miss.
 */
export const RELATED_SELECT = {
  slug: true,
  productName: true,
  productCode: true,
  category: true,
  status: true,
  sortOrder: true,
  posterFallback: true,
  colourways: {
    slug: true,
    active: true,
    renderImage: true,
    posterPreview: true,
  },
} as const

/** Lightweight card projection for "More from <category>" (no model, specs, or full colours list). */
export interface RelatedCard {
  slug: string
  productName: string
  productCode: string
  category: string
  defaultColourSlug: string
  imageUrl: string | null
}

type PickRelatedCard =
  | RelatedCard
  | Pick<
      ProductCard,
      | 'slug'
      | 'productName'
      | 'productCode'
      | 'category'
      | 'defaultColourSlug'
      | 'posterUrl'
      | 'colours'
    >

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const isPubliclyFetchable = (url: string): boolean =>
  url.startsWith('https://') || url.startsWith('http://')

function pickCardImageUrl(
  defaultColour: Record<string, unknown>,
  posterFallback: unknown,
): string | null {
  for (const candidate of [
    defaultColour.renderImage,
    defaultColour.posterPreview,
    posterFallback,
  ]) {
    if (!candidate || typeof candidate !== 'object') continue
    const url = onSiteMedia(text((candidate as { url?: unknown }).url))
    if (isPubliclyFetchable(url)) return url
  }
  return null
}

/**
 * Project one product document into the minimal card needed by `pickRelated()`, or `null` if
 * the viewer could not serve it. Uses `isAddressableColourway()` so it agrees with the viewer
 * endpoint and preserves colourway row order.
 */
export function toRelatedCard(
  product: Record<string, unknown> | null | undefined,
): RelatedCard | null {
  if (!product) return null
  const slug = text(product.slug)
  if (!slug) return null

  const colourways = (Array.isArray(product.colourways) ? product.colourways : []).filter(
    (colour): colour is Record<string, unknown> =>
      !!colour &&
      typeof colour === 'object' &&
      isAddressableColourway(colour as Record<string, unknown>),
  )
  const defaultColour = colourways[0]
  if (!defaultColour) return null

  return {
    slug,
    productName: text(product.productName) || slug,
    productCode: text(product.productCode),
    category: text(product.category),
    defaultColourSlug: text(defaultColour.slug),
    imageUrl: pickCardImageUrl(defaultColour, product.posterFallback),
  }
}

/**
 * Extract the content version from `COPY_KEY_HEADER` (`pages/<host>/<build>/<contentVersion>/<path>`).
 * Returns `null` when absent, malformed, or `'none'` (no KV version).
 */
export function contentVersionFromCopyKey(copyKeyHeader: string | null | undefined): string | null {
  if (!copyKeyHeader) return null
  const parts = copyKeyHeader.split('/')
  if (parts.length < 5 || parts[0] !== 'pages') return null
  const raw = parts[3]
  if (!raw || raw === 'none') return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

/**
 * The garments after this one in its category, in the website's order (`sortOrder`), wrapping
 * round to the start: neighbours rather than always the first four, so every garment is
 * linked from the pages around it, not only the category's first four from everywhere.
 */
export function pickRelated(
  cards: readonly PickRelatedCard[],
  productSlug: string,
  category: string,
  count: number = RELATED_COUNT,
): ViewerRelatedGarment[] {
  const same = cards.filter((card) => card.category === category)
  const at = same.findIndex((card) => card.slug === productSlug)
  const around = at < 0 ? same : [...same.slice(at + 1), ...same.slice(0, at)]
  return around
    .filter((card) => card.slug !== productSlug)
    .slice(0, count)
    .map((card) => ({
      slug: card.slug,
      colourSlug: card.defaultColourSlug,
      productName: card.productName,
      productCode: card.productCode,
      // The website's card picture: the default colour's studio render, else its poster.
      imageUrl:
        'imageUrl' in card ? card.imageUrl : (card.colours[0]?.image?.url ?? card.posterUrl),
    }))
}

const TTL_MS = 60_000
let cached: { cards: RelatedCard[]; expires: number; version: string | null } | null = null

/**
 * Every published garment as a card, kept for a minute per isolate. A failed read is an empty
 * list and is never kept: the garment's answer goes out without the section, never fails.
 *
 * `fresh` (2026-10-07): worker.mjs is drawing an answer to keep for up to a day
 * (viewerApiCache.mjs). When a content version is carried on the render request
 * (`COPY_KEY_HEADER` / `contentVersion`), the minute-long cache is keyed by that version so
 * multi-garment warmups reuse one scan while a CMS save (new version) or an unversioned draw
 * still reads fresh from D1. A failed read marks the kept render spoiled so a garment without
 * its "More from" list is never kept for a day.
 */
export async function publishedCards(
  payload: Pick<Payload, 'find'>,
  {
    fresh = false,
    req,
    contentVersion = null,
  }: { fresh?: boolean; req?: PayloadRequest; contentVersion?: string | null } = {},
): Promise<RelatedCard[]> {
  const version =
    contentVersion ?? contentVersionFromCopyKey(req?.headers?.get?.(COPY_KEY_HEADER)) ?? null
  if (cached && cached.expires > Date.now()) {
    if (!fresh || (version !== null && cached.version === version)) return cached.cards
  }
  try {
    const res = await payload.find({
      collection: 'products',
      where: { status: { equals: 'published' } },
      sort: 'sortOrder',
      limit: 200,
      // depth 1 populates each colour's pictures; at depth 0 they are bare row ids.
      depth: 1,
      // Two database round trips fewer, neither read by a card (publicViewer.ts, 2026-10-07):
      // no COUNT before the read, and no `rawUploads` join (the CLO files of 200 garments).
      pagination: false,
      joins: false,
      select: RELATED_SELECT,
      ...(req ? { req } : {}),
    })
    const cards = res.docs
      .map((doc) => toRelatedCard(doc as unknown as Record<string, unknown>))
      .filter((card): card is RelatedCard => card !== null)
    cached = { cards, expires: Date.now() + TTL_MS, version }
    return cards
  } catch (err) {
    console.error('[related] published garments unavailable:', err)
    spoilKeptRender()
    return []
  }
}

/** Tests only: forget the kept list. */
export function __clearRelatedCache(): void {
  cached = null
}
