import { FAMILY_PAGES, garmentsOn } from './familyPages'
import { FIT_GUIDE, FITS, fitsNamedBy } from './fits'
import { GLOSSARY_INDEX, GLOSSARY_TERMS } from './glossary'
import { GUIDE_SAMPLES } from './guideLayout'
import { ALL_MATERIALS, materialsNamedBy } from './materials'
import { mostSamples, showsFits } from './sampleBoard'
import type { SitemapGarment } from './sitemapEntries'

/** The materials and fits with a picture; the rest of the library has none to list. */
const PICTURED: ReadonlySet<string> = new Set([
  ...ALL_MATERIALS.filter((entry) => entry.photo).map((entry) => entry.id),
  ...FITS.map((fit) => fit.id),
])

/**
 * The material and fit pictures each page shows, for its sitemap entry (owner, 2 Jan 2027): the large file of
 * a sample card, the small one beside a glossary term.
 *
 * ⚠️ NO WORDS HERE: no `samples.ts`, no glossary. Each brought its Russian text into the sitemap, six bytes a
 * letter, and the site-only Worker went from 17,938 to 18,212 KiB, over its budget of 18,000 (2 Jan 2027).
 */
export function materialPictures(
  origin: string,
  garments: readonly SitemapGarment[],
): (path: string) => string[] {
  const files = (ids: readonly string[], width: 320 | 640) =>
    ids.filter((id) => PICTURED.has(id)).map((id) => `${origin}/materials/${id}-${width}.webp`)
  return (path) => {
    if (path === GLOSSARY_INDEX.path)
      return files(
        GLOSSARY_TERMS.map((term) => term.id),
        320,
      )
    const page = FAMILY_PAGES.find((each) => each.path === path)
    if (page) {
      const shown = garmentsOn(page, garments)
      const named = materialsNamedBy(shown).slice(0, mostSamples(page))
      const fits = showsFits(page) ? fitsNamedBy(shown).filter(({ count }) => count > 0) : []
      return files([...named.map(({ entry }) => entry.id), ...fits.map(({ fit }) => fit.id)], 640)
    }
    return files(
      [
        ...Object.entries(GUIDE_SAMPLES).flatMap(([at, ids]) =>
          at.startsWith(`${path}#`) ? ids : [],
        ),
        ...(path === FIT_GUIDE ? FITS.map((fit) => fit.id) : []),
      ],
      640,
    )
  }
}
