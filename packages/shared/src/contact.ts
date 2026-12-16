import { normalizeSlug } from './slugs.ts'

/**
 * Contact-link builders. The enquiry template is a locked piece of brief
 * copy: B2B/OEM language only, no retail wording. Its subject takes a colon, not a dash, since the
 * owner approved the site check of 2026-10-26 (V7).
 */

export interface EnquiryContext {
  productName: string
  productCode: string
  colourName: string
}

export function buildEnquirySubject({ productName, colourName }: EnquiryContext): string {
  return `Product Inquiry: ${productName} / ${colourName}`
}

export function buildEnquiryBody({ productName, productCode, colourName }: EnquiryContext): string {
  return [
    'Hello RUN Team,',
    '',
    `I am interested in ${productName} (${productCode}) in ${colourName}.`,
    '',
    'Company:',
    'Brand / website:',
    'My role:',
    'Country / target market:',
    'Estimated quantity:',
    'Target delivery date:',
    'Requirements / customization needed:',
    'Do you have a tech pack, artwork or reference image? Yes / No',
    '',
    'Please contact me to discuss this product.',
    '',
    'Regards,',
    '[Name]',
  ].join('\n')
}

/**
 * "Ask about this garment" (polish S10, the owner's one prompt at the end of a garment page,
 * Q42, 2026-10-04): the website's contact form, opened with the garment and its colour already in
 * it. Xictron's request-for-quote guide (23 Jul 2026): keep the buyer's context with the request.
 *
 * ⚠️ SLUGS IN THE ADDRESS, NEVER WORDS. The contact page looks both up among the published
 * garments and writes their real names itself (`askedGarment` below), so a link someone edits can
 * never put words of its choosing into the form. Slugs are also not personal: an address lands in
 * browser history and server logs (the contact page's `?sent=1` note says the same). A stored
 * copy of the page is never served for it either: the website's page cache keeps no address with
 * a query string (apps/cms/pageCache.mjs).
 */
export const ASK_GARMENT_PARAM = 'garment'
export const ASK_COLOUR_PARAM = 'colour'
export const ASK_GARMENTS_PARAM = 'garments'
export const MAX_QUOTE_GARMENTS = 10

export interface AskedGarmentPair {
  productSlug: string
  colourSlug: string
}

export interface QuoteGarmentContext extends EnquiryContext {
  quantity?: number
}

/**
 * The contact page's address for one garment in one colour, root-relative, landing on the form
 * itself (`#inquiry`, where every "Start a conversation" link on the site lands).
 */
export function askAboutGarmentPath(productSlug: string, colourSlug: string): string {
  // Not URLSearchParams: this package compiles for Workers and browsers alike, with no DOM types.
  const garment = encodeURIComponent(productSlug)
  const colour = encodeURIComponent(colourSlug)
  return `/contact?${ASK_GARMENT_PARAM}=${garment}&${ASK_COLOUR_PARAM}=${colour}#inquiry`
}

/**
 * Parse one `slug:colour` token into normalized slugs, or `null` when malformed.
 * Rejects extra colons or empty/invalid segments so raw URL text is never echoed.
 */
export function parseGarmentPairToken(raw: string): AskedGarmentPair | null {
  const parts = raw.split(':')
  if (parts.length !== 2) return null
  const productSlug = normalizeSlug(parts[0] ?? '')
  const colourSlug = normalizeSlug(parts[1] ?? '')
  return productSlug && colourSlug ? { productSlug, colourSlug } : null
}

/**
 * The contact page's address for multiple garments, root-relative:
 * `/contact?garments=slug:colour,slug2:colour2#inquiry` (unique pairs, up to 10).
 */
export function askAboutGarmentsPath(items: readonly AskedGarmentPair[]): string {
  const seen = new Set<string>()
  const tokens: string[] = []
  for (const item of items) {
    if (tokens.length >= MAX_QUOTE_GARMENTS) break
    const productSlug = normalizeSlug(item.productSlug)
    const colourSlug = normalizeSlug(item.colourSlug)
    if (!productSlug || !colourSlug) continue
    const key = `${productSlug}:${colourSlug}`
    if (seen.has(key)) continue
    seen.add(key)
    tokens.push(`${encodeURIComponent(productSlug)}:${encodeURIComponent(colourSlug)}`)
  }
  if (tokens.length === 0) return '/contact#inquiry'
  return `/contact?${ASK_GARMENTS_PARAM}=${tokens.join(',')}#inquiry`
}

/**
 * The garment and colour a contact-page address asks about, as slugs; `null` when either is
 * missing, repeated or not a slug, and the form then opens empty, as it always has.
 */
export function askedGarment(
  params: Record<string, string | string[] | undefined>,
): AskedGarmentPair | null {
  const one = (value: string | string[] | undefined) =>
    typeof value === 'string' ? normalizeSlug(value) : null
  const productSlug = one(params[ASK_GARMENT_PARAM])
  const colourSlug = one(params[ASK_COLOUR_PARAM])
  return productSlug && colourSlug ? { productSlug, colourSlug } : null
}

/**
 * Parse up to 10 unique `(productSlug, colourSlug)` pairs from `?garments=slug:colour,...`
 * while preserving full support for legacy `?garment=<slug>&colour=<colour>` links.
 */
export function askedGarments(
  params: Record<string, string | string[] | undefined>,
): AskedGarmentPair[] {
  const seen = new Set<string>()
  const out: AskedGarmentPair[] = []
  const push = (pair: AskedGarmentPair | null) => {
    if (!pair || out.length >= MAX_QUOTE_GARMENTS) return
    const key = `${pair.productSlug}:${pair.colourSlug}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(pair)
  }

  const rawList = params[ASK_GARMENTS_PARAM]
  if (typeof rawList === 'string') {
    for (const token of rawList.split(',')) {
      push(parseGarmentPairToken(token))
    }
  }

  push(askedGarment(params))
  return out
}

/**
 * The message the form opens with: the enquiry's own first sentence (the locked template above),
 * then an empty line for the buyer's words.
 */
export function askAboutGarmentMessage({
  productName,
  productCode,
  colourName,
}: EnquiryContext): string {
  return `I am interested in ${productName} (${productCode}) in ${colourName}.\n\n`
}

/**
 * The message the form opens with for one or more garments in a quote kit.
 * A single garment without quantity matches `askAboutGarmentMessage` verbatim.
 */
export function askAboutGarmentsMessage(items: readonly QuoteGarmentContext[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) {
    const item = items[0]!
    if (!item.quantity) return askAboutGarmentMessage(item)
    return `I am interested in ${item.productName} (${item.productCode}) in ${item.colourName} (qty: ${item.quantity}).\n\n`
  }
  const lines = items.map(
    (item) =>
      `- ${item.productName} (${item.productCode}) — ${item.colourName}${
        item.quantity ? ` (qty: ${item.quantity})` : ''
      }`,
  )
  return `I am interested in ${items.length} garments:\n${lines.join('\n')}\n\n`
}

/**
 * The form's hidden subject for an asked garment. The notification email puts it after the
 * sender ("Inquiry — <who> — <subject>", apps/cms/src/lib/inquiry.ts), so it names the garment and
 * nothing else; the website's form has no subject box of its own since 2026-10-01 (VA-02).
 */
export function askAboutGarmentSubject({
  productName,
  productCode,
  colourName,
}: EnquiryContext): string {
  return `${productName} (${productCode}) / ${colourName}`
}

/**
 * Canonical English subject for a single- or multi-garment quote inquiry.
 * Single garment matches `askAboutGarmentSubject` verbatim.
 */
export function askAboutGarmentsSubject(items: readonly QuoteGarmentContext[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) return askAboutGarmentSubject(items[0]!)
  const codes = items.map((item) => item.productCode).join(', ')
  return `Quote for ${items.length} garments: ${codes}`.slice(0, 160)
}

export function buildMailtoUrl(email: string, ctx: EnquiryContext): string {
  const subject = encodeURIComponent(buildEnquirySubject(ctx))
  const body = encodeURIComponent(buildEnquiryBody(ctx))
  return `mailto:${email}?subject=${subject}&body=${body}`
}

/** Strip a phone number down to the digits wa.me expects (no "+", spaces or dashes). */
export function normalizeWhatsAppNumber(number: string): string {
  return number.replace(/[^0-9]/g, '')
}

/**
 * The number as people read it: `+923361777313` → `+92 336 1777313` (visual audit VA-57,
 * owner-approved 2026-10-01). ITU-T E.123 asks for spaces between the country code, the area
 * or operator code and the local number; a run of twelve digits is hard to read and to check.
 *
 * ⚠️ DISPLAY ONLY. Links keep using `normalizeWhatsAppNumber`, and the stored value is never
 * changed. A value the owner already spaced in the CMS is shown exactly as typed, and only a
 * Pakistani mobile number (+92 3xx, the shape the business uses) is grouped by rule; anything
 * else is shown unchanged rather than grouped by a guess.
 */
export function formatPhoneForDisplay(number: string): string {
  const typed = number.trim()
  if (/\s/.test(typed)) return typed
  const digits = normalizeWhatsAppNumber(typed)
  if (/^923\d{9}$/.test(digits)) return `+92 ${digits.slice(2, 5)} ${digits.slice(5)}`
  return typed
}

export function buildWhatsAppUrl(number: string, ctx: EnquiryContext): string {
  const digits = normalizeWhatsAppNumber(number)
  const text = encodeURIComponent(buildEnquiryBody(ctx))
  return `https://wa.me/${digits}?text=${text}`
}

/**
 * Typed context for localized WhatsApp prefill links across the website and viewer footers.
 *
 * ⚠️ Keep English and Russian message builders split (`contact.ts` vs `contact.ru.ts`) so the
 * English 3D viewer bundle never downloads Cyrillic strings (`contact.test.ts` and
 * `apps/viewer/e2e/russian.spec.ts` enforce this).
 */
export type WhatsAppContext =
  | { kind: 'garment'; garment: EnquiryContext }
  | { kind: 'family'; name: string }
  | { kind: 'guide'; title: string }
  | { kind: 'template'; name: string }
  | { kind: 'page'; path: string }
  | { kind: 'general' }

export function buildContextualWhatsAppMessageEn(context: WhatsAppContext): string {
  switch (context.kind) {
    case 'garment': {
      const { productName, productCode, colourName } = context.garment
      return `Hi RUN APPAREL, I am interested in ${productName} (${productCode}) in ${colourName} and would like to discuss a custom order.`
    }
    case 'family':
      return `Hi RUN APPAREL, I am interested in custom ${context.name} manufacturing and would like to discuss an order.`
    case 'guide':
      return `Hi RUN APPAREL, I am reading "${context.title}" on wear-run.com and have a question about an order.`
    case 'template':
      return `Hi RUN APPAREL, I am looking at the ${context.name} on wear-run.com and would like to discuss a custom order.`
    case 'page': {
      const path = context.path.trim()
      if (!path || path === '/') {
        return 'Hi RUN APPAREL, I am visiting wear-run.com and would like to discuss a custom order.'
      }
      return `Hi RUN APPAREL, I am looking at ${path} on wear-run.com and would like to discuss a custom order.`
    }
    case 'general':
      return 'Hi RUN APPAREL, I am visiting wear-run.com and would like to discuss a custom order.'
  }
}

export function buildContextualWhatsAppUrlEn(number: string, context: WhatsAppContext): string {
  const digits = normalizeWhatsAppNumber(number)
  const text = encodeURIComponent(buildContextualWhatsAppMessageEn(context))
  return `https://wa.me/${digits}?text=${text}`
}
