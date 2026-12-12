/**
 * Lists GitHub Actions changelog entries this repository has not been told about yet.
 *
 * WHY (owner, 8 Nov 2026). The CI audit that day found three changes in GitHub's own Actions
 * changelog that applied here, one of them weeks after it shipped (lockfiles went generally
 * available on 28 Oct and were adopted on 7 Nov; the pull-request check GitHub's guide asks for
 * arrived only with the audit). tool-versions.yml already watches the tools CI downloads; this
 * watches GitHub itself. actions-changelog.yml runs it weekly and opens ONE issue when there is
 * something new, so nothing here decides what applies: a person reads the entries.
 *
 * Window: entries from the last 14 days whose link no earlier issue already carries. Twice the
 * weekly cron, because GitHub's schedules land hours late and sometimes not at all
 * (.github/CLAUDE.md measured a 13.6-hour gap), and a link already reported is never repeated.
 *
 * WHERE THE FEED IS (2–8 Dec 2026 failures, issue #577). Until late Nov 2026 GitHub served one
 * feed per label, `https://github.blog/changelog/label/actions/feed/`. GitHub moved its blog to
 * `blog.github.com` and dropped the per-label feeds: that URL now answers 301 to the WHOLE
 * changelog's feed, ten entries a page, links on the new host. fetch followed the redirect without
 * a word, and every entry was dropped because its link no longer began `https://github.blog/`, so
 * the runs of 2 and 8 Dec failed with "could not be read" on a 200 answer full of entries
 * (reproduced 12 Dec 2026). The changelog page itself (https://blog.github.com/changelog/?label=actions,
 * read 12 Dec 2026) offers one feed only, its "Copy RSS feed URL" link, FEED_URL below; `?label=`
 * on the feed is ignored. So this now reads that feed page by page (`?paged=2`, …) until a page
 * reaches back past the window, and keeps the entries whose `changelog-label` category is
 * "Actions". A redirect is refused rather than followed, so the next move fails by name.
 *
 * Usage: node scripts/check-actions-changelog.mjs <already-reported.txt> > issue-body.md
 * The issue body goes to STDOUT and nothing else does (progress goes to stderr), so the workflow
 * redirects it and opens an issue only when the file is non-empty. Exit 1 = the feed could not be
 * read whole, which must never look like "nothing new". (Writing the body to a file here raised
 * CodeQL js/http-to-file-access on #361; the shell redirect keeps the file write out of the script.)
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs'

export const FEED_URL = 'https://blog.github.com/changelog/feed/'
export const ACTIONS_LABEL = 'Actions'
export const WINDOW_DAYS = 14
/**
 * Pages read before giving up. Measured 12 Dec 2026: ten entries a page, 60 entries spanning
 * 20 Nov to 12 Dec, so 14 days was about six pages. Fifteen leaves room for a busy fortnight; a
 * run that needs more fails by name instead of reporting a window it did not read.
 */
export const MAX_PAGES = 15
const DAY = 86_400_000
// The new host and the old one: issues opened before Dec 2026 carry github.blog links, and an
// entry must match its earlier report whichever host either one names.
const CHANGELOG_HOSTS = new Set(['blog.github.com', 'github.blog'])

/** The few entities a title carries. `&amp;` goes last, so `&amp;lt;` stays `&lt;` as text. */
function decode(text) {
  return text
    .replace(/&#8217;|&#8216;/g, '’')
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '–')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#0?38;/g, '&') // issue #419's title printed "&#038;" raw (17 Nov 2026)
    .replace(/&amp;/g, '&')
}

/** Text from a feed is printed into an issue: one line, no control characters, bounded. */
function clean(text) {
  return [...decode(text)]
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

/**
 * Pure: a changelog link to the part that names the entry (`2026-12-02-some-title`), or '' when
 * the link is not a changelog entry on GitHub's blog. The same entry is
 * `https://github.blog/changelog/x` in an old issue and `https://blog.github.com/changelog/x/` in
 * today's feed.
 *
 * @param {string} link
 */
export function entryKey(link) {
  let url
  try {
    url = new URL(link)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:' || !CHANGELOG_HOSTS.has(url.hostname)) return ''
  const m = /^\/changelog\/([^/]+)\/?$/.exec(url.pathname)
  return m ? m[1] : ''
}

/**
 * Pure: an RSS document to its entries. An entry without a readable title, a changelog link or a
 * date is dropped rather than half-reported. `labels` are its `changelog-label` categories.
 *
 * @param {string} xml
 * @returns {{ title: string, link: string, published: number, labels: string[] }[]}
 */
export function parseFeed(xml) {
  const items = []
  for (const block of String(xml).split('<item>').slice(1)) {
    const field = (name) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(block)?.[1] ?? ''
    const title = clean(field('title'))
    const link = field('link').trim()
    const published = Date.parse(field('pubDate'))
    if (!title || /\s/.test(link) || !entryKey(link) || !Number.isFinite(published)) continue
    const labels = [
      ...block.matchAll(
        /<category domain="changelog-label">(?:<!\[CDATA\[([^\]<]*)\]\]>|([^<]*))<\/category>/g,
      ),
    ].map((m) => clean(m[1] ?? m[2] ?? ''))
    items.push({ title, link, published, labels })
  }
  return items
}

/**
 * Reads the feed page by page until one reaches back past the window. Every way of not reading
 * the whole window returns an `error`, so the run fails instead of saying "nothing new".
 *
 * @param {(page: number) => Promise<{ status: number, location?: string | null, text?: string }>} getPage
 *   status 0 = no answer at all
 * @param {number} now epoch ms
 * @returns {Promise<{ items: ReturnType<typeof parseFeed>, pages: number, error?: string }>}
 */
export async function readWindow(getPage, now) {
  const since = now - WINDOW_DAYS * DAY
  const items = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await getPage(page)
    const fail = (why) => ({ items, pages: page - 1, error: `page ${page} ${why}` })
    if (r.status >= 300 && r.status < 400)
      return fail(`answered ${r.status}: the feed moved to ${r.location || '(no location)'}`)
    if (r.status !== 200) return fail(r.status ? `answered ${r.status}` : 'did not answer')
    const found = parseFeed(r.text ?? '')
    if (found.length === 0) return fail('held no readable entries')
    // Without labels every entry looks like "not Actions", which would read as a quiet fortnight.
    if (!found.some((i) => i.labels.length > 0))
      return fail('carries no changelog-label, so Actions entries cannot be told apart')
    items.push(...found)
    if (found.some((i) => i.published < since)) return { items, pages: page }
  }
  return {
    items,
    pages: MAX_PAGES,
    error: `${MAX_PAGES} pages did not reach back ${WINDOW_DAYS} days`,
  }
}

/**
 * Pure: the entries to report — labelled Actions, inside the window, not already in an earlier
 * issue, each once, oldest first.
 *
 * @param {ReturnType<typeof parseFeed>} items
 * @param {string} reported every earlier watcher issue's text
 * @param {number} now epoch ms
 */
export function pickNew(items, reported, now) {
  const since = now - WINDOW_DAYS * DAY
  // Whole entries only: a substring test would let `…/2026-11-02-x-and-more` hide `…/2026-11-02-x`.
  // The workflow passes only issues github-actions itself opened (security review, 2026-11-08: on
  // a public repo anyone can open an issue with this title and paste links to silence entries).
  const links =
    String(reported).match(
      /https:\/\/(?:blog\.github\.com|github\.blog)\/changelog\/[^\s)\]<>"']+/g,
    ) ?? []
  const seen = new Set(links.map(entryKey).filter(Boolean))
  const fresh = new Map()
  for (const i of items) {
    const key = entryKey(i.link)
    if (!i.labels.includes(ACTIONS_LABEL)) continue
    if (i.published < since || i.published > now + DAY) continue
    // An entry published while the pages are read pushes the next page down by one, so the last
    // entry of a page can come round again on the next.
    if (seen.has(key) || fresh.has(key)) continue
    fresh.set(key, i)
  }
  return [...fresh.values()].sort((a, b) => a.published - b.published)
}

/** The issue body: fixed words around each entry's date, title and link. */
export function issueBody(entries) {
  const lines = entries.map(
    (e) => `- ${new Date(e.published).toISOString().slice(0, 10)} — [${e.title}](${e.link})`,
  )
  return [
    'New entries in GitHub’s Actions changelog since the last check:',
    '',
    ...lines,
    '',
    'For each one: does it change anything in `.github/workflows/`, a repository setting, or a',
    'decision in `.github/CLAUDE.md`? Close this issue with a one-line answer per entry.',
    '',
    `_Opened by actions-changelog.yml (weekly). Source: ${FEED_URL}, entries labelled “${ACTIONS_LABEL}”._`,
  ].join('\n')
}

/** One page of the feed, retried on no answer or a server error; a redirect is returned as is. */
async function fetchPage(page) {
  const url = page === 1 ? FEED_URL : `${FEED_URL}?paged=${page}`
  let last = { status: 0 }
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': 'run-apparel-actions-changelog' },
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      })
      last = { status: r.status, location: r.headers.get('location') }
      if (r.status === 200) return { ...last, text: await r.text() }
      if (r.status < 500 && r.status !== 429) return last
    } catch {
      last = { status: 0 }
    }
    if (attempt < 3) await new Promise((done) => setTimeout(done, 5_000))
  }
  return last
}

async function main(reportedFile) {
  const now = Date.now()
  const { items, pages, error } = await readWindow(fetchPage, now)
  if (error) {
    console.error(
      `::error::GitHub’s changelog feed could not be read (${error}); nothing was checked.`,
    )
    return 1
  }
  const reported =
    reportedFile && existsSync(reportedFile) ? readFileSync(reportedFile, 'utf8') : ''
  const fresh = pickNew(items, reported, now)
  const actions = items.filter((i) => i.labels.includes(ACTIONS_LABEL)).length
  console.error(
    `${items.length} entries on ${pages} pages, ${actions} labelled ${ACTIONS_LABEL}, ` +
      `${fresh.length} new in the last ${WINDOW_DAYS} days`,
  )
  for (const e of fresh) console.error(`- ${e.title}`)
  if (fresh.length > 0) process.stdout.write(`${issueBody(fresh)}\n`)
  return 0
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  process.exitCode = await main(process.argv[2])
}
