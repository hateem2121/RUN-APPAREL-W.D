import { FIT_GUIDE, fitSamples } from './fits'
import { type Guide, type GuideSection, guideAt } from './guides'
import type { Locale } from './locale'
import { ALL_MATERIALS, type Sample, samplesOf } from './materials'

/**
 * How a guide's sections share the width (D75, owner, 31 Dec 2026: "many empty spaces that just make the
 * page longer"). Until then a section of one sentence took a whole row, half of it empty. No word changes.
 */

/** Characters under which a section stands beside another; from here up its words run in two columns. */
const SHORT = 620
const WORDS_ONLY: ReadonlySet<string> = new Set(['text', 'list', 'label', 'legal'])

/** `short` pairs with a neighbour, `columns` runs its words in two, `full` holds more than words. */
export function sectionShape(section: GuideSection): 'short' | 'columns' | 'full' {
  if (section.photo || section.stage || section.live) return 'full'
  if (section.blocks.some((block) => !WORDS_ONLY.has(block.kind))) return 'full'
  const length = section.blocks.reduce(
    (sum, block) =>
      sum +
      ('text' in block
        ? block.text.length
        : 'items' in block
          ? block.items.reduce((all, item) => all + item.length, 0)
          : 0),
    0,
  )
  return length < SHORT ? 'short' : 'columns'
}

/**
 * The pictures of materials a guide shows, by the guide's path and the section's id. Chosen by hand: many
 * sections name a fiber in passing, and a picture there would say nothing.
 */
export const GUIDE_SAMPLES: Readonly<Record<string, readonly string[]>> = {
  '/guides/sportswear-fabrics-and-weights#ten-common-fabrics': [
    'single-jersey',
    'interlock',
    'pique',
    'mesh',
    'birdseye-mesh',
    'french-terry',
    'fleece',
    'rib',
    'waffle',
    'jacquard',
  ],
  '/guides/sportswear-fabrics-and-weights#the-fibers': [
    'polyester',
    'recycled-polyester',
    'nylon',
    'spandex',
    'cotton',
    'hemp',
  ],
  '/guides/sportswear-fabrics-and-weights#more-materials-we-use': [
    'organic-cotton',
    'neoprene',
    'textured-woven-polyester',
    'taffeta',
    'slub-jersey',
  ],
  '/guides/sportswear-fabrics-and-weights#fabric-and-weight-garment-by-garment': ['leather'],
  '/guides/sportswear-fibers#the-fibers-we-use': [
    'polyester',
    'recycled-polyester',
    'nylon',
    'spandex',
    'cotton',
  ],
  '/guides/garment-printing-methods#the-seven-methods': [
    'screen-printing',
    'sublimation',
    'dtf',
    'dtg',
    'heat-transfer-vinyl',
    'special-inks',
    'high-density-ink',
    'reflective-ink',
    'embroidery',
  ],
  '/guides/garment-printing-methods#why-the-fabric-decides': ['silicone-print'],
  '/guides/garment-printing-methods#a-placement-print': ['placement-print'],
  '/guides/apparel-trims#what-counts-as-a-trim': ['zipper', 'elastic', 'hook-and-loop'],
  '/guides/apparel-trims#drawcords-toggles-cord-locks-stoppers-and-aglets': [
    'drawcord',
    'toggle',
    'cord-ends',
  ],
  '/guides/apparel-trims#coil-molded-or-metal-zippers': [
    'zipper-coil',
    'zipper-molded',
    'zipper-metal',
    'zipper-puller',
  ],
  '/guides/apparel-trims#reflective-trims-and-seam-tapes': ['reflective-tape'],
  '/guides/apparel-trims#snaps-eyelets-and-hook-and-loop': ['snap', 'eyelet'],
  '/guides/stitch-and-seam-types#which-stitches-and-seams-does-sportswear-use': [
    'flatlock-seam',
    'taped-seams',
    'bar-tack',
    'overlock-seam',
    'lockstitch',
    'chainstitch',
    'coverstitch',
  ],
  '/guides/stitch-and-seam-types#what-are-the-seam-types': ['superimposed-seam', 'single-ply'],
  '/guides/outerwear-and-waterproof-fabrics#the-outerwear-fabrics-we-make': [
    'softshell',
    'ripstop',
    'pu-coated-fabric',
    'membrane-laminated-fabric',
    'taffeta',
    'pongee',
  ],
  '/guides/outerwear-and-waterproof-fabrics#water-repellent-finishes-dwr': ['dwr'],
  '/guides/how-soccer-balls-are-made#four-ways-to-build-a-ball': [
    'hand-stitching',
    'machine-stitching',
    'thermobonding',
    'hybrid-ball',
  ],
  '/guides/how-soccer-balls-are-made#what-soccer-balls-are-made-of': [
    'pu-cover',
    'latex-bladder',
    'butyl-bladder',
    'wound-bladder',
  ],
  '/guides/sportswear-fibers#cotton-and-wool': ['merino-wool', 'recycled-wool'],
  '/guides/sportswear-fibers#polypropylene-called-olefin-in-the-us': ['polypropylene'],
  '/guides/sportswear-fibers#viscose-modal-lyocell-and-bamboo': ['viscose', 'modal', 'lyocell'],
  '/guides/yarn-count-and-denier#ring-spun-open-end-or-air-jet': ['open-end-yarn', 'air-jet-yarn'],
  '/guides/garment-printing-methods#patches': ['sewn-patch'],
  '/guides/garment-printing-methods#prints-that-change': ['hidden-print', 'thermochromic-print'],
  '/guides/dyeing-and-color-matching#judging-a-lab-dip-by-eye': ['light-box'],
  '/guides/yarn-count-and-denier#carded-or-combed-cotton': ['combed-cotton'],
  '/guides/apparel-manufacturing-technology#what-are-dope-dyeing-and-waterless-dyeing': [
    'dope-dyeing',
  ],
  '/guides/garment-cutting#what-is-a-marker-and-what-is-marker-efficiency': ['marker'],
  '/guides/garment-cutting#how-is-fabric-spread-before-cutting': ['fabric-spreading'],
  '/guides/garment-cutting#straight-knife-or-band-knife-what-is-the-difference': ['band-knife'],
  '/guides/garment-cutting#when-is-die-cutting-used': ['cutting-dies'],
}

export const FIT_SECTION = 'what-is-ease-and-why-is-it-negative-in-compression-wear'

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

/**
 * The guide's sections as rows, by index: a run of short ones is one row, every other section its own.
 * The garments a guide shows after a section end the run, so they still follow the section they name.
 */
export function sectionRows(guide: Guide, ids: readonly string[]): number[][] {
  const rows: number[][] = []
  let open = false
  guide.sections.forEach((section, index) => {
    const short = sectionShape(section) === 'short' && !GUIDE_SAMPLES[`${guide.path}#${ids[index]}`]
    if (short && open) rows.at(-1)?.push(index)
    else rows.push([index])
    open = short && guide.garments?.after !== section.heading
  })
  return rows
}
