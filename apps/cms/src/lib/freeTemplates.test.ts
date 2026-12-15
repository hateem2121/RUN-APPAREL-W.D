import { describe, expect, it } from 'vitest'
import {
  COSTING_PAGES,
  costingSheet,
  FACTORY_PAGES,
  factoryChecklist,
  LANDED_PARTS,
  PAPERS,
  QUESTIONS,
  SIZE_CHART_PAGES,
  sizeChartTemplate,
} from './freeTemplates'
import { GUIDES, type GuideBlock, guideAt } from './guides'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES_RU } from './guides.ru'
import { guideAtRu } from './i18n/ruNames'
import { TEMPLATE_CATALOG, TEMPLATE_IDS, type TemplateId } from './templateCatalog'
import { TEMPLATE_LICENCE } from './templateSheets'
import { crc32 } from './xlsxWriter'

/**
 * The three free templates of 10 Dec 2026, read back the way a spreadsheet program reads them: the
 * zip's directory, the workbook's page list, and each page's cells. Every word checked here is typed
 * again from the owner's review page ("Three free templates: every word, for your approval"), not
 * read from `freeTemplates.ts`, so a word changed there without a new approval fails here.
 */

type Template = Exclude<TemplateId, 'tech-pack'>

/** The zip's entries, by name, read from its central directory (as an unzip tool reads it). */
function readZip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = bytes.length - 22
  expect(view.getUint32(end, true), 'no end-of-directory record').toBe(0x06054b50)
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const decoder = new TextDecoder()
  const entries = new Map<string, string>()
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true), `entry ${i}: no central header`).toBe(0x02014b50)
    const crc = view.getUint32(at + 16, true)
    const size = view.getUint32(at + 24, true)
    const nameLength = view.getUint16(at + 28, true)
    const offset = view.getUint32(at + 42, true)
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    expect(view.getUint32(offset, true), `${name}: no local header`).toBe(0x04034b50)
    const start = offset + 30 + view.getUint16(offset + 26, true)
    const data = bytes.subarray(start, start + size)
    expect(crc32(data), `${name}: checksum`).toBe(crc)
    entries.set(name, decoder.decode(data))
    at += 46 + nameLength
  }
  return entries
}

const unescapeXml = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')

type Page = {
  name: string
  /** Each cell's text, by reference ("A1"). */
  text: Map<string, string>
  /** Each formula, by reference. */
  formulas: Map<string, string>
  /** Each cell's style number, by reference. */
  styles: Map<string, number>
  xml: string
}

/** The workbook's pages, in its order, each with its cells. */
function pagesOf(bytes: Uint8Array): { pages: Page[]; parts: Map<string, string> } {
  const parts = readZip(bytes)
  const workbook = parts.get('xl/workbook.xml') ?? ''
  const names = [...workbook.matchAll(/<sheet name="([^"]+)" sheetId="(\d+)"/g)].map((m) =>
    unescapeXml(m[1] as string),
  )
  const pages = names.map((name, i) => {
    const xml = parts.get(`xl/worksheets/sheet${i + 1}.xml`) ?? ''
    const text = new Map<string, string>()
    const formulas = new Map<string, string>()
    const styles = new Map<string, number>()
    for (const m of xml.matchAll(
      /<c r="([A-Z]+\d+)" s="(\d+)"(?:\/>|( t="inlineStr")?>(.*?)<\/c>)/g,
    )) {
      const [, ref, style, , inner] = m as unknown as [string, string, string, string, string]
      styles.set(ref, Number(style))
      const t = inner?.match(/<t xml:space="preserve">(.*)<\/t>/)
      if (t) text.set(ref, unescapeXml(t[1] as string))
      const f = inner?.match(/<f>(.*)<\/f>/)
      if (f) formulas.set(ref, unescapeXml(f[1] as string))
    }
    return { name, text, formulas, styles, xml }
  })
  return { pages, parts }
}

/** One row's texts, A onward, as far as the row has cells with text or none. */
const rowTexts = (page: Page, row: number, width: number) =>
  Array.from({ length: width }, (_, i) => page.text.get(`${String.fromCharCode(65 + i)}${row}`))

/** The row number of the first cell in column A holding `label`. */
const rowOf = (page: Page, label: string) => {
  for (const [ref, text] of page.text)
    if (ref.startsWith('A') && text === label) return Number(ref.slice(1))
  throw new Error(`${page.name}: no row "${label}"`)
}

/** What the owner approved for each page: the line under the band, the headers and the row labels. */
type Approved = {
  line?: string
  headers?: readonly string[]
  labels?: readonly string[]
  notes?: readonly string[]
}

const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']
const REVISION_LOG: Approved = { headers: ['Revision', 'Date', 'Change', 'Made by'] }

const APPROVED: Record<Template, { title: string; pages: Record<string, Approved> }> = {
  'size-chart': {
    title: 'Size chart and grading template',
    pages: {
      Cover: {
        labels: [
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
        notes: [
          'The size chart is yours. Where you have none, we use our house chart.',
          'Choose inches or centimeters for your chart and keep to it.',
        ],
      },
      'Body sizes': {
        line: 'Body measurements for each size: the body, not the garment.',
        headers: ['Body measurement', 'How to measure', ...SIZES],
        labels: ['Height', 'Chest or bust', 'Waist', 'Hip', 'Inside leg', 'Arm length'],
      },
      Grading: {
        line: 'The step from one size to the next, for each point of measure.',
        headers: [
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
      },
      'Fit check': {
        headers: [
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
      },
      'Revision log': REVISION_LOG,
    },
  },
  'costing-sheet': {
    title: 'Costing sheet',
    pages: {
      Cover: {
        labels: [
          'Brand',
          'Style name and number',
          'Quantity',
          'Price term (for example FOB, CIF or DDP)',
          'Currency',
          'Destination country',
          'Quote number and date',
        ],
        notes: ['No prices are filled in: every price comes from your written quote.'],
      },
      'One piece': {
        line: 'Five things move the price of each piece.',
        headers: ['What', 'Your choice', 'From the quote', 'Notes'],
        labels: [
          'Fabric and fabric use: type, weight, and the amount each piece needs',
          'Trims and labels',
          'Decoration: method, number of colors, and places on the garment',
          'Sewing time',
          'Quantity',
        ],
      },
      'Landed cost': {
        line: 'The whole cost of the order once it reaches you. Your price term decides which parts our quote includes; a customs broker can tell you what your own border will charge.',
        headers: [
          'Part',
          'In our price?',
          'For the order',
          'Per piece',
          'Where the figure comes from',
        ],
        labels: [
          'Our price',
          'Freight and insurance',
          'Import duty',
          'Import VAT',
          'Customs fees',
          'Landed cost',
        ],
      },
      'Quantities compared': {
        line: 'Ask for prices at several quantities in one quote.',
        headers: [
          'Quantity',
          'Price per piece',
          'Sample time',
          'Delivery date',
          'Price term',
          'Notes',
        ],
      },
      'Revision log': REVISION_LOG,
    },
  },
  'factory-checklist': {
    title: 'Factory checklist',
    pages: {
      Cover: {
        labels: ['Your company', 'Factory A', 'Factory B', 'Factory C', 'Date', 'Checked by'],
        notes: ['Check each paper at its source, not on a copy you are sent.'],
      },
      'Papers to check': {
        headers: [
          'Ask for',
          'What it shows',
          'Where to check it',
          'Factory A',
          'Factory B',
          'Factory C',
        ],
        labels: [
          'The company’s CUIN',
          'Its tax number (NTN)',
          'Its bank details',
          'Its REX number',
          'Each certificate',
          'Each social audit',
          'The factory address',
          'Factory or agent?',
          'Who owns the buildings?',
          'Latest social audit: date and type',
        ],
      },
      'Questions to ask': {
        headers: ['Question', 'Factory A', 'Factory B', 'Factory C'],
        labels: [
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
        ],
      },
      Decision: {
        headers: ['Factory', 'Strengths', 'Concerns', 'Next step', 'Decision'],
        labels: ['A', 'B', 'C'],
      },
    },
  },
}

const BUILD: Record<Template, () => Uint8Array> = {
  'size-chart': sizeChartTemplate,
  'costing-sheet': costingSheet,
  'factory-checklist': factoryChecklist,
}
const PAGES: Record<Template, readonly string[]> = {
  'size-chart': SIZE_CHART_PAGES,
  'costing-sheet': COSTING_PAGES,
  'factory-checklist': FACTORY_PAGES,
}
const TEMPLATES = Object.keys(BUILD) as Template[]

describe.each(TEMPLATES)('the %s file', (template) => {
  const approved = APPROVED[template]
  const { pages, parts } = pagesOf(BUILD[template]())

  it('opens as a workbook with the approved pages, in order', () => {
    expect(PAGES[template]).toEqual(Object.keys(approved.pages))
    expect(pages.map((page) => page.name)).toEqual(
      Object.keys(approved.pages).map((name, i) => `${i + 1} ${name}`),
    )
    // Each page is declared, as a program checks before it opens one.
    const types = parts.get('[Content_Types].xml') ?? ''
    for (let i = 1; i <= pages.length; i++) expect(types).toContain(`/xl/worksheets/sheet${i}.xml`)
    for (const page of pages) {
      expect(page.name.length).toBeLessThanOrEqual(31)
      expect(page.name).not.toMatch(/[\\/?*[\]:]/)
    }
  })

  it('heads every page with its band and, where approved, the line under it', () => {
    Object.entries(approved.pages).forEach(([name, page], i) => {
      const sheet = pages[i] as Page
      expect(sheet.text.get('A1'), name).toBe(`RUN APPAREL · ${approved.title} · ${i + 1}. ${name}`)
      // The band, and its line, stay on screen and head every printed page.
      const frozen = page.line ? 2 : 1
      expect(sheet.xml, name).toContain(`<pane ySplit="${frozen}"`)
      expect(parts.get('xl/workbook.xml')).toContain(`'${sheet.name}'!$1:$${frozen}<`)
      if (page.line) expect(sheet.text.get('A2'), name).toBe(page.line)
      else expect(sheet.text.get('A2'), name).toBeUndefined()
    })
  })

  it('has the approved column headers, row labels and notes', () => {
    Object.entries(approved.pages).forEach(([name, page], i) => {
      const sheet = pages[i] as Page
      const first = page.line ? 4 : 3
      if (page.headers) {
        // Exactly these headers: nothing after the last.
        expect(rowTexts(sheet, first, page.headers.length + 1), name).toEqual([
          ...page.headers,
          undefined,
        ])
        for (const [r, label] of (page.labels ?? []).entries()) {
          expect(sheet.text.get(`A${first + 1 + r}`), `${name} row ${r + 1}`).toBe(label)
        }
      } else {
        for (const [r, label] of (page.labels ?? []).entries()) {
          expect(sheet.text.get(`A${first + r}`), `${name} field ${r + 1}`).toBe(label)
        }
      }
      if (page.notes) {
        const said = [...sheet.text.values()]
        for (const note of page.notes) expect(said, name).toContain(note)
      }
    })
  })

  it('carries the licence on the cover and in every printed page’s footer', () => {
    expect([...(pages[0] as Page).text.values()]).toContain(TEMPLATE_LICENCE)
    const footer = TEMPLATE_LICENCE.replace(/&/g, '&amp;')
    for (const page of pages)
      expect(page.xml, page.name).toContain(`<oddFooter>&amp;L&amp;8${footer}`)
  })

  it('says no figure the owner did not approve', () => {
    // Allowed: each page's number in its band and tab, and the size names 2XL and 3XL.
    const strip = (text: string) =>
      text
        .replace(/ · \d+\. /, ' ')
        .replace(/^\d+ /, '')
        .replace(/\b[23]XL\b/g, '')
    const said = [
      ...pages.flatMap((page) => [page.name, ...page.text.values()]),
      ...[...(parts.get('docProps/core.xml') ?? '').matchAll(/<dc:title>(.*?)</g)].map(
        (m) => m[1] ?? '',
      ),
    ]
    for (const text of said) expect(strip(text), text).not.toMatch(/\d/)
    // NEGATIVE CONTROL: the same reading sees a figure in a label.
    expect(strip('Tolerance ±1 cm')).toMatch(/\d/)
  })

  it('gives the same bytes every time, dated the day the words were approved', () => {
    expect(Buffer.from(BUILD[template]()).equals(Buffer.from(BUILD[template]()))).toBe(true)
    expect(parts.get('docProps/core.xml')).toContain('2026-12-10T00:00:00Z')
    // The file name the guide's form and the download route give it (the review page's words).
    expect(TEMPLATE_CATALOG[template].fileName).toBe(
      {
        'size-chart': 'RUN-APPAREL-size-chart-template.xlsx',
        'costing-sheet': 'RUN-APPAREL-costing-sheet.xlsx',
        'factory-checklist': 'RUN-APPAREL-factory-checklist.xlsx',
      }[template],
    )
  })

  it('prints each page one page wide, on its side', () => {
    for (const page of pages) {
      expect(page.xml).toContain('<pageSetUpPr fitToPage="1"/>')
      expect(page.xml).toContain(
        '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
      )
    }
  })
})

/**
 * Whether a page's landed cost adds exactly the five parts above it, in both money columns. Its own
 * function so the negative control below can ask it about a wrong formula.
 */
function addsTheFiveParts(page: Page): string[] {
  const problems: string[] = []
  const first = rowOf(page, LANDED_PARTS[0])
  const last = rowOf(page, LANDED_PARTS[LANDED_PARTS.length - 1] as string)
  if (last - first !== LANDED_PARTS.length - 1) problems.push('the five parts are not five rows')
  const total = rowOf(page, 'Landed cost')
  if (total !== last + 1) problems.push('the landed cost is not the row under the parts')
  for (const column of ['C', 'D']) {
    const formula = page.formulas.get(`${column}${total}`)
    if (formula !== `SUM(${column}${first}:${column}${last})`)
      problems.push(`${column}${total} is ${formula}, not the sum of the five above`)
    // Each box it adds is a number box, so a typed figure is added, not skipped as text.
    for (let r = first; r <= last; r++)
      if (page.styles.get(`${column}${r}`) !== 9) problems.push(`${column}${r} is not a number box`)
  }
  if (page.formulas.size !== 2) problems.push(`${page.formulas.size} formulas, not 2`)
  return problems
}

describe('the costing sheet’s landed cost', () => {
  const { pages, parts } = pagesOf(costingSheet())
  const landed = pages[2] as Page

  it('adds the five parts above it with a real formula, in "For the order" and "Per piece"', () => {
    expect(landed.name).toBe('3 Landed cost')
    expect(rowTexts(landed, 4, 5)).toEqual([
      'Part',
      'In our price?',
      'For the order',
      'Per piece',
      'Where the figure comes from',
    ])
    expect(addsTheFiveParts(landed)).toEqual([])
    // Exactly as written: rows 5 to 9 are the parts, row 10 their sum.
    expect(landed.xml).toContain('<c r="C10" s="10"><f>SUM(C5:C9)</f></c>')
    expect(landed.xml).toContain('<c r="D10" s="10"><f>SUM(D5:D9)</f></c>')
    // No cached result: the program that opens it works it out (a stored 0 would be a figure).
    expect(landed.xml).not.toMatch(/<f>[^<]*<\/f><v>/)
    expect(parts.get('xl/workbook.xml')).toContain('fullCalcOnLoad="1"')
    // The two number styles are written, after the nine every template has.
    expect(parts.get('xl/styles.xml')).toContain('<cellXfs count="11">')
    // No other page of any template has a formula.
    for (const page of pages) if (page !== landed) expect(page.formulas.size, page.name).toBe(0)
  })

  it('NEGATIVE CONTROL: a formula that adds the wrong rows, or a text box, is seen', () => {
    const wrongRange = { ...landed, formulas: new Map(landed.formulas).set('C10', 'SUM(C5:C8)') }
    expect(addsTheFiveParts(wrongRange)).toEqual([
      'C10 is SUM(C5:C8), not the sum of the five above',
    ])
    const textBox = { ...landed, styles: new Map(landed.styles).set('D7', 3) }
    expect(addsTheFiveParts(textBox)).toEqual(['D7 is not a number box'])
  })

  it('leaves the other templates without a formula or the extra styles', () => {
    for (const bytes of [sizeChartTemplate(), factoryChecklist()]) {
      const other = pagesOf(bytes)
      expect(other.parts.get('xl/workbook.xml')).not.toContain('calcPr')
      expect(other.parts.get('xl/styles.xml')).toContain('<cellXfs count="9">')
    }
  })
})

describe('the factory checklist holds to its guides', () => {
  const blocksOf = (path: string, heading: string) =>
    guideAt(path).sections.find((section) => section.heading === heading)?.blocks ?? []

  it('its first seven papers are the vetting guide’s table, word for word', () => {
    const table = blocksOf(
      '/guides/how-to-vet-a-clothing-manufacturer',
      'What to ask a factory for before you order',
    ).find((block) => block.kind === 'table')
    if (table?.kind !== 'table') throw new Error('the vetting guide has no table')
    expect(PAPERS.slice(0, 7)).toEqual(table.rows)
    expect(PAPERS).toHaveLength(10)
  })

  it('its twelve questions are the country guide’s "What to ask any factory", in order', () => {
    const titles = blocksOf(
      '/guides/pakistan-vs-china-vs-turkey',
      'What to ask any factory',
    ).flatMap((block) => (block.kind === 'point' ? [block.title] : []))
    expect(QUESTIONS).toEqual(titles)
    expect(QUESTIONS).toHaveLength(12)
  })
})

/** Where each template is offered: its guide, the section it follows, and the approved sentence. */
const OFFERED: Record<Template, { section: string; sectionRu: string; sentence: string }> = {
  'size-chart': {
    section: 'What should I send for sizing and fit?',
    sectionRu: 'Что прислать для размеров и посадки?',
    sentence:
      'Free size chart and grading template. A spreadsheet with a page for your body-size chart, the step between sizes, and each fit check. Fill it in and send it with your inquiry. Each request is read by our team, and if it is approved, the template comes by email.',
  },
  'costing-sheet': {
    section: 'What the order costs at your door',
    sectionRu: 'Сколько заказ стоит у вашей двери',
    sentence:
      'Free costing sheet. A spreadsheet to set out what moves the price of one piece, your landed cost, and quotes at several quantities. It holds no prices: each comes from your written quote. Each request is read by our team, and if it is approved, the template comes by email.',
  },
  'factory-checklist': {
    section: 'What to ask a factory for before you order',
    sectionRu: 'Что запросить у фабрики перед заказом',
    sentence:
      'Free factory checklist. A spreadsheet to compare up to three factories: the papers to ask for and where to check each one, the questions to ask, and your decision. Each request is read by our team, and if it is approved, the template comes by email.',
  },
}

describe('each guide offers its own template, in English and in Russian', () => {
  /** The template blocks of a guide, as [section heading, template, preview table, approved text]. */
  const offers = (sections: readonly { heading: string; blocks: readonly GuideBlock[] }[]) =>
    sections.flatMap((section) =>
      section.blocks.flatMap((block, i) =>
        block.kind === 'download'
          ? [
              [
                section.heading,
                block.template,
                section.blocks[i - 1],
                section.blocks[i - 2],
              ] as const,
            ]
          : [],
      ),
    )

  it.each(TEMPLATES)(
    '%s: one form, at the end of its section, under the preview table and approved sentence',
    (template) => {
      const { page } = TEMPLATE_CATALOG[template]
      const { section, sectionRu, sentence } = OFFERED[template]
      const english = guideAt(page)
      const found = offers(english.sections)
      expect(found.map(([heading, id]) => [heading, id])).toEqual([[section, template]])
      expect(found[0]?.[2]?.kind).toBe('table')
      expect(found[0]?.[3]).toEqual({ kind: 'text', text: sentence })
      const own = english.sections.find((s) => s.heading === section)
      expect(own?.blocks.at(-1)).toEqual({ kind: 'download', template })
      // The Russian twin offers the same file in its own twin section, under its own preview table and sentence.
      const russian = offers(guideAtRu(page).sections)
      expect(russian.map(([heading, id]) => [heading, id])).toEqual([[sectionRu, template]])
      expect(russian[0]?.[2]?.kind).toBe('table')
      expect(russian[0]?.[3]?.kind).toBe('text')
    },
  )

  it('every template is offered by exactly one guide, its own, in each language', () => {
    for (const guides of [GUIDES, [...GUIDES_RU, ...LIBRARY_GUIDES_RU]]) {
      const offered = guides.flatMap((guide) =>
        offers(guide.sections).map(([, template]) => `${template} on ${guide.path}`),
      )
      expect(offered.sort()).toEqual(
        TEMPLATE_IDS.map((id) => `${id} on ${TEMPLATE_CATALOG[id].page}`).sort(),
      )
    }
    // The tech pack's form is where it was.
    expect(offers(guideAt('/guides/tech-pack-template').sections).map(([h]) => h)).toEqual([
      'The free template',
    ])
  })
})
