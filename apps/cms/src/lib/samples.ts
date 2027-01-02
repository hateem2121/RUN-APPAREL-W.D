import { specNote, specNoteRu } from '@run-apparel/shared'
import type { ProductCard } from './content'
import { FIT_GUIDE, fitsNamedBy } from './fits'
import { GLOSSARY_TERMS } from './glossary'
import { GLOSSARY_TERMS_RU } from './glossary.ru'
import { FIT_SECTION, GUIDE_SAMPLES } from './guideLayout'
import { guideAt } from './guides'
import type { Locale } from './locale'
import { ALL_MATERIALS, type Material, MATERIALS, materialsNamedBy } from './materials'

/*
 * ⚠️ THE WORDS ARE JOINED TO THE PICTURES HERE, NOT IN `materials.ts` OR `fits.ts` (2 Jan 2027). The sitemap
 * reads the picture lists and no word; with the join beside them it carried a copy of the Russian glossary,
 * 208 KB in the Worker, and the site-only Worker passed its budget.
 */

/** What a sample card needs to link a garment that names the sample. */
export type NamedGarment = Partial<Pick<ProductCard, 'slug' | 'productName' | 'defaultColourSlug'>>

export type Sample = Pick<Material, 'id' | 'guide' | 'photo'> & {
  readonly name: string
  /** The glossary's own definition, where it has one. */
  readonly words?: string
  readonly count: number
  /** The garments counted, for the card's links; a guide's sample counts none. */
  readonly named?: readonly NamedGarment[]
}

/** The materials a page's garments name, the most used first. */
export function samplesOf(
  garments: ReadonlyArray<
    NamedGarment &
      Partial<Pick<ProductCard, 'shortDescription' | 'fabricComposition' | 'performanceFeatures'>>
  >,
  locale: Locale = 'en',
  most?: number,
  library: readonly Material[] = MATERIALS,
): Sample[] {
  const terms = locale === 'ru' ? GLOSSARY_TERMS_RU : GLOSSARY_TERMS
  return materialsNamedBy(garments, library)
    .slice(0, most)
    .map(({ entry, count, named }) => {
      const term = terms.find((each) => each.id === entry.id)
      return {
        id: entry.id,
        guide: entry.guide,
        photo: entry.photo,
        name: entry.names?.[locale] ?? term?.name ?? entry.id,
        words: term?.definition,
        count,
        named,
      }
    })
}

/** Every shape, with the garments that have it. */
export function fitSamples(
  garments: ReadonlyArray<NamedGarment & Partial<Pick<ProductCard, 'garmentFit'>>>,
  locale: Locale = 'en',
): Sample[] {
  return fitsNamedBy(garments).map(({ fit, count, named }) => ({
    id: fit.id,
    guide: FIT_GUIDE,
    photo: true,
    name: fit.names[locale],
    words:
      typeof fit.note === 'string'
        ? ((locale === 'ru' ? specNoteRu : specNote)('fit', fit.note) ?? undefined)
        : fit.note[locale],
    count,
    named,
  }))
}

/**
 * A section's samples. ⚠️ Only a material the section's own ENGLISH words name is drawn (`samplesOf`), on
 * the Russian page too, so a rewritten section drops its picture rather than showing a wrong one.
 */
export function guideSamples(
  path: string,
  id: string,
  index: number,
  locale: Locale = 'en',
): Sample[] {
  // Ease is the space between the body and the cloth, and that is what the drawn fits show.
  if (path === FIT_GUIDE && id === FIT_SECTION) return fitSamples([], locale)
  const ids = GUIDE_SAMPLES[`${path}#${id}`]
  if (!ids) return []
  const words = JSON.stringify(guideAt(path).sections[index]?.blocks)
  const named = samplesOf([{ shortDescription: words }], locale, undefined, ALL_MATERIALS)
  return ids.flatMap((wanted) => named.find((sample) => sample.id === wanted) ?? [])
}
