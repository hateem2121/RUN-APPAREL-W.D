import { authorName, authorProfilePath, bylineFor } from '../../lib/bylines'
import { t } from '../../lib/i18n/ui'
import { formatPostDate } from '../../lib/journal'
import type { Locale } from '../../lib/locale'

/**
 * Who wrote the page and when its words last changed (findability audit, 2026-10-08), under the
 * lede of a guide, a policy and the careers page. The Journal's labels and its date style
 * ("October 5, 2026", G9), in one row. `bylines.ts` holds the facts and why they stay true.
 *
 * That date is labelled "Last updated" (owner, 25 Dec 2026). It said "Last checked" until then, on
 * days when only the words had changed; a check has its own line and date (`legalLine`, guides.ts).
 *
 * `dateLabel` is "Last reviewed" on a policy: there the date is the day the owner approved the
 * words, as the page already said before this line existed.
 *
 * `reviewed` (an ISO date) adds a "Last reviewed" row on a guide whose subject moves every quarter
 * (the technology guide, owner's instruction 2026-11-06: its words say it "carries two dates").
 */
export function Byline({
  path,
  dateLabel = 'Last updated',
  reviewed,
  locale = 'en',
}: {
  path: string
  dateLabel?: string
  reviewed?: string
  /** The page's language (Russian section, 2026-11-15); `path` stays the English path. */
  locale?: Locale
}) {
  // Policy pages display the owner-approved English `lastReviewed` date (`policies.ru.ts:fromEnglish`)
  // even when Russian prose or search titles advance `/sitemap.xml` `<lastmod>`.
  const dateLocale: Locale = path.startsWith('/policies/') ? 'en' : locale
  const byline = bylineFor(path, dateLocale)
  // `bylines.test.ts` gives every guide, policy and careers one; drawing nothing is the safe miss.
  if (!byline) return null
  // The day as written, not converted to another zone: the page and its data name the same day.
  const day = byline.changed.on.slice(0, 10)
  const displayName = authorName(byline.author, locale)
  return (
    <dl className="page-byline">
      <div>
        <dt>{t(locale, 'Written by')}</dt>
        <dd>
          {byline.author.kind === 'person' ? (
            <a className="page-byline__author" href={authorProfilePath(byline.author, locale)}>
              {displayName}
            </a>
          ) : (
            displayName
          )}
        </dd>
      </div>
      <div>
        <dt>
          {dateLabel === 'Last updated'
            ? t(locale, 'Last updated')
            : dateLabel === 'Last reviewed'
              ? t(locale, 'Last reviewed')
              : dateLabel}
        </dt>
        <dd>
          <time dateTime={day}>{formatPostDate(day, locale)}</time>
        </dd>
      </div>
      {reviewed ? (
        <div>
          <dt>{t(locale, 'Last reviewed')}</dt>
          <dd>
            <time dateTime={reviewed}>{formatPostDate(reviewed, locale)}</time>
          </dd>
        </div>
      ) : null}
    </dl>
  )
}
