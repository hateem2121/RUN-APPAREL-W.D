import { SECURITY_TXT } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { TRAINING_ONLY_UAS } from '../htmlLimitedBots.mjs'
import { REDIRECT_HEADERS, TARGETS, evaluate } from '../../../scripts/public-security-probe.mjs'
import { NONCED_PAGE_CACHE_CONTROL, newNonce, withNonce } from '../cspNonce.mjs'
import { PUBLIC_PAGE_CSP, PUBLIC_PAGE_SOURCES, RU_PAGE_SOURCES } from '../publicViewerHeaders.mjs'

/**
 * The public-side security probe (decided 2026-09-18, live from the merge that deploys it):
 * security.txt on every host, and the headers the Cloudflare rule adds to the www./cms.
 * redirects. Every FAIL branch below is a planted fault the probe must catch.
 *
 * FI-07/FI-13/FI-15 (three new `kind`s, added later): live robots.txt parity, host
 * redirects/rewrites, and the Search Console DNS-verification proxy.
 */
type Observation = {
  name: string
  kind:
    | 'security-txt'
    | 'redirect'
    | 'page-csp'
    | 'admin-csp'
    | 'robots-txt-parity'
    | 'host-redirect'
    | 'dns-txt'
  status?: number
  expectStatus?: number
  expectLocation?: string
  bodyContains?: string
  contentType?: string
  body?: string
  location?: string | null
  headers?: Record<string, string>
  records?: string[][]
  error?: string
}

const NOW = new Date('2026-09-18T12:00:00Z')

const txt = (over: Partial<Observation> = {}): Observation => ({
  name: 'wear-run.help security.txt',
  kind: 'security-txt',
  status: 200,
  contentType: 'text/plain; charset=utf-8',
  body: SECURITY_TXT,
  ...over,
})

const redirect = (over: Partial<Observation> = {}): Observation => ({
  name: 'www. redirect',
  kind: 'redirect',
  status: 308,
  headers: Object.fromEntries(REDIRECT_HEADERS.map((name: string) => [name, 'x'])),
  ...over,
})

describe('evaluate', () => {
  it('passes the shared text and a redirect carrying every header', () => {
    const result = evaluate([txt(), redirect()], NOW)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it.each<[string, Partial<Observation>, string]>([
    ['a missing security.txt (strict, after a deploy)', { status: 404 }, 'expected 200'],
    [
      'an HTML page where the text should be',
      { contentType: 'text/html; charset=utf-8' },
      'content-type',
    ],
    ['plain text without the UTF-8 charset', { contentType: 'text/plain' }, 'content-type'],
    ['a stale copy', { body: SECURITY_TXT.replace('Preferred-Languages: en\n', '') }, 'differs'],
  ])('FAILS %s', (_label, over, expected) => {
    const result = evaluate([txt(over)], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain(expected)
  })

  it('FAILS a file 30 days before it expires — the renewal warning', () => {
    const lateAugust = new Date('2027-08-15T00:00:00Z')
    const result = evaluate([txt()], lateAugust)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('renew')
  })

  it('FAILS an expired file', () => {
    expect(evaluate([txt()], new Date('2027-09-02T00:00:00Z')).failures[0]).toContain('expired')
  })

  it('FAILS a redirect missing a header, naming it', () => {
    const headers = Object.fromEntries(
      REDIRECT_HEADERS.filter((name: string) => name !== 'x-frame-options').map((name: string) => [
        name,
        'x',
      ]),
    )
    const result = evaluate([redirect({ headers })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('x-frame-options')
  })

  it('FAILS a www./cms. answer that is not a redirect at all', () => {
    expect(evaluate([redirect({ status: 200 })], NOW).failures[0]).toContain('expected a redirect')
  })

  it.each([403, 429, 503])('treats HTTP %s as inconclusive, not an outage', (status) => {
    const result = evaluate([txt({ status }), redirect({ status })], NOW)
    expect(result.ok).toBe(true)
    expect(result.inconclusive).toHaveLength(2)
  })

  it('treats a request that never completed as inconclusive', () => {
    const result = evaluate([txt({ status: 0, error: 'getaddrinfo ENOTFOUND' })], NOW)
    expect(result.ok).toBe(true)
    expect(result.inconclusive[0]).toContain('inconclusive')
  })

  describe('--daily', () => {
    it('a missing file is inconclusive — a merge not yet deployed must not page the owner', () => {
      const result = evaluate([txt({ status: 404 })], NOW, { daily: true })
      expect(result.ok).toBe(true)
      expect(result.inconclusive[0]).toContain('not served as a text file yet')
    })

    it("and so is the viewer's HTML app shell answering 200 — measured before the deploy", () => {
      const shell = txt({ contentType: 'text/html', body: '<!doctype html>' })
      expect(evaluate([shell], NOW, { daily: true }).ok).toBe(true)
      // …while after a deploy the same answer is a failure (the control for the line above).
      expect(evaluate([shell], NOW).ok).toBe(false)
    })

    it('but a present file that is about to expire still FAILS daily — that is its job', () => {
      const result = evaluate([txt()], new Date('2027-08-15T00:00:00Z'), { daily: true })
      expect(result.ok).toBe(false)
      expect(result.failures[0]).toContain('renew')
    })

    it('and a redirect missing its headers still FAILS daily', () => {
      expect(evaluate([redirect({ headers: {} })], NOW, { daily: true }).ok).toBe(false)
    })
  })
})

describe('TARGETS', () => {
  // dns-txt carries no `url` (a DNS lookup, not a fetch) — excluded here, and covered by
  // its own assertion below.
  const urls = (TARGETS as { url?: string; kind: string }[])
    .filter((t): t is { url: string; kind: string } => typeof t.url === 'string')
    .map((t) => new URL(t.url))

  it('checks security.txt on all eight addresses and all four redirects', () => {
    const kinds = (TARGETS as { kind: string }[]).map((t) => t.kind)
    expect(kinds.filter((k) => k === 'security-txt')).toHaveLength(8)
    expect(kinds.filter((k) => k === 'redirect')).toHaveLength(4)
    expect([...new Set(urls.map((u) => u.hostname))].sort()).toEqual([
      'catalogue.wear-run.com',
      'cms.wear-run.help',
      'profile.wear-run.com',
      'viewer.wear-run.help',
      'wear-run.com',
      'wear-run.help',
      'www.wear-run.com',
      'www.wear-run.help',
    ])
  })

  it('never carries a document code — its log is public — only fixed paths', () => {
    // The Russian twins (2026-11-15) are fixed paths too; `watches every fixed public page`
    // below holds them to the site's own list, so this pin stays on the English ones.
    const english = urls.map((u) => u.pathname).filter((path) => !/^\/ru(\/|$)/.test(path))
    expect([...new Set(english)].sort()).toEqual([
      '/',
      '/.well-known/security.txt',
      '/about',
      '/admin',
      '/api/products',
      '/careers',
      '/case-studies',
      '/community',
      '/contact',
      '/custom-activewear-manufacturer',
      '/custom-american-football-uniform-manufacturer',
      '/custom-football-kit-manufacturer',
      '/custom-hoodie-and-tracksuit-manufacturer',
      '/custom-leggings-and-sports-bra-manufacturer',
      '/custom-outerwear-manufacturer',
      '/custom-soccer-ball-manufacturer',
      '/custom-sports-accessories-manufacturer',
      '/custom-sublimation-sportswear-manufacturer',
      '/custom-teamwear-manufacturer',
      '/definitely-not-a-page',
      '/factory',
      '/faq',
      '/faq/fabrics-and-printing',
      '/faq/orders-and-samples',
      '/faq/quality-and-certifications',
      '/faq/shipping-and-importing',
      '/faq/working-with-us',
      '/glossary',
      '/guides',
      '/guides/3d-garment-reference',
      '/guides/apparel-design-software',
      '/guides/apparel-manufacturing-machinery',
      '/guides/apparel-manufacturing-technology',
      '/guides/apparel-trims',
      '/guides/aql-inspection',
      '/guides/clothing-labels',
      '/guides/cost-to-start-an-activewear-brand',
      '/guides/dyeing-and-color-matching',
      '/guides/fabric-and-garment-testing',
      '/guides/garment-cutting',
      '/guides/garment-printing-methods',
      '/guides/how-a-private-label-order-works',
      '/guides/how-soccer-balls-are-made',
      '/guides/how-to-order-team-kits',
      '/guides/how-to-vet-a-clothing-manufacturer',
      '/guides/how-we-write-our-guides',
      '/guides/minimum-order-and-samples',
      '/guides/outerwear-and-waterproof-fabrics',
      '/guides/pakistan-vs-china-vs-turkey',
      '/guides/private-label-packaging',
      '/guides/shipping-and-import-duties',
      '/guides/sportswear-compliance-by-market',
      '/guides/sportswear-fabrics-and-weights',
      '/guides/sportswear-fibers',
      '/guides/sportswear-pattern-making',
      '/guides/stitch-and-seam-types',
      '/guides/tech-pack-template',
      '/guides/what-sportswear-buyers-ask',
      '/guides/yarn-count-and-denier',
      '/inside-the-factory',
      '/journal',
      '/low-moq-sportswear-manufacturer',
      '/policies',
      '/policies/environmental',
      '/policies/equal-opportunity',
      '/policies/health-and-safety',
      '/policies/health-and-vaccination',
      '/policies/labor-rights',
      '/policies/quality',
      '/policies/workplace-conduct',
      '/press',
      '/privacy',
      '/private-label-casual-wear-manufacturer',
      '/products',
      '/robots.txt',
      '/rxps/wine',
      '/terms',
      '/videos/kaizen-360',
      '/videos/kura-360',
      '/videos/maxfly-360',
      '/videos/orbx-360',
      '/videos/orbx-how-it-is-made',
      '/videos/toro-360',
    ])
  })

  it('has exactly one robots-txt-parity, eight host-redirect and one dns-txt target', () => {
    const kinds = (TARGETS as { kind: string }[]).map((t) => t.kind)
    expect(kinds.filter((k) => k === 'robots-txt-parity')).toHaveLength(1)
    // Four until the domain move (2026-09-28) added the two old site addresses and the
    // printed QR tag; eight since the plain /factory forward (2026-10-10).
    expect(kinds.filter((k) => k === 'host-redirect')).toHaveLength(8)
    expect(kinds.filter((k) => k === 'dns-txt')).toHaveLength(1)
  })

  it('the dns-txt target names a host and carries no url', () => {
    const dns = (TARGETS as { kind: string; url?: string; dnsHost?: string }[]).find(
      (t) => t.kind === 'dns-txt',
    )
    expect(dns?.dnsHost).toBe('wear-run.help')
    expect(dns?.url).toBeUndefined()
  })
})

/*
 * The script guard, seen from outside (SE-04, decided 2026-09-18, live from the merge that
 * deploys it). apps/cms/worker.mjs gives every public page a per-request nonce. These are the
 * planted faults a live check must name: the guard fell open, an edge feature injected a
 * script, a cached page reused a nonce, or the admin's policy was touched.
 */
const N1 = 'AAAAAAAAAAAAAAAAAAAAAA=='
const N2 = 'BBBBBBBBBBBBBBBBBBBBBB=='
// The policy the guard REALLY sends (apps/cms/cspNonce.mjs), never a hand-typed copy: a change to
// the nonce's format or the policy's shape then fails here, before a deploy, instead of failing
// every post-deploy run (independent review, 2026-09-22).
const NONCED = (n: string) => withNonce(PUBLIC_PAGE_CSP, n) as string
const FALLBACK = PUBLIC_PAGE_CSP
const HTML = (n: string) =>
  `<html><head><script nonce="${n}">(self.__next_f=self.__next_f||[]).push([0])</script>` +
  `<script src="/_next/static/chunks/a.js" nonce="${n}" async=""></script></head></html>`
// The cache rule the guard REALLY sends since polish X13 (2026-10-04), from the same source.
const PAGE_CACHE = NONCED_PAGE_CACHE_CONTROL
// Next's rule before X13: still what production sends between a merge and its deploy.
const NEXT_NO_STORE = 'private, no-cache, no-store, max-age=0, must-revalidate'

const pageCsp = (over: Partial<Observation> = {}): Observation => ({
  name: 'site /',
  kind: 'page-csp',
  status: 200,
  headers: { 'content-security-policy': NONCED(N1), 'cache-control': PAGE_CACHE },
  body: HTML(N1),
  ...over,
})
const adminCsp = (over: Partial<Observation> = {}): Observation => ({
  name: 'admin policy',
  kind: 'admin-csp',
  status: 200,
  headers: { 'content-security-policy': "frame-ancestors 'none'" },
  ...over,
})

describe('the script guard, seen from outside (SE-04)', () => {
  it('passes nonced pages with distinct nonces, and an unchanged admin policy', () => {
    const second = pageCsp({
      name: 'site / again',
      headers: { 'content-security-policy': NONCED(N2), 'cache-control': PAGE_CACHE },
      body: HTML(N2),
    })
    const result = evaluate([pageCsp(), second, adminCsp()], NOW)
    expect(result.failures).toEqual([])
    expect(result.ok).toBe(true)
  })

  it.each<[string, Partial<Observation>, string]>([
    [
      'the fallback policy (the guard fell open)',
      { headers: { 'content-security-policy': FALLBACK, 'cache-control': PAGE_CACHE } },
      "'unsafe-inline'",
    ],
    [
      'a policy with no nonce',
      { headers: { 'content-security-policy': "script-src 'self'", 'cache-control': PAGE_CACHE } },
      'no nonce',
    ],
    [
      'a script without this nonce (an edge injection)',
      { body: HTML(N1).replace('</head>', '<script>injected()</script></head>') },
      'without',
    ],
    // The three below all PASSED until 2026-09-22. A page with nothing to inspect has no
    // <script> lacking the nonce, so the check measured nothing and reported ok.
    [
      'a page cut off mid-stream (an error once the rewriter had started)',
      { body: HTML(N1).slice(0, 60) },
      'cut off',
    ],
    [
      'a page compressed twice, so only bytes arrive (measured in workerd, 2026-09-22)',
      { body: '\u001f\u008b\u0008\u0000\u0000\u0000\u0000\u0000\u0000\u0003' },
      'cut off',
    ],
    [
      'a page with no <script> at all',
      { body: '<html><head></head><body><p>hello</p></body></html>' },
      'no <script>',
    ],
    [
      'a cacheable page',
      {
        headers: { 'content-security-policy': NONCED(N1), 'cache-control': 'public, max-age=60' },
      },
      'cacheable',
    ],
    [
      'a page a shared cache may keep, though marked private elsewhere',
      {
        headers: {
          'content-security-policy': NONCED(N1),
          'cache-control': 'private, no-cache, s-maxage=60',
        },
      },
      'cacheable',
    ],
    [
      'a page the browser may reuse for ten minutes without asking',
      {
        headers: { 'content-security-policy': NONCED(N1), 'cache-control': 'private, max-age=600' },
      },
      'cacheable',
    ],
    [
      'a page with no cache rule at all',
      { headers: { 'content-security-policy': NONCED(N1) } },
      'cacheable',
    ],
    ['the wrong status', { status: 500 }, 'expected 200'],
  ])('FAILS %s', (_label, over, expected) => {
    const result = evaluate([pageCsp(over)], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain(expected)
  })

  // Between the merge and the deploy (~15 minutes) production still sends Next's own rule.
  it("still passes Next's `no-store`, so a run before the X13 deploy is not a false alarm", () => {
    const old = pageCsp({
      headers: { 'content-security-policy': NONCED(N1), 'cache-control': NEXT_NO_STORE },
    })
    expect(evaluate([old], NOW).failures).toEqual([])
  })

  it("recognises the guard's own nonces: two fresh ones, on the real policy", () => {
    const page = (name: string, n: string) =>
      pageCsp({
        name,
        headers: { 'content-security-policy': NONCED(n), 'cache-control': PAGE_CACHE },
        body: HTML(n),
      })
    const result = evaluate([page('site /', newNonce()), page('site / again', newNonce())], NOW)
    expect(result.failures).toEqual([])
  })

  it('notes, never fails, a home page the shared page store did not answer', () => {
    const again = (timing?: string) =>
      pageCsp({
        name: 'site / again',
        headers: {
          'content-security-policy': NONCED(N1),
          'cache-control': PAGE_CACHE,
          ...(timing ? { 'server-timing': timing } : {}),
        },
        body: HTML(N1),
      })
    for (const timing of ['page-cache;desc="miss"', 'page-cache;desc="skip"', undefined]) {
      const result = evaluate([again(timing)], NOW)
      expect(result.failures, String(timing)).toEqual([])
      expect(result.inconclusive.join(' '), String(timing)).toContain('shared page store')
    }
    const hit = evaluate([again('page-cache;desc="hit"')], NOW)
    expect(hit.inconclusive.join(' ')).not.toContain('shared page store')
  })

  it('FAILS a nonce served twice (a cached page)', () => {
    const result = evaluate([pageCsp(), pageCsp({ name: 'site / again' })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('twice')
  })

  it('expects a 404 where a target says so', () => {
    expect(evaluate([pageCsp({ name: 'site 404', status: 404, expectStatus: 404 })], NOW).ok).toBe(
      true,
    )
  })

  it('FAILS a changed admin policy', () => {
    const result = evaluate([adminCsp({ headers: { 'content-security-policy': NONCED(N1) } })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('admin policy changed')
  })

  it('a runner 403 on a page is inconclusive, never a failure', () => {
    const result = evaluate([pageCsp({ status: 403 })], NOW)
    expect(result.ok).toBe(true)
    expect(result.inconclusive).toHaveLength(1)
  })

  it('watches every page type, / twice, and the admin', () => {
    const targets = TARGETS as { kind: string; url: string }[]
    const pages = targets.filter((t) => t.kind === 'page-csp')
    const paths = pages.map((t) => new URL(t.url).pathname)
    // Every Russian page is watched too (2026-11-15), exactly the site's list of them.
    expect(paths.filter((path) => /^\/ru(\/|$)/.test(path)).sort()).toEqual(
      [...(RU_PAGE_SOURCES as string[])].sort(),
    )
    expect(paths.filter((path) => !/^\/ru(\/|$)/.test(path)).sort()).toEqual(
      [
        '/',
        '/',
        '/contact',
        '/custom-activewear-manufacturer',
        '/custom-american-football-uniform-manufacturer',
        '/custom-football-kit-manufacturer',
        '/custom-hoodie-and-tracksuit-manufacturer',
        '/custom-leggings-and-sports-bra-manufacturer',
        '/custom-outerwear-manufacturer',
        '/custom-soccer-ball-manufacturer',
        '/custom-sports-accessories-manufacturer',
        '/custom-sublimation-sportswear-manufacturer',
        '/custom-teamwear-manufacturer',
        '/low-moq-sportswear-manufacturer',
        '/definitely-not-a-page',
        '/guides',
        '/guides/3d-garment-reference',
        '/guides/garment-printing-methods',
        '/guides/how-a-private-label-order-works',
        '/guides/minimum-order-and-samples',
        '/guides/private-label-packaging',
        '/guides/shipping-and-import-duties',
        '/guides/sportswear-fabrics-and-weights',
        // The cost and country guides, live since #152 (2026-10-08), probed since 2026-10-24.
        '/guides/cost-to-start-an-activewear-brand',
        '/guides/pakistan-vs-china-vs-turkey',
        // Wave 1 of the buyer library (owner's approval, 2026-11-05).
        '/guides/how-soccer-balls-are-made',
        '/guides/how-we-write-our-guides',
        // Waves 2 to 12 of the buyer library (owner approved every word, 2026-11-06).
        '/guides/how-to-vet-a-clothing-manufacturer',
        '/guides/clothing-labels',
        '/guides/apparel-trims',
        '/guides/sportswear-fibers',
        '/guides/yarn-count-and-denier',
        '/guides/sportswear-pattern-making',
        '/guides/stitch-and-seam-types',
        '/guides/outerwear-and-waterproof-fabrics',
        '/guides/dyeing-and-color-matching',
        '/guides/garment-cutting',
        '/guides/sportswear-compliance-by-market',
        '/guides/apparel-manufacturing-machinery',
        '/guides/apparel-design-software',
        '/guides/how-to-order-team-kits',
        '/guides/apparel-manufacturing-technology',
        '/guides/tech-pack-template',
        '/guides/aql-inspection',
        '/guides/fabric-and-garment-testing',
        '/guides/what-sportswear-buyers-ask',
        // The company pages, added after #141 went live (2026-10-07).
        '/policies',
        '/policies/workplace-conduct',
        '/policies/health-and-safety',
        '/policies/health-and-vaccination',
        '/policies/equal-opportunity',
        '/policies/labor-rights',
        '/policies/quality',
        '/policies/environmental',
        '/careers',
        '/community',
        // The Learn pages, the CMS hubs and press, with the PR that makes them (2026-10-07).
        '/faq',
        '/faq/orders-and-samples',
        '/faq/quality-and-certifications',
        '/faq/shipping-and-importing',
        '/faq/fabrics-and-printing',
        '/faq/working-with-us',
        '/glossary',
        '/journal',
        '/case-studies',
        '/press',
        // The about and factory pages, after #154 went live (2026-10-10).
        '/about',
        '/inside-the-factory',
        '/privacy',
        '/private-label-casual-wear-manufacturer',
        '/products',
        '/terms',
        // The soccer balls' film watch pages (2026-12-11).
        '/videos/kaizen-360',
        '/videos/maxfly-360',
        '/videos/kura-360',
        '/videos/orbx-360',
        '/videos/toro-360',
        '/videos/orbx-how-it-is-made',
      ].sort(),
    )
    expect(targets.filter((t) => t.kind === 'admin-csp')).toHaveLength(1)
  })

  // The two lists above were copied from the probe, so they agreed with it while the cost and
  // country guides went unprobed for sixteen days (#152, 2026-10-08 → 2026-10-24). This one reads
  // the site's own list instead: PUBLIC_PAGE_SOURCES is what gives every public page its policy,
  // so a page on it that the probe skips is a page whose script guard nobody watches live.
  // `:slug` entries are patterns, not addresses, and are left out.
  it('watches every fixed public page the site serves (PUBLIC_PAGE_SOURCES)', () => {
    const probed = new Set(
      (TARGETS as { kind: string; url: string }[])
        .filter((t) => t.kind === 'page-csp')
        .map((t) => new URL(t.url).pathname),
    )
    const fixed = (PUBLIC_PAGE_SOURCES as string[]).filter((path) => !path.includes(':'))
    expect(fixed.filter((path) => !probed.has(path))).toEqual([])
  })
})

/** A robots.txt with the wildcard group, Google-Extended, a refused group naming exactly TRAINING_ONLY_UAS, and the training token (D56). */
const LIVE_ROBOTS_TXT = [
  '# What may be done with this content: search=yes, ai-input=yes, ai-train=no',
  '',
  'User-agent: *',
  'Content-Signal: search=yes, ai-input=yes, ai-train=no',
  'Allow: /',
  'Disallow: /admin',
  '',
  'User-agent: Google-Extended',
  'Content-Signal: search=yes, ai-input=yes, ai-train=no',
  'Allow: /',
  '',
  ...TRAINING_ONLY_UAS.map((agent) => `User-agent: ${agent}`),
  'Content-Signal: search=yes, ai-input=yes, ai-train=no',
  'Disallow: /',
  '',
  'User-agent: __usage_ai-training',
  'Content-Signal: search=yes, ai-input=yes, ai-train=no',
  'Disallow: /',
  '',
  'Sitemap: https://viewer.wear-run.help/sitemap.xml',
  'Sitemap: https://wear-run.help/sitemap.xml',
].join('\n')

const robotsParity = (over: Partial<Observation> = {}): Observation => ({
  name: 'viewer robots.txt parity',
  kind: 'robots-txt-parity',
  status: 200,
  body: LIVE_ROBOTS_TXT,
  ...over,
})

describe('evaluate — robots-txt-parity (FI-07)', () => {
  it('passes when the live refused-agent set matches TRAINING_ONLY_UAS exactly', () => {
    const result = evaluate([robotsParity()], NOW)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('FAILS and names the agent when the live file drops one crawler from the refused group', () => {
    const dropped = TRAINING_ONLY_UAS[0]
    if (!dropped) throw new Error('TRAINING_ONLY_UAS is empty')
    const missingOne = LIVE_ROBOTS_TXT.split('\n')
      .filter((line) => line !== `User-agent: ${dropped}`)
      .join('\n')
    const result = evaluate([robotsParity({ body: missingOne })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]?.toLowerCase()).toContain(dropped.toLowerCase())
    expect(result.failures[0]).toContain('missing')
  })

  /*
   * D56 (2026-12-09): the token's group also says `Disallow: /`. The probe used to take the FIRST
   * group with that line as "the refused one", so a file that wrote the token first compared the
   * seven crawlers against the token alone and failed on a correct file (planted: this test failed
   * before the probe skipped the token's group).
   */
  it('passes whichever of the two refusing groups the file writes first', () => {
    const tokenGroup = [
      'User-agent: __usage_ai-training',
      'Content-Signal: search=yes, ai-input=yes, ai-train=no',
      'Disallow: /',
      '',
    ].join('\n')
    const tokenFirst = LIVE_ROBOTS_TXT.replace(tokenGroup, '').replace(
      'User-agent: GPTBot',
      `${tokenGroup}\nUser-agent: GPTBot`,
    )
    expect(tokenFirst.indexOf('__usage_ai-training')).toBeLessThan(tokenFirst.indexOf('GPTBot'))
    const result = evaluate([robotsParity({ body: tokenFirst })], NOW)
    expect(result.failures).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('FAILS a missing robots.txt', () => {
    const result = evaluate([robotsParity({ status: 404, body: '' })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('404')
  })
})

const hostRedirect = (over: Partial<Observation> = {}): Observation => ({
  name: 'www. -> apex (host-rule)',
  kind: 'host-redirect',
  status: 308,
  location: 'https://wear-run.help/',
  expectStatus: 308,
  expectLocation: 'https://wear-run.help/',
  ...over,
})

describe('evaluate — host-redirect (FI-13)', () => {
  it('passes a redirect landing exactly on the expected Location', () => {
    const result = evaluate([hostRedirect()], NOW)
    expect(result.ok).toBe(true)
  })

  it('FAILS when the redirect lands on the wrong host, quoting both', () => {
    const result = evaluate([hostRedirect({ location: 'https://evil.example/' })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('https://wear-run.help/')
    expect(result.failures[0]).toContain('https://evil.example/')
  })

  it('FAILS when the status is not the expected redirect code', () => {
    const result = evaluate([hostRedirect({ status: 200, location: null })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('expected 308')
  })

  it('passes the branded-404 shape for /admin and /api/products', () => {
    const admin = hostRedirect({
      name: 'apex /admin',
      status: 404,
      location: undefined,
      expectStatus: 404,
      expectLocation: undefined,
      bodyContains: 'Page not found',
      body: '<title>Page not found</title>',
    })
    const result = evaluate([admin], NOW)
    expect(result.ok).toBe(true)
  })

  it('FAILS if /admin ever answers with the REAL admin instead of the branded 404', () => {
    const realAdmin = hostRedirect({
      name: 'apex /admin',
      status: 200,
      location: undefined,
      expectStatus: 404,
      expectLocation: undefined,
      bodyContains: 'Page not found',
      body: '<title>Payload</title>',
    })
    const result = evaluate([realAdmin], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('expected 404')
  })
})

const dnsTxt = (over: Partial<Observation> = {}): Observation => ({
  name: 'wear-run.help Search Console TXT',
  kind: 'dns-txt',
  records: [['google-site-verification=dABAEJo4KK_bnB9mLi-anK5Uv7kd9I20tQeEiRu2tE8']],
  ...over,
})

describe('evaluate — dns-txt (FI-15)', () => {
  it('passes when a non-empty google-site-verification TXT record exists', () => {
    const result = evaluate([dnsTxt()], NOW)
    expect(result.ok).toBe(true)
  })

  it('FAILS when no TXT record starts with google-site-verification=', () => {
    const result = evaluate([dnsTxt({ records: [['v=spf1 include:_spf.example.com ~all']] })], NOW)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('google-site-verification')
  })

  it('FAILS on an empty verification value, not just a missing record', () => {
    const result = evaluate([dnsTxt({ records: [['google-site-verification=']] })], NOW)
    expect(result.ok).toBe(false)
  })

  it('reads a DNS lookup error as inconclusive, never a failure', () => {
    const result = evaluate([dnsTxt({ records: undefined, error: 'ENOTFOUND' })], NOW)
    expect(result.ok).toBe(true)
    expect(result.inconclusive[0]).toContain('ENOTFOUND')
  })

  it('joins a TXT record split across multiple strings before matching (DNS wire format)', () => {
    // A long TXT value can arrive as several <255-byte strings that must be concatenated,
    // not compared piecewise — resolveTxt() already returns them this way.
    const result = evaluate(
      [
        dnsTxt({
          records: [['google-site-verification=', 'dABAEJo4KK_bnB9mLi-anK5Uv7kd9I20tQeEiRu2tE8']],
        }),
      ],
      NOW,
    )
    expect(result.ok).toBe(true)
  })
})
