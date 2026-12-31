import {
  translateFabricCompositionRu,
  translateFitRu,
  translateGsmRu,
  translatePerformanceFeatureRu,
} from '@run-apparel/shared'
import { plainColourWords } from './colourSearch'
import { FAMILY_NAMES_RU } from './families.ru'
import { COLOUR_WORDS, garmentSearchText, normalizeCatalogText } from './garmentSearch'
import { GARMENT_TYPE_RU } from './garmentTypes.ru'
import { RU_CATALOG_FILTER } from './i18n/islandWords'
import { russianDescription } from './productDescriptions.ru'
import type { ProductCard } from './projectPublic'
import { sportOf, TEAMWEAR_SPORTS } from './sports'
import { SPORT_NAMES_RU } from './sports.ru'

export type AudienceKey = 'mens' | 'womens' | 'unisex'

export type AudienceFacet = {
  readonly key: AudienceKey
  readonly label: string
}

/** Quick-filter audiences derived from garmentType and shortDescription without CMS migrations. */
export const CATALOG_AUDIENCES: readonly AudienceFacet[] = [
  { key: 'mens', label: "Men's" },
  { key: 'womens', label: "Women's" },
  { key: 'unisex', label: 'Unisex' },
]

export type CatalogCardMeta = {
  /** Normalized lowercase search corpus across all public ProductCard fields (EN + RU). */
  readonly searchText: string
  /** Matched sport key from TEAMWEAR_SPORTS, or null when the garment names no sport. */
  readonly sport: string | null
  /** Derived audience key. */
  readonly audience: AudienceKey
}

export type CatalogFilterItem = {
  readonly searchText: string
  readonly sport: string | null
  readonly audience: AudienceKey
}

export type CatalogFilterState = {
  readonly query: string
  readonly sport: string | null
  readonly audience: AudienceKey | null
}

export type CatalogFilterResult = {
  readonly matched: readonly boolean[]
  readonly shown: number
  readonly sportCounts: Readonly<Record<string, number>>
  readonly audienceCounts: Readonly<Record<AudienceKey, number>>
}

// Use \u0027 for straight apostrophe so regex literals contain no raw single quotes
// (scripts/check-russian-text.mjs scans files with a lightweight lexer that treats ' as a string).
const WOMENS_WORDS =
  /\b(?:women(?:[\u0027’]s)?|woman(?:[\u0027’]s)?|ladies(?:[\u0027’]?)?|female|sports?\s+bra|tennis\s+dress|skirt)\b/i
const MENS_WORDS = /\b(?:men(?:[\u0027’]s)?|man(?:[\u0027’]s)?|masculine|male)\b/i
const UNISEX_WORDS = /\bunisex\b/i

/**
 * Derives a garment's sport from `garmentType` first (matching `sports.ts` precedence), then falls
 * back to `shortDescription` so outerwear/sportswear pieces like cycling wind shells also match.
 */
export function catalogSportOf(garmentType: string, shortDescription: string): string | null {
  return (
    sportOf(garmentType, TEAMWEAR_SPORTS)?.key ??
    sportOf(shortDescription, TEAMWEAR_SPORTS)?.key ??
    null
  )
}

/**
 * Derives a garment's audience from `garmentType` and `shortDescription`.
 * `garmentType` takes precedence; garments naming neither men's nor women's default to `unisex`.
 */
export function audienceOf(garmentType: string, shortDescription: string): AudienceKey {
  if (UNISEX_WORDS.test(garmentType)) return 'unisex'
  const typeWomens = WOMENS_WORDS.test(garmentType)
  const typeMens = MENS_WORDS.test(garmentType)
  if (typeWomens && !typeMens) return 'womens'
  if (typeMens && !typeWomens) return 'mens'
  if (typeWomens && typeMens) return 'unisex'

  if (UNISEX_WORDS.test(shortDescription)) return 'unisex'
  const descWomens = WOMENS_WORDS.test(shortDescription)
  const descMens = MENS_WORDS.test(shortDescription)
  if (descWomens && !descMens) return 'womens'
  if (descMens && !descWomens) return 'mens'
  return 'unisex'
}

/** The tens inside a weight range, so "200" finds "160–220 GSM", which does not contain it. */
function weightsBetween(gsm: string): string {
  const [, low, high] = /(\d+)[–-](\d+) GSM/.exec(gsm) ?? []
  const tens: number[] = []
  for (let gram = Math.ceil(Number(low) / 10) * 10; gram <= Number(high); gram += 10)
    tens.push(gram)
  return tens.join(' ')
}

/** Builds the normalized searchable string across every public ProductCard attribute (EN + RU). */
export function buildCatalogSearchText(product: ProductCard): string {
  const familyRu = product.category ? (FAMILY_NAMES_RU[product.category] ?? '') : ''
  const descRu = russianDescription(product.slug, product.shortDescription) ?? ''
  const sportKey = catalogSportOf(product.garmentType ?? '', product.shortDescription ?? '')
  const sportEntry = sportKey ? TEAMWEAR_SPORTS.find((s) => s.key === sportKey) : null
  const sportRu = sportEntry ? (SPORT_NAMES_RU[sportEntry.label] ?? '') : ''
  const audienceKey = audienceOf(product.garmentType ?? '', product.shortDescription ?? '')
  const audienceEn = CATALOG_AUDIENCES.find((a) => a.key === audienceKey)?.label ?? ''
  const audienceRu = RU_CATALOG_FILTER.audiences[audienceKey]

  return garmentSearchText(
    [
      product.productName,
      product.productCode,
      product.garmentType,
      GARMENT_TYPE_RU[product.garmentType ?? ''],
      product.category,
      familyRu,
      product.shortDescription,
      descRu,
      product.fabricComposition,
      product.gsm,
      weightsBetween(product.gsm ?? ''),
      product.garmentFit,
      ...(product.performanceFeatures ?? []),
      // The Russian words its own page shows (approved 23 Dec 2026); a value with none comes back in English.
      translateFabricCompositionRu(product.fabricComposition ?? '').text,
      translateGsmRu(product.gsm ?? '').text,
      translateFitRu(product.garmentFit ?? '').text,
      ...(product.performanceFeatures ?? []).map(
        (each) => translatePerformanceFeatureRu(each).text,
      ),
      sportEntry?.label ?? '',
      sportRu,
      audienceEn,
      audienceRu,
      plainColourWords(
        product.colours.map((colour) => colour.nameEn ?? colour.name),
        product.category ?? '',
      ),
    ]
      .filter(Boolean)
      .join(' '),
  )
}

/** Computes the server-rendered filter metadata attached to each `/products` card. */
export function buildCatalogCardMeta(product: ProductCard): CatalogCardMeta {
  const garmentType = product.garmentType ?? ''
  const shortDescription = product.shortDescription ?? ''
  return {
    searchText: buildCatalogSearchText(product),
    sport: catalogSportOf(garmentType, shortDescription),
    audience: audienceOf(garmentType, shortDescription),
  }
}

/** Returns true when every whitespace-separated token in `query` appears in `searchText`: a colour as a whole word. */
export function matchesCatalogQuery(searchText: string, query: string): boolean {
  const normalized = normalizeCatalogText(query)
  if (!normalized) return true
  const tokens = normalized.split(' ')
  return tokens.every((token) =>
    COLOUR_WORDS.has(token)
      ? searchText.split(/[^a-z]+/).includes(token)
      : searchText.includes(token),
  )
}

/**
 * Evaluates active keyword + sport + audience intersection and computes live facet counts.
 * Each sport chip's count reflects matches under the current query + audience (ignoring the sport
 * selection itself so buyers can see what switching sports will yield); audience counts mirror this.
 */
export function evaluateCatalogFilter(
  items: readonly CatalogFilterItem[],
  state: CatalogFilterState,
): CatalogFilterResult {
  const sportCounts: Record<string, number> = {}
  for (const sport of TEAMWEAR_SPORTS) sportCounts[sport.key] = 0
  const audienceCounts: Record<AudienceKey, number> = { mens: 0, womens: 0, unisex: 0 }

  let shown = 0
  const matched = items.map((item) => {
    const queryOk = matchesCatalogQuery(item.searchText, state.query)
    const sportOk = !state.sport || item.sport === state.sport
    const audienceOk = !state.audience || item.audience === state.audience

    if (queryOk && audienceOk && item.sport && item.sport in sportCounts) {
      sportCounts[item.sport] = (sportCounts[item.sport] ?? 0) + 1
    }
    if (queryOk && sportOk) {
      audienceCounts[item.audience] = (audienceCounts[item.audience] ?? 0) + 1
    }

    const ok = queryOk && sportOk && audienceOk
    if (ok) shown += 1
    return ok
  })

  return { matched, shown, sportCounts, audienceCounts }
}

/** Initial facet counts computed on the server so SSR and hydrated markup match with zero CLS. */
export function initialCatalogFacetCounts(items: readonly CatalogCardMeta[]): {
  sportCounts: Readonly<Record<string, number>>
  audienceCounts: Readonly<Record<AudienceKey, number>>
} {
  const { sportCounts, audienceCounts } = evaluateCatalogFilter(items, {
    query: '',
    sport: null,
    audience: null,
  })
  return { sportCounts, audienceCounts }
}
