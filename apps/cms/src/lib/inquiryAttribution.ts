/**
 * First-party, privacy-compliant inquiry attribution (tab-scoped `sessionStorage` + server-side
 * sanitization and channel derivation).
 *
 * Captures the visitor's initial landing path, external referrer host, and UTM parameters in
 * ephemeral `sessionStorage`. It sets no cookies and writes nothing to `localStorage`; it only reads
 * the cookie answer there.
 *
 * ⚠️ ONLY AFTER ACCEPT (owner, 19 Dec 2026). The cookie question promises "Nothing is stored until
 * you choose", and this note was stored on the first page, before any answer, and kept after
 * Decline (found live on 19 Dec). So nothing is read or stored unless the answer is Accept
 * (`effectiveConsent`: Global Privacy Control with no stored Accept counts as Decline); an inquiry
 * from a visitor who declined arrives without its source. Decline removes the key
 * (`cancelTrackers`, packages/shared/src/consent.ts). The acquisition channel is ALWAYS derived server-side from normalized
 * `utmSource`, `utmMedium`, and `referrerDomain` so client tampering cannot inject arbitrary
 * channel labels.
 */

import {
  ATTRIBUTION_STORAGE_KEY,
  captureVisitSource,
  effectiveConsent,
  safeStorage,
  type TrackerWindow,
} from '@run-apparel/shared'

type ConsentStorage = Parameters<typeof effectiveConsent>[0]

export { ATTRIBUTION_STORAGE_KEY }

/**
 * AI search referring domains and `utm_source` values. PostHog has its own list for its `AI` channel, plus one
 * rule of ours for Google's AI links (`googsrc=ai`, D71).
 */
export const AI_SEARCH_DOMAINS = [
  'chatgpt.com',
  'chat.openai.com',
  'perplexity.ai',
  'claude.ai',
  'gemini.google.com',
  'copilot.microsoft.com',
] as const

/** The source an inquiry carries when its visit began on a link in Google's AI answers (`googsrc=ai-…`). */
const GOOGLE_AI_SOURCE = 'google-ai'

const AI_SEARCH_UTM_ALIASES = new Set([
  'chatgpt',
  'openai',
  'perplexity',
  'claude',
  'gemini',
  'copilot',
  GOOGLE_AI_SOURCE,
])

const ORGANIC_SEARCH_DOMAINS = [
  'google.com',
  'google.co.uk',
  'google.de',
  'google.fr',
  'google.ca',
  'google.com.au',
  'google.com.pk',
  'google.ru',
  'bing.com',
  'duckduckgo.com',
  'yandex.com',
  'yandex.ru',
  'yahoo.com',
  'baidu.com',
  'ecosia.org',
  'search.brave.com',
  'startpage.com',
] as const

const ORGANIC_SEARCH_UTM_ALIASES = new Set([
  'google',
  'bing',
  'duckduckgo',
  'yandex',
  'yahoo',
  'baidu',
  'ecosia',
  'brave',
])

const SOCIAL_DOMAINS = [
  'linkedin.com',
  'lnkd.in',
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  't.co',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'reddit.com',
  'pinterest.com',
] as const

const SOCIAL_UTM_ALIASES = new Set([
  'linkedin',
  'facebook',
  'fb',
  'instagram',
  'ig',
  'twitter',
  'x',
  'youtube',
  'tiktok',
  'reddit',
  'pinterest',
])

const PAID_MEDIUMS = new Set(['cpc', 'ppc', 'paid', 'paid_search', 'paid-search', 'sem'])
const PAID_SOCIAL_MEDIUMS = new Set(['paid_social', 'paid-social', 'paidsocial'])

const OWN_SITE_HOSTS = new Set([
  'wear-run.com',
  'wear-run.help',
  'cms.wear-run.help',
  'media.wear-run.com',
  'media.wear-run.help',
  'viewer.wear-run.help',
  'localhost',
  '127.0.0.1',
])

export const ACQUISITION_CHANNELS = [
  'AI Search',
  'Organic Search',
  'Organic Social',
  'Paid Search',
  'Paid Social',
  'Email',
  'Referral',
  'Direct',
] as const

export type AcquisitionChannel = (typeof ACQUISITION_CHANNELS)[number]

export const ATTRIBUTION_MAX_LENGTHS = {
  acquisitionChannel: 40,
  landingPage: 240,
  sourcePage: 240,
  referrerDomain: 160,
  utmSource: 120,
  utmMedium: 120,
  utmCampaign: 160,
  locale: 16,
} as const

export type EntryAttribution = {
  landingPage: string
  referrerDomain: string
  utmSource: string
  utmMedium: string
  utmCampaign: string
}

export type InquiryAttribution = EntryAttribution & {
  acquisitionChannel?: AcquisitionChannel
  sourcePage: string
  locale: 'en' | 'ru'
}

const cleanSingleLine = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/**
 * Sanitizes an internal page path (e.g. `/custom-outerwear-manufacturer`).
 * Strips query strings and hashes, rejects protocol-relative (`//`) or non-root paths,
 * and clamps length.
 */
export function sanitizeAttributionPath(value: unknown, max: number): string {
  const trimmed = cleanSingleLine(value, max * 2)
  if (!trimmed) return ''
  // Reject full URLs, protocol-relative paths, or anything not starting with a single `/`.
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return ''
  const withoutQueryOrHash = trimmed.split(/[?#]/, 1)[0] ?? ''
  // Strip control characters and backslashes.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: deliberately stripping ASCII control bytes from untrusted input
  const safe = withoutQueryOrHash.replace(/[\u0000-\u001f\u007f\\]/g, '').trim()
  if (!safe.startsWith('/') || safe.startsWith('//')) return ''
  return safe.slice(0, max)
}

/**
 * Normalizes a referrer URL or hostname to a lowercase bare domain (without `www.`),
 * dropping own-site hosts and invalid hostnames.
 */
export function normalizeReferrerDomain(
  value: unknown,
  max: number = ATTRIBUTION_MAX_LENGTHS.referrerDomain,
  currentHost?: string,
): string {
  const raw = cleanSingleLine(value, 512)
  if (!raw) return ''
  let host = ''
  if (/^https?:\/\//i.test(raw)) {
    try {
      host = new URL(raw).hostname
    } catch {
      return ''
    }
  } else {
    // Reject strings that contain schemes, slashes, whitespace, or path characters.
    if (/[:/\s?#\\]/.test(raw)) return ''
    host = raw
  }
  const normalized = host
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '')
  if (!normalized || normalized.length > max) return ''
  if (!/^[a-z0-9.-]+$/.test(normalized)) return ''
  if (!normalized.includes('.') || normalized.includes('..')) return ''
  if (normalized.startsWith('.') || normalized.startsWith('-') || normalized.endsWith('-')) {
    return ''
  }
  if (OWN_SITE_HOSTS.has(normalized)) return ''
  if (currentHost) {
    const own = currentHost.toLowerCase().replace(/^www\./, '')
    if (normalized === own) return ''
  }
  return normalized
}

const matchesDomainList = (value: string, domains: readonly string[]): boolean => {
  if (!value) return false
  const normalized = value.toLowerCase().replace(/^www\./, '')
  return domains.some((domain) => normalized === domain || normalized.endsWith(`.${domain}`))
}

const isGoogleDomain = (value: string): boolean => {
  const normalized = value.toLowerCase().replace(/^www\./, '')
  return /^google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(normalized)
}

/**
 * Derives the acquisition channel server-side from normalized `utmSource`, `utmMedium`,
 * and `referrerDomain`. Client-submitted channel labels are never accepted.
 */
export function deriveAcquisitionChannel({
  utmSource,
  utmMedium,
  referrerDomain,
}: {
  utmSource: string
  utmMedium: string
  referrerDomain: string
}): AcquisitionChannel {
  const source = utmSource
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')
  const medium = utmMedium.trim().toLowerCase()
  const referrer = referrerDomain
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')

  // 1. AI Search: matching AI referring domain or AI utm_source (takes precedence over generic referral).
  if (
    matchesDomainList(source, AI_SEARCH_DOMAINS) ||
    AI_SEARCH_UTM_ALIASES.has(source) ||
    matchesDomainList(referrer, AI_SEARCH_DOMAINS)
  ) {
    return 'AI Search'
  }

  // 2. Paid Social / Paid Search via utm_medium.
  const isSocial =
    matchesDomainList(source, SOCIAL_DOMAINS) ||
    SOCIAL_UTM_ALIASES.has(source) ||
    matchesDomainList(referrer, SOCIAL_DOMAINS)

  if (PAID_SOCIAL_MEDIUMS.has(medium) || (PAID_MEDIUMS.has(medium) && isSocial)) {
    return 'Paid Social'
  }
  if (PAID_MEDIUMS.has(medium)) {
    return 'Paid Search'
  }

  // 3. Email.
  if (medium === 'email' || source === 'email' || source === 'newsletter') {
    return 'Email'
  }

  // 4. Organic Search.
  if (
    medium === 'organic' ||
    matchesDomainList(source, ORGANIC_SEARCH_DOMAINS) ||
    ORGANIC_SEARCH_UTM_ALIASES.has(source) ||
    isGoogleDomain(source) ||
    matchesDomainList(referrer, ORGANIC_SEARCH_DOMAINS) ||
    isGoogleDomain(referrer)
  ) {
    return 'Organic Search'
  }

  // 5. Organic Social.
  if (medium === 'social' || isSocial) {
    return 'Organic Social'
  }

  // 6. Referral (any remaining external referrer or utm_source).
  if (referrer || source) {
    return 'Referral'
  }

  // 7. Direct.
  return 'Direct'
}

/**
 * Extracts, sanitizes, and derives structured inquiry attribution on the server.
 * Ignores any client-supplied `acquisitionChannel` or `locale`.
 */
export function extractInquiryAttribution(
  raw: Record<string, unknown>,
  options: { locale: 'en' | 'ru'; fallbackSourcePage: string },
): InquiryAttribution {
  const landingPage = sanitizeAttributionPath(raw.landingPage, ATTRIBUTION_MAX_LENGTHS.landingPage)
  const sourcePage =
    sanitizeAttributionPath(raw.sourcePage, ATTRIBUTION_MAX_LENGTHS.sourcePage) ||
    sanitizeAttributionPath(options.fallbackSourcePage, ATTRIBUTION_MAX_LENGTHS.sourcePage)
  const referrerDomain = normalizeReferrerDomain(
    raw.referrerDomain,
    ATTRIBUTION_MAX_LENGTHS.referrerDomain,
  )
  const utmSource = cleanSingleLine(raw.utmSource, ATTRIBUTION_MAX_LENGTHS.utmSource)
  const utmMedium = cleanSingleLine(raw.utmMedium, ATTRIBUTION_MAX_LENGTHS.utmMedium)
  const utmCampaign = cleanSingleLine(raw.utmCampaign, ATTRIBUTION_MAX_LENGTHS.utmCampaign)
  // No landing page means no source was recorded (the visitor declined, or never accepted): the
  // channel stays empty rather than read as 'Direct' (owner, 19 Dec 2026). An accepted
  // capture records it on a fresh arrival only, never after a reload, Back or a hop inside the site.
  const acquisitionChannel = landingPage
    ? deriveAcquisitionChannel({ utmSource, utmMedium, referrerDomain })
    : undefined

  return {
    acquisitionChannel,
    landingPage,
    sourcePage,
    referrerDomain,
    utmSource,
    utmMedium,
    utmCampaign,
    locale: options.locale,
  }
}

export type AttributionWindowLike = {
  location: { pathname: string; search: string; hostname: string }
  document: { referrer: string }
  sessionStorage?: Pick<Storage, 'getItem' | 'setItem'>
  localStorage?: unknown
  navigator?: unknown
  /** The Navigation API: this tab's own pages of ours, kept by the browser (MDN: Baseline 2026). */
  navigation?: {
    readonly currentEntry: { readonly index: number } | null
    entries(): readonly { readonly url: string | null }[]
  }
}

/** Has the visitor accepted the cookie question here? (Global Privacy Control with no Accept: no.) */
function attributionAllowed(
  win: Pick<AttributionWindowLike, 'localStorage' | 'navigator'>,
): boolean {
  return (
    effectiveConsent(
      safeStorage(() => win.localStorage as ConsentStorage),
      win.navigator,
    ) === 'accepted'
  )
}

const NO_ENTRY: EntryAttribution = Object.freeze({
  landingPage: '',
  referrerDomain: '',
  utmSource: '',
  utmMedium: '',
  utmCampaign: '',
})

/** The shared record (`captureVisitSource`) as the inquiry's own fields; null without a landing page. */
function toEntry(record: Record<string, unknown>): EntryAttribution | null {
  const landingPage = sanitizeAttributionPath(
    record.landingPage,
    ATTRIBUTION_MAX_LENGTHS.landingPage,
  )
  if (!landingPage) return null
  return {
    landingPage,
    referrerDomain: normalizeReferrerDomain(
      record.$referring_domain,
      ATTRIBUTION_MAX_LENGTHS.referrerDomain,
    ),
    utmSource:
      cleanSingleLine(record.utm_source, ATTRIBUTION_MAX_LENGTHS.utmSource) ||
      (/^ai\b/i.test(String(record.googsrc ?? '')) ? GOOGLE_AI_SOURCE : ''),
    utmMedium: cleanSingleLine(record.utm_medium, ATTRIBUTION_MAX_LENGTHS.utmMedium),
    utmCampaign: cleanSingleLine(record.utm_campaign, ATTRIBUTION_MAX_LENGTHS.utmCampaign),
  }
}

/**
 * Reads the stored first-touch attribution from tab-scoped `sessionStorage`.
 * Returns `null` if absent, malformed, or if `sessionStorage` is unavailable.
 */
export function readEntryAttribution(
  win: Pick<AttributionWindowLike, 'sessionStorage' | 'localStorage' | 'navigator'>,
): EntryAttribution | null {
  if (!attributionAllowed(win)) return null
  try {
    const raw = win.sessionStorage?.getItem(ATTRIBUTION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown> | null
    if (!parsed || typeof parsed !== 'object') return null
    return toEntry(parsed)
  } catch {
    return null
  }
}

/**
 * The visit's source for this inquiry, kept for the tab once the visitor has accepted. A page reached
 * from inside the site with no record, or after a Decline, has no source, so it is never called
 * `Direct` by guesswork (owner, 19 Dec 2026). Never writes cookies or `localStorage`.
 */
export function captureEntryAttribution(win: AttributionWindowLike): EntryAttribution {
  if (!attributionAllowed(win)) return NO_ENTRY
  return toEntry(captureVisitSource(win as unknown as TrackerWindow)) ?? NO_ENTRY
}

/**
 * The last of our pages this visitor was on before the contact page, or '' when there is none we can
 * know: the inquiry's "Source", which named the form's own page until 24 Dec 2026.
 *
 * ⚠️ ONLY AFTER ACCEPT (owner, that day; the privacy page says so). Nothing is stored for it: the
 * browser keeps the tab's own list of our pages, and in a new tab the referrer is the page that opened
 * it. A browser without the list names nothing: there the referrer can be two pages back.
 */
export function pageBeforeContact(win: AttributionWindowLike): string {
  const { navigation } = win
  if (!navigation || !attributionAllowed(win)) return ''
  const before = navigation.entries().slice(0, navigation.currentEntry?.index ?? 0)
  for (const url of [win.document.referrer, ...before.map((entry) => entry.url)].reverse()) {
    let page: URL
    try {
      page = new URL(url ?? '')
    } catch {
      continue
    }
    if (page.hostname !== win.location.hostname) continue
    if (!/^(\/ru)?\/contact\/?$/.test(page.pathname)) {
      return sanitizeAttributionPath(page.pathname, ATTRIBUTION_MAX_LENGTHS.sourcePage)
    }
  }
  return ''
}
