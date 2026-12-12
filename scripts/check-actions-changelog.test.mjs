import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACTIONS_LABEL,
  entryKey,
  issueBody,
  MAX_PAGES,
  parseFeed,
  pickNew,
  readWindow,
  WINDOW_DAYS,
} from './check-actions-changelog.mjs'

// Shaped like https://blog.github.com/changelog/feed/ as fetched on 2026-12-12 (issue #577): the
// whole changelog, links on blog.github.com with a trailing slash, a guid still on github.blog,
// a changelog-type and one to three changelog-label categories in CDATA, numeric entities.
const item = (title, slug, date, labels = [ACTIONS_LABEL]) => `<item>
<title>${title}</title>
<link>https://blog.github.com/changelog/${slug}/</link>
<pubDate>${date}</pubDate>
<category domain="changelog-type"><![CDATA[Release]]></category>
${labels.map((l) => `<category domain="changelog-label"><![CDATA[${l}]]></category>`).join('\n')}
<guid isPermaLink="false">https://github.blog/changelog/${slug}</guid>
<description><![CDATA[<p>Body with a <a href="https://example.com">link</a>.</p>]]></description>
</item>`
const feed = (...items) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>GitHub Changelog</title>
${items.join('\n')}
</channel></rss>`
const FEED = feed(
  item(
    'pull_request_target enforcement begins December 2',
    '2026-12-02-prt',
    'Wed, 02 Dec 2026 13:44:10 +0000',
  ),
  item('Image generation in Copilot', '2026-12-01-img', 'Tue, 01 Dec 2026 17:42:01 +0000', [
    'Copilot',
  ]),
  item('Runner images and Copilot', '2026-11-30-both', 'Mon, 30 Nov 2026 10:00:00 +0000', [
    'Copilot',
    ACTIONS_LABEL,
  ]),
  item('What&#8217;s new &#038; improved', '2026-11-01-old', 'Sun, 01 Nov 2026 19:11:23 +0000'),
)
const NOW = Date.parse('2026-12-08T19:01:00Z') // the second failed run, 2026-12-08
const slugs = (entries) => entries.map((e) => entryKey(e.link))

test('reads every entry of the live shape with its title, link, date and labels', () => {
  const items = parseFeed(FEED)
  assert.equal(items.length, 4)
  assert.equal(items[0].link, 'https://blog.github.com/changelog/2026-12-02-prt/')
  assert.deepEqual(items[2].labels, ['Copilot', ACTIONS_LABEL])
  assert.equal(items[3].title, 'What’s new & improved')
})

test('INCIDENT #577: links on blog.github.com are read, and so are the old github.blog ones', () => {
  // The 2 and 8 Dec runs dropped every entry of a 200 answer because the links had moved host.
  assert.equal(
    parseFeed(feed(item('x', '2026-12-02-x', 'Wed, 02 Dec 2026 13:44:10 +0000'))).length,
    1,
  )
  const old = `<item><title>x</title><link>https://github.blog/changelog/2026-11-02-x</link><pubDate>Mon, 02 Nov 2026 15:14:46 +0000</pubDate></item>`
  assert.equal(parseFeed(old).length, 1)
})

test(`reports only entries labelled ${ACTIONS_LABEL}, from the last ${WINDOW_DAYS} days, oldest first`, () => {
  assert.deepEqual(slugs(pickNew(parseFeed(FEED), '', NOW)), ['2026-11-30-both', '2026-12-02-prt'])
})

test('NEGATIVE CONTROL: an entry inside the window without the Actions label is not reported', () => {
  const copilotOnly = feed(
    item('Copilot thing', '2026-12-03-c', 'Thu, 03 Dec 2026 10:00:00 +0000', ['Copilot']),
  )
  assert.equal(pickNew(parseFeed(copilotOnly), '', NOW).length, 0)
  const relabelled = feed(item('Copilot thing', '2026-12-03-c', 'Thu, 03 Dec 2026 10:00:00 +0000'))
  assert.equal(pickNew(parseFeed(relabelled), '', NOW).length, 1)
})

test('NEGATIVE CONTROL: an entry an earlier issue carries is not reported again, whichever host', () => {
  // Issues #368–#479 carry github.blog links without the trailing slash.
  const earlier = '- 2026-12-02 — [x](https://github.blog/changelog/2026-12-02-prt)'
  assert.deepEqual(slugs(pickNew(parseFeed(FEED), earlier, NOW)), ['2026-11-30-both'])
  const earlierNewHost = '(https://blog.github.com/changelog/2026-12-02-prt/)'
  assert.deepEqual(slugs(pickNew(parseFeed(FEED), earlierNewHost, NOW)), ['2026-11-30-both'])
  assert.equal(pickNew(parseFeed(FEED), FEED, NOW).length, 0)
})

test('a longer link that merely starts with an entry’s link does not hide it', () => {
  const lookalike = 'see https://github.blog/changelog/2026-12-02-prt-and-more for details'
  assert.equal(pickNew(parseFeed(FEED), lookalike, NOW).length, 2)
})

test('an entry repeated on the next page is reported once', () => {
  const items = parseFeed(FEED)
  assert.equal(pickNew([...items, ...items], '', NOW).length, 2)
})

test('an unreadable page yields no entries', () => {
  for (const bad of ['', '<html>Bad gateway</html>', '<item><title>x</title></item>']) {
    assert.equal(parseFeed(bad).length, 0)
  }
})

test('an entry linking outside the changelog, or with control characters, is dropped or cleaned', () => {
  const evil = `<item><title>Ok title</title><link>https://evil.example/changelog/x</link><pubDate>Mon, 02 Nov 2026 15:14:46 +0000</pubDate></item>
<item><title>Ok title</title><link>http://blog.github.com/changelog/x/</link><pubDate>Mon, 02 Nov 2026 15:14:46 +0000</pubDate></item>
<item><title>Ok title</title><link>https://blog.github.com/2026-11-02-not-changelog/</link><pubDate>Mon, 02 Nov 2026 15:14:46 +0000</pubDate></item>
<item><title>Bell\u0007here</title><link>https://blog.github.com/changelog/2026-11-03-x/</link><pubDate>Tue, 03 Nov 2026 10:00:00 +0000</pubDate></item>`
  const items = parseFeed(evil)
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Bell here')
})

// readWindow against a fake feed: `pages[n - 1]` answers page n.
const pager = (pages) => {
  const asked = []
  const getPage = async (n) => {
    asked.push(n)
    const p = pages[n - 1]
    return typeof p === 'string' ? { status: 200, text: p } : (p ?? { status: 404 })
  }
  return { asked, getPage }
}
const dated = (days) => new Date(NOW - days * 86_400_000).toUTCString()
const pageOf = (fromDay, toDay, labels) =>
  feed(
    ...Array.from({ length: 10 }, (_, k) => {
      const d = fromDay + ((toDay - fromDay) * k) / 9
      return item(`e${d}`, `2026-x-${d}`, dated(d), labels)
    }),
  )

test('reads pages until one reaches back past the window, then stops', async () => {
  const { asked, getPage } = pager([
    pageOf(0, 4, ['Copilot']),
    pageOf(5, 9),
    pageOf(10, 15),
    pageOf(16, 20),
  ])
  const r = await readWindow(getPage, NOW)
  assert.equal(r.error, undefined)
  assert.deepEqual(asked, [1, 2, 3])
  assert.equal(r.items.length, 30)
  // Page 1 is all Copilot; page 2's ten (days 5–9) and the eight of page 3 within 14 days
  // (days 10–13.9; 14.4 and 15 are out) are Actions.
  assert.equal(pickNew(r.items, '', NOW).length, 18)
})

test('NEGATIVE CONTROL: the 301 that hid the move in Dec 2026 fails by name instead of being followed', async () => {
  const { getPage } = pager([{ status: 301, location: 'https://blog.github.com/changelog/feed/' }])
  const r = await readWindow(getPage, NOW)
  assert.match(
    r.error,
    /page 1 answered 301: the feed moved to https:\/\/blog\.github\.com\/changelog\/feed\//,
  )
})

test('NEGATIVE CONTROL: every way of not reading the whole window is an error, never "nothing new"', async () => {
  const good = pageOf(0, 4)
  const cases = [
    [[{ status: 0 }], /page 1 did not answer/],
    [[{ status: 503 }], /page 1 answered 503/],
    [['<html>Bad gateway</html>'], /page 1 held no readable entries/],
    [[good, { status: 404 }], /page 2 answered 404/], // half a window is not a window
    [[pageOf(0, 4, [])], /page 1 carries no changelog-label/], // labels gone: all would look "not Actions"
    [
      Array.from({ length: MAX_PAGES + 1 }, () => good),
      new RegExp(`${MAX_PAGES} pages did not reach back`),
    ],
  ]
  for (const [pages, expected] of cases) {
    const r = await readWindow(pager(pages).getPage, NOW)
    assert.match(r.error ?? 'no error', expected)
  }
})

test('the issue body lists each entry as a dated link and says what to do', () => {
  const body = issueBody(pickNew(parseFeed(FEED), '', NOW))
  assert.match(
    body,
    /- 2026-12-02 — \[pull_request_target enforcement begins December 2\]\(https:\/\/blog\.github\.com\/changelog\/2026-12-02-prt\/\)/,
  )
  assert.match(body, /Close this issue with a one-line answer per entry/)
  assert.match(body, /entries labelled “Actions”/)
})
