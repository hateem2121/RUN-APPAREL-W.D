import type { GuideDiagram } from './guides'
import type { Locale } from './locale'
import { DIAGRAM_WORDS_RU } from './guideDiagrams.ru'

/**
 * The words of the guides' drawn diagrams (owner, 10 Dec 2026: "clear diagrams" in the stitch and
 * printing guides; no "AI illustration" label, because they are drawn in code, not generated). The
 * drawings are `GuideDiagrams.tsx`; every word a visitor reads on them is here, so the Russian twin
 * (`guideDiagrams.ru.ts`) can say the same and the tests can read both.
 *
 * ⚠️ A DIAGRAM DRAWS ONLY WHAT THE GUIDE'S OWN WORDS SAY, CHECKED AGAINST A PRIMARY SOURCE (owner,
 * 10 Dec 2026: "a wrong stitch drawing teaches buyers something false"). Each panel's `heading` is
 * words its section already says (`guides.test.ts` holds every panel to it, as it holds a photo to
 * the words that name it), and each `note` restates the source in a line:
 * - stitch classes: ISO 4915:1991, clauses 2 and 3 (the class definitions), read 10 Dec 2026 in the
 *   standard's own preview pages;
 * - seam classes: ISO 4916:1991, clause 4 and Table 1 (each class's basic material configuration,
 *   wavy for an edge that goes on and straight for a cut one, clause 6), read the same day;
 * - print layers: Epson for DTG and DTF ("DTG & DTFilm Printing Made Simple", 24 Mar 2025), Sawgrass
 *   for sublimation (its print-shop glossary, 15 Jun 2026), Stahls' for heat transfer vinyl ("What
 *   Is HTV?", updated 7 Sep 2022) and International Coatings for puff ink (its additives sheet), all
 *   read 10 Dec 2026. Screen printing and embroidery draw the guide's own sentence.
 *
 * ⚠️ SHORT LINES, NO WRAPPING: SVG text does not wrap, so each line is written to fit a panel 240
 * units wide (`MAX_LINE`, held by the tests in both languages), which a 320px phone draws at about
 * its own size.
 */
export type DiagramPanel = {
  /** Which drawing this panel is (`GuideDiagrams.tsx`). Same in both languages. */
  readonly key: string
  /** A number or code over the name ("300", "ISO 1 · ASTM SS"); absent where the name says it all. */
  readonly tag?: string
  /** The panel's name, in lines; joined with spaces it is words its section already says. */
  readonly heading: readonly string[]
  /** What the drawing shows, in at most two short lines; also the drawing's description. */
  readonly note: readonly string[]
}

export type DiagramWords = {
  /** Under the drawings, in the page's own type: how to read them. */
  readonly caption: string
  readonly panels: readonly DiagramPanel[]
}

/** The longest line a panel holds (a 240-unit panel at the site's 13px small type). */
export const MAX_LINE = 28

export const DIAGRAM_WORDS: Readonly<Record<GuideDiagram, DiagramWords>> = {
  'stitch-classes': {
    caption:
      'The six stitch classes, drawn as schematics after ISO 4915. Classes 100 to 400 are seen from the side of the seam, 500 and 600 across it. The plain line is the needle thread; the colored line is any other thread.',
    panels: [
      {
        key: '100',
        tag: '100',
        heading: ['Chain stitch with one', 'needle thread'],
        note: ['One thread loops through', 'itself underneath'],
      },
      {
        key: '200',
        tag: '200',
        heading: ['Hand stitch'],
        note: ['One thread passes in', 'and out of the fabric'],
      },
      {
        key: '300',
        tag: '300',
        heading: ['Lockstitch'],
        note: ['Needle and bobbin threads', 'interlace inside the fabric'],
      },
      {
        key: '400',
        tag: '400',
        heading: ['Multi-thread chain stitch'],
        note: ['Needle thread loops hold a', 'looper thread underneath'],
      },
      {
        key: '500',
        tag: '500',
        heading: ['Overlock stitch'],
        note: ['Thread loops pass around', 'the edge of the fabric'],
      },
      {
        key: '600',
        tag: '600',
        heading: ['Covering chain stitch'],
        note: ['Threads cover both', 'surfaces of the fabric'],
      },
    ],
  },
  'seam-classes': {
    caption:
      'Each seam class as a cross-section of its layers, after the table of classes in ISO 4916. A wavy end means the fabric goes on; a straight end is a cut edge.',
    panels: [
      {
        key: '1',
        tag: 'ISO 1 · ASTM SS',
        heading: ['Superimposed'],
        note: ['Layers on top of each other,', 'cut edges together'],
      },
      {
        key: '2',
        tag: 'ISO 2 · ASTM LS',
        heading: ['Lapped'],
        note: ['Two layers overlap at', 'different levels'],
      },
      {
        key: '3',
        tag: 'ISO 3 · ASTM BS',
        heading: ['Bound'],
        note: ['A strip folds over', 'the cut edge'],
      },
      {
        key: '4',
        tag: 'ISO 4 · ASTM FS',
        heading: ['Flat'],
        note: ['Two cut edges meet,', 'side by side'],
      },
      {
        key: '5',
        tag: 'ISO 5 · ASTM OS',
        heading: ['Ornamental'],
        note: ['One layer, with no', 'cut edge in the seam'],
      },
      {
        key: '6',
        tag: 'ISO 6 · ASTM EF',
        heading: ['Edge finishing'],
        note: ['One layer, finished', 'at its cut edge'],
      },
      {
        key: '7',
        tag: 'ISO 7',
        heading: ['Attaching separate items'],
        note: ['A separate piece', 'on one layer'],
      },
      {
        key: '8',
        tag: 'ISO 8',
        heading: ['Single-ply construction'],
        note: ['One strip, cut on both', 'sides, folded in'],
      },
    ],
  },
  'print-layers': {
    caption:
      'Where each print sits, drawn as a schematic cross-section of the fabric. The colored part is the print.',
    panels: [
      {
        key: 'screen',
        heading: ['Screen printing'],
        note: ['Ink pushed through a mesh', 'onto the fabric'],
      },
      {
        key: 'sublimation',
        heading: ['Sublimation'],
        note: ['The dye goes into', 'the fibers themselves'],
      },
      {
        key: 'dtf',
        heading: ['DTF (direct to film)'],
        note: ['Ink and glue from a film,', 'pressed on top'],
      },
      {
        key: 'dtg',
        heading: ['DTG (direct to garment)'],
        note: ['Ink printed straight on,', 'sinking into the fibers'],
      },
      {
        key: 'vinyl',
        heading: ['Heat transfer vinyl'],
        note: ['Cut vinyl pressed', 'on top'],
      },
      {
        key: 'embroidery',
        heading: ['Embroidery'],
        note: ['Thread stitched', 'through the fabric'],
      },
      {
        key: 'special',
        heading: ['Special inks'],
        note: ['Puff ink, for one, rises', 'as a raised layer'],
      },
    ],
  },
}

/** A diagram's words in the page's language. */
export const diagramWords = (diagram: GuideDiagram, locale: Locale = 'en'): DiagramWords =>
  (locale === 'ru' ? DIAGRAM_WORDS_RU : DIAGRAM_WORDS)[diagram]

/** Every word a diagram shows, in reading order: what `guides.test.ts` and the llms.txt read. */
export function diagramText(diagram: GuideDiagram, locale: Locale = 'en'): string[] {
  const words = diagramWords(diagram, locale)
  return [
    ...words.panels.flatMap((panel) => [
      ...(panel.tag ? [panel.tag] : []),
      ...panel.heading,
      ...panel.note,
    ]),
    words.caption,
  ]
}
