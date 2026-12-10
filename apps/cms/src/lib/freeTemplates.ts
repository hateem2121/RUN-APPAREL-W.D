import {
  blank,
  c,
  fields,
  fitHeadersAndNotes,
  headerHeight,
  spacer,
  TEMPLATE_LICENCE,
  table,
} from './templateSheets'
import { buildXlsx, type Cell, columnName, type Sheet } from './xlsxWriter'

/**
 * Three free templates beside the tech pack template (owner approved every word on 10 Dec 2026, the
 * "Three free templates" review page): the size chart and grading template (pattern-making guide), the
 * costing sheet (cost guide) and the factory checklist (vetting guide). Every label, note and column
 * below is that page's, and each comes from what its guide already says, with no figure added.
 *
 * The tech pack template's rules hold (`techPackTemplate.ts`, approved 6 Nov 2026): American spelling;
 * no tolerance or price figures; the owner's licence on the cover and in every printed page's footer;
 * a fixed file date, so the bytes never drift; landscape pages that print one page wide.
 *
 * ⚠️ THE SIZE TEMPLATE DOES NOT REPEAT THE TECH PACK'S MEASUREMENTS PAGE (the review page's "honest
 * overlap"): it holds the body-size chart, the grading steps and the fit checks the tech pack lacks.
 * ⚠️ THE COSTING SHEET HOLDS NO PRICES. Its one formula, the landed cost (owner's choice: "Add a
 * formula"), adds the five parts above it; every figure it adds is the buyer's, from a written quote.
 * ⚠️ THE FACTORY CHECKLIST'S FIRST SEVEN PAPERS ARE THE VETTING GUIDE'S TABLE WORD FOR WORD, and its
 * twelve questions are the country guide's "What to ask any factory" without our answers;
 * `freeTemplates.test.ts` holds both to the guides.
 */

/** The day the owner approved the words: each file's date, fixed so its bytes never drift. */
const APPROVED = '2026-12-10T00:00:00Z'

export const SIZE_CHART_PAGES = [
  'Cover',
  'Body sizes',
  'Grading',
  'Fit check',
  'Revision log',
] as const
export const COSTING_PAGES = [
  'Cover',
  'One piece',
  'Landed cost',
  'Quantities compared',
  'Revision log',
] as const
export const FACTORY_PAGES = ['Cover', 'Papers to check', 'Questions to ask', 'Decision'] as const

type Body = { rows: Cell[][]; merges?: string[]; heights?: Record<number, number> }

/** Lines a wrapped text needs across `width` characters (one, if it fits). */
const linesFor = (text: string, width: number) => Math.ceil(text.length / Math.max(width - 1, 1))

/**
 * One page: the band ("RUN APPAREL · <template> · <n>. <page>", the review page's words), the line
 * under it where the page has one, a spacer, then the page's own rows. The band and its line stay on
 * screen while scrolling and head every printed page.
 */
function freePage(
  template: string,
  pages: readonly string[],
  number: number,
  widths: number[],
  line: string | null,
  body: (start: number) => Body,
): Sheet {
  const name = pages[number - 1] as string
  const band: Cell[] = [c(`RUN APPAREL · ${template} · ${number}. ${name}`, 'band')]
  for (let i = 1; i < widths.length; i++) band.push(blank('band'))
  const head: Cell[][] = line ? [band, [c(line, 'note')]] : [band]
  // Body rows start after the head and a spacer, numbered from 1 as a spreadsheet counts them.
  const made = body(head.length + 2)
  const rows = [...head, spacer(), ...made.rows]
  const heights: Record<number, number> = { 0: 26 }
  const merges = [`A1:${columnName(widths.length - 1)}1`, ...(made.merges ?? [])]
  fitHeadersAndNotes(rows, widths, heights, merges)
  // A label or a note longer than its box takes as many lines as it needs: a set height never grows
  // on its own, so a long label in a 15pt row would show only its first line.
  const total = widths.reduce((a, b) => a + b, 0)
  rows.forEach((row, r) => {
    const tall = row.flatMap((cell, i) => {
      if (!cell || !('text' in cell) || !cell.text) return []
      if (cell.style === 'note' && row.length === 1) {
        return linesFor(cell.text, total) > 1 ? [headerHeight(cell.text, total)] : []
      }
      if (cell.style !== 'label' && cell.style !== 'given') return []
      const width = widths[i] ?? 10
      return linesFor(cell.text, width) > 1 ? [headerHeight(cell.text, width)] : []
    })
    if (tall.length > 0) heights[r] = Math.max(heights[r] ?? 0, ...tall)
  })
  for (const [r, h] of Object.entries(made.heights ?? {})) heights[Number(r)] = h
  return {
    name: `${number} ${name}`,
    widths,
    rows,
    heights,
    merges,
    frozenRows: head.length,
    footer: TEMPLATE_LICENCE,
  }
}

/** A cover: the template's fields, its notes, then the licence. */
function cover(labels: readonly string[], notes: readonly string[]) {
  return (start: number): Body => {
    const made = fields(labels, 4, start)
    return {
      rows: [
        ...made.rows,
        spacer(),
        ...notes.map((note) => [c(note, 'note')]),
        [c(TEMPLATE_LICENCE, 'note')],
      ],
      merges: made.merges,
    }
  }
}

/** The tech pack template's revision log, column for column (the review page). */
const revisionLog = (): Body => ({ rows: table(['Revision', 'Date', 'Change', 'Made by'], 20) })
const REVISION_WIDTHS = [14, 16, 60, 24]
/**
 * A cover's label column fits its longest label on one line: at 44 the size chart's "Fit (for example
 * regular, slim or compression)" row was drawn two lines tall (LibreOffice print, 10 Dec 2026).
 */
const COVER_WIDTHS = [48, 24, 24, 24]

// ----------------------------------------------------------------------------------------------
// 1. The size chart and grading template (pattern-making guide, "What should I send for sizing and fit?")

const SIZE = 'Size chart and grading template'
/** The tech pack's example size range, for the buyer to type over with their own. */
const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']

const SIZE_CHART_SHEETS: readonly Sheet[] = [
  freePage(
    SIZE,
    SIZE_CHART_PAGES,
    1,
    COVER_WIDTHS,
    null,
    cover(
      [
        'Brand',
        'Style name and number',
        'Garment type',
        'Fit (for example regular, slim or compression)',
        'Base size (the size the sample is made in)',
        'Size range',
        'Unit: inches or centimeters',
        'Whose size chart: yours, or our house chart',
        'Date',
        'Contact',
      ],
      [
        'The size chart is yours. Where you have none, we use our house chart.',
        'Choose inches or centimeters for your chart and keep to it.',
      ],
    ),
  ),
  freePage(
    SIZE,
    SIZE_CHART_PAGES,
    2,
    [22, 34, 9, 9, 9, 9, 9, 9, 9],
    'Body measurements for each size: the body, not the garment.',
    // Six named measurements and eight empty rows for the buyer's own.
    () => ({
      rows: table(['Body measurement', 'How to measure', ...SIZES], 14, [
        'Height',
        'Chest or bust',
        'Waist',
        'Hip',
        'Inside leg',
        'Arm length',
      ]),
    }),
  ),
  freePage(
    SIZE,
    SIZE_CHART_PAGES,
    3,
    [10, 30, 12, 11, 11, 11, 11, 11, 11],
    'The step from one size to the next, for each point of measure.',
    () => ({
      rows: table(
        [
          'Code',
          'Point of measure',
          'Base size',
          'XS to S',
          'S to M',
          'M to L',
          'L to XL',
          'XL to 2XL',
          '2XL to 3XL',
        ],
        14,
      ),
    }),
  ),
  freePage(SIZE, SIZE_CHART_PAGES, 4, [14, 12, 8, 8, 26, 10, 11, 12, 30, 24], null, () => ({
    rows: table(
      [
        'Sample round',
        'Date',
        'Size',
        'Code',
        'Point of measure',
        'Spec',
        'Measured',
        'Difference',
        'Comment',
        'Change agreed',
      ],
      14,
    ),
  })),
  freePage(SIZE, SIZE_CHART_PAGES, 5, REVISION_WIDTHS, null, revisionLog),
]

// ----------------------------------------------------------------------------------------------
// 2. The costing sheet (cost guide, "What the order costs at your door")

const COSTING = 'Costing sheet'
/** The five parts of a landed cost, in the guide's order. */
export const LANDED_PARTS = [
  'Our price',
  'Freight and insurance',
  'Import duty',
  'Import VAT',
  'Customs fees',
] as const

/**
 * The landed cost: each part on its row, then their sum. "For the order" and "Per piece" are number
 * boxes (a sum skips text), and the last row adds exactly the five boxes above it in each.
 */
function landedCost(start: number): Body {
  const first = start + 1
  const last = start + LANDED_PARTS.length
  const sum = (column: string): Cell => ({
    formula: `SUM(${column}${first}:${column}${last})`,
    style: 'total',
  })
  return {
    rows: [
      ...table(
        ['Part', 'In our price?', 'For the order', 'Per piece', 'Where the figure comes from'],
        0,
      ),
      ...LANDED_PARTS.map((part) => [
        c(part, 'label'),
        blank('input'),
        blank('number'),
        blank('number'),
        blank('input'),
      ]),
      [c('Landed cost', 'label'), blank('label'), sum('C'), sum('D'), blank('label')],
    ],
  }
}

const COSTING_SHEETS: readonly Sheet[] = [
  freePage(
    COSTING,
    COSTING_PAGES,
    1,
    COVER_WIDTHS,
    null,
    cover(
      [
        'Brand',
        'Style name and number',
        'Quantity',
        'Price term (for example FOB, CIF or DDP)',
        'Currency',
        'Destination country',
        'Quote number and date',
      ],
      ['No prices are filled in: every price comes from your written quote.'],
    ),
  ),
  freePage(
    COSTING,
    COSTING_PAGES,
    2,
    [44, 30, 30, 30],
    'Five things move the price of each piece.',
    () => ({
      rows: table(['What', 'Your choice', 'From the quote', 'Notes'], 0, [
        'Fabric and fabric use: type, weight, and the amount each piece needs',
        'Trims and labels',
        'Decoration: method, number of colors, and places on the garment',
        'Sewing time',
        'Quantity',
      ]),
    }),
  ),
  freePage(
    COSTING,
    COSTING_PAGES,
    3,
    [26, 18, 18, 18, 40],
    'The whole cost of the order once it reaches you. Your price term decides which parts our quote includes; a customs broker can tell you what your own border will charge.',
    landedCost,
  ),
  freePage(
    COSTING,
    COSTING_PAGES,
    4,
    [14, 16, 16, 16, 16, 34],
    'Ask for prices at several quantities in one quote.',
    () => ({
      rows: table(
        ['Quantity', 'Price per piece', 'Sample time', 'Delivery date', 'Price term', 'Notes'],
        4,
      ),
    }),
  ),
  freePage(COSTING, COSTING_PAGES, 5, REVISION_WIDTHS, null, revisionLog),
]

// ----------------------------------------------------------------------------------------------
// 3. The factory checklist (vetting guide, "What to ask a factory for before you order")

const FACTORY = 'Factory checklist'
const FACTORIES = ['Factory A', 'Factory B', 'Factory C']

/** Ask for, what it shows, where to check it: the guide's table, then its "Ask, too" sentence. */
export const PAPERS: readonly (readonly [string, string, string])[] = [
  ['The company’s CUIN', 'That the company exists', 'The SECP’s online record'],
  ['Its tax number (NTN)', 'Its tax status', 'The FBR’s Active Taxpayer List'],
  ['Its bank details', 'Whose account you pay', 'Its bank’s letter'],
  ['Its REX number', 'That it can make out EU origin statements', 'The EU’s REX check'],
  ['Each certificate', 'What was checked, and where', 'The scheme’s own database'],
  ['Each social audit', 'What an auditor saw', 'The scheme’s own platform'],
  ['The factory address', 'Where your order is made', 'A visit or a video call'],
  ['Factory or agent?', 'Who you are dealing with', ''],
  ['Who owns the buildings?', '', ''],
  ['Latest social audit: date and type', '', ''],
]

/** The country guide's "What to ask any factory", in its order, without our answers. */
export const QUESTIONS = [
  'What is the minimum per style?',
  'How long does a sample take, and is its fee credited back?',
  'Is the printing done on the same site?',
  'Can I see the garment before a sample is cut?',
  'When will the order arrive?',
  'Whose name is each certificate in?',
  'How big is the works?',
  'Are cutting, printing, stitching, checking and packing in one place?',
  'Can I visit, or see it on video?',
  'Will you sign an NDA?',
  'Can I get certificates and test reports?',
  'What if something is wrong when it arrives?',
] as const

const FACTORY_SHEETS: readonly Sheet[] = [
  freePage(
    FACTORY,
    FACTORY_PAGES,
    1,
    COVER_WIDTHS,
    null,
    cover(
      ['Your company', ...FACTORIES, 'Date', 'Checked by'],
      ['Check each paper at its source, not on a copy you are sent.'],
    ),
  ),
  freePage(FACTORY, FACTORY_PAGES, 2, [36, 34, 32, 20, 20, 20], null, () => ({
    rows: [
      ...table(['Ask for', 'What it shows', 'Where to check it', ...FACTORIES], 0),
      // What the guide says is given (grey); where it says nothing, the box is the buyer's.
      ...PAPERS.map(([ask, shows, where]) => [
        c(ask, 'label'),
        shows ? c(shows, 'given') : blank('input'),
        where ? c(where, 'given') : blank('input'),
        ...FACTORIES.map(() => blank('input')),
      ]),
    ],
  })),
  freePage(FACTORY, FACTORY_PAGES, 3, [44, 30, 30, 30], null, () => ({
    rows: table(['Question', ...FACTORIES], 0, QUESTIONS),
  })),
  freePage(FACTORY, FACTORY_PAGES, 4, [12, 32, 32, 28, 20], null, (start) => {
    const rows = table(['Factory', 'Strengths', 'Concerns', 'Next step', 'Decision'], 0, [
      'A',
      'B',
      'C',
    ])
    // Room to write: each factory's row is four lines tall (0-based rows of the whole sheet).
    const heights: Record<number, number> = {}
    for (let r = 1; r < rows.length; r++) heights[start - 1 + r] = 60
    return { rows, heights }
  }),
]

const built: Partial<Record<'size' | 'costing' | 'factory', Uint8Array>> = {}

/** Each template's bytes, built once per Worker copy (the same bytes every time). */
export function sizeChartTemplate(): Uint8Array {
  built.size ??= buildXlsx({
    title: SIZE,
    creator: 'RUN APPAREL',
    created: APPROVED,
    sheets: SIZE_CHART_SHEETS,
  })
  return built.size
}

export function costingSheet(): Uint8Array {
  built.costing ??= buildXlsx({
    title: COSTING,
    creator: 'RUN APPAREL',
    created: APPROVED,
    sheets: COSTING_SHEETS,
  })
  return built.costing
}

export function factoryChecklist(): Uint8Array {
  built.factory ??= buildXlsx({
    title: FACTORY,
    creator: 'RUN APPAREL',
    created: APPROVED,
    sheets: FACTORY_SHEETS,
  })
  return built.factory
}
