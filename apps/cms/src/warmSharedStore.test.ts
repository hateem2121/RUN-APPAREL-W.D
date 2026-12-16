import { describe, expect, it } from 'vitest'
import type { StoreVerdict } from '../../../scripts/warm-shared-store.mjs'
import {
  colourTargets,
  productTargets,
  storeVerdict,
  summarize,
  warmTapTargets,
  warmTargets,
} from '../../../scripts/warm-shared-store.mjs'
import { intentTreeFor, keepableTapRequest, rscCode, stateTreeFor } from '../tapStore.mjs'

/**
 * The post-deploy warm-up (W1-A, 2026-10-24): after each deploy Workers Cache starts empty for the
 * new Worker version, so CI asks once for everything SitePages keeps, and the first buyer meets a
 * full store. It must never fail a deploy, and it must ask for the right addresses.
 */

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://wear-run.com/</loc></url>
<url><loc>https://wear-run.com/products</loc></url>
<url><loc>https://wear-run.com/products/rxps/wine</loc></url>
<url><loc>https://wear-run.com/products/r-avn/navy</loc></url>
<url><loc>https://wear-run.com/guides/garment-printing-methods</loc></url>
<url><loc>https://wear-run.com/privacy</loc></url>
</urlset>`

describe('what the warm-up asks for', () => {
  const targets = warmTargets(SITEMAP)

  it('every website page in the sitemap, and the kept files', () => {
    expect(targets.pages).toEqual([
      'https://wear-run.com/',
      'https://wear-run.com/products',
      'https://wear-run.com/guides/garment-printing-methods',
      'https://wear-run.com/privacy',
      'https://wear-run.com/llms.txt',
      'https://wear-run.com/robots.txt',
      'https://wear-run.com/llms-full.txt',
      'https://wear-run.com/journal/rss.xml',
      'https://wear-run.com/guides/what-sportswear-buyers-ask/buyer-questions.csv',
    ])
  })

  // Garment pages are drawn by the viewer Worker, not SitePages; their DATA is what SitePages keeps.
  it('the garment data behind each garment page, never the garment page itself', () => {
    expect(targets.garments).toEqual([
      'https://cms.wear-run.help/api/public/viewer/rxps/wine',
      'https://cms.wear-run.help/api/public/viewer/r-avn/navy',
    ])
    expect(targets.pages.some((url) => /\/products\/[^/]+/.test(url))).toBe(false)
  })

  // 22 Nov 2026: the sitemap names one colour per product, and a crawler follows links to all of
  // them. Ahrefs found 57 slow garment pages one minute after a deploy; each was a colour the
  // warm-up had never asked for.
  it('every colour of each product, read from the product’s own answer', () => {
    const products = productTargets([...targets.garments, ...targets.garments])
    expect(products).toEqual([
      'https://cms.wear-run.help/api/public/viewer/rxps',
      'https://cms.wear-run.help/api/public/viewer/r-avn',
    ])
    const answer = { colourways: [{ slug: 'wine' }, { slug: 'powder-blue' }, { slug: 'navy' }] }
    expect(colourTargets(products[0] ?? '', answer)).toEqual([
      'https://cms.wear-run.help/api/public/viewer/rxps/wine',
      'https://cms.wear-run.help/api/public/viewer/rxps/powder-blue',
      'https://cms.wear-run.help/api/public/viewer/rxps/navy',
    ])
  })

  // The negative control: a slug is printed on QR tags, so nothing is built or repaired here.
  it('adds nothing for a slug that is not a plain slug, or an answer that is not a product', () => {
    const product = 'https://cms.wear-run.help/api/public/viewer/rxps'
    const odd = { colourways: [{ slug: '../admin' }, { slug: 'Wine' }, { slug: '' }, {}, null] }
    expect(colourTargets(product, odd)).toEqual([])
    expect(colourTargets(product, null)).toEqual([])
    expect(colourTargets(product, { colourways: 'wine' })).toEqual([])
    expect(productTargets(['https://cms.wear-run.help/api/public/viewer/'])).toEqual([])
  })

  it('classifies Russian garment pages as garment data (deduplicated) and excludes Russian family pages', () => {
    const ruSitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://wear-run.com/products/rxps/wine</loc></url>
<url><loc>https://wear-run.com/ru</loc></url>
<url><loc>https://wear-run.com/ru/products</loc></url>
<url><loc>https://wear-run.com/ru/products/rxps</loc></url>
<url><loc>https://wear-run.com/ru/products/rxps/wine</loc></url>
<url><loc>https://wear-run.com/ru/products/r-avn/navy</loc></url>
<url><loc>https://wear-run.com/ru/guides/garment-printing-methods</loc></url>
</urlset>`
    const ruTargets = warmTargets(ruSitemap)
    expect(ruTargets.garments).toEqual([
      'https://cms.wear-run.help/api/public/viewer/rxps/wine',
      'https://cms.wear-run.help/api/public/viewer/r-avn/navy',
    ])
    expect(ruTargets.pages).toEqual([
      'https://wear-run.com/ru',
      'https://wear-run.com/ru/products',
      'https://wear-run.com/ru/guides/garment-printing-methods',
      'https://wear-run.com/llms.txt',
      'https://wear-run.com/robots.txt',
      'https://wear-run.com/llms-full.txt',
      'https://wear-run.com/journal/rss.xml',
      'https://wear-run.com/guides/what-sportswear-buyers-ask/buyer-questions.csv',
    ])
  })

  it('ignores addresses on any other host', () => {
    const other = SITEMAP.replace('https://wear-run.com/privacy', 'https://example.com/privacy')
    expect(warmTargets(other).pages).not.toContain('https://example.com/privacy')
  })

  it('asks for nothing when the sitemap is empty or not a sitemap', () => {
    expect(warmTargets('').pages).toEqual([])
    expect(warmTargets('<html>Just a moment…</html>').garments).toEqual([])
  })
})

// Tap data (faster-taps plan, Task 3): one copy per destination, so one settled tap per page fills it.
describe('the tap data the warm-up asks for', () => {
  it('a settled tap and a hover per static page; a dynamic route and a kept file are skipped', async () => {
    const targets = await warmTapTargets(
      [
        '/',
        '/products',
        '/journal/x',
        '/llms.txt',
        '/llms-full.txt',
        '/journal/rss.xml',
        '/guides/what-sportswear-buyers-ask/buyer-questions.csv',
      ],
      'https://wear-run.com',
    )
    expect(targets.map(({ url }) => new URL(url).pathname)).toEqual([
      '/',
      '/',
      '/products',
      '/products',
    ])
    expect(targets.map(({ headers }) => headers['next-router-state-tree'])).toEqual([
      stateTreeFor('/'),
      intentTreeFor('/'),
      stateTreeFor('/products'),
      intentTreeFor('/products'),
    ])
    for (const { url, headers } of targets) {
      expect(headers.rsc).toBe('1')
      expect(new URL(url).searchParams.get('_rsc')).toBe(
        await rscCode({ stateTree: headers['next-router-state-tree'] }),
      )
    }
  })

  it('a nested page is also asked for from its parent, which sends different trees', async () => {
    const targets = await warmTapTargets(
      ['/guides/garment-printing-methods'],
      'https://wear-run.com',
    )
    expect(targets.map(({ headers }) => headers['next-router-state-tree'])).toEqual([
      stateTreeFor('/guides/garment-printing-methods', '/'),
      intentTreeFor('/guides/garment-printing-methods', '/'),
      stateTreeFor('/guides/garment-printing-methods', '/guides'),
      intentTreeFor('/guides/garment-printing-methods', '/guides'),
    ])
  })

  it('builds Russian tap targets from /ru and Russian parent paths, never from / or (frontend)', async () => {
    const targets = await warmTapTargets(
      ['/ru', '/ru/products', '/ru/guides/garment-printing-methods', '/ru/journal/x'],
      'https://wear-run.com',
    )
    expect(targets.map(({ url }) => new URL(url).pathname)).toEqual([
      '/ru',
      '/ru',
      '/ru/products',
      '/ru/products',
      '/ru/guides/garment-printing-methods',
      '/ru/guides/garment-printing-methods',
      '/ru/guides/garment-printing-methods',
      '/ru/guides/garment-printing-methods',
    ])
    expect(targets.map(({ headers }) => headers['next-router-state-tree'])).toEqual([
      stateTreeFor('/ru', '/ru/faq'),
      intentTreeFor('/ru', '/ru/faq'),
      stateTreeFor('/ru/products', '/ru'),
      intentTreeFor('/ru/products', '/ru'),
      stateTreeFor('/ru/guides/garment-printing-methods', '/ru'),
      intentTreeFor('/ru/guides/garment-printing-methods', '/ru'),
      stateTreeFor('/ru/guides/garment-printing-methods', '/ru/guides'),
      intentTreeFor('/ru/guides/garment-printing-methods', '/ru/guides'),
    ])
    for (const { url, headers } of targets) {
      const decoded = decodeURIComponent(headers['next-router-state-tree'] ?? '')
      expect(decoded).toContain('"(ru)"')
      expect(decoded).not.toContain('"(frontend)"')
      expect(await keepableTapRequest(new Request(url, { headers }))).toBe(true)
    }
  })

  it('every target is a tap the store will keep', async () => {
    for (const { url, headers } of await warmTapTargets(
      ['/', '/faq/orders-and-samples'],
      'https://wear-run.com',
    )) {
      expect(await keepableTapRequest(new Request(url, { headers }))).toBe(true)
    }
  })
})

describe('what each answer says', () => {
  it.each<[string, number, string, string]>([
    ['a store hit', 200, 'page-cache;desc="hit"', 'hit'],
    ['a fresh drawing', 200, 'page-cache;desc="miss"', 'miss'],
    ['a hedged miss drawn near the visitor', 200, 'page-cache;desc="miss-direct"', 'miss-direct'],
    ['a hedged miss answered from the copy', 200, 'page-cache;desc="miss-copy"', 'miss-copy'],
    ['a refused copy', 200, 'api-cache;desc="skip"', 'skip'],
    ['a file with no timing', 200, '', 'ok'],
    ['Bot Fight Mode', 403, '', 'inconclusive'],
    ['a rate limit', 429, '', 'inconclusive'],
    ['an outage', 503, '', 'inconclusive'],
    ['a broken page', 500, 'page-cache;desc="skip"', 'error'],
    ['a missing garment', 404, 'api-cache;desc="skip"', 'error'],
  ])('%s → %s', (_label, status, timing, verdict) => {
    expect(storeVerdict(status, timing)).toBe(verdict)
  })

  it('a network failure is inconclusive, never an error', () => {
    expect(storeVerdict(0, '')).toBe('inconclusive')
  })
})

describe('the summary', () => {
  it('counts each verdict and warns about errors, but never fails', () => {
    const report = summarize([
      { url: 'a', verdict: 'hit' },
      { url: 'b', verdict: 'miss' },
      { url: 'c', verdict: 'error' },
      { url: 'd', verdict: 'inconclusive' },
    ])
    expect(report.counts).toEqual({ hit: 1, miss: 1, skip: 0, ok: 0, inconclusive: 1, error: 1 })
    expect(report.warnings.join(' ')).toContain('c')
    expect(report.exitCode).toBe(0)
  })

  // 22 Nov 2026: 60 hedged misses were in no column, so the report's numbers did not add up.
  it('counts a hedged miss as a miss, so every answer is in the report', () => {
    const report = summarize([
      { url: 'a', verdict: 'miss-copy' as StoreVerdict },
      { url: 'b', verdict: 'miss-direct' as StoreVerdict },
      { url: 'c', verdict: 'miss' },
    ])
    expect(report.counts.miss).toBe(3)
    expect(Object.values(report.counts).reduce((sum, n) => sum + n, 0)).toBe(3)
  })
})
