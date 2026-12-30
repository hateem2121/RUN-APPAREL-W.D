import type { DocumentId, DocumentSummary } from '@run-apparel/shared'
import type { BeforeListTableServerProps } from 'payload'
import { lastEmailLine, loadVisitSummaries } from '../lib/documentVisitsSummaryData'

const DOCUMENT_TITLES: Record<DocumentId, string> = {
  catalogue: 'Catalogue',
  profile: 'Company profile',
}

/** One number a column, one document and period a row: 36 numbers in four lines (23 Dec 2026). */
const COLUMNS: readonly [string, (summary: DocumentSummary) => string | number][] = [
  ['People', (s) => s.people],
  ['Opens', (s) => s.opens],
  ['Private visits', (s) => s.privateVisits],
  ['Downloads', (s) => s.downloads],
  ['Read past halfway', (s) => s.readPastHalf],
  ['Reached the last page', (s) => s.reachedEnd],
  ['Link previews', (s) => s.linkPreviews],
  ['Old-link tries', (s) => s.oldLinkTries],
  ['Robots', (s) => s.robots],
  [
    'Phones / tablets / computers / other',
    ({ devices }) => [devices.phone, devices.tablet, devices.computer, devices.unknown].join(' / '),
  ],
  [
    'Top countries',
    (s) =>
      s.topCountries
        .map(
          (place) =>
            `${place.country}: ${place.people}${place.topCity ? ` (${place.topCity} ${place.topCityPeople})` : ''}`,
        )
        .join(', '),
  ],
]

const CELL = { padding: '6px 16px 6px 0', textAlign: 'start', verticalAlign: 'top' } as const

/**
 * The block above the "Document visits" list table (Task 2's `admin.components.
 * beforeListTable`). Server-rendered, no client JavaScript — `payload` is a direct
 * prop on `BeforeListTableServerProps` (the same `ServerProps.payload` Dashboard.tsx
 * already relies on for its own, differently-shaped props; confirmed against this
 * installed Payload version's own bundled types, not assumed from Dashboard.tsx's
 * case alone).
 *
 * A failed read says so and leaves the list below working, as the dashboard does.
 */
export async function DocumentVisitsSummary({ payload }: BeforeListTableServerProps) {
  const summaries = await loadVisitSummaries(payload, new Date()).catch((err: unknown) => {
    payload.logger.error(
      `Document visits: failed to load the summary: ${err instanceof Error ? err.message : String(err)}`,
    )
    return null
  })
  if (!summaries) {
    return (
      <p className="field-description">Could not load the summary right now — try refreshing.</p>
    )
  }

  const rows = (Object.keys(DOCUMENT_TITLES) as DocumentId[]).flatMap((id) => [
    { title: `${DOCUMENT_TITLES[id]}, last 7 days`, summary: summaries.last7[id] },
    { title: `${DOCUMENT_TITLES[id]}, last 30 days`, summary: summaries.last30[id] },
  ])
  return (
    <section
      aria-label="Visit summary"
      style={{ marginBottom: 24, overflowX: 'auto' }}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the box scrolls sideways, and Safari lets the keyboard into it only when asked
      tabIndex={0}
    >
      <table style={{ borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <td />
            {COLUMNS.map(([name]) => (
              <th key={name} scope="col" style={CELL}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ title, summary }) => (
            <tr key={title}>
              <th scope="row" style={{ ...CELL, whiteSpace: 'nowrap' }}>
                {title}
              </th>
              {COLUMNS.map(([name, value]) => (
                <td key={name} style={CELL}>
                  {value(summary)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>{lastEmailLine(summaries.lastEmail)}</p>
    </section>
  )
}
