import type { ProductCard } from './content'
import type { FamilyPage } from './familyPages'
import { fitSamples } from './fits'
import type { Locale } from './locale'
import { type Sample, samplesOf } from './materials'

/** Drawn from all five ranges, and about small orders or printing: the fits would only make them longer. */
const NOT_ABOUT_FIT: ReadonlySet<string> = new Set([
  '/low-moq-sportswear-manufacturer',
  '/custom-sublimation-sportswear-manufacturer',
])

/** What a buyer page's sample card shows, from its own garments; its sitemap entry lists the same. */
export function sampleBoardOf(
  page: FamilyPage,
  garments: ReadonlyArray<
    Partial<
      Pick<
        ProductCard,
        'shortDescription' | 'fabricComposition' | 'performanceFeatures' | 'garmentFit'
      >
    >
  >,
  locale: Locale = 'en',
): { samples: Sample[]; fits: Sample[] } {
  return {
    samples: samplesOf(garments, locale, page.productLine?.crossFamily ? 18 : undefined),
    fits: NOT_ABOUT_FIT.has(page.path)
      ? []
      : fitSamples(garments, locale).filter((fit) => fit.count > 0),
  }
}
