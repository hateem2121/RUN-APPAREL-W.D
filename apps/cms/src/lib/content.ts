import 'server-only'
import { reportCaught } from './reportCaught'
import config from '@payload-config'
import { getPayload } from 'payload'
import { drawingToKeep, keptRender, spoilKeptRender } from '../../pageCache.mjs'
import {
  type CaseStudyView,
  type ClientQuote,
  readPublishedCaseStudies,
  readPublishedCaseStudiesWithGarments,
  readPublishedCaseStudy,
  readPublishedClientQuotes,
} from './caseStudyPublic'
import {
  type Find,
  type JournalPostView,
  readPublishedPost,
  readPublishedPosts,
} from './journalPublic'
import {
  FALLBACK_SITE_SETTINGS,
  type ProductCard,
  type PublicSiteSettings,
  mergeSiteSettings,
  toProductCard,
} from './projectPublic'

/**
 * Server-only content access for the PUBLIC marketing pages.
 *
 * This is a THIN I/O SHELL on purpose — every decision about what a buyer sees lives
 * in projectPublic.ts, which is pure and unit-tested. What is left here is the Payload
 * call and the failure policy, and both are deliberate:
 *
 * WHY EVERY READ IS WRAPPED. `resolveCloudflareEnv()` in payload.config.ts returns null
 * during `next build` — there are no D1/R2 bindings in the build phase — so any read
 * attempted then throws by design. Public pages are rendered dynamically
 * (`export const dynamic = 'force-dynamic'`), and these helpers swallow the throw on
 * top of that so a stray build-time probe can never fail the build.
 *
 * WHY IT FALLS BACK RATHER THAN 500s. A page whose job is to generate leads must still
 * show the company name, the email and the WhatsApp number when D1 is having a bad
 * minute. Measured 2026-09-04: with PAYLOAD_SECRET absent the pages still rendered
 * fully, with the defaults and an empty gallery, and logged the cause once per read.
 */

export type { CaseStudyView, ClientQuote, JournalPostView, ProductCard, PublicSiteSettings }

/**
 * A SHORT IN-PROCESS CACHE, and the honest limits of it.
 *
 * ⚠️ MEASURED IN THE REAL WORKERS RUNTIME, 2026-09-05: `/` answered in 9.8 ms, `/contact`
 * in 20.8 ms, and `/products` in **302 ms** — fifteen times slower, because it queries
 * D1 for every published product at depth 1 on every single request. The pages are
 * `force-dynamic` (they must be: no D1 binding exists during `next build`), and
 * `Cache-Control` was `no-store`, so nothing anywhere kept a copy.
 *
 * ⚠️ WHAT THIS IS NOT. It is not shared between Workers isolates and it is not cleared
 * when the CMS is saved, so a change can take up to TTL_MS to appear — the owner chose
 * this trade on 2026-09-05. Since 2026-10-04 the stored page cache (pageCache.mjs, run by
 * worker.mjs; polish X15) keeps whole pages in front of it. OpenNext's incremental cache, the
 * upgrade path named here before, would have served a sitemap built without the database.
 *
 * ⚠️ A PAGE BEING DRAWN TO KEEP NEVER READS THIS MEMORY (`drawingToKeep`). A kept page lives
 * for a day under the content version that names the latest save, so it must hold the
 * database's content, not up to a minute of memory from before that save.
 *
 * ⚠️ FAILURES ARE NEVER CACHED. Both readers below fall back to defaults when D1 is
 * unhappy, and caching that fallback would turn a bad second into a bad minute. Only a
 * successful read is stored, and a page drawn from a fallback is never kept
 * (`spoilKeptRender`): it would be a bad day.
 *
 * Public, non-personalised data only. Nothing user-specific passes through here, so
 * there is no risk of one visitor being served another's response.
 */
const TTL_MS = 60_000

type Cached<T> = { value: T; expires: number }

let settingsCache: Cached<PublicSiteSettings> | null = null
let productsCache: Cached<ProductCard[]> | null = null

let cachedPayload: Awaited<ReturnType<typeof getPayload>> | null = null

async function client() {
  if (!cachedPayload) cachedPayload = await getPayload({ config })
  return cachedPayload
}

/**
 * Per-render promise map attached to the `keptRender()` AsyncLocalStorage store (mirroring
 * `render.database` in `drawingDatabase.ts`). A kept-page draw skips the 60-second cross-request
 * memory cache so it never carries pre-save data, yet layouts and pages in the same draw ask for
 * the same globals and documents repeatedly. Coalescing in-flight promises on the render store
 * keeps each resource to one fresh D1 read per draw; failed reads evict their key so failures are
 * never cached inside or across renders.
 */
type KeptRenderContent = { content?: Map<string, Promise<unknown>> }

function perRender<T>(key: string, load: () => Promise<T>): Promise<T> {
  const render = keptRender() as KeptRenderContent | undefined
  if (!render) return load()
  render.content ??= new Map()
  const existing = render.content.get(key) as Promise<T> | undefined
  if (existing) return existing
  const promise = load()
  render.content.set(key, promise)
  return promise
}

function evictPerRender(key: string): void {
  const render = keptRender() as KeptRenderContent | undefined
  render?.content?.delete(key)
}

/** Site-wide settings, falling back to the shared defaults on any failure. */
export async function getSiteSettings(): Promise<PublicSiteSettings> {
  if (!drawingToKeep() && settingsCache && settingsCache.expires > Date.now()) {
    return settingsCache.value
  }
  return perRender('site-settings', async () => {
    try {
      const payload = await client()
      // depth 1 populates the `logo` upload; at depth 0 it is a bare row id.
      const doc = await payload.findGlobal({ slug: 'site-settings', depth: 1 })
      const value = mergeSiteSettings(doc as unknown as Record<string, unknown>)
      settingsCache = { value, expires: Date.now() + TTL_MS }
      return value
    } catch (err) {
      /*
       * ⚠️ REPORTED, NOT JUST LOGGED. This catch is deliberate — a D1 wobble degrades the
       * page to its defaults rather than showing a visitor an error — so the request
       * SUCCEEDS and Next's `onRequestError` never fires. Until 2026-09-07 the only trace
       * was this line, in a Worker log nobody reads (audit FA-P-04).
       *
       * The degraded state is indistinguishable from the healthy one: the page still
       * renders, with the shipped defaults, so a wrong email address would sit on the live
       * site looking entirely normal. Not awaited — a report must never slow or fail the
       * page it is reporting about.
       */
      void reportCaught('content.site-settings', err)
      spoilKeptRender()
      evictPerRender('site-settings')
      console.error(
        '[content] site-settings unavailable, using defaults:',
        err,
        // D1's own message travels as `cause` (Drizzle wraps it); the stack alone said nothing.
        err instanceof Error ? err.cause : undefined,
      )
      return FALLBACK_SITE_SETTINGS
    }
  })
}

/** Only the fields read by `toProductCard` and `isAddressableColourway`. */
const PRODUCT_CARD_SELECT = {
  slug: true,
  productName: true,
  productCode: true,
  category: true,
  garmentType: true,
  shortDescription: true,
  fabricComposition: true,
  gsm: true,
  garmentFit: true,
  performanceFeatures: { feature: true },
  posterFallback: true,
  updatedAt: true,
  variantMode: true,
  glbAsset: true,
  frontCameraOrbit: true,
  cameraTarget: true,
  defaultFieldOfView: true,
  colourways: {
    active: true,
    slug: true,
    displayName: true,
    hexSwatch: true,
    variantId: true,
    renderImage: true,
    posterPreview: true,
    glbAsset: true,
  },
} as const

/** Every product the viewer can actually serve, in the order the CMS orders them. */
export async function getProductCards(): Promise<ProductCard[]> {
  if (!drawingToKeep() && productsCache && productsCache.expires > Date.now()) {
    return productsCache.value
  }
  return perRender('product-cards', async () => {
    try {
      const payload = await client()
      const res = await payload.find({
        collection: 'products',
        where: { status: { equals: 'published' } },
        sort: 'sortOrder',
        limit: 200,
        // depth 1 populates posterFallback, glbAsset and each colourway's media. At depth
        // 0 they arrive as numeric IDs and every card would draw the placeholder.
        depth: 1,
        // Two database round trips fewer, neither read by a card (relatedGarments.ts):
        // no COUNT before the read, and no `rawUploads` join.
        pagination: false,
        joins: false,
        // Only the fields read by `toProductCard` and `isAddressableColourway`.
        select: PRODUCT_CARD_SELECT,
      })
      const value = res.docs
        .map((doc) => toProductCard(doc as unknown as Record<string, unknown>))
        .filter((card): card is ProductCard => card !== null)
      productsCache = { value, expires: Date.now() + TTL_MS }
      return value
    } catch (err) {
      // Same reasoning as site-settings above: caught on purpose, so nothing else sees it.
      void reportCaught('content.products', err)
      spoilKeptRender()
      evictPerRender('product-cards')
      console.error(
        '[content] products unavailable:',
        err,
        err instanceof Error ? err.cause : undefined,
      )
      return []
    }
  })
}

/**
 * Targeted subset of published product cards for pages that only need specific linked garments
 * (e.g. case-study index and detail routes). Filters from the warm `productsCache` in memory when
 * available and not drawing a kept page; otherwise issues one bounded depth-1 query for only those
 * slugs instead of hydrating up to 200 published products.
 */
export async function getProductCardsBySlugs(slugs: readonly string[]): Promise<ProductCard[]> {
  const uniqueSlugs = [...new Set(slugs.map((slug) => slug.trim()).filter(Boolean))]
  if (uniqueSlugs.length === 0) return []
  if (!drawingToKeep() && productsCache && productsCache.expires > Date.now()) {
    const wanted = new Set(uniqueSlugs)
    return productsCache.value.filter((card) => wanted.has(card.slug))
  }
  const key = `product-cards-by-slugs:${[...uniqueSlugs].sort().join(',')}`
  return perRender(key, async () => {
    try {
      const payload = await client()
      const res = await payload.find({
        collection: 'products',
        where: {
          and: [{ status: { equals: 'published' } }, { slug: { in: uniqueSlugs } }],
        },
        sort: 'sortOrder',
        limit: uniqueSlugs.length,
        depth: 1,
        pagination: false,
        joins: false,
        select: PRODUCT_CARD_SELECT,
      })
      return res.docs
        .map((doc) => toProductCard(doc as unknown as Record<string, unknown>))
        .filter((card): card is ProductCard => card !== null)
    } catch (err) {
      void reportCaught('content.products', err)
      spoilKeptRender()
      evictPerRender(key)
      console.error(
        '[content] products by slugs unavailable:',
        err,
        err instanceof Error ? err.cause : undefined,
      )
      return []
    }
  })
}

/*
 * The Journal and the case studies (PLAN.md E6), on the same policy as the products above: 60
 * seconds in memory, skipped while drawing a kept page, a failure never cached and never
 * thrown. What is NEW is that their collections have drafts, and this file's local API reads
 * skip access control (Payload docs, "Local API: access control", read 2026-10-07), so the
 * readers in `journalPublic.ts` and `caseStudyPublic.ts` ask for published rows themselves and
 * refuse anything else. Their tests plant a draft beside a published row.
 */

let journalCache: Cached<JournalPostView[]> | null = null
let caseStudiesCache: Cached<CaseStudyView[]> | null = null
let caseStudiesWithGarmentsCache: Cached<CaseStudyView[]> | null = null
let clientQuotesCache: Cached<ClientQuote[]> | null = null
const journalPostCache = new Map<string, Cached<JournalPostView>>()
const caseStudyCache = new Map<string, Cached<CaseStudyView>>()

/** `payload.find`, narrowed to what the readers send. */
async function finder(): Promise<Find> {
  const payload = await client()
  return (args) => payload.find(args as Parameters<typeof payload.find>[0])
}

/**
 * One document by its address. `failed` is kept apart from `missing` on purpose: a missing post
 * is a 404, but a database wobble must not tell a crawler that a live post is gone.
 */
export type Lookup<T> = { status: 'found'; value: T } | { status: 'missing' } | { status: 'failed' }

/** Every published Journal post, newest first; none on failure. */
export async function getJournalPosts(): Promise<JournalPostView[]> {
  if (!drawingToKeep() && journalCache && journalCache.expires > Date.now()) {
    return journalCache.value
  }
  return perRender('journal-posts', async () => {
    try {
      const value = await readPublishedPosts(await finder())
      journalCache = { value, expires: Date.now() + TTL_MS }
      return value
    } catch (err) {
      void reportCaught('content.journal-posts', err)
      spoilKeptRender()
      evictPerRender('journal-posts')
      console.error('[content] journal posts unavailable:', err)
      return []
    }
  })
}

/** One published Journal post. Only a found post is remembered: an address that is not a post
 * could be anything a crawler typed, and remembering each would grow without end. */
export async function getJournalPost(slug: string): Promise<Lookup<JournalPostView>> {
  const cached = journalPostCache.get(slug)
  if (!drawingToKeep() && cached && cached.expires > Date.now()) {
    return { status: 'found', value: cached.value }
  }
  const key = `journal-post:${slug}`
  return perRender(key, async () => {
    try {
      const value = await readPublishedPost(await finder(), slug)
      if (!value) return { status: 'missing' }
      journalPostCache.set(slug, { value, expires: Date.now() + TTL_MS })
      return { status: 'found', value }
    } catch (err) {
      void reportCaught('content.journal-post', err)
      spoilKeptRender()
      evictPerRender(key)
      console.error('[content] journal post unavailable:', err)
      return { status: 'failed' }
    }
  })
}

/** Every published case study, newest first; none on failure. */
export async function getCaseStudies(): Promise<CaseStudyView[]> {
  if (!drawingToKeep() && caseStudiesCache && caseStudiesCache.expires > Date.now()) {
    return caseStudiesCache.value
  }
  return perRender('case-studies', async () => {
    try {
      const value = await readPublishedCaseStudies(await finder())
      caseStudiesCache = { value, expires: Date.now() + TTL_MS }
      return value
    } catch (err) {
      void reportCaught('content.case-studies', err)
      spoilKeptRender()
      evictPerRender('case-studies')
      console.error('[content] case studies unavailable:', err)
      return []
    }
  })
}

/**
 * The clients' words for the home page and the buyer pages (owner's choice, 10 Dec 2026), read
 * via the depth-0 scalar query (`readPublishedClientQuotes`) so it skips hydrating case-study
 * images, share images and related products while keeping the same 60-second memory, draft
 * refusal, and failure policy. A database wobble gives no quotes (the page draws without its
 * block, never an error), is reported as `content.case-studies`, and spoils the kept copy, so a
 * page drawn without its quotes is not kept for a day. A case-study save already marks every kept
 * page stale (`CaseStudies.ts` → `keptPagesAfterChange`), and these pages are kept under that
 * same tag.
 */
export async function getClientQuotes(): Promise<ClientQuote[]> {
  if (!drawingToKeep() && clientQuotesCache && clientQuotesCache.expires > Date.now()) {
    return clientQuotesCache.value
  }
  return perRender('client-quotes', async () => {
    try {
      const value = await readPublishedClientQuotes(await finder())
      clientQuotesCache = { value, expires: Date.now() + TTL_MS }
      return value
    } catch (err) {
      void reportCaught('content.case-studies', err)
      spoilKeptRender()
      evictPerRender('client-quotes')
      console.error('[content] client quotes unavailable:', err)
      return []
    }
  })
}

/** One published case study, as `getJournalPost`. */
export async function getCaseStudy(slug: string): Promise<Lookup<CaseStudyView>> {
  const cached = caseStudyCache.get(slug)
  if (!drawingToKeep() && cached && cached.expires > Date.now()) {
    return { status: 'found', value: cached.value }
  }
  const key = `case-study:${slug}`
  return perRender(key, async () => {
    try {
      const value = await readPublishedCaseStudy(await finder(), slug)
      if (!value) return { status: 'missing' }
      caseStudyCache.set(slug, { value, expires: Date.now() + TTL_MS })
      return { status: 'found', value }
    } catch (err) {
      void reportCaught('content.case-study', err)
      spoilKeptRender()
      evictPerRender(key)
      console.error('[content] case study unavailable:', err)
      return { status: 'failed' }
    }
  })
}

/**
 * The case-study list with each study's garments, for the index cards' renders (visual audit,
 * 17 Dec 2026). Uses the dedicated single-query index projection (`readPublishedCaseStudiesWithGarments`)
 * with its own 60-second in-process cache and per-render coalescing key, avoiding the N+1
 * `getCaseStudy` fan-out while keeping `getCaseStudies()` light for sitemap and other list callers.
 */
export async function getCaseStudiesWithGarments(): Promise<CaseStudyView[]> {
  if (
    !drawingToKeep() &&
    caseStudiesWithGarmentsCache &&
    caseStudiesWithGarmentsCache.expires > Date.now()
  ) {
    return caseStudiesWithGarmentsCache.value
  }
  return perRender('case-studies-with-garments', async () => {
    try {
      const value = await readPublishedCaseStudiesWithGarments(await finder())
      caseStudiesWithGarmentsCache = { value, expires: Date.now() + TTL_MS }
      return value
    } catch (err) {
      void reportCaught('content.case-studies', err)
      spoilKeptRender()
      evictPerRender('case-studies-with-garments')
      console.error('[content] case studies with garments unavailable:', err)
      return []
    }
  })
}
