import { describe, expect, it } from 'vitest'
import { GET } from '../app/(frontend)/guides/what-sportswear-buyers-ask/buyer-questions.csv/route'
import {
  BUYER_QUESTIONS,
  buyerQuestionLinks,
  buyerQuestionRows,
  buyerQuestionsCsv,
  buyerRuleRows,
  COUNT_GAP,
  CSV_FILE_NAME,
  chartBars,
  countCell,
  shareCell,
  TOTAL_INQUIRIES,
} from './buyerQuestions'
import { chartBarsRu } from './guideLibrary.ru.b'
import { guideAt, type Guide } from './guides'
import { guideAtRu } from './i18n/ruNames'

/**
 * C7's one list (`buyerQuestions.ts`) feeds the chart, both tables and the CSV file. What would have
 * to break for these to fail: a table and a file that stop agreeing, a count below 3 shown as a
 * number, a comma in a topic breaking a CSV row, a made-up number in the held list, or the rules
 * table and the draft's rules drifting apart. The fixtures use INVENTED counts (never real ones) so
 * the code is proven on numbers while the real list stays empty.
 */

const TWO = BUYER_QUESTIONS.slice(0, 3).map((row, index) => ({
  ...row,
  // 40, 2 (hidden) and 10, in the order of the first three topics.
  count: [40, 2, 10][index] ?? null,
}))

describe('what C7 shows for a count', () => {
  it('shows the gap marker for a count owed, "fewer than 3" below 3, and the number from 3', () => {
    expect(countCell(null)).toBe(COUNT_GAP)
    expect(countCell(0)).toBe('fewer than 3')
    expect(countCell(2)).toBe('fewer than 3')
    expect(countCell(3)).toBe('3')
    expect(countCell(40)).toBe('40')
  })

  it('writes a share as a percent in words, hides a small one, and keeps the gap marker', () => {
    expect(shareCell(5, 40)).toBe('12.5 percent')
    expect(shareCell(10, 40)).toBe('25 percent')
    expect(shareCell(2, 40)).toBe('fewer than 3')
    expect(shareCell(null, 40)).toBe(COUNT_GAP)
    expect(shareCell(5, null)).toBe(COUNT_GAP)
  })
})

/** The same 15 topics with every count owed: how the page looked while it was held. */
const OWED = BUYER_QUESTIONS.map((row) => ({ ...row, count: null }))

describe('while counts are owed (the page as it was held)', () => {
  it('draws the table with the gap marker in every count and the draft’s last row', () => {
    const rows = buyerQuestionRows(OWED, null)
    expect(rows).toHaveLength(16)
    expect(rows.slice(0, 15).every((row) => row[1] === COUNT_GAP && row[2] === COUNT_GAP)).toBe(
      true,
    )
    expect(rows[15]).toEqual(['All inquiries counted', COUNT_GAP, '100 percent', ''])
  })

  it('has no bar for a count nobody has sent', () => {
    expect(chartBars(OWED).every((bar) => bar.ratio === null && bar.label === COUNT_GAP)).toBe(true)
  })
})

describe('the real list: the owner’s approved counts (8 Nov 2026)', () => {
  it('has 15 topics, each answered by a real guide, every count a whole number up to the total', () => {
    expect(BUYER_QUESTIONS).toHaveLength(15)
    expect(TOTAL_INQUIRIES).toBe(20)
    for (const row of BUYER_QUESTIONS) {
      expect(Number.isInteger(row.count), row.topic).toBe(true)
      expect(row.count ?? -1, row.topic).toBeGreaterThanOrEqual(0)
      expect(row.count ?? Infinity, row.topic).toBeLessThanOrEqual(20)
      expect(() => guideAt(row.guide.path), row.topic).not.toThrow()
    }
  })

  it('shows the approved numbers, hides the three small ones, and has no gap marker', () => {
    const rows = buyerQuestionRows()
    expect(rows.flat().join('\n')).not.toContain(COUNT_GAP)
    expect(rows[0]?.slice(0, 3)).toEqual(['Minimum order', '20', '100 percent'])
    expect(rows.find((row) => row[0] === 'Checking the factory')?.slice(1, 3)).toEqual([
      '9',
      '45 percent',
    ])
    for (const topic of ['Rules by market', 'Soccer balls', 'Team kits'])
      expect(rows.find((row) => row[0] === topic)?.slice(1, 3), topic).toEqual([
        'fewer than 3',
        'fewer than 3',
      ])
    expect(rows[15]?.slice(0, 3)).toEqual(['All inquiries counted', '20', '100 percent'])
  })
})

describe('one list, four views', () => {
  it('the table, the chart and the file agree on the same counts', () => {
    const rows = buyerQuestionRows(TWO, 100)
    expect(rows.slice(0, 3)).toEqual([
      ['Minimum order', '40', '40 percent', 'Minimum order and samples guide'],
      ['Price per piece', 'fewer than 3', 'fewer than 3', 'Cost guide'],
      ['Samples', '10', '10 percent', 'Minimum order and samples guide'],
    ])
    expect(chartBars(TWO).map((bar) => [bar.topic, bar.label, bar.ratio])).toEqual([
      ['Minimum order', '40', 1],
      ['Price per piece', 'fewer than 3', null],
      ['Samples', '10', 0.25],
    ])
    const csv = buyerQuestionsCsv(TWO, 100).split('\r\n')
    expect(csv[0]).toBe('Topic,Inquiries that asked,Share of all inquiries')
    expect(csv[1]).toBe('Minimum order,40,40 percent')
    expect(csv[2]).toBe('Price per piece,fewer than 3,fewer than 3')
    expect(csv[3]).toBe('Samples,10,10 percent')
    expect(csv.at(-2)).toBe('All inquiries counted,100,100 percent')
  })

  it('the Russian chart says what the Russian table under it says, with the English bars', () => {
    // Until 23 Dec 2026 the Russian page drew this chart in English, straight above its table.
    const page = guideAtRu('/guides/what-sportswear-buyers-ask') as Guide
    const table = page.sections
      .flatMap((section) => section.blocks)
      .find((block) => block.kind === 'table')
    const rows = table?.kind === 'table' ? table.rows.slice(0, BUYER_QUESTIONS.length) : []
    expect(rows).toHaveLength(BUYER_QUESTIONS.length)
    expect(chartBarsRu().map((bar) => [bar.topic, bar.label])).toEqual(
      rows.map((row) => [row[0], row[1]]),
    )
    expect(chartBarsRu().map((bar) => bar.ratio)).toEqual(chartBars().map((bar) => bar.ratio))
    for (const bar of chartBarsRu()) expect(bar.topic).toMatch(/^[А-Яа-яЁё ,и]+$/)
  })

  it('the file leaves a count owed EMPTY, never the table’s marker', () => {
    const csv = buyerQuestionsCsv(OWED, null)
    expect(csv).not.toContain('[COUNT]')
    expect(csv.split('\r\n')[1]).toBe('Minimum order,,')
  })

  it('quotes a topic with a comma, so its row keeps three cells', () => {
    const csv = buyerQuestionsCsv()
    expect(csv).toContain('"Labels, trims and packaging",16,80 percent')
    // NEGATIVE CONTROL: a naive join would split that topic into two cells.
    const naive = BUYER_QUESTIONS.map((row) => `${row.topic},,`).join('\n')
    expect(naive.split('\n').some((line) => line.split(',').length > 3)).toBe(true)
  })

  it('links each guide name in the table’s last column and has the draft’s rules table', () => {
    const links = buyerQuestionLinks()
    expect(new Set(links.map((link) => link.phrase)).size).toBe(links.length)
    for (const row of buyerQuestionRows()) {
      if (row[3]) expect(links.map((link) => link.phrase)).toContain(row[3])
    }
    expect(buyerRuleRows()).toHaveLength(15)
    expect(buyerRuleRows()[13]).toEqual(['Soccer balls', 'any question about balls'])
  })

  it('is the table the guide page shows', () => {
    const table = guideAt('/guides/what-sportswear-buyers-ask').sections[0]?.blocks.find(
      (block) => block.kind === 'table',
    )
    expect(table?.kind === 'table' ? table.rows : null).toEqual(buyerQuestionRows())
  })
})

describe('GET /guides/what-sportswear-buyers-ask/buyer-questions.csv', () => {
  it('answers the file, named run-apparel-buyer-questions-2026.csv, from the same list', async () => {
    const response = GET()
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="run-apparel-buyer-questions-2026.csv"',
    )
    expect(CSV_FILE_NAME).toBe('run-apparel-buyer-questions-2026.csv')
    expect(await response.text()).toBe(buyerQuestionsCsv())
  })
})
