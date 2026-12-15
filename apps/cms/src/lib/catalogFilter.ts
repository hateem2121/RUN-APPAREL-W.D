import type { ProductCard } from './projectPublic'

/**
 * Quick attribute filter chips for `/products` and `/ru/products` (`CatalogFilter.tsx`).
 *
 * Derived from the live catalogue's `garmentType` and fabric words so buyers can narrow the
 * 52-garment gallery in one tap without adding server endpoints or indexable filter URLs.
 * Only chips that match at least one rendered product are shown on the page.
 */
export type CatalogFilterChip = {
  readonly key: string
  readonly label: string
  readonly words: RegExp
}

export const CATALOG_FILTER_CHIPS: readonly CatalogFilterChip[] = [
  { key: 'jackets', label: 'Jackets', words: /\b(?:jacket|windbreaker|softshell|puffer)\b/i },
  { key: 'fleece', label: 'Fleece', words: /\b(?:fleece|sherpa)\b/i },
  { key: 'jerseys', label: 'Jerseys', words: /\bjersey\b/i },
  {
    key: 'tops',
    label: 'Tops & tees',
    words: /\b(?:top|tee|t-shirt|shirt|pullover|polo|sweatshirt|vest)\b/i,
  },
  { key: 'hoodies', label: 'Hoodies', words: /\bhoodie\b/i },
  { key: 'tights', label: 'Tights & bras', words: /\b(?:tights|bra|dress|skirt|shorts)\b/i },
  { key: 'tracksuits', label: 'Tracksuits', words: /\b(?:tracksuit|uniform|skinsuit|suit|set)\b/i },
  { key: 'balls', label: 'Balls', words: /\bball\b/i },
]

/**
 * Normalised searchable text for one product card, built on the server from the projected fields
 * (`projectPublic.ts`) and written to `data-search` on `.product-card` so `CatalogFilter` can
 * match name, code, garment type, description, fabric composition, and colour names in place.
 */
export function catalogSearchText(
  product: Pick<
    ProductCard,
    'productName' | 'productCode' | 'garmentType' | 'shortDescription' | 'colourNames'
  > & { fabricComposition?: string | null },
): string {
  return [
    product.productName,
    product.productCode,
    product.garmentType,
    product.shortDescription,
    product.fabricComposition ?? '',
    ...(product.colourNames ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Quick-filter chip keys that match a product based on its garment type and fabric composition. */
export function catalogFilterTags(
  product: Pick<ProductCard, 'garmentType' | 'productName'> & { fabricComposition?: string | null },
): string[] {
  const source = [product.garmentType, product.productName, product.fabricComposition ?? '']
    .filter(Boolean)
    .join(' ')
  return CATALOG_FILTER_CHIPS.filter((chip) => chip.words.test(source)).map((chip) => chip.key)
}

/** Quick-filter chip keys present across the rendered products, in canonical chip order. */
export function availableCatalogChips(
  products: readonly (Pick<ProductCard, 'garmentType' | 'productName'> & {
    fabricComposition?: string | null
  })[],
): string[] {
  const present = new Set<string>()
  for (const product of products) {
    for (const tag of catalogFilterTags(product)) present.add(tag)
  }
  return CATALOG_FILTER_CHIPS.filter((chip) => present.has(chip.key)).map((chip) => chip.key)
}

/**
 * Matches a card's `data-search` text and `data-filter-tags` against the current search query
 * (all whitespace-separated terms must appear) and optional active quick-filter chip.
 */
export function matchesCatalogFilter(
  searchText: string,
  tagsText: string,
  query: string,
  activeChip: string,
): boolean {
  if (activeChip && activeChip !== 'all') {
    const tags = tagsText.split(/\s+/).filter(Boolean)
    if (!tags.includes(activeChip)) return false
  }
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return true
  const haystack = searchText.toLowerCase()
  return terms.every((term) => haystack.includes(term))
}
