import {
  GARMENT_TYPE_RU,
  translateFabricCompositionRu,
  translateFitRu,
  translateGsmRu,
  translatePerformanceFeatureRu,
} from '@run-apparel/shared'
import { resolveLocalizedText } from './i18n/langAttr'
import type { Locale } from './locale'

// A file of its own: `ProofShowcase.tsx` runs in the browser and reads `proofShowcase.ts`, and the
// Russian tables below must not follow it there.

/** The garment's own details (D43): its plain type and its labelled facts. */
export type ProofDetails = {
  /** "Women's Crop Hoodie": the garment's plain type, `''` when none is typed. */
  type: string
  /** Set to `'en'` when `type` fell back to English on a Russian route. */
  typeLang?: 'en'
  /** `english`: this value has no Russian yet, on a Russian page. */
  rows: readonly (readonly [label: string, value: string, english: boolean])[]
}

/**
 * The garment's details under its colours (D43, the owner's "hoodie details", approved 2026-10-15),
 * each read from its CMS record and left out when the record has none. The labels are the options
 * page's, word for word; the features are joined as they were shown there. On the Russian page the
 * values are Russian too since 25 Dec 2026, in the words he approved for the garment pages on 23 Dec.
 */
export function proofDetails(
  product: {
    garmentType?: string
    fabricComposition?: string
    gsm?: string
    garmentFit?: string
    performanceFeatures?: readonly string[]
  } | null,
  locale: Locale = 'en',
): ProofDetails | null {
  if (!product) return null
  const ru = locale === 'ru'
  const row = (
    label: string,
    values: readonly string[],
    translate: (value: string) => { text: string; translated: boolean },
  ) => {
    const russian = ru ? values.map(translate) : []
    const ready = ru && russian.every(({ translated }) => translated)
    const shown = ready ? russian.map(({ text }) => text) : values
    return [label, shown.join(' · '), ru && !ready] as const
  }
  const one = (value?: string) => (value ? [value] : [])
  const rows = [
    row(ru ? 'Ткань' : 'Fabric', one(product.fabricComposition), translateFabricCompositionRu),
    row(ru ? 'Плотность' : 'Weight', one(product.gsm), translateGsmRu),
    row(ru ? 'Посадка' : 'Fit', one(product.garmentFit), translateFitRu),
    row(
      ru ? 'Особенности' : 'Built with',
      product.performanceFeatures ?? [],
      translatePerformanceFeatureRu,
    ),
  ]
  const type = resolveLocalizedText(
    ru,
    product.garmentType ?? '',
    product.garmentType ? GARMENT_TYPE_RU[product.garmentType] : undefined,
  )
  return {
    type: type.text,
    ...(type.lang ? { typeLang: type.lang } : {}),
    rows: rows.filter(([, value]) => value),
  }
}
