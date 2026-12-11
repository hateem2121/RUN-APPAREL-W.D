import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DOCUMENT_HOSTS, RETIRED_PATH_NAMES } from '../../../infra/apex-404/documents.js'
import { CLEANUP_CRON, WEEKLY_CRON } from '../../../infra/apex-404/weekly.js'
import { escapeRegExp } from '../regexEscape.mjs'

/**
 * Invariants across all four wrangler configs.
 *
 * These exist because two of them were violated silently and neither was visible
 * from any single file — you only see it by putting the four side by side.
 *
 *   1. `apps/viewer` was the ONLY Worker without an `observability` block, and it is
 *      the only public-facing one. Its logs went nowhere queryable until 2026-08-30.
 *   2. `apps/cms` was the only Worker with `workers_dev: true`, which is a second,
 *      unprotected hostname outside the wear-run.help zone — no WAF, no bot
 *      protection, no rate limiting, no analytics. CLOSED 2026-08-31.
 *
 * ⚠️ TEST 2 WAS WRITTEN TO FAIL WHEN THE CUTOVER LANDED, and it did. Its own failure
 * message said to DELETE it. That advice is declined deliberately: deleting it also
 * deletes the only thing stopping the NEXT Worker from turning workers.dev back on —
 * a case the same message calls out as "do not". The assertion is INVERTED instead,
 * which is strictly stronger than what it replaced: it pinned one exception, this
 * permits none. Audit 2026-08-30 PM, findings L1-01, L4-01, L5-02, L18-04.
 */
const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')

const CONFIGS = [
  'apps/viewer/wrangler.jsonc',
  'apps/cms/wrangler.jsonc',
  'apps/shrink/wrangler.jsonc',
  'infra/apex-404/wrangler.jsonc',
] as const

const read = (rel: string) => readFileSync(join(REPO_ROOT, rel), 'utf8')

/** Strip `//` comments so a rule quoted in prose is not mistaken for the setting. */
const settings = (source: string) =>
  source
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')

describe('wrangler config invariants', () => {
  it.each(CONFIGS)('%s declares observability', (config) => {
    expect(
      settings(read(config)),
      `${config} has no "observability" block. Its console output and uncaught ` +
        'exceptions go nowhere queryable, and the gap is invisible unless the four ' +
        'configs are compared.',
    ).toContain('"observability"')
  })

  it('no Worker exposes a workers.dev hostname', () => {
    const exposed = CONFIGS.filter((config) => /"workers_dev":\s*true/.test(settings(read(config))))

    expect(
      exposed,
      'A Worker exposes workers.dev. That is a second public hostname OUTSIDE the ' +
        'wear-run.help zone, so no WAF rule, rate limit, cache rule or analytics ' +
        'applies to it — and for apps/cms it also published the /admin login there.\n\n' +
        'apps/cms carried this until 2026-08-31 as the last step of the API cutover. ' +
        'It is closed. There is no longer an approved exception, and adding one means ' +
        'accepting an unprotected door, not just a convenience URL.',
    ).toEqual([])
  })

  it('the workers.dev check can actually fail (negative control)', () => {
    // The assertion above passes when every config is correct, which is also what it
    // would do if `settings()` silently returned nothing. Feed it a config that DOES
    // expose workers.dev and require the detector to fire.
    const exposing = '{\n  "name": "x",\n  "workers_dev": true\n}'
    const commented = '{\n  "name": "x",\n  // "workers_dev": true\n}'
    expect(/"workers_dev":\s*true/.test(settings(exposing))).toBe(true)
    expect(/"workers_dev":\s*true/.test(settings(commented))).toBe(false)
  })

  it.each(CONFIGS)('%s disables per-version preview URLs', (config) => {
    // Preview URLs are a third public hostname per deployed version. Every config
    // already sets this; the assertion stops a new one from omitting it.
    expect(settings(read(config))).toMatch(/"preview_urls":\s*false/)
  })
})

/**
 * The apex caching fix spans a config file and the Worker's source, and neither half
 * works alone. Nothing else connects them.
 *
 *   wrangler.jsonc   must enable Workers Caching, at a compatibility_date >= 2026-07-06
 *   infra/apex-404   must return a whole 200 and never its own 206
 *
 * Cloudflare does not store a 206 produced by a Worker, so range handling in the Worker
 * makes `cache.enabled` do nothing — silently. That is the state both PDFs were in until
 * 2026-08-30: no `cf-cache-status` at all, ~1.0-1.8 s to first byte.
 *
 * ⚠️ EVERY FILE, NOT JUST index.js (2026-09-11). The Worker became five modules for the
 * private document links; a 206 or a forwarded Range in any of them breaks the cache the
 * same way, and a check reading only index.js would pass.
 */
describe('apex Workers Caching', () => {
  const config = read('infra/apex-404/wrangler.jsonc')
  const sources = readdirSync(join(REPO_ROOT, 'infra', 'apex-404'))
    .filter((file) => file.endsWith('.js'))
    .map((file) => ({ file, text: read(`infra/apex-404/${file}`) }))

  /**
   * The `"cache": {...}` block's trimmed inner text, or null when the config has
   * none. Shared by the assertion below and its negative control, in the pattern of
   * the `patterns` helper in `describe('the apex route split (2026-09-06)', ...)`
   * further down this file — a control that re-types the regex only proves a COPY
   * of the check can fail (re-review, New Breakage, 2026-09-15).
   */
  const cacheBlock = (source: string): string | null => {
    const match = /"cache":\s*\{([^}]*)\}/.exec(source)
    return match ? match[1]!.replace(/\s+/g, ' ').trim() : null
  }

  it('reads every Worker module, not just one', () => {
    expect(sources.map((s) => s.file).sort()).toEqual([
      'checks.js',
      'codes.js',
      'documents.js',
      'guessCounter.js',
      'health.js',
      'index.js',
      'manifest.js',
      'page.js',
      'visitorAgent.js',
      'visits.js',
      'weekly.js',
    ])
  })

  /**
   * The block must be EXACTLY `{ "enabled": true }`. A regex anchored only on
   * `"enabled": true` still passes if a second flag such as
   * `"cross_version_cache": true` is added beside it — and that flag removes the
   * Worker version from the cache key, so revoking a leaked code and deploying a new
   * one would stop invalidating what is already cached under the old version.
   */
  it('the cache block is exactly { "enabled": true } — no other flag', () => {
    const inside = cacheBlock(settings(config))
    expect(inside, 'no "cache" block found').not.toBeNull()
    expect(
      inside,
      'cache must be exactly { "enabled": true }. A second flag such as ' +
        '"cross_version_cache": true removes the version from the cache key, so ' +
        "revoking a link's code would stop invalidating cached responses.",
    ).toBe('"enabled": true')
  })

  it('the cache-block check can actually fail (negative control)', () => {
    const inside = cacheBlock('{ "cache": { "enabled": true, "cross_version_cache": true } }')
    expect(inside).not.toBe('"enabled": true')
  })

  it('sits at or above the compatibility_date the feature requires', () => {
    const date = settings(config).match(/"compatibility_date":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1]
    expect(date, 'no compatibility_date found').toBeDefined()
    expect(String(date) >= '2026-07-06').toBe(true)
  })

  it('no module returns its own 206 — that would make the cache inert', () => {
    for (const { file, text } of sources) {
      expect(text, `${file} builds a 206; Cloudflare will not store it`).not.toMatch(
        /status:\s*206|status\s*=\s*206/,
      )
      expect(text, file).not.toContain('content-range')
    }
  })

  it('no module forwards the client Range to R2 — the edge slices', () => {
    for (const { file, text } of sources) {
      expect(text, file).not.toMatch(/range:\s*request\.headers/)
    }
  })
})

/**
 * The marketing site lives on the apex, and the PDFs keep their two paths.
 *
 * Cloudflare hands a request to the MOST SPECIFIC matching route, so the CMS Worker can
 * hold `wear-run.help/*` while the PDF Worker holds `wear-run.help/catalogue*` and the
 * PDFs never notice the site arriving. A route pattern belongs to ONE Worker at a time —
 * which is why ci.yml deploys the PDF Worker before the CMS Worker (see the deploy job).
 *
 * ⚠️ A WILDCARD RESTORED TO THE PDF WORKER TAKES THE SITE DOWN, and a wildcard removed
 * from the CMS Worker does the same. Both are one-line edits that read as tidying.
 */
describe('the apex route split (2026-09-06)', () => {
  const cms = settings(read('apps/cms/wrangler.jsonc'))
  const apex = settings(read('infra/apex-404/wrangler.jsonc'))
  const patterns = (source: string) =>
    [...source.matchAll(/"pattern":\s*"([^"]+)"/g)].map((m) => m[1]).sort()

  it('the CMS Worker holds the custom domains AND both old-site wildcards', () => {
    expect(patterns(cms)).toEqual([
      'cms.wear-run.help',
      'wear-run.com',
      'wear-run.help/*',
      'www.wear-run.com',
      'www.wear-run.help/*',
    ])
    expect(cms).toMatch(/"pattern":\s*"wear-run\.help\/\*",\s*"zone_name":\s*"wear-run\.help"/)
    expect(cms).toMatch(/"pattern":\s*"www\.wear-run\.help\/\*",\s*"zone_name":\s*"wear-run\.help"/)
  })

  /**
   * ⚠️ THE DOMAIN MOVE (2026-09-28) TOOK wear-run.com's FRONT DOOR, AND ONLY THAT.
   * The owner handed the bare domain and www. over from the email-signature project's
   * Worker (run-domain-edge). CI's `wrangler deploy` takes any custom domain listed here
   * from whichever Worker holds it, without asking (see the note below), so go., assets.
   * and mta-sts. — still that project's, and its mail runs through mta-sts. — must never
   * appear in this file.
   */
  it('the CMS Worker names exactly the two wear-run.com hosts the owner handed over', () => {
    // `customDomains` is declared further down this describe; the callback runs after it.
    expect(customDomains(cms).filter((host) => (host ?? '').endsWith('wear-run.com'))).toEqual([
      'wear-run.com',
      'www.wear-run.com',
    ])
    expect(patterns(cms).filter((p) => /(^|\.)wear-run\.com(\/|$)/.test(p ?? ''))).toEqual([
      'wear-run.com',
      'www.wear-run.com',
    ])
  })

  /**
   * Decided 2026-09-11, live from the merge that deploys it: the PDFs move to their own
   * hostnames behind a code — and, decided 2026-09-17, to the same two hostnames on
   * wear-run.com. The four apex routes stay ONLY so the old addresses answer
   * "no longer active" (410) instead of
   * the site's 404. ⚠️ The two custom domains must be created by the same deploy that
   * ships the new code: attached to the old code, `catalogue.wear-run.help/catalogue`
   * would have served the PDF.
   */
  it('the PDF Worker holds the two private hosts and the four retired paths, and no wildcard', () => {
    expect(patterns(apex)).toEqual([
      'catalogue.wear-run.com',
      'profile.wear-run.com',
      'wear-run.help/catalogue*',
      'wear-run.help/profile*',
      'www.wear-run.help/catalogue*',
      'www.wear-run.help/profile*',
    ])
    for (const host of DOCUMENT_HOSTS) {
      expect(apex).toMatch(
        new RegExp(`"pattern":\\s*"${escapeRegExp(host)}",\\s*"custom_domain":\\s*true`),
      )
    }
    expect(patterns(apex).some((p) => p?.endsWith('/*'))).toBe(false)
  })

  /**
   * Decided 2026-09-17, live from the merge that deploys it: each document also opens on
   * wear-run.com. The domains attached here and the hosts the Worker answers for must be
   * ONE list — a host attached but not served answers "Not found.", a host served but not
   * attached is unreachable, and neither shows up in any other test.
   */
  const customDomains = (source: string) =>
    [...source.matchAll(/"pattern":\s*"([^"]+)",\s*"custom_domain":\s*true/g)]
      .map((m) => m[1])
      .sort()

  /**
   * RETIRED 2026-12-01 (owner's choice, asked with the measured visits): the documents open
   * on catalogue./profile.wear-run.com only. In the 30 days before, real browsers opened a
   * .help link on about three days, against most days for the .com pair, so the owner chose
   * that an old .help link stops opening rather than forwarding. Re-adding either name here
   * would attach it again on the next deploy, serving the private documents on an address
   * nobody watches any more (the monitors and the weekly SC-7 check moved to .com on 30 Nov).
   */
  const RETIRED_DOCUMENT_HOSTS = ['catalogue.wear-run.help', 'profile.wear-run.help']

  it('the retired .help document hosts are neither attached nor served', () => {
    for (const host of RETIRED_DOCUMENT_HOSTS) {
      expect(patterns(apex)).not.toContain(host)
      expect(DOCUMENT_HOSTS).not.toContain(host)
    }
  })

  it('the custom domains are exactly the hosts documents.js serves', () => {
    expect(customDomains(apex)).toEqual([...DOCUMENT_HOSTS].sort())
  })

  /**
   * ⚠️ wear-run.com IS SHARED with the separate email-signature project (Worker
   * run-domain-edge), which holds its apex, www., go., assets. and mta-sts. In CI
   * `wrangler deploy` runs without a terminal, so wrangler 4.122.0 sets
   * `override_existing_origin` AND `override_existing_dns_record` — a hostname listed in
   * this file is silently TAKEN from whichever Worker had it, and that project's mail
   * infrastructure would stop answering. Only the two document hosts may ever appear.
   */
  const onWearRunCom = (source: string) =>
    patterns(source).filter((p) => /(^|\.)wear-run\.com(\/|$)/.test(p ?? ''))

  it('names no other wear-run.com hostname, because CI would take it from its owner', () => {
    expect(onWearRunCom(apex)).toEqual(['catalogue.wear-run.com', 'profile.wear-run.com'])
  })

  it('the drift and wear-run.com readers can actually fail (negative control)', () => {
    const taken =
      '{ "routes": [{ "pattern": "mta-sts.wear-run.com", "custom_domain": true }, { "pattern": "wear-run.com/*" }, { "pattern": "wear-run.help/catalogue*" }] }'
    expect(onWearRunCom(taken)).toEqual(['mta-sts.wear-run.com', 'wear-run.com/*'])
    expect(customDomains(taken)).toEqual(['mta-sts.wear-run.com'])
  })

  it('the pattern reader can actually fail (negative control)', () => {
    expect(patterns('{ "routes": [{ "pattern": "a/*" }, { "pattern": "b" }] }')).toEqual([
      'a/*',
      'b',
    ])
    expect(patterns('{ "routes": [] }')).toEqual([])
  })

  /**
   * The word rule (index.js) refuses a code shaped like a retired path name — because
   * these routes match ANY suffix, not just literally `/catalogue` or `/profile` — so
   * the two lists have to name the same words or they drift apart silently: a route
   * renamed here without updating `RETIRED_PATH_NAMES` would leave the Worker checking
   * against a word nothing actually retires, review Important 1, 2026-09-15.
   */
  it("the retired routes' path prefixes are exactly the exported retired path names", () => {
    const prefixes = patterns(apex)
      .map((p) => p ?? '')
      .filter((p) => p.includes('/'))
      .map((p) => p.split('/')[1]!.replace(/\*$/, ''))
    expect([...new Set(prefixes)].sort()).toEqual([...RETIRED_PATH_NAMES].sort())
  })
})

/**
 * The documents Worker's visit records (owner decisions D27–D30, 2026-09-15).
 *
 * ⚠️ ONE DATABASE, TWO CONFIGS. The Worker writes into the CMS's own database, whose tables
 * the CMS's migrations create. An id that differs from the CMS's would send every visit to a
 * database with no such tables, and each write would fail into a log line nobody reads.
 * The crons must be exactly the two weekly.js tells apart, because it sends the weekly email
 * for ANY other string.
 */
describe('the documents Worker records visits', () => {
  const apex = JSON.parse(settings(read('infra/apex-404/wrangler.jsonc'))) as {
    d1_databases?: { binding?: string; database_name?: string; database_id?: string }[]
    triggers?: { crons?: string[] }
  }
  /**
   * apps/cms/wrangler.jsonc carries `/** … *\/` block comments, which JSON.parse refuses, so
   * its database id is read with a pattern instead, and there must be exactly one.
   */
  const databaseIds = (source: string) =>
    [...settings(source).matchAll(/"database_id":\s*"([^"]+)"/g)].map((m) => m[1])

  it('binds VISITS, and only VISITS, to the database the CMS migrates', () => {
    expect(apex.d1_databases).toHaveLength(1)
    expect(apex.d1_databases?.[0]?.binding).toBe('VISITS')
    expect(apex.d1_databases?.[0]?.database_name).toBe('run-apparel-viewer-db')
    const cmsIds = databaseIds(read('apps/cms/wrangler.jsonc'))
    expect(cmsIds).toHaveLength(1)
    expect(apex.d1_databases?.[0]?.database_id).toBe(cmsIds[0])
  })

  it('runs exactly the two scheduled jobs weekly.js tells apart', () => {
    expect(apex.triggers?.crons).toEqual([CLEANUP_CRON, WEEKLY_CRON])
  })

  it('the id reader can actually fail (negative control)', () => {
    const two = '{\n  "a": { "database_id": "x" },\n  "b": { "database_id": "y" }\n}'
    const commented = '{\n  // "database_id": "x"\n  "name": "cms"\n}'
    expect(databaseIds(two)).toEqual(['x', 'y'])
    expect(databaseIds(commented)).toEqual([])
  })
})

/**
 * `run_worker_first` on the viewer — audit FA-N-14 and FA-N-15.
 *
 * ⚠️ WHAT THIS IS DEFENDING. Cloudflare's Static Assets router has an automatic
 * `Sec-Fetch-Mode: navigate` rule: a top-level navigation is served straight from the
 * asset router and the Worker is never invoked. A navigation is the ONLY way a human or
 * a link crawler ever reaches a page, so both features the viewer's Worker exists for —
 * the per-garment Open Graph card and the soft-404 fix — were inert for their entire
 * audience. Neither was broken code; the script simply did not run.
 *
 * Measured against the LIVE viewer on 2026-09-07, one header apart:
 *
 *   /rxps/wine  Twitterbot, plain             og:title "R-XPS X-MILO PRO SKIN-SUIT"
 *   /rxps/wine  Twitterbot + navigate         og:title "RUN APPAREL — 3D Product…"
 *   /manifest.webmanifest  browser, plain     404
 *   /manifest.webmanifest  browser + navigate 200
 *
 * ⚠️ AND REPRODUCED LOCALLY WITH A CONTROL THAT RAN BOTH WAYS, under `wrangler dev
 * --local` on 4.122.0, so the assertion below is not resting on a config file reading
 * correctly. With the array removed: `/manifest.webmanifest` 404 plain, 200 navigate.
 * With it restored: 404 both. Cloudflare's own local observability confirmed WHICH
 * requests reached the script — `/PROBE-page`, `/rxps/PROBE-colour` and `/og/PROBE/x.jpg`
 * did; `/assets/PROBE-asset.js`, `/draco/PROBE.wasm`, `/basis/PROBE.js` and
 * `/sitemap.xml` did not, which is exactly the split the exclusions are for.
 *
 * ⚠️ MEASURE THIS WITH A RAW CLIENT, NEVER `fetch`. Node's `fetch` REWRITES
 * `sec-fetch-mode` to `cors` — it is a forbidden header name — so every "navigate"
 * reading comes back identical to plain, which reads as "already fixed". The first
 * version of this measurement said exactly that. `node:https` sends it verbatim.
 */
describe('the viewer Worker runs on navigations', () => {
  const viewer = JSON.parse(
    settings(read('apps/viewer/wrangler.jsonc')).replace(/\/\*[\s\S]*?\*\//g, ''),
  ) as { assets?: { run_worker_first?: unknown } }
  const patterns = viewer.assets?.run_worker_first

  it('declares run_worker_first as an ARRAY, not true and not absent', () => {
    /*
     * The array form is load-bearing twice over. Cloudflare's docs: an array "disables
     * the automatic Sec-Fetch-Mode: navigate detection" — `true` would also work but
     * puts the Worker in front of every hashed asset, which is the cost that kept this
     * absent for a year. Absent means the bypass is back.
     */
    expect(
      Array.isArray(patterns),
      'apps/viewer/wrangler.jsonc lost its run_worker_first array. Navigations no longer ' +
        'reach the Worker, so the per-garment link card and the 404 for unknown URLs are ' +
        'both silently inert — with nothing failing anywhere.',
    ).toBe(true)
  })

  it('runs the Worker for every path by default', () => {
    expect(patterns).toContain('/*')
  })

  it('never excludes /og/, because that is where the Worker turns a 200 into a 404', () => {
    /*
     * `/og/zzz-nope.jpg` answered 200 with 8 KB of SPA shell until 2026-08-31: a social
     * platform asked for an image and got a document with a success code. The Worker is
     * what makes it a 404, and it is a crawler — not a browser — that asks.
     */
    const excluded = (patterns as string[]).filter((p) => p.startsWith('!'))
    expect(excluded.filter((p) => p.includes('/og'))).toEqual(['!/og-default.jpg'])
  })

  it('keeps the hashed bundles and the decoders on the asset-router path', () => {
    /*
     * The reason `true` was refused. These are the volume paths — every visit fetches
     * the bundle, and a 3D page fetches decoders — and none of them has ever needed the
     * script. Negative patterns take precedence over positive ones, so `/*` above does
     * not reach them.
     */
    for (const path of ['!/assets/*', '!/draco/*', '!/basis/*']) {
      expect(
        patterns,
        `${path} is no longer exempt — every bundle now pays a Worker hop`,
      ).toContain(path)
    }
  })

  it('stays inside Cloudflare’s 100-entry limit, with room to add one', () => {
    expect((patterns as string[]).length).toBeLessThan(100)
  })

  it('the array detector can actually fail (negative control)', () => {
    /*
     * Every assertion above passes when the config is right, and would also pass if
     * `settings()` or the JSON parse quietly returned something empty. This feeds it the
     * configuration this change replaced.
     */
    const before = '{\n  "assets": {\n    "directory": "./dist",\n    "binding": "ASSETS"\n  }\n}'
    const parsed = JSON.parse(settings(before)) as { assets?: { run_worker_first?: unknown } }
    expect(Array.isArray(parsed.assets?.run_worker_first)).toBe(false)
  })
})

/*
 * The script guard (SE-04, decided 2026-09-18, live from the merge that deploys it). The site
 * Worker's entry is apps/cms/worker.mjs, which wraps OpenNext and gives every public page's
 * scripts a fresh nonce. Pointing `main` back at OpenNext is the documented one-line ROLLBACK.
 * So a "tidy-up" that does it by accident would silently return every public page to
 * 'unsafe-inline'. This fails first, and names the file to read.
 */
describe('the site Worker entry runs the script guard (SE-04, 2026-09-18)', () => {
  const MAIN = /"main":\s*"worker\.mjs"/

  it('apps/cms/wrangler.jsonc deploys worker.mjs, not OpenNext directly', () => {
    expect(
      settings(read('apps/cms/wrangler.jsonc')),
      'main no longer points at worker.mjs, so the public pages fall back to ' +
        "'unsafe-inline'. Read apps/cms/cspNonce.mjs before changing it.",
    ).toMatch(MAIN)
  })

  it('worker.mjs re-exports everything OpenNext exports and applies the pure decisions', () => {
    const entry = read('apps/cms/worker.mjs')
    expect(entry).toContain("export * from './.open-next/worker.js'")
    // The decisions are applied in siteEdge.mjs since 20 Nov 2026 (shared with the front door).
    expect(entry).toContain("from './siteEdge.mjs'")
    const edge = read('apps/cms/siteEdge.mjs')
    expect(edge).toContain("from './cspNonce.mjs'")
    expect(edge).toContain('new HTMLRewriter()')
  })

  it('the main reader can fail (negative control)', () => {
    expect('"main": ".open-next/worker.js"').not.toMatch(MAIN)
  })
})

/**
 * THE PRIVATE-LINK WORKER KEEPS CODES OUT OF ITS LOGS, AND LIMITS GUESSES (audit INF-02 and
 * INF-12, owner decisions 30 Nov 2026). Both halves live in wrangler.jsonc, so a hand edit or a
 * config rewrite could drop either silently: the Worker would still answer every link exactly
 * as before. The weekly SC-7 check (scripts/check-private-links.mjs) reads the DEPLOYED
 * setting; this pins the one CI deploys.
 */
describe('apex private-link hygiene (2026-11-30)', () => {
  const apex = settings(read('infra/apex-404/wrangler.jsonc'))

  /** The parsed config, so a value inside a comment or another block cannot satisfy a check. */
  const parsed = (source: string) => JSON.parse(source) as Record<string, unknown>
  const invocationLogs = (source: string) =>
    (parsed(source).observability as { logs?: { invocation_logs?: unknown } } | undefined)?.logs
      ?.invocation_logs
  const guessLimit = (source: string) =>
    ((parsed(source).ratelimits ?? []) as { name?: string; simple?: unknown }[]).find(
      (binding) => binding.name === 'GUESS_LIMIT',
    )

  it('turns off the automatic request log, whose URL holds a code', () => {
    expect(invocationLogs(apex)).toBe(false)
  })

  it('negative control: the same check reads a config without the setting as not off', () => {
    const planted = apex.replace('"logs": { "invocation_logs": false }', '"logs": {}')
    expect(planted).not.toBe(apex)
    expect(invocationLogs(planted)).not.toBe(false)
  })

  it('binds the guess limit the Worker asks (index.js, GUESS_LIMIT)', () => {
    expect(guessLimit(apex)).toEqual({
      name: 'GUESS_LIMIT',
      namespace_id: '4021130',
      simple: { limit: 300, period: 60 },
    })
    expect(read('infra/apex-404/index.js')).toContain('env.GUESS_LIMIT.limit(')
  })

  it('binds the STRICT guess count with its SQLite migration, and exports the class', () => {
    const config = parsed(apex) as {
      durable_objects?: { bindings?: { name: string; class_name: string }[] }
      migrations?: { tag: string; new_sqlite_classes?: string[] }[]
    }
    expect(config.durable_objects?.bindings).toEqual([
      { name: 'GUESS_COUNTER', class_name: 'GuessCounter' },
    ])
    expect(config.migrations).toEqual([{ tag: 'v1', new_sqlite_classes: ['GuessCounter'] }])
    expect(read('infra/apex-404/index.js')).toContain(
      "export { GuessCounter } from './guessCounter.js'",
    )
  })

  it('negative control: a renamed binding is not found', () => {
    const planted = apex.replace('"GUESS_LIMIT"', '"OTHER_LIMIT"')
    expect(planted).not.toBe(apex)
    expect(guessLimit(planted)).toBeUndefined()
  })
})

/**
 * No Worker passes a `cache` option to fetch() or a Request (compatibility dates, 2026-12-09).
 *
 * Cloudflare's compatibility-flags page (read 2026-12-09), "cache option does not override the
 * origin's Cache-Control": from compatibility date 2026-11-17 (`cache_option_preserves_cache_control`)
 * `cache: 'no-cache'` and `cache: 'no-store'` stop rewriting the Cache-Control the edge stores a
 * response under. Before that date `cache: 'no-store'` stored the response AS IF the origin had sent
 * `Cache-Control: no-store`. So the same line of code means a different thing on each side of the
 * date, and moving a Worker's date silently moves what it caches.
 *
 * None of the four Workers had such a line on 2026-12-09, which is why moving their dates changes no
 * caching. This test keeps it that way: the day someone adds one, it names the date it depends on, and
 * the person decides on purpose (omit `cache` and set `cf: { cacheControl }` to override the origin, as
 * the page says, or keep `cache` and accept the origin's own header). `cacheTtl` on a KV read and
 * `cacheControl` on an R2 object are different things and are not matched.
 */
describe('no fetch `cache` option in any Worker (cache_option_preserves_cache_control)', () => {
  const SKIP_DIRS = new Set([
    'node_modules',
    '.next',
    '.open-next',
    '.wrangler',
    'e2e',
    'scripts',
    'dist',
  ])
  const SOURCE = /\.(?:ts|tsx|mjs|js)$/
  const WORKER_DIRS = [
    'apps/viewer/worker',
    'apps/cms',
    'apps/shrink/src',
    'infra/apex-404',
  ] as const

  /** Every non-test source file under `rel`, skipping build output and tooling folders. */
  const sourceFiles = (rel: string): string[] =>
    readdirSync(join(REPO_ROOT, rel), { withFileTypes: true }).flatMap((entry) => {
      const path = `${rel}/${entry.name}`
      if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path)
      // Two plain checks, not one alternation that anchors only its last branch: CodeQL read
      // `/\.test\.|\.spec\.|\.d\.ts$/` as a missing anchor (high, PR #604, 9 Dec 2026).
      const isTestOrTypes = /\.(?:test|spec)\./.test(entry.name) || entry.name.endsWith('.d.ts')
      return SOURCE.test(entry.name) && !isTestOrTypes ? [path] : []
    })

  /** Code only: block and line comments removed, so a note quoting the option is not a use of it. */
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  const CACHE_OPTION =
    /\bcache\s*:\s*['"`](?:no-store|no-cache|force-cache|reload|only-if-cached|default)['"`]/

  it.each(WORKER_DIRS)('%s has none', (dir) => {
    const files = sourceFiles(dir)
    expect(
      files.length,
      `${dir}: no source files found, so this check read nothing`,
    ).toBeGreaterThan(0)
    const hits = files.filter((file) => CACHE_OPTION.test(code(read(file))))
    expect(
      hits,
      'A `cache` option on fetch() or a Request means something different from compatibility date ' +
        "2026-11-17 (cache_option_preserves_cache_control): it no longer rewrites the origin's " +
        'Cache-Control. To override the origin, omit `cache` and set cf: { cacheControl }. ' +
        'Read the "cache option does not override the origin\'s Cache-Control" entry on ' +
        'developers.cloudflare.com/workers/configuration/compatibility-flags/ before adding one.',
    ).toEqual([])
  })

  it('the detector can fail (negative control, both ways)', () => {
    const planted = "const r = await fetch(url, { cache: 'no-store' })"
    expect(CACHE_OPTION.test(code(planted))).toBe(true)
    expect(CACHE_OPTION.test(code('new Request(url, {\n  cache: "no-cache",\n})'))).toBe(true)
    // Prose and unrelated keys must not trip it.
    expect(
      CACHE_OPTION.test(code("// fetch(url, { cache: 'no-store' }) is what it replaced")),
    ).toBe(false)
    expect(CACHE_OPTION.test(code("/* cache: 'no-store' */ const a = 1"))).toBe(false)
    expect(CACHE_OPTION.test(code('await kv.get(key, { cacheTtl: 60 })'))).toBe(false)
    expect(CACHE_OPTION.test(code('{ cacheControl: "no-store" }'))).toBe(false)
  })
})

/**
 * The two Next.js Workers keep the legacy module registry (11 Dec 2026). From compatibility date
 * 2026-11-17 the new registry is the default; at 2026-12-04 it took their startup on Cloudflare from
 * 18-20 ms to 263-877 ms against the 1,000 ms limit, and 4 of 5 deploys failed "Script startup
 * exceeded CPU time limit". With `legacy_module_registry`, six no-traffic uploads measured 19-57 ms.
 */
describe('the website Workers keep the legacy module registry', () => {
  const flags = (rel: string) =>
    JSON.parse(settings(read(rel)).match(/"compatibility_flags":\s*(\[[^\]]*\])/)?.[1] ?? '[]')
  for (const rel of ['apps/cms/wrangler.jsonc', 'apps/cms/wrangler.site.jsonc']) {
    it(rel, () => {
      expect(flags(rel), `${rel}: startup nears Cloudflare's 1 s limit without it`).toContain(
        'legacy_module_registry',
      )
    })
  }
  it('the check can fail (negative control)', () => {
    const without = '"compatibility_flags": ["nodejs_compat"],'
    expect(
      JSON.parse(without.match(/"compatibility_flags":\s*(\[[^\]]*\])/)?.[1] ?? '[]'),
    ).not.toContain('legacy_module_registry')
  })
})
