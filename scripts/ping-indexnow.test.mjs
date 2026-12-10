import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildIndexNowPayload, submitIndexNow } from './ping-indexnow.mjs'

describe('IndexNow payload builder', () => {
  it('constructs standard IndexNow format with host, key and keyLocation', () => {
    const payload = buildIndexNowPayload('wear-run.com', 'test-key-123', [
      'https://wear-run.com/',
      'https://wear-run.com/products',
    ])

    assert.equal(payload.host, 'wear-run.com')
    assert.equal(payload.key, 'test-key-123')
    assert.equal(payload.keyLocation, 'https://wear-run.com/test-key-123.txt')
    assert.equal(payload.urlList.length, 2)
    assert.equal(payload.urlList[0], 'https://wear-run.com/')
  })

  it('handles dry-run submission safely without making network calls', async () => {
    const payload = buildIndexNowPayload('wear-run.com', 'test-key-123', ['https://wear-run.com/'])
    const result = await submitIndexNow(payload, { dryRun: true })

    assert.equal(result.ok, true)
    assert.equal(result.status, 200)
    assert.equal(result.message, 'dry-run-ok')
  })
})

describe('a missed ping is a titled warning (audit INF-18)', () => {
  it("writes GitHub's warning command with the title gate-health.mjs looks for", async () => {
    const { INDEXNOW_MISS_TITLE, missAnnotation } = await import('./ping-indexnow.mjs')
    assert.equal(
      missAnnotation('IndexNow answered 429 for 4 URLs'),
      `::warning title=${INDEXNOW_MISS_TITLE}::IndexNow answered 429 for 4 URLs`,
    )
  })

  it('escapes a line break, so a long error cannot end the command early', async () => {
    const { missAnnotation } = await import('./ping-indexnow.mjs')
    assert.equal(
      missAnnotation('a\nb 100%'),
      '::warning title=IndexNow not delivered::a%0Ab 100%25',
    )
  })
})

describe('--since: the pages a CMS save changed, read off the sitemap (10 Dec 2026)', () => {
  // Shaped like the live sitemap: a hub with its hreflang links, then a page, each with a full time.
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url>
<loc>https://wear-run.com/case-studies</loc>
<xhtml:link rel="alternate" hreflang="ru" href="https://wear-run.com/ru/case-studies" />
<lastmod>2026-12-10T11:15:46.012Z</lastmod>
</url>
<url>
<loc>https://wear-run.com/case-studies/dutch-sports-club-team-kits-and-windbreakers</loc>
<lastmod>2026-12-10T11:15:00.014Z</lastmod>
</url>
<url>
<loc>https://wear-run.com/journal/why-we-started-run-apparel</loc>
<lastmod>2026-11-28T14:30:49.827Z</lastmod>
</url>
<url>
<loc>https://wear-run.com/no-date</loc>
</url>
</urlset>`

  it('sends the pages saved after the last run, and only those', async () => {
    const { urlsChangedSince } = await import('./ping-indexnow.mjs')
    assert.deepEqual(urlsChangedSince(sitemap, Date.parse('2026-12-10T11:00:00Z')), [
      'https://wear-run.com/case-studies',
      'https://wear-run.com/case-studies/dutch-sports-club-team-kits-and-windbreakers',
    ])
  })

  it('takes a page saved in the same second as the cut-off only when it is later', async () => {
    const { urlsChangedSince } = await import('./ping-indexnow.mjs')
    assert.deepEqual(urlsChangedSince(sitemap, Date.parse('2026-12-10T11:15:00.014Z')), [
      'https://wear-run.com/case-studies',
    ])
  })

  it('never reads an hreflang link as a page, and leaves out an entry with no date', async () => {
    const { urlsChangedSince } = await import('./ping-indexnow.mjs')
    // The whole list, in order: the hub's Russian hreflang link and the undated entry are absent,
    // and nothing else got in. (Compared whole rather than with `includes`, which CodeQL reads as
    // a URL check on a string: alerts 214 and 215, 10 Dec 2026.)
    assert.deepEqual(urlsChangedSince(sitemap, 0), [
      'https://wear-run.com/case-studies',
      'https://wear-run.com/case-studies/dutch-sports-club-team-kits-and-windbreakers',
      'https://wear-run.com/journal/why-we-started-run-apparel',
    ])
  })

  it('refuses a cut-off that is not a time, rather than sending everything or nothing', async () => {
    const { urlsChangedSince } = await import('./ping-indexnow.mjs')
    assert.throws(() => urlsChangedSince(sitemap, Number.NaN), /not a time/)
  })
})

describe('the key IndexNow checks', () => {
  it('is the one the site serves at /<key>.txt', async () => {
    const { readFileSync } = await import('node:fs')
    const { DEFAULT_KEY } = await import('./ping-indexnow.mjs')
    const file = new URL(`../apps/cms/public/${DEFAULT_KEY}.txt`, import.meta.url)
    assert.equal(readFileSync(file, 'utf8').trim(), DEFAULT_KEY)
  })
})
