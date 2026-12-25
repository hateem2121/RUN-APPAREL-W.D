import '../../app/(frontend)/guide-table.css'
import type { ReactNode } from 'react'

/**
 * Shape shared by buyer-guide tables (`GuideBlock` with `kind: 'table'`) and commercial
 * manufacturer-page specification tables (`FamilyPage.specTable`).
 */
export type SpecTableData = {
  readonly caption: string
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
}

/**
 * A row heading that is one short token, such as a stitch class "600" (10 Dec 2026): under 420px a
 * table cell may break anywhere (guide-table.css, for long standard numbers), and the stitch guide's
 * class column was squeezed until "600" read "60" over "0" on a 320px phone, English and Russian.
 * Such a heading is kept whole (`.guide-table__token`); a longer one still breaks where it must.
 */
const SHORT_TOKEN_CHARACTERS = 6
export const isShortToken = (text: string | undefined) =>
  !!text && text.length <= SHORT_TOKEN_CHARACTERS && !/\s/.test(text)

/**
 * ⚠️ A WIDE TABLE IS STACKED (the buyer library, 2026-11-06; extended to all 3+ column tables
 * 2026-12-12): three or more columns cramped on phones and triggered mobile dead swipes on the
 * fabrics guide's 3-column GSM table (8 of 9 guide mobile dead swipes in 30-day PostHog telemetry).
 * In a narrow container each row becomes one block: its heading, then each cell under its column's
 * name, the header row hidden, as web-guidance's "responsive-table" lays it out (retrieved
 * 2026-11-06). Two-column tables stay tables at every width.
 */
export function isWideTable(table: Pick<SpecTableData, 'columns'>): boolean {
  return table.columns.length >= 3
}

/**
 * Shared accessible specification and comparison table (extracted from `GuidePage.tsx` so buyer
 * guides and commercial family pages reuse one implementation): a caption, a header per column
 * (`scope="col"`) and each row's first cell as its header (`scope="row"`), the markup of W3C WAI's
 * "Tables with two headers" (read 2026-10-05), so a screen reader names the row with every cell.
 *
 * ⚠️ TWO COLUMNS OF SHORT WORDS STAY A TABLE ON A 320px PHONE. No `display` is changed on any
 * table part, which is what has stripped a table's meaning in browsers (Safari until 17, per
 * Adrian Roselli's "Tables, CSS Display Properties, and ARIA", updated 7 Oct 2023), and nothing
 * scrolls sideways. Tables with 3 or more columns use the stacked layout (`isWideTable`) with
 * explicit ARIA roles to preserve table navigation.
 */
export function GuideTable({
  table,
  renderCell,
  hideCaption = false,
}: {
  table: SpecTableData
  /** Where a heading right above the table already shows the caption's words. */
  hideCaption?: boolean
  renderCell?: (cell: string) => ReactNode
}) {
  const stack = isWideTable(table)
  const content = (
    <table
      className={stack ? 'guide-table guide-table--stack' : 'guide-table'}
      role={stack ? 'table' : undefined}
    >
      <caption className={hideCaption ? 'visually-hidden' : 'product-card__name'}>
        {table.caption}
      </caption>
      <thead role={stack ? 'rowgroup' : undefined}>
        <tr role={stack ? 'row' : undefined}>
          {table.columns.map((column) => (
            // A short heading too: with its column as narrow as "600", «Класс» broke to «Клас / с».
            <th
              key={column}
              scope="col"
              role={stack ? 'columnheader' : undefined}
              className={isShortToken(column) ? 'guide-table__token' : undefined}
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role={stack ? 'rowgroup' : undefined}>
        {table.rows.map(([head, ...cells]) => (
          <tr key={head} role={stack ? 'row' : undefined}>
            <th
              scope="row"
              role={stack ? 'rowheader' : undefined}
              className={isShortToken(head) ? 'guide-table__token' : undefined}
            >
              {head}
            </th>
            {cells.map((cell, index) => (
              // In the stacked layout each cell names its column visually via `::before` while
              // explicit ARIA roles preserve programmatic header association.
              // Keyed by its column, which is unique in a row: two cells can hold the same words.
              <td
                key={table.columns[index + 1]}
                role={stack ? 'cell' : undefined}
                data-label={stack ? table.columns[index + 1] : undefined}
              >
                {renderCell ? renderCell(cell) : cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
  // The stacked layout, and how a narrow table breaks its words, answer to the table's own width (a
  // container query), not the screen's.
  return <div className="guide-table-wrap">{content}</div>
}
