#!/usr/bin/env node
/**
 * Assert from outside: every host serves the shared security.txt and it is not about to
 * expire, and the www./cms. redirects carry the security headers a Cloudflare rule adds.
 *
 * WHY IT EXISTS (decided 2026-09-18, live from the merge that deploys it). The 2026-09-18
 * scans found no security.txt on any host, and the www./cms. redirects answering with none
 * of the site's security headers. Both fixes live partly outside the code — a yearly Expires
 * a person must renew, and a Cloudflare response-header rule no file declares — so only a
 * request to the live hosts can see either one slip.
 *
 * WHAT A FAILURE MEANS:
 *   security.txt — a host answers it with anything but the shared text as UTF-8 plain text,
 *                  or its Expires is past, more than a year away, or under 30 days away
 *                  (renew: packages/shared/src/securityTxt.ts, then deploy).
 *   redirect     — www. or cms. answers `/` with a redirect that lacks a security header:
 *                  the response-header rule in docs/CLOUDFLARE-SETUP.md → 11.7 was changed.
 *   script guard — a public page still allows 'unsafe-inline' (apps/cms/worker.mjs fell open
 *                  or was switched off), carries a <script> without its nonce (an edge feature
 *                  injecting scripts), repeats a nonce, is cacheable, or arrives cut off,
 *                  garbled or with no <script> at all; or the admin's own policy changed.
 *                  SE-04, decided 2026-09-18. docs/RUNBOOK.md → "The script guard" says what
 *                  to do.
 *
 * TWO MODES. After a deploy (ci.yml) it is strict. Daily (uptime.yml, `--daily`) a MISSING
 * security.txt is inconclusive rather than a failure: the daily job runs from `main`, and in
 * the minutes between a merge and its deploy the new file is not live yet — an alarm there
 * would email the owner about an outage that is not one. A present-but-expiring file still
 * fails daily, which is the job the daily run is for.
 * A third, BEFORE THE SWITCH (ci.yml's pre-live step, which sets CF_VERSION_PAIRS, since
 * 2026-12-01): on a host the new versions cannot be reached through yet, security.txt's TEXT is
 * left to the after-switch run; see answeredByLiveVersionUntilSwitch below.
 *
 * Same discipline as scripts/apex-probe.mjs: a 403/429/503 from a runner, or a request that
 * never completed, is INCONCLUSIVE, never a pass and never a failure.
 */
import { resolveTxt } from 'node:dns/promises'
import { SECURITY_TXT, securityTxtProblems } from '../packages/shared/src/securityTxt.ts'
import { TRAINING_ONLY_UAS } from '../apps/cms/htmlLimitedBots.mjs'
import { RU_PAGE_SOURCES } from '../apps/cms/publicViewerHeaders.mjs'
import { agentsOf, lower, robotsTxtGroups } from '../apps/cms/src/lib/robotsTxtParse.ts'
import { realpathSync } from 'node:fs'
import { DOCUMENT_HOSTS } from '../infra/apex-404/documents.js'
import { OVERRIDE_HOSTS } from './version-overrides.mjs'

const INCONCLUSIVE_STATUSES = new Set([403, 429, 503])

/** The headers the redirect rule adds to every www./cms. redirect. */
export const REDIRECT_HEADERS = [
  'content-security-policy',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
]

/**
 * @typedef {{
 *   name: string,
 *   url?: string,
 *   kind: 'security-txt' | 'redirect' | 'page-csp' | 'admin-csp' | 'robots-txt-parity' | 'host-redirect' | 'dns-txt',
 *   expectStatus?: number,
 *   expectLocation?: string,
 *   bodyContains?: string,
 *   dnsHost?: string,
 * }} SecurityTarget
 */

/** @type {SecurityTarget[]} */
export const TARGETS = [
  ...[
    'wear-run.com',
    // These three answer a 308 to the wear-run.com copy (the site moved there on
    // 2026-09-28); followed here, as internet.nl follows it.
    'www.wear-run.com',
    'wear-run.help',
    'www.wear-run.help',
    'cms.wear-run.help',
    'viewer.wear-run.help',
    'catalogue.wear-run.com',
    'profile.wear-run.com',
  ].map((host) => ({
    name: `${host} security.txt`,
    url: `https://${host}/.well-known/security.txt`,
    kind: /** @type {const} */ ('security-txt'),
  })),
  // Since 2026-09-28 the site's Worker adds these itself (apps/cms/redirectHeaders.mjs), on
  // both domains; before, a Transform Rule on the .help zone did it for www. and cms. only.
  { name: 'www. redirect', url: 'https://www.wear-run.com/', kind: 'redirect' },
  { name: 'old site redirect', url: 'https://wear-run.help/', kind: 'redirect' },
  { name: 'old www. redirect', url: 'https://www.wear-run.help/', kind: 'redirect' },
  { name: 'cms. redirect', url: 'https://cms.wear-run.help/', kind: 'redirect' },
  // The script guard (SE-04, decided 2026-09-18). Every public page type, and / twice so that
  // a reused nonce is visible. The admin's own policy must stay exactly as it was.
  // The four buyer pages joined on 2026-09-30, AFTER they went live (#103): a page added
  // here before its deploy fails this probe on the real site. The first seven guides joined
  // after #104, #105 and #107 went live. The policies hub, seven policies, careers and
  // community joined on 2026-10-07, after #141 went live (csp-nonce-edge passed them live).
  // ⚠️ The cost and country guides went live with #152 (2026-10-08) and were missed here for
  // sixteen days: the lists in publicSecurityProbe.test.ts were copied from this one, so they
  // agreed with it. That test now also checks this list against PUBLIC_PAGE_SOURCES, the
  // site's own list of public pages, so the next page cannot slip past the same way.
  ...[
    '/',
    '/products',
    '/contact',
    '/privacy',
    '/terms',
    '/custom-teamwear-manufacturer',
    '/custom-activewear-manufacturer',
    '/custom-outerwear-manufacturer',
    '/private-label-casual-wear-manufacturer',
    '/custom-sports-accessories-manufacturer',
    '/custom-soccer-ball-manufacturer',
    '/guides',
    '/guides/how-a-private-label-order-works',
    '/guides/3d-garment-reference',
    '/guides/minimum-order-and-samples',
    '/guides/garment-printing-methods',
    '/guides/sportswear-fabrics-and-weights',
    '/guides/private-label-packaging',
    '/guides/shipping-and-import-duties',
    '/guides/cost-to-start-an-activewear-brand',
    '/guides/pakistan-vs-china-vs-turkey',
    '/guides/how-soccer-balls-are-made',
    '/guides/how-we-write-our-guides',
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
    // The Learn pages, the Journal and case-study hubs and the press page join with the PR that
    // makes them (2026-10-07): this probe runs after that PR's deploy, so they are live by then.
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
    // The about and factory pages, live since #154 (2026-10-10).
    '/about',
    '/inside-the-factory',
    // The Russian section (2026-11-15), read from the site's own list: it joins with the PR that
    // makes it, which is one PR merged only when every page is built, so they are live by then.
    ...RU_PAGE_SOURCES,
    '/',
  ].map((pathname, i, all) => ({
    name: i === all.length - 1 ? 'site / again' : `site ${pathname}`,
    url: `https://wear-run.com${pathname}`,
    kind: /** @type {const} */ ('page-csp'),
  })),
  {
    name: 'site 404',
    url: 'https://wear-run.com/definitely-not-a-page',
    kind: 'page-csp',
    expectStatus: 404,
  },
  { name: 'admin policy', url: 'https://cms.wear-run.help/admin', kind: 'admin-csp' },

  // FI-07: the code-level drift test (apps/cms/src/viewerRobots.test.ts) guards that the
  // FILE IN THE REPO is internally consistent; this guards that PRODUCTION actually
  // serves it, post-deploy, same discipline as every other target above.
  {
    name: 'viewer robots.txt parity',
    url: 'https://viewer.wear-run.help/robots.txt',
    kind: 'robots-txt-parity',
  },

  // FI-13: redirects and host rewrites were confirmed correct live but unrobotted.
  // `/products` stands in for the four public-path host-rule redirects on cms. — `/`,
  // `/contact` and `/sitemap.xml` share the same rule in siteHostRules.mjs and are not
  // independently re-measured here, to avoid four near-duplicate assertions for one rule.
  {
    name: 'www. -> apex (host-rule)',
    url: 'https://www.wear-run.com/',
    kind: 'host-redirect',
    expectStatus: 308,
    expectLocation: 'https://wear-run.com/',
  },
  {
    name: 'cms. /products -> apex',
    url: 'https://cms.wear-run.help/products',
    kind: 'host-redirect',
    expectStatus: 308,
    expectLocation: 'https://wear-run.com/products',
  },
  // The domain move (2026-09-28): every old address forwards to the same page, for ever,
  // because printed QR tags and sent links carry them.
  {
    name: 'old site path -> wear-run.com',
    url: 'https://wear-run.help/contact',
    kind: 'host-redirect',
    expectStatus: 308,
    expectLocation: 'https://wear-run.com/contact',
  },
  {
    name: 'old www. path -> wear-run.com',
    url: 'https://www.wear-run.help/products',
    kind: 'host-redirect',
    expectStatus: 308,
    expectLocation: 'https://wear-run.com/products',
  },
  {
    name: 'printed QR tag -> its garment page',
    url: 'https://viewer.wear-run.help/rxps/wine',
    kind: 'host-redirect',
    expectStatus: 301,
    expectLocation: 'https://wear-run.com/products/rxps/wine',
  },
  // The typed address of the factory page (siteHostRules.mjs). PLAIN, no query, on purpose: that
  // is the request the stored page cache draws from a clean copy, and the one that answered 404
  // live after #154 while /factory?x=1 forwarded (2026-10-10; pageCache.mjs, KEPT_RENDER_HEADERS).
  // ⚠️ THE LOCATION IS A PATH, not the full address: Next writes a forward to its own host as
  // `location: /inside-the-factory` (measured live after #155, which this line then failed), and
  // only a forward to ANOTHER host, as the ones above, carries `https://…`. Browsers resolve both.
  {
    name: 'site /factory -> the factory page',
    url: 'https://wear-run.com/factory',
    kind: 'host-redirect',
    expectStatus: 308,
    expectLocation: '/inside-the-factory',
  },
  // Both answer the SITE's branded 404, never Payload's real admin or a raw API response —
  // the host-rule rewrite working. "Page not found" is the branded page's own <title>.
  {
    name: 'apex /admin is the branded 404, not the real admin',
    url: 'https://wear-run.com/admin',
    kind: 'host-redirect',
    expectStatus: 404,
    bodyContains: 'Page not found',
  },
  {
    name: 'apex /api/products is the branded 404, not a raw API response',
    url: 'https://wear-run.com/api/products',
    kind: 'host-redirect',
    expectStatus: 404,
    bodyContains: 'Page not found',
  },

  // FI-15: a zero-credential proxy for "Search Console access has not been revoked" — the
  // real API needs a one-time OAuth credential, deliberately deferred until a scoped-down
  // path is confirmed. This checks only that the verification TXT record still exists.
  { name: 'wear-run.help Search Console TXT', kind: 'dns-txt', dnsHost: 'wear-run.help' },
]

/** The admin's own policy. The guard must never touch it (apps/cms/cspNonce.mjs → nonceable). */
export const ADMIN_CSP = "frame-ancestors 'none'"

/** A policy's script-src directive, or ''. */
const scriptSrcOf = (policy) =>
  policy
    .split(';')
    .map((directive) => directive.trim())
    .find((directive) => directive.startsWith('script-src ')) ?? ''

/** The nonce in a policy's script-src, or null. */
const scriptSrcNonce = (policy) =>
  scriptSrcOf(policy).match(/'nonce-([A-Za-z0-9+/]{22}==)'/)?.[1] ?? null

/**
 * Every <script> opening tag in a page. A pattern, not a parser, on purpose (independent review,
 * 2026-09-22): it can only err LOUD. A stray `<script` in text, or a `>` inside an attribute,
 * yields a match without this response's nonce: a false alarm. A false pass would need the
 * response's random nonce inside some other attribute. Measured 2026-09-22: every public page has
 * exactly as many `<script` as `</script>`, so no stray one hides inside a script.
 */
const scriptTags = (html) => html.match(/<script\b[^>]*>/gi) ?? []

/**
 * @typedef {{
 *   name: string,
 *   kind: SecurityTarget['kind'],
 *   status?: number,
 *   expectStatus?: number,
 *   expectLocation?: string,
 *   url?: string,
 *   bodyContains?: string,
 *   contentType?: string,
 *   body?: string,
 *   location?: string | null,
 *   headers?: Record<string, string>,
 *   records?: string[][],
 *   error?: string,
 * }} Observation
 */

/**
 * BEFORE THE SWITCH (1 Dec 2026). ci.yml runs this probe once with the new Worker versions
 * staged at 0%, and the override header (scripts/version-overrides-preload.mjs) reaches them
 * only on OVERRIDE_HOSTS. The document hosts are the apex Worker's, deployed live earlier in the
 * same job. Every other host (wear-run.help, www.wear-run.help, viewer.wear-run.help) is still
 * answered by the LIVE versions there, so a change to security.txt's text failed the deploy
 * after #544 on the very text it was replacing (run 46592005565), and would have stopped every
 * later deploy too. There, only the TEXT waits for the after-switch run (`Post-deploy
 * security.txt …`, without the header), which judges it strictly; status, type and expiry are
 * still judged now.
 *
 * @param {string | undefined} url
 */
function answeredByLiveVersionUntilSwitch(url) {
  if (!url) return false // no host to judge by: stay strict
  const host = new URL(url).hostname
  return !OVERRIDE_HOSTS.includes(host) && !DOCUMENT_HOSTS.includes(host)
}

/**
 * Turn observations into a verdict. Pure — no network — so every branch is testable.
 *
 * @param {Observation[]} observations
 * @param {Date} now
 * @param {{ daily?: boolean, preLive?: boolean }} [options]
 * @returns {{ ok: boolean, failures: string[], inconclusive: string[], lines: string[] }}
 */
export function evaluate(observations, now, { daily = false, preLive = false } = {}) {
  const failures = []
  const inconclusive = []
  const lines = []
  // Every public-page fetch must get its own nonce; one seen twice means a cached page.
  const seenNonces = new Set()

  for (const o of observations) {
    const label = o.name.padEnd(32)
    if (o.error) {
      inconclusive.push(`${o.name}: request failed (${o.error}) — inconclusive.`)
      lines.push(`  ${label} ERROR  ${o.error}`)
      continue
    }
    if (INCONCLUSIVE_STATUSES.has(o.status)) {
      inconclusive.push(`${o.name}: HTTP ${o.status} from a runner — inconclusive, not an outage.`)
      lines.push(`  ${label} ${o.status}    (inconclusive)`)
      continue
    }

    const problems = []
    let textAfterSwitch = false
    if (o.kind === 'security-txt') {
      const type = String(o.contentType ?? '').toLowerCase()
      // ⚠️ "Not served yet" has TWO shapes, measured 2026-09-18 before the deploy: a 404 on
      // most hosts, and a 200 with the viewer's HTML app shell on viewer. (it reads the
      // two-segment path as a product and colour). Daily, both are inconclusive.
      if (daily && (o.status === 404 || (o.status === 200 && !type.startsWith('text/plain')))) {
        inconclusive.push(`${o.name}: not served as a text file yet (a merge not yet deployed?).`)
        lines.push(`  ${label} ${o.status}    (inconclusive, daily)`)
        continue
      }
      if (o.status !== 200) {
        problems.push(`HTTP ${o.status}, expected 200`)
      } else {
        if (!type.startsWith('text/plain') || !type.includes('charset=utf-8')) {
          problems.push(
            `content-type is "${o.contentType ?? '(none)'}", expected text/plain; charset=utf-8`,
          )
        }
        problems.push(...securityTxtProblems(o.body ?? '', now))
        if ((o.body ?? '') !== SECURITY_TXT) {
          if (preLive && answeredByLiveVersionUntilSwitch(o.url)) {
            textAfterSwitch = true
            inconclusive.push(
              `${o.name}: still the live version's text — this host does not reach the new versions before the switch; its text is judged after the switch.`,
            )
          } else {
            problems.push(
              'the text differs from packages/shared/src/securityTxt.ts — a stale deploy?',
            )
          }
        }
      }
    } else if (o.kind === 'redirect') {
      if (o.status < 300 || o.status > 399) {
        problems.push(`HTTP ${o.status}, expected a redirect to the site`)
      } else {
        const missing = REDIRECT_HEADERS.filter((name) => !o.headers?.[name])
        if (missing.length > 0) {
          problems.push(`the redirect lacks ${missing.join(', ')} (the response-header rule)`)
        }
      }
    } else if (o.kind === 'page-csp') {
      // ⚠️ DAILY TOO, deliberately: catching the guard falling open is the reason this
      // exists. The only false alarm possible is a daily run landing in the ~15 minutes
      // between the guard's own merge and its deploy — re-run it once.
      const expected = o.expectStatus ?? 200
      if (o.status !== expected) problems.push(`HTTP ${o.status}, expected ${expected}`)
      const policy = o.headers?.['content-security-policy'] ?? ''
      if (scriptSrcOf(policy).includes("'unsafe-inline'")) {
        problems.push(
          "script-src still allows 'unsafe-inline': the script guard is not running " +
            '(apps/cms/worker.mjs fell open?)',
        )
      }
      // A page with nothing to inspect must not pass (independent review, 2026-09-22). Cut off by
      // an error once the rewriter was streaming, or compressed twice, it has no <script> lacking
      // the nonce, so the check below would measure nothing and say ok. Every public page ends in
      // </body></html> and carries 11 to 14 scripts (measured 2026-09-22).
      const body = o.body ?? ''
      const tags = scriptTags(body)
      if (!/<\/html>\s*$/i.test(body)) {
        problems.push('the page is cut off or garbled (it does not end in </html>)')
      }
      if (tags.length === 0) {
        problems.push('the page has no <script> at all, so its nonce was checked against nothing')
      }
      const nonce = scriptSrcNonce(policy)
      if (!nonce) {
        problems.push('the policy carries no nonce')
      } else {
        const bare = tags.filter((tag) => !tag.includes(`nonce="${nonce}"`))
        if (bare.length > 0) {
          problems.push(
            `${bare.length} <script> without this response's nonce (an edge feature injecting scripts?)`,
          )
        }
        if (seenNonces.has(nonce)) problems.push('a nonce was served twice: a cached page?')
        seenNonces.add(nonce)
      }
      // A SHARED cache keeping a page would hand one visitor's nonce to the next. The guard sends
      // `private, no-cache, …` since polish X13 (2026-10-04: `no-store` blocked the instant Back,
      // apps/cms/cspNonce.mjs → NONCED_PAGE_CACHE_CONTROL); Next's old `no-store` still passes,
      // so a run between the merge and its deploy stays green.
      const cache = o.headers?.['cache-control'] ?? ''
      const keptByNoOne = /\bno-store\b/.test(cache)
      const keptOnlyByTheBrowser = /\bprivate\b/.test(cache) && /\bno-cache\b/.test(cache)
      if (/\b(?:public|s-maxage)\b/.test(cache) || !(keptByNoOne || keptOnlyByTheBrowser)) {
        problems.push(`the page is cacheable ("${cache}"), so its nonce could be reused`)
      }
      // The shared page store (worker.mjs SitePages, 2026-10-24) should already hold the home page:
      // the post-deploy warm-up asked for it. A miss is noted, never failed, because a store that
      // is slow to fill makes the site slower, not unsafe; the nonce checks above are the safety.
      if (o.name === 'site / again' && o.status === 200) {
        const timing = o.headers?.['server-timing'] ?? ''
        if (!timing.includes('page-cache;desc="hit"')) {
          inconclusive.push(
            `${o.name}: the shared page store did not answer (${timing || 'no page-cache timing'}); the post-deploy warm-up should have filled it.`,
          )
        }
      }
    } else if (o.kind === 'admin-csp') {
      if (o.status !== 200) problems.push(`HTTP ${o.status}, expected 200`)
      const policy = o.headers?.['content-security-policy'] ?? '(none)'
      if (policy !== ADMIN_CSP) problems.push(`the admin policy changed: "${policy}"`)
    } else if (o.kind === 'robots-txt-parity') {
      // FI-07: the code-level test (apps/cms/src/viewerRobots.test.ts) already proves the
      // repo's copy is internally consistent; this proves PRODUCTION serves the same
      // refused-agent set, using the SAME parser (lib/robotsTxtParse.ts) so a future crawler-list
      // change is asserted once and read twice.
      if (o.status !== 200) {
        problems.push(`HTTP ${o.status}, expected 200`)
      } else {
        const groups = robotsTxtGroups(o.body ?? '')
        const refused = groups.find((lines2) => lines2.includes('Disallow: /')) ?? []
        const live = lower(agentsOf(refused))
        const expected = lower(TRAINING_ONLY_UAS)
        const missing = expected.filter((agent) => !live.includes(agent))
        const extra = live.filter((agent) => !expected.includes(agent))
        if (missing.length > 0 || extra.length > 0) {
          problems.push(
            `the live refused-agent set differs from TRAINING_ONLY_UAS ` +
              `(missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`,
          )
        }
      }
    } else if (o.kind === 'host-redirect') {
      // FI-13: correct redirects/host rewrites were confirmed live but unrobotted.
      const expectStatus = o.expectStatus ?? 200
      if (o.status !== expectStatus) problems.push(`HTTP ${o.status}, expected ${expectStatus}`)
      if (o.expectLocation !== undefined && o.location !== o.expectLocation) {
        problems.push(`redirected to "${o.location ?? '(none)'}", expected "${o.expectLocation}"`)
      }
      if (o.bodyContains && !(o.body ?? '').includes(o.bodyContains)) {
        problems.push(
          `the body does not contain "${o.bodyContains}" — is this really the site's branded page?`,
        )
      }
    } else if (o.kind === 'dns-txt') {
      // FI-15: a zero-credential proxy for "Search Console access has not been revoked".
      const joined = (o.records ?? []).map((parts) => parts.join(''))
      const hit = joined.find((record) => record.startsWith('google-site-verification='))
      if (!hit || hit === 'google-site-verification=') {
        problems.push('no non-empty google-site-verification TXT record found on this host')
      }
    }

    if (problems.length > 0) {
      failures.push(`${o.name}: ${problems.join('; ')}.`)
      lines.push(`  ${label} ${o.status ?? 'DNS'}    FAIL  ${problems.join('; ')}`)
    } else {
      lines.push(
        `  ${label} ${o.status ?? 'DNS'}    ok${textAfterSwitch ? ' (text: after the switch)' : ''}`,
      )
    }
  }

  return { ok: failures.length === 0, failures, inconclusive, lines }
}

/**
 * @param {SecurityTarget} target
 * @returns {Promise<Observation>}
 */
async function probe(target) {
  // dns-txt is not an HTTP fetch at all — a DNS lookup, evaluated the same way any other
  // network call here is: an error is inconclusive, never a pass or a fail.
  if (target.kind === 'dns-txt') {
    try {
      const records = await resolveTxt(target.dnsHost)
      return { name: target.name, kind: target.kind, records }
    } catch (error) {
      return {
        name: target.name,
        kind: target.kind,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  const manual = target.kind === 'redirect' || target.kind === 'host-redirect'
  try {
    const response = await fetch(target.url, {
      redirect: manual ? 'manual' : 'follow',
      headers: { 'user-agent': 'run-apparel-security-probe-bot/1.0' },
    })
    const body = await response.text().catch(() => '')
    /** @type {Record<string, string>} */
    const headers = {}
    for (const [name, value] of response.headers) headers[name.toLowerCase()] = value
    const keepsBody =
      target.kind === 'security-txt' ||
      target.kind === 'page-csp' ||
      target.kind === 'robots-txt-parity' ||
      target.kind === 'host-redirect'
    return {
      name: target.name,
      kind: target.kind,
      url: target.url,
      status: response.status,
      expectStatus: target.expectStatus,
      expectLocation: target.expectLocation,
      bodyContains: target.bodyContains,
      contentType: response.headers.get('content-type') ?? undefined,
      body: keepsBody ? body : undefined,
      location: manual ? response.headers.get('location') : undefined,
      headers,
    }
  } catch (error) {
    return {
      name: target.name,
      kind: target.kind,
      status: 0,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

async function main() {
  const daily = process.argv.includes('--daily')
  // Only ci.yml's pre-live step sets it (the versions the override header names).
  const preLive = Boolean(process.env.CF_VERSION_PAIRS)
  const observations = await Promise.all(TARGETS.map(probe))
  const { ok, failures, inconclusive, lines } = evaluate(observations, new Date(), {
    daily,
    preLive,
  })
  console.log(
    `[public-security-probe] security.txt, the redirect headers and the script guard${daily ? ' (daily)' : ''}${preLive ? ' (before the switch)' : ''}`,
  )
  for (const line of lines) console.log(line)
  for (const note of inconclusive) console.log(`[public-security-probe] ${note}`)
  if (!ok) {
    for (const failure of failures) console.error(`::error::${failure}`)
    process.exit(1)
  }
  console.log(
    '[public-security-probe] security.txt is current, the redirects carry their headers, and every public page runs only nonced scripts.',
  )
}

if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  await main()
}
