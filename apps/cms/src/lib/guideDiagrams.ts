import type { GuideDiagram } from './guides'
import type { Locale } from './locale'
import { DIAGRAM_PAUSE_RU, DIAGRAM_PLAY_RU, DIAGRAM_WORDS_RU } from './guideDiagrams.ru'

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
 * - stitch classes: ISO 4915:1991, clauses 2 and 3 (the class definitions) and clause 6 (type 101), read
 *   10 Dec 2026 in the standard's own sample pages (cdn.standards.iteh.ai); each class is drawn by one
 *   common type, its threads counted from Coats' "Basic Stitch Types" (301: needle and bobbin; 401:
 *   needle and looper; 504: one needle and two loopers; 602: two needles, one looper and a top cover
 *   thread), read the same day, and GOST 12807-2003 (the Russian twin of ISO 4915) for the Russian
 *   thread names ("покровная нить") and for 301, 401 and 504 joining parts;
 * - seam classes: ISO 4916:1991, clause 4 and Table 1 (each class's basic material configuration,
 *   wavy for an edge that goes on and straight for a cut one, 6.3 and 6.4), and 6.5 and 6.8 for the
 *   needle line (a straight line through every layer; examples 1.01.01 and 4.01.01), read the same
 *   day in its sample pages; Coats' "Seam Types" for what each class sews;
 * - print layers: Epson for DTG and DTF ("DTG & DTFilm Printing Made Simple", 24 Mar 2025), Sawgrass
 *   for sublimation (its print-shop glossary, 15 Jun 2026: dye "turns into a gas" and "bonds directly
 *   into polyester fibers"; "transfer paper"), Stahls' for heat transfer vinyl ("What Is HTV?",
 *   updated 7 Sep 2022: "peel the carrier away from the vinyl"), Madeira USA for embroidery backing
 *   ("a material placed underneath the fabric being embroidered") and International Coatings for puff
 *   ink (Puff Additive 220: "a raised or puff effect"), all read 10 Dec 2026. Screen printing draws
 *   the guide's own sentence: no ink maker's own page was found saying where plastisol and water-based
 *   ink sit, so the panel does not pick one;
 * - aql decision: NIST/SEMATECH e-Handbook of Statistical Methods, 6.2.3 ("The sample size is n, and
 *   the lot is rejected if there are more than c defectives in the sample; otherwise the lot is
 *   accepted"), 6.2.3.1 (the steps) and 6.2.1 (a sample "picked at random from the lot"), read
 *   11 Dec 2026. No figure from ISO 2859-1 or ANSI/ASQ Z1.4, whose tables may not be reproduced (the
 *   guide's own section says so): n and c stay letters, and the drawing's lot, sample and defectives
 *   are a picture of the rule, not a plan from either standard (owner approved the words, 11 Dec 2026).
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
      'The six stitch classes, drawn as schematics after ISO 4915, each by one common type (101, 301, 401, 504, 602). Classes 100 to 400 are seen along the seam, 500 and 600 across it; each joins two plies of fabric. The plain line is the needle thread; the colored line is any other thread.',
    panels: [
      {
        key: '100',
        tag: '100',
        heading: ['Chain stitch with one', 'needle thread'],
        note: ['101: one thread loops', 'through itself underneath'],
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
        note: ['301: needle and bobbin', 'threads interlace midway'],
      },
      {
        key: '400',
        tag: '400',
        heading: ['Multi-thread chain stitch'],
        note: ['401: needle loops pass', 'through looper loops below'],
      },
      {
        key: '500',
        tag: '500',
        heading: ['Overlock stitch'],
        note: ['504: one needle thread; two', 'looper threads wrap the edge'],
      },
      {
        key: '600',
        tag: '600',
        heading: ['Covering chain stitch'],
        note: ['602: two needles; a cover', 'thread on top, looper below'],
      },
    ],
  },
  'seam-classes': {
    caption:
      'Each seam class as a cross-section of its layers, after the table of classes in ISO 4916. A wavy end means the fabric goes on; a straight end is a cut edge. The colored line marks where the needle passes through, in one common seam of each class.',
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
        note: ['One layer, its edge turned', 'under and stitched'],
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
      'Where each print sits, drawn as a schematic cross-section of the fabric. The colored part is the print; a white band is a white base; a gray band is glue or a backing; a dashed line is the screen, paper, film or carrier, which does not stay on the garment.',
    panels: [
      {
        key: 'screen',
        heading: ['Screen printing'],
        note: ['Plastisol sits on the yarns;', 'water-based ink soaks in'],
      },
      {
        key: 'sublimation',
        heading: ['Sublimation'],
        note: ['Dye turns to gas and goes', 'into the polyester fibers'],
      },
      {
        key: 'dtf',
        heading: ['DTF (direct to film)'],
        note: ['Color, white and glue from', 'a film, pressed on top'],
      },
      {
        key: 'dtg',
        heading: ['DTG (direct to garment)'],
        note: ['On a light garment, ink', 'sinks into the fibers'],
      },
      {
        key: 'vinyl',
        heading: ['Heat transfer vinyl'],
        note: ['Cut vinyl pressed on top;', 'its carrier peels away'],
      },
      {
        key: 'embroidery',
        heading: ['Embroidery'],
        note: ['Top thread locks with a', 'bobbin thread underneath'],
      },
      {
        key: 'special',
        heading: ['Special inks'],
        note: ['Puff ink, for one, rises', 'as a raised layer'],
      },
    ],
  },
  'aql-decision': {
    caption:
      'How a single sampling plan decides a lot. The letters stand for numbers that the standard’s own tables give; this page prints none.',
    panels: [
      {
        key: 'n',
        tag: 'n',
        heading: ['how many pieces', 'are checked'],
        note: ['Picked at random', 'from the whole lot.'],
      },
      {
        key: 'c',
        tag: 'c',
        heading: ['the most defectives', 'allowed'],
        note: ['Set by the same plan', 'as n, before checking.'],
      },
      {
        key: 'accept',
        tag: '≤ c',
        heading: ['c or fewer', 'accepts it'],
        note: ['Defectives in the', 'sample: lot accepted.'],
      },
      {
        key: 'reject',
        tag: '> c',
        heading: ['More than c', 'rejects the lot'],
        note: ['The whole lot fails,', 'not only the sample.'],
      },
    ],
  },
}

/**
 * The names of a panel's pause button (`DiagramMotion.tsx`), each followed by the panel's name, so a
 * screen reader hears which drawing it stops or starts ("Pause: Lockstitch", "Play: Lockstitch").
 * Shown only where the drawing moves; never under reduced motion.
 */
export const DIAGRAM_PAUSE = 'Pause'
export const DIAGRAM_PLAY = 'Play'

export const diagramMotionLabels = (panel: DiagramPanel, locale: Locale = 'en') => {
  const name = panel.heading.join(' ')
  return {
    pause: `${locale === 'ru' ? DIAGRAM_PAUSE_RU : DIAGRAM_PAUSE}: ${name}`,
    play: `${locale === 'ru' ? DIAGRAM_PLAY_RU : DIAGRAM_PLAY}: ${name}`,
  }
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
