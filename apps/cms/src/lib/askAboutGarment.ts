import {
  askAboutGarmentMessage,
  askAboutGarmentMessageRu,
  askAboutGarmentSubject,
  askAboutGarmentsMessage,
  askAboutGarmentsMessageRu,
  askAboutGarmentsSubject,
  askedGarment,
  askedGarments,
  buildViewerPath,
  currentColourSlug,
  type EnquiryContext,
  GARMENT_PATH_PREFIX,
  MAX_QUOTE_GARMENTS,
  parseGarmentPairToken,
  type QuoteGarmentContext,
  RU_GARMENT_PATH_PREFIX,
} from '@run-apparel/shared'
import type { ProductCard } from './projectPublic'

/**
 * The garment a contact-page address asks about (polish S10, "Ask about this garment": the one
 * prompt at the end of a garment page, owner's Q42, 2026-10-04), as the form shows it.
 *
 * ⚠️ LOOKED UP, NEVER ECHOED. The address carries slugs (packages/shared/src/contact.ts says
 * why); the names, the code and the colour the form shows come from the published garments only.
 * A slug that names no published garment, or no colour of it, is silently ignored so an edited
 * link or tampered POST can neither put its own words into the form/record nor name a draft.
 */
export interface AskedGarment extends EnquiryContext {
  /** The garment page in the asked colour, root-relative: the form's way back to it. */
  href: string
  /** The message the form opens with. */
  message: string
  /** The form's hidden subject, which the notification email shows after the sender. */
  subject: string
}

export interface SubmittedGarmentPair {
  productSlug: string
  colourSlug: string
  quantity?: number
}

export interface ResolvedQuoteGarment extends QuoteGarmentContext {
  productSlug: string
  colourSlug: string
  /** The CMS's own colour name, for the team's inbox (a ball's `colourName` is Russian on /ru). */
  colourNameEn: string
  href: string
}

export interface ResolvedQuoteKit {
  items: ResolvedQuoteGarment[]
  message: string
  subject: string
}

/** Max positive integer quantity accepted for a single garment row. */
const MAX_GARMENT_QTY = 1_000_000

/** Parse a submitted quantity string into a positive integer, or `undefined` when empty/invalid. */
export function parseGarmentQuantity(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || raw > MAX_GARMENT_QTY) return undefined
    return raw
  }
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!/^\d{1,7}$/.test(trimmed)) return undefined
  const value = Number.parseInt(trimmed, 10)
  return value >= 1 && value <= MAX_GARMENT_QTY ? value : undefined
}

/**
 * Resolve every requested `(productSlug, colourSlug)` pair against published `ProductCard`
 * records, deduplicated and capped at 10. Unknown, draft, or malformed slugs are ignored silently.
 */
export function resolveGarmentPairs(
  pairs: readonly SubmittedGarmentPair[],
  cards: readonly ProductCard[],
  locale: 'en' | 'ru' = 'en',
): ResolvedQuoteGarment[] {
  const bySlug = new Map(cards.map((card) => [card.slug, card]))
  const seen = new Set<string>()
  const resolved: ResolvedQuoteGarment[] = []

  for (const pair of pairs) {
    if (resolved.length >= MAX_QUOTE_GARMENTS) break
    const card = bySlug.get(pair.productSlug)
    const wanted = currentColourSlug(pair.productSlug, pair.colourSlug)
    const colour = card?.colours.find((entry) => entry.slug === wanted)
    if (!card || !colour) continue
    const key = `${card.slug}:${colour.slug}`
    if (seen.has(key)) continue
    seen.add(key)

    const quantity = parseGarmentQuantity(pair.quantity)
    resolved.push({
      productSlug: card.slug,
      colourSlug: colour.slug,
      productName: card.productName,
      productCode: card.productCode,
      colourName: colour.name,
      colourNameEn: colour.nameEn ?? colour.name,
      ...(quantity !== undefined ? { quantity } : {}),
      href: buildViewerPath(
        card.slug,
        colour.slug,
        locale === 'ru' ? RU_GARMENT_PATH_PREFIX : GARMENT_PATH_PREFIX,
      ),
    })
  }

  return resolved
}

export function resolveAskedGarment(
  params: Record<string, string | string[] | undefined>,
  cards: readonly ProductCard[],
  /** The Russian contact page links back to the garment's Russian page (owner, 2026-11-16). */
  locale: 'en' | 'ru' = 'en',
): AskedGarment | null {
  const asked = askedGarment(params)
  if (!asked) return null
  const [item] = resolveGarmentPairs([asked], cards, locale)
  if (!item) return null
  const context: EnquiryContext = {
    productName: item.productName,
    productCode: item.productCode,
    colourName: item.colourName,
  }
  return {
    ...context,
    href: item.href,
    message: locale === 'ru' ? askAboutGarmentMessageRu(context) : askAboutGarmentMessage(context),
    // Keep the hidden subject in canonical format for the Sialkot sales inbox.
    subject: askAboutGarmentSubject({ ...context, colourName: item.colourNameEn }),
  }
}

/**
 * Resolve multi-garment (`?garments=slug:colour,...`) or legacy (`?garment=...&colour=...`)
 * query parameters against published `ProductCard` records.
 */
export function resolveAskedGarments(
  params: Record<string, string | string[] | undefined>,
  cards: readonly ProductCard[],
  locale: 'en' | 'ru' = 'en',
): ResolvedQuoteKit | null {
  const pairs = askedGarments(params)
  if (pairs.length === 0) return null
  const items = resolveGarmentPairs(pairs, cards, locale)
  if (items.length === 0) return null
  return {
    items,
    message: locale === 'ru' ? askAboutGarmentsMessageRu(items) : askAboutGarmentsMessage(items),
    // Keep the hidden subject in canonical English format for the Sialkot sales inbox.
    subject: askAboutGarmentsSubject(
      items.map((item) => ({ ...item, colourName: item.colourNameEn })),
    ),
  }
}

/**
 * Extract submitted garment pairs and optional quantities from a posted `FormData`.
 * Accepts `garments` entries (`"slug:colour"`) and matching `garmentQty:<slug>:<colour>` fields.
 */
export function parseSubmittedGarments(form: FormData): SubmittedGarmentPair[] {
  const out: SubmittedGarmentPair[] = []
  const seen = new Set<string>()
  for (const raw of form.getAll('garments')) {
    if (out.length >= MAX_QUOTE_GARMENTS) break
    if (typeof raw !== 'string') continue
    const pair = parseGarmentPairToken(raw)
    if (!pair) continue
    const key = `${pair.productSlug}:${pair.colourSlug}`
    if (seen.has(key)) continue
    seen.add(key)
    const quantity = parseGarmentQuantity(form.get(`garmentQty:${key}`))
    out.push(quantity !== undefined ? { ...pair, quantity } : pair)
  }
  return out
}

/**
 * Structured plain-text kit summary appended to the stored inquiry `message` on POST.
 * Built strictly from published catalog names and codes — never raw submitted display text.
 */
export function formatSubmittedKitBlock(items: readonly ResolvedQuoteGarment[]): string {
  if (items.length === 0) return ''
  const lines = items.map(
    (item) =>
      `- ${item.productName} (${item.productCode}) — ${item.colourName}${
        item.quantity !== undefined ? ` (qty: ${item.quantity})` : ''
      }`,
  )
  return `Selected garments:\n${lines.join('\n')}`
}

/**
 * The same list when the catalogue could not be read, so the team still learns what was chosen:
 * the garments' addresses, whose parts `normalizeSlug` has held to letters, digits and hyphens.
 */
export function formatUnreadKitBlock(pairs: readonly SubmittedGarmentPair[]): string {
  const lines = pairs.map(
    ({ productSlug, colourSlug, quantity }) =>
      `- ${buildViewerPath(productSlug, colourSlug, GARMENT_PATH_PREFIX)}${
        quantity !== undefined ? ` (qty: ${quantity})` : ''
      }`,
  )
  return `Selected garments (the catalogue could not be read, so these are their pages):\n${lines.join('\n')}`
}
