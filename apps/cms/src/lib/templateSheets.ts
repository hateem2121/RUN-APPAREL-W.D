import { type Cell, type CellStyle, columnName } from './xlsxWriter'

/**
 * The pieces every free template's pages are made of: the tech pack template's (6 Nov 2026), moved
 * here unchanged when the size chart, costing sheet and factory checklist joined it (10 Dec 2026), so
 * the four files are built one way. `techPackTemplate.test.ts` pins the tech pack file's hash, so a
 * change here that would move a byte of it fails there.
 */

export const TEMPLATE_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
/** The owner's words (6 Nov 2026), on every cover and in every printed page's footer. */
export const TEMPLATE_LICENCE =
  '© RUN APPAREL. Free to use for your own products; all rights reserved.'

export const c = (text: string, style: CellStyle = 'plain'): Cell => ({ text, style })
export const blank = (style: CellStyle): Cell => ({ text: '', style })
export const spacer = (): Cell[] => []

/** The first column at or after `from` where the columns since `from` add up to `wide` characters. */
export function spanEnd(widths: readonly number[], from: number, wide: number): number {
  let sum = 0
  for (let i = from; i < widths.length; i++) {
    sum += widths[i] as number
    if (sum >= wide) return i + 1
  }
  return widths.length
}

export const range = (from: number, to: number, row: number) =>
  `${columnName(from)}${row}:${columnName(to - 1)}${row}`

/** Lines a header needs in its column, at about one character per unit of width (bold Arial 10). */
export const headerHeight = (text: string, width: number) =>
  Math.max(18, Math.ceil(text.length / Math.max(width - 1, 1)) * 12.5 + 5)

/** A table: one header row, then `count` empty rows (or the given first-column labels). */
export function table(
  headers: readonly string[],
  count: number,
  labels: readonly string[] = [],
): Cell[][] {
  const rows: Cell[][] = [headers.map((h) => c(h, 'header'))]
  const n = Math.max(count, labels.length)
  for (let r = 0; r < n; r++) {
    const label = labels[r]
    rows.push(
      headers.map((_, i) => (i === 0 && label !== undefined ? c(label, 'label') : blank('input'))),
    )
  }
  return rows
}

/** Two columns: a label and the buyer's answer, merged across the rest of the page. */
export function fields(
  labels: readonly string[],
  width: number,
  startRow: number,
): {
  rows: Cell[][]
  merges: string[]
} {
  const last = columnName(width - 1)
  const rows: Cell[][] = []
  const merges: string[] = []
  labels.forEach((label, i) => {
    const row: Cell[] = [c(label, 'label')]
    for (let k = 1; k < width; k++) row.push(blank('input'))
    rows.push(row)
    merges.push(`B${startRow + i}:${last}${startRow + i}`)
  })
  return { rows, merges }
}

/**
 * Each header row as tall as its longest heading needs, and each lone note merged across the page.
 * A set height never grows on its own, and a wrapped heading in a 15pt row showed one line of three
 * (LibreOffice render, 6 Nov 2026); on its own a note wrapped inside the first column.
 */
export function fitHeadersAndNotes(
  rows: readonly (readonly Cell[])[],
  widths: readonly number[],
  heights: Record<number, number>,
  merges: string[],
): void {
  rows.forEach((row, r) => {
    const header = row.flatMap((cell, i) =>
      cell?.style === 'header' && 'text' in cell && cell.text
        ? [headerHeight(cell.text, widths[i] ?? 10)]
        : [],
    )
    if (header.length > 0) heights[r] = Math.max(...header)
    if (row.length === 1 && row[0]?.style === 'note') merges.push(range(0, widths.length, r + 1))
  })
}
