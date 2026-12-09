/**
 * Lists Cloudflare and Google Search changelog entries this repository has not been told about yet.
 *
 * WHY (owner, 9 Dec 2026). The audit of 9 Dec read June to December of both vendors' release notes
 * by hand, because nothing watched them. actions-changelog.yml already does this for GitHub;
 * platform-changelog.yml runs this weekly for the two platforms the site stands on, and opens ONE
 * issue when there is something new. Nothing here decides what applies: a person reads the entries
 * and closes the issue with what each one means here.
 *
 * Three feeds, each read on 9 Dec 2026 from the vendor's own page:
 * - Cloudflare's global changelog feed (developers.cloudflare.com/fundamentals/new-features/
 *   available-rss-feeds/, "Global feed": every product). 1,598 entries, 10 MB, so it is filtered
 *   here by `<category>`: the products this repository binds (each app's wrangler.jsonc) and the
 *   edge settings it relies on. Per-product feeds exist, but one feed is one request and one way to
 *   fail.
 * - Google Search Central's documentation updates, the feed that page names itself
 *   (developers.google.com/search/updates, first paragraph).
 * - Google Search Central's blog (developers.google.com/search/blog/feed.xml).
 *
 * Window: entries from the last 14 days whose key no earlier issue already carries. Twice the weekly
 * cron, because GitHub's schedules land hours late and sometimes not at all (.github/CLAUDE.md
 * measured a 13.6-hour gap), and a key already reported is never repeated.
 *
 * ⚠️ THE KEY IS NOT ALWAYS THE LINK. Google's documentation feed gives every entry of a month the
 * same link (`…/search/updates#december-2026`: 62 entries, 12 links, measured 9 Dec 2026), so a
 * link-keyed check would hide a whole month after the first report. Those entries are keyed by
 * their `guid` (62 distinct) and the issue prints it in a code span next to the link.
 *
 * ⚠️ A FEED THAT DOES NOT ANSWER IS "NOT CHECKED", NEVER "NOTHING NEW". Each feed has a floor
 * (`minItems`): an answer with fewer entries than the feed has ever shown is treated as a failure,
 * not as a quiet week. The same goes for a watched Cloudflare category that no entry in the whole
 * feed carries: the vendor renamed it and this watcher would otherwise go blind on that product
 * without a word. Both exit 1, and the issue (if there is one) says what was not checked.
 *
 * Usage: node scripts/check-platform-changelog.mjs <already-reported.txt> > issue-body.md
 * The issue body goes to STDOUT and nothing else does (progress goes to stderr), so the workflow
 * redirects it and opens an issue only when the file is non-empty. Exit 1 = something could not be
 * read; the body for what could be read is still written first. (Writing the body to a file here
 * raised CodeQL js/http-to-file-access on #361; the shell redirect keeps the file write out of the
 * script.)
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs'

export const WINDOW_DAYS = 14

/**
 * The Cloudflare `<category>` names this repository follows, each measured against the live feed on
 * 9 Dec 2026 (entries in the whole feed in brackets). A product with no category of its own is
 * filed under another: Static Assets and Workers Logs under Workers, Email Routing under Email
 * Service. Add a name here and the next run follows it; a name the feed does not carry fails the run.
 */
export const CLOUDFLARE_CATEGORIES = [
  'Workers', // [300] also Static Assets and Workers Logs / observability
  'D1', // [15]
  'R2', // [32]
  'Queues', // [14]
  'Containers', // [30]
  'Durable Objects', // [39] apps/shrink and infra/apex-404 bind them (not on the owner's list: added)
  'KV', // [7] apps/cms binds a namespace (not on the owner's list: added)
  'AI Crawl Control', // [16]
  'Bots', // [12]
  'Turnstile', // [2]
  'Cache', // [24]
  'SSL/TLS', // [10]
  'DNS', // [20]
  'Email Service', // [12] Email Routing entries are filed here
]

/**
 * @typedef {{ id: string, name: string, url: string, linkPrefix: string, keyBy: 'link' | 'guid',
 *   minItems: number, categories?: string[] }} Source
 */
/** @type {Source[]} */
export const SOURCES = [
  {
    id: 'cloudflare',
    name: 'Cloudflare developer changelog',
    url: 'https://developers.cloudflare.com/changelog/rss/index.xml',
    linkPrefix: 'https://developers.cloudflare.com/changelog/',
    keyBy: 'link',
    minItems: 100, // 1,598 on 9 Dec 2026
    categories: CLOUDFLARE_CATEGORIES,
  },
  {
    id: 'google-docs',
    name: 'Google Search documentation updates',
    url: 'https://developers.google.com/search/updates/search_docs_updates.rss',
    linkPrefix: 'https://developers.google.com/search/updates',
    keyBy: 'guid',
    minItems: 10, // 62 on 9 Dec 2026
  },
  {
    id: 'google-blog',
    name: 'Google Search Central blog',
    url: 'https://developers.google.com/search/blog/feed.xml',
    linkPrefix: 'https://developers.google.com/search/blog/',
    keyBy: 'link',
    minItems: 3, // 10 on 9 Dec 2026
  },
]

/** One pass, so `&amp;lt;` stays `&lt;` as text instead of being decoded twice. */
function decode(text) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, body) => {
    const lower = body.toLowerCase()
    if (lower in named) return named[lower]
    const code = lower.startsWith('#x')
      ? Number.parseInt(lower.slice(2), 16)
      : Number(lower.slice(1))
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : whole
  })
}

/** Text from a feed is printed into an issue: one line, no control characters, bounded. */
function clean(text) {
  return [...text]
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

/**
 * A field's text, entities decoded (CDATA is taken as it is: it was never encoded). First element
 * of that name only.
 */
function field(block, name) {
  const found = new RegExp(
    `<${name}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*?))\\s*</${name}>`,
  ).exec(block)
  if (!found) return ''
  return found[1] !== undefined ? found[1] : decode(found[2] ?? '')
}

/**
 * The characters an entry's link may hold. The same class bounds the links `reportedKeys` reads
 * back out of an earlier issue, so a link that prints must be found again; one that would not is
 * dropped (and counted) rather than reported every week for ever.
 */
const LINK_CHARS = /^https:\/\/[^\s)\]<>"'`]+$/
/** A guid becomes a key by keeping only characters a code span and the reader both keep whole. */
const keyFromGuid = (guid) => guid.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 200)

/**
 * Pure: an RSS document to its entries. An entry without a readable title, a link under the source's
 * own address, a date or a usable key is dropped rather than half-reported; the drops are counted.
 *
 * @param {string} xml
 * @param {Source} source
 * @returns {{ items: { title: string, link: string, key: string, published: number,
 *   categories: string[] }[], skipped: number }}
 */
export function parseFeed(xml, source) {
  const items = []
  let skipped = 0
  for (const block of String(xml).split('<item>').slice(1)) {
    const title = clean(field(block, 'title'))
    const link = field(block, 'link').trim()
    const published = Date.parse(field(block, 'pubDate'))
    const key = source.keyBy === 'guid' ? keyFromGuid(field(block, 'guid')) : link
    const categories = [...block.matchAll(/<category>([^<]*)<\/category>/g)].map((m) =>
      decode(m[1] ?? '').trim(),
    )
    if (
      !title ||
      !link.startsWith(source.linkPrefix) ||
      !LINK_CHARS.test(link) ||
      !key ||
      !Number.isFinite(published)
    ) {
      skipped++
      continue
    }
    items.push({ title, link, key, published, categories })
  }
  return { items, skipped }
}

/**
 * Pure: the watched categories no entry in the WHOLE feed carries. Compared whole and case-
 * insensitively. A non-empty answer means the vendor renamed something.
 *
 * @param {{ categories: string[] }[]} items
 * @param {string[]} watched
 */
export function missingCategories(items, watched) {
  const present = new Set(items.flatMap((i) => i.categories.map((c) => c.toLowerCase())))
  return watched.filter((w) => !present.has(w.toLowerCase()))
}

/**
 * Pure: keep entries carrying at least one watched category (all of them when none are given).
 *
 * @template {{ categories: string[] }} T
 * @param {T[]} items
 * @param {string[] | undefined} watched
 * @returns {T[]}
 */
export function onlyWatched(items, watched) {
  if (!watched) return items
  const wanted = new Set(watched.map((w) => w.toLowerCase()))
  return items.filter((i) => i.categories.some((c) => wanted.has(c.toLowerCase())))
}

/**
 * Pure: every key an earlier issue carries: whole https links, and whole code-span tokens (the
 * form a guid-keyed entry prints in). Whole tokens only: a substring test would let
 * `…/2026-11-02-x-and-more` hide `…/2026-11-02-x`. The workflow passes only issues github-actions
 * itself opened (on a public repo anyone can open an issue with this title and paste keys to
 * silence entries; the same security review as actions-changelog, 2026-11-08).
 */
export function reportedKeys(reported) {
  const text = String(reported)
  const links = text.match(/https:\/\/[^\s)\]<>"'`]+/g) ?? []
  const spans = [...text.matchAll(/`([A-Za-z0-9._-]+)`/g)].map((m) => m[1])
  return new Set([...links, ...spans])
}

/**
 * Pure: the entries to report: inside the window, not already in an earlier issue, oldest first.
 *
 * @template {{ key: string, published: number }} T
 * @param {T[]} items
 * @param {Set<string>} seen
 * @param {number} now epoch ms
 * @returns {T[]}
 */
export function pickNew(items, seen, now) {
  const since = now - WINDOW_DAYS * 86_400_000
  return items
    .filter((i) => i.published >= since && i.published <= now + 86_400_000)
    .filter((i) => !seen.has(i.key))
    .sort((a, b) => a.published - b.published)
}

/** Feed text in an issue must not notify anyone (`@name`) or cross-link an issue (`#12`). */
function inert(text) {
  return text
    .replace(/[\\[\]<>`]/g, (c) => `\\${c}`)
    .replace(/@/g, '@​')
    .replace(/#(?=\d)/g, '#​')
}

/**
 * The issue body: fixed words around each source's entries, then what could not be checked.
 *
 * @param {{ source: Source, entries: { title: string, link: string, key: string,
 *   published: number }[] }[]} sections only the sources with something new
 * @param {string[]} notChecked one plain sentence per feed or category that could not be read
 */
export function issueBody(sections, notChecked = []) {
  const out = ['New entries in the Cloudflare and Google Search changelogs since the last check:']
  for (const { source, entries } of sections) {
    out.push('', `### ${source.name}`, '')
    for (const e of entries) {
      const date = new Date(e.published).toISOString().slice(0, 10)
      // A key that is not the link (Google's documentation feed) is printed so a later run can
      // find it again.
      const tail = e.key === e.link ? '' : ` \`${e.key}\``
      out.push(`- ${date} — [${inert(e.title)}](${e.link})${tail}`)
    }
  }
  if (notChecked.length > 0) {
    out.push('', '### Not checked this week', '')
    for (const line of notChecked) out.push(`- ${inert(line)}`)
    out.push('', 'Open the latest run of `platform-changelog.yml` for the reason.')
  }
  out.push(
    '',
    'For each one: does it change anything in `apps/*/wrangler.jsonc`, a Cloudflare dashboard',
    'setting, the site’s markup, `robots.txt` or sitemap, or a decision in `docs/`? Close this issue',
    'with a one-line answer per entry.',
    '',
    `_Opened by platform-changelog.yml (weekly). Sources: ${SOURCES.map((s) => s.url).join(' · ')}_`,
  )
  return out.join('\n')
}

/**
 * Reads one feed, three tries. Returns the entries, or the reason it could not be checked.
 *
 * @param {Source} source
 * @param {typeof fetch} [fetchImpl]
 * @param {number} [pauseMs]
 * @returns {Promise<{ items: ReturnType<typeof parseFeed>['items'], skipped: number } | { error: string }>}
 */
export async function readFeed(source, fetchImpl = fetch, pauseMs = 5_000) {
  let reason = 'no answer'
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetchImpl(source.url, {
        headers: { 'user-agent': 'run-apparel-platform-changelog' },
        signal: AbortSignal.timeout(60_000),
      })
      if (!r.ok) {
        reason = `answered HTTP ${r.status}`
      } else {
        const parsed = parseFeed(await r.text(), source)
        if (parsed.items.length >= source.minItems) return parsed
        reason = `answered with ${parsed.items.length} readable entries, fewer than the ${source.minItems} it always has`
      }
    } catch (error) {
      reason = `did not answer (${error instanceof Error ? error.name : 'error'})`
    }
    if (attempt < 3) await new Promise((done) => setTimeout(done, pauseMs))
  }
  return { error: `${source.name}: ${reason}` }
}

/**
 * Everything but the network and the clock: feeds in, what to print and whether the run failed.
 *
 * @param {{ source: Source, result: Awaited<ReturnType<typeof readFeed>> }[]} feeds
 * @param {string} reported
 * @param {number} now
 */
export function assess(feeds, reported, now) {
  const seen = reportedKeys(reported)
  const sections = []
  const notChecked = []
  const log = []
  for (const { source, result } of feeds) {
    if ('error' in result) {
      notChecked.push(`${result.error}.`)
      continue
    }
    if (result.skipped > 0) log.push(`${source.id}: ${result.skipped} entries could not be read`)
    const gone = source.categories ? missingCategories(result.items, source.categories) : []
    for (const name of gone) {
      notChecked.push(
        `${source.name}: no entry in the whole feed carries the category “${name}”: renamed?`,
      )
    }
    const watched = onlyWatched(result.items, source.categories)
    const entries = pickNew(watched, seen, now)
    log.push(
      `${source.id}: ${result.items.length} entries in the feed${source.categories ? `, ${watched.length} in watched categories` : ''}, ${entries.length} new in the last ${WINDOW_DAYS} days`,
      ...entries.map((e) => `- ${e.title}`),
    )
    if (entries.length > 0) sections.push({ source, entries })
  }
  return {
    body: sections.length > 0 ? `${issueBody(sections, notChecked)}\n` : '',
    notChecked,
    log,
    failed: notChecked.length > 0,
  }
}

async function main(reportedFile) {
  const feeds = []
  for (const source of SOURCES) feeds.push({ source, result: await readFeed(source) })
  const reported =
    reportedFile && existsSync(reportedFile) ? readFileSync(reportedFile, 'utf8') : ''
  const { body, notChecked, log, failed } = assess(feeds, reported, Date.now())
  for (const line of log) console.error(line)
  for (const line of notChecked) console.error(`::error::NOT CHECKED: ${line}`)
  if (body) process.stdout.write(body)
  return failed ? 1 : 0
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  process.exitCode = await main(process.argv[2])
}
