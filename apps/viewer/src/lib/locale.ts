import {
  CHROME_EN,
  type ChromeWords,
  type EnquiryContext,
  type Locale,
  localeOf,
  type SpecGroup,
  type SpecGroupKey,
  type TranslatedFabricText,
  type ViewerApiSuccess,
  type ViewerProduct,
  type WhatsAppContext,
} from '@run-apparel/shared'
import type { ViewerWords } from './words'

/**
 * WHICH LANGUAGE THIS GARMENT PAGE SPEAKS (owner, 2026-11-16): `/ru/products/<product>/<colour>` is
 * the Russian copy of `/products/<product>/<colour>`. The page's own words follow the address; the
 * garment's name and colours stay as the team types them, except a ball's colours (owner, 24 Dec 2026). Its facts, summary and build steps are
 * Russian where an approved Russian text exists (owner, 23 Dec 2026). Read from the address on every call: the address is the only truth, and a test can
 * set it. A language change is always a full page load (the other language is another document).
 *
 * ⚠️ THE RUSSIAN WORDS ARE A SEPARATE CHUNK, LOADED BEFORE A RUSSIAN PAGE DRAWS (`main.tsx` →
 * `lib/ru.ts` → `registerRussian`). Built into the main script they cost every English visitor
 * 15.6 KB gzip against a script budget with 2 KB left (`scripts/check-bundle-budget.mjs`,
 * measured 2026-11-16). So nothing in the main script may import a Russian table: it asks
 * `russian()`, which is null on an English page and until the chunk has arrived.
 */
export function pageLocale(): Locale {
  // `globalThis`, not `window`: the Worker builds a page's first screen from these words too
  // (worker/firstScreen.ts), and its type check has no DOM.
  const where = (globalThis as { location?: { pathname: string } }).location
  return where ? localeOf(where.pathname) : 'en'
}

/** Everything a Russian page needs that an English one does not: `lib/ru.ts` builds it. */
export type RussianPack = {
  readonly words: ViewerWords
  readonly chrome: ChromeWords
  /** A CMS-typed footer line's Russian, or the line itself (`FOOTER_RU`). */
  readonly footerLine: (english: string) => string
  /** A category's Russian name, or the category itself (`FAMILY_RU`). */
  readonly familyName: (english: string) => string
  /** A garment type's Russian name for the title, or the type itself (`garmentTypeRuTitle`). */
  readonly garmentType: (english: string) => string
  /** The garment data with a ball's colours in Russian (`viewerDataRu`); a garment's as it came. */
  readonly viewerData: (data: ViewerApiSuccess) => ViewerApiSuccess
  /** What a ball's page title opens with, and its colour there (`balls.ru.ts`). */
  readonly ballTitleName: (productName: string) => string
  readonly ballTitleColour: (colour: string) => string
  /** What a picture shows and its colour, in a sentence (`lib/pictured.ts`). */
  readonly picturedName: (productName: string, garmentType?: string) => string
  readonly picturedColour: (colour: string, garmentType?: string) => string
  /** A product line page's link label in Russian, or the English label (`PRODUCT_LINE_LABELS_RU`). */
  readonly productLineLabel: (path: string, english: string) => string
  /** The four spec groups with Russian headings and notes (`specNotes.ru.ts`). */
  readonly specGroups: (product: ViewerProduct) => SpecGroup[]
  /** Translates one bullet of the garment's facts into Russian (`specs.ru.ts`). */
  readonly translateSpecPart: (group: SpecGroupKey, part: string) => TranslatedFabricText
  /** Russian mailto link builder (`contact.ru.ts`). */
  readonly buildMailtoUrl: (email: string, ctx: EnquiryContext) => string
  /** Russian WhatsApp link builder (`contact.ru.ts`). */
  readonly buildWhatsAppUrl: (number: string, ctx: EnquiryContext) => string
  /** Russian contextual WhatsApp link builder (`contact.ru.ts`). */
  readonly buildContextualWhatsAppUrl: (number: string, context: WhatsAppContext) => string
  /** Russian fallback context when the viewer cannot reach the CMS or is offline. */
  readonly unreachableEnquiry: EnquiryContext
  /** Russian fallback context when the viewer crashes. */
  readonly crashedEnquiry: EnquiryContext
  /** Russian fallback context when a QR tag points to an unavailable garment. */
  readonly unavailableEnquiry: EnquiryContext
}

let pack: RussianPack | null = null

/** Called once by `main.tsx` on a Russian page, before the first render. */
export function registerRussian(next: RussianPack | null): void {
  pack = next
}

/** The Russian pack on a Russian page once it has loaded, else null (an English page, always). */
export function russian(): RussianPack | null {
  return pageLocale() === 'ru' ? pack : null
}

/** The website's own words around the page (bar, footer, consent), shared with the website. */
export function chrome(): ChromeWords {
  return russian()?.chrome ?? CHROME_EN
}

/** The consent question's words, in the page's language. */
export function consentWords(): ChromeWords['consent'] {
  return chrome().consent
}

/**
 * A footer line the owner types in the CMS (question, tab, capacity, standards), in the page's
 * language: its Russian when `FOOTER_RU` has one for exactly this English, else the English
 * itself, so an edit in the CMS never leaves a stale Russian claim (siteChrome.ru.ts says why).
 */
export function footerLine(english: string): string {
  return russian()?.footerLine(english) ?? english
}

/** A category's name in the page's language: the CMS keeps it in English (`FAMILY_RU`). */
export function categoryName(english: string): string {
  return russian()?.familyName(english.trim()) ?? english
}

/** A garment type in the page's language, for the page title (`garmentTypeRuTitle`). */
export function garmentTypeName(english: string): string {
  return russian()?.garmentType(english) ?? english
}

/** A product line page's link label in the page's language. */
export function productLineLabel(path: string, english: string): string {
  return russian()?.productLineLabel(path, english) ?? english
}

/**
 * The same garment page in the other language (2026-11-16): `/products/x/y` ↔ `/ru/products/x/y`.
 * The old viewer host's bare `/x/y` has no folder, so its Russian twin is the website's.
 */
export function garmentTwinPath(pathname: string): string {
  if (pathname.startsWith('/ru/products/')) return pathname.slice('/ru'.length)
  if (pathname.startsWith('/products/')) return `/ru${pathname}`
  return `/ru/products${pathname}`
}

/** A website path in the page's language: `/contact` → `/ru/contact` on a Russian page. */
export function sitePath(enPath: string): string {
  if (pageLocale() !== 'ru') return enPath
  return enPath === '/' ? '/ru' : `/ru${enPath}`
}
