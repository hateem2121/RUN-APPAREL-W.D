import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  assess,
  CLOUDFLARE_CATEGORIES,
  issueBody,
  missingCategories,
  onlyWatched,
  parseFeed,
  pickNew,
  readFeed,
  reportedKeys,
  SOURCES,
  WINDOW_DAYS,
} from './check-platform-changelog.mjs'

// Fixtures are real entries cut from the three live feeds on 9 Dec 2026 (descriptions shortened):
// Cloudflare's titles and categories carry entities, Google's documentation feed shares one link
// between a month's entries and has `&quot;` in a guid, and the blog feed wraps bodies in CDATA.
const fixture = (name) =>
  readFileSync(new URL(`./fixtures/platform-changelog/${name}.xml`, import.meta.url), 'utf8')
const [CF, DOCS, BLOG] = SOURCES
const CF_XML = fixture('cloudflare')
const DOCS_XML = fixture('google-docs')
const BLOG_XML = fixture('google-blog')
const NOW = Date.parse('2026-12-09T12:00:00Z')
const feedOf = (source, xml) => ({ source, result: parseFeed(xml, source) })
// The saved Cloudflare feed is a cut of 12 entries, so it does not carry every watched category
// (no D1, KV or Turnstile entry): the whole-run tests watch the ones it does carry. The full list
// is exercised against this fixture below, where "a category nothing carries" is the point.
const CF_FIXTURE = {
  ...CF,
  categories: ['Workers', 'R2', 'Queues', 'Containers', 'Bots', 'Durable Objects'],
}
const ALL = () => [feedOf(CF_FIXTURE, CF_XML), feedOf(DOCS, DOCS_XML), feedOf(BLOG, BLOG_XML)]

test('Cloudflare: every entry is read, with its decoded title, link and categories', () => {
  const { items, skipped } = parseFeed(CF_XML, CF)
  assert.equal(skipped, 0)
  assert.equal(items.length, 12)
  // The feed says `Worker&apos;s`; the issue must say `Worker's`.
  assert.ok(items.some((i) => i.title.includes("Serve a Worker's static assets")))
  assert.ok(!items.some((i) => i.title.includes('&apos;')))
  const stream = items.find((i) => i.title.startsWith('Stream, Queues'))
  assert.deepEqual(stream?.categories, ['Stream', 'Queues'])
})

test('Cloudflare: only entries in a watched category are kept, whole names, any case', () => {
  const { items } = parseFeed(CF_XML, CF)
  const kept = onlyWatched(items, CLOUDFLARE_CATEGORIES)
  assert.equal(kept.length, 9)
  for (const dropped of ['Agents - ', 'Artifacts - ', 'Cloudflare CLI, API documentation']) {
    assert.ok(!kept.some((i) => i.title.startsWith(dropped)), dropped)
  }
  assert.equal(onlyWatched(items, ['workers']).length, 3)
  // A category merely containing a watched name is not that category (no `Workers AI` for `Workers`).
  assert.equal(onlyWatched([{ categories: ['Workers AI'] }], ['Workers']).length, 0)
  assert.equal(onlyWatched(items, undefined).length, items.length)
})

test(`keeps only the last ${WINDOW_DAYS} days, oldest first`, () => {
  const kept = onlyWatched(parseFeed(CF_XML, CF).items, CF.categories)
  const fresh = pickNew(kept, new Set(), NOW)
  assert.equal(fresh.length, 7)
  assert.ok(fresh.every((e) => e.published >= NOW - WINDOW_DAYS * 86_400_000))
  assert.deepEqual(
    fresh.map((e) => e.published),
    [...fresh.map((e) => e.published)].sort((a, b) => a - b),
  )
  // The 11 Nov and 31 Aug entries are watched but too old; an entry dated far ahead is ignored too.
  assert.ok(!fresh.some((e) => /2026-11-11|bot-management/.test(e.link)))
  assert.equal(pickNew([{ key: 'x', published: NOW + 5 * 86_400_000 }], new Set(), NOW).length, 0)
})

test('NEGATIVE CONTROL: a key an earlier issue already carries is not reported again, and is when it is not', () => {
  const kept = onlyWatched(parseFeed(CF_XML, CF).items, CF.categories)
  const first = pickNew(kept, new Set(), NOW)
  const two = first.slice(0, 2)
  const earlier = `New entries…\n${two.map((e) => `- [x](${e.link})`).join('\n')}`
  const after = pickNew(kept, reportedKeys(earlier), NOW)
  assert.equal(after.length, first.length - 2)
  assert.ok(two.every((e) => !after.some((a) => a.key === e.key)))
  // Run the other way, so the check is proven able to report: with nothing reported they all appear.
  assert.equal(pickNew(kept, reportedKeys(''), NOW).length, first.length)
})

test('ROUND TRIP: an issue this script wrote hides every entry it listed, for all three feeds', () => {
  const first = assess(ALL(), '', NOW)
  assert.ok(first.body.length > 0)
  assert.equal(first.failed, false)
  for (const title of [CF.name, DOCS.name, BLOG.name]) assert.match(first.body, new RegExp(title))
  const second = assess(ALL(), first.body, NOW)
  assert.equal(second.body, '')
  assert.equal(second.failed, false)
})

test('Google docs: entries of one month share a link, so the guid is the key and one report hides only itself', () => {
  const { items } = parseFeed(DOCS_XML, DOCS)
  assert.equal(items.length, 5)
  const december = items.filter((i) => i.link.endsWith('#december-2026'))
  assert.equal(december.length, 3)
  assert.equal(new Set(december.map((i) => i.key)).size, 3, 'three entries, three keys')
  const reportedOne = `- 2026-12-07 — [x](${december[0].link}) \`${december[0].key}\``
  const left = pickNew(items, reportedKeys(reportedOne), NOW)
  assert.deepEqual(
    left.map((e) => e.key).sort(),
    december
      .slice(1)
      .map((e) => e.key)
      .sort(),
  )
  // The shared link alone, with no guid, hides nothing: that is the defect a link key would have.
  assert.equal(pickNew(items, reportedKeys(`see ${december[0].link}`), NOW).length, 3)
})

test('Google docs: a guid with entities becomes a plain key the issue can print and find again', () => {
  const { items } = parseFeed(DOCS_XML, DOCS)
  const quoted = items.find((i) => i.title.includes('things to do'))
  assert.ok(quoted)
  assert.match(quoted.key, /^[A-Za-z0-9._-]+$/)
  assert.ok(!quoted.key.includes('&') && !quoted.key.includes('quot'))
  assert.equal(
    quoted.title,
    'Added "things to do" query support to the aggregator and supplier units',
  )
})

test('Google blog: CDATA bodies do not disturb the fields, and a CDATA title is read as written', () => {
  const { items, skipped } = parseFeed(BLOG_XML, BLOG)
  assert.equal(skipped, 0)
  assert.equal(items.length, 4)
  assert.equal(items[0].key, items[0].link)
  const cdata = `<item><title><![CDATA[Tom & Jerry <b>]]></title><link>https://developers.google.com/search/blog/2026/12/x</link><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate></item>`
  assert.equal(parseFeed(cdata, BLOG).items[0].title, 'Tom & Jerry <b>')
})

test('a longer link that merely starts with an entry’s link does not hide it', () => {
  const items = parseFeed(BLOG_XML, BLOG).items
  const lookalike = `see ${items[0].link}-and-more for details`
  const inWindow = pickNew(items, new Set(), NOW).length
  assert.equal(inWindow, 2)
  assert.equal(pickNew(items, reportedKeys(lookalike), NOW).length, inWindow)
})

test('one decoding pass: &amp;lt; stays the text &lt;', () => {
  const xml = `<item><title>a &amp;lt; b</title><link>https://developers.google.com/search/blog/2026/12/y</link><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate></item>`
  assert.equal(parseFeed(xml, BLOG).items[0].title, 'a &lt; b')
})

test('entries from outside the source, or whose link cannot be found again, are dropped and counted', () => {
  const entry = (link) =>
    `<item><title>t</title><link>${link}</link><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate></item>`
  const xml = [
    entry('https://evil.example/x'),
    entry('http://developers.google.com/search/blog/insecure'),
    entry('https://developers.google.com/search/blog/has)paren'),
    entry('https://developers.google.com/search/blog/has space'),
    entry('https://developers.google.com/search/blog/fine'),
    '<item><title></title><link>https://developers.google.com/search/blog/no-title</link><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate></item>',
    '<item><title>t</title><link>https://developers.google.com/search/blog/no-date</link></item>',
  ].join('\n')
  const { items, skipped } = parseFeed(xml, BLOG)
  assert.deepEqual(
    items.map((i) => i.link),
    ['https://developers.google.com/search/blog/fine'],
  )
  assert.equal(skipped, 6)
})

test('feed text cannot mention anyone, link an issue or break the markdown around it', () => {
  const xml = `<item><title>Use @cloudflare/workers-types, see #123 and [x](https://evil.example) \`code\`</title><link>https://developers.google.com/search/blog/2026/12/z</link><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate></item>`
  const entries = parseFeed(xml, BLOG).items
  const body = issueBody([{ source: BLOG, entries }])
  assert.ok(!body.includes('@cloudflare'), 'a bare @name notifies that account')
  assert.ok(!/#123/.test(body), 'a bare #123 cross-links an issue')
  assert.ok(!body.includes('[x](https://evil.example)'), 'link markup in a title stays text')
  assert.ok(!body.includes('`code`'))
})

test('the issue body lists each entry as a dated link and says what to do', () => {
  const first = assess(ALL(), '', NOW)
  assert.match(
    first.body,
    /- 2026-12-08 — \[R2 - Updates to R2 pricing in 2027\]\(https:\/\/developers\.cloudflare\.com\/changelog\//,
  )
  assert.match(first.body, /Close this issue\s+with a one-line answer per entry/)
  assert.match(first.body, /Opened by platform-changelog\.yml \(weekly\)/)
})

// A feed that does not answer must read as "not checked", never as "nothing new".
const answer = (status, text) => async () => ({ ok: status < 400, status, text: async () => text })
const SMALL = { ...CF, minItems: 5 }

test('readFeed: a good answer returns the entries', async () => {
  const r = await readFeed(SMALL, answer(200, CF_XML), 0)
  assert.ok(!('error' in r))
  assert.equal(r.items.length, 12)
})

test('NOT CHECKED: HTTP errors, a thrown fetch, an HTML error page and an empty body all fail', async () => {
  const cases = {
    500: answer(500, 'oops'),
    404: answer(404, '<html>not found</html>'),
    thrown: async () => {
      throw new TypeError('fetch failed')
    },
    'html page with status 200': answer(200, '<html>Bad gateway</html>'),
    empty: answer(200, ''),
  }
  for (const [name, impl] of Object.entries(cases)) {
    const r = await readFeed(SMALL, impl, 0)
    assert.ok('error' in r, name)
    assert.match(r.error, /Cloudflare developer changelog/)
  }
})

test('NOT CHECKED: a 200 with far fewer entries than the feed always has is not a quiet week', async () => {
  // The saved Cloudflare feed has 12 entries; the real floor is 100 (1,598 on 9 Dec 2026).
  const r = await readFeed(CF, answer(200, CF_XML), 0)
  assert.ok('error' in r)
  assert.match(r.error, /12 readable entries, fewer than the 100/)
})

test('readFeed tries three times, and a feed that recovers on the third is read', async () => {
  let calls = 0
  const flaky = async () => {
    calls++
    return calls < 3
      ? { ok: false, status: 503, text: async () => '' }
      : { ok: true, status: 200, text: async () => CF_XML }
  }
  const r = await readFeed(SMALL, flaky, 0)
  assert.equal(calls, 3)
  assert.ok(!('error' in r))
})

test('assess: a failed feed is named in the issue and fails the run, while the others still report', () => {
  const feeds = ALL()
  feeds[1] = { source: DOCS, result: { error: `${DOCS.name}: answered HTTP 503` } }
  const r = assess(feeds, '', NOW)
  assert.equal(r.failed, true)
  assert.match(r.body, /### Not checked this week/)
  assert.match(r.body, /Google Search documentation updates: answered HTTP 503/)
  assert.match(r.body, /R2 - Updates to R2 pricing in 2027/)
})

test('NOT CHECKED: when every feed fails there is no body and the run fails, never a silent pass', () => {
  const dead = SOURCES.map((source) => ({ source, result: { error: `${source.name}: no answer` } }))
  const r = assess(dead, '', NOW)
  assert.equal(r.body, '')
  assert.equal(r.failed, true)
  assert.equal(r.notChecked.length, 3)
})

test('nothing new is a pass: every feed read, every entry already reported', () => {
  const first = assess(ALL(), '', NOW)
  const r = assess(ALL(), first.body, NOW)
  assert.deepEqual([r.body, r.failed, r.notChecked], ['', false, []])
})

test('a watched Cloudflare category that no entry carries fails the run (renamed upstream)', () => {
  const { items } = parseFeed(CF_XML, CF)
  assert.deepEqual(missingCategories(items, ['Workers', 'Imaginary Product']), [
    'Imaginary Product',
  ])
  assert.deepEqual(missingCategories(items, ['workers']), [])
  const renamed = { ...CF, categories: [...CLOUDFLARE_CATEGORIES, 'Imaginary Product'] }
  const r = assess([{ source: renamed, result: parseFeed(CF_XML, renamed) }], '', NOW)
  assert.equal(r.failed, true)
  assert.match(r.notChecked.join('\n'), /“Imaginary Product”: renamed\?/)
})

test('the sources are the brief’s feeds, each over https with a floor, and no product was lost', () => {
  assert.deepEqual(
    SOURCES.map((s) => s.url),
    [
      'https://developers.cloudflare.com/changelog/rss/index.xml',
      'https://developers.google.com/search/updates/search_docs_updates.rss',
      'https://developers.google.com/search/blog/feed.xml',
    ],
  )
  for (const s of SOURCES) assert.ok(s.minItems >= 3 && s.url.startsWith('https://'), s.id)
  for (const name of [
    'Workers',
    'D1',
    'R2',
    'Queues',
    'Containers',
    'AI Crawl Control',
    'Bots',
    'Turnstile',
    'Cache',
    'SSL/TLS',
    'DNS',
    'Email Service',
  ]) {
    assert.ok(CLOUDFLARE_CATEGORIES.includes(name), name)
  }
})
