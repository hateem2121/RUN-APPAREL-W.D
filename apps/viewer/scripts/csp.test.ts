import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PRODUCT_FILM_ORIGIN, TRACKER_CSP } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { SHARED_SECURITY_HEADERS, workerResponseHeaders } from '../worker/securityHeaders'
import { buildCsp, buildHeadersFile } from './csp.mjs'

/**
 * First tests of any kind for the CSP builder, added 2026-08-05.
 *
 * It had none, despite having caused two production incidents on its own:
 * the missing self-hosted decoder location (2026-07-29), and the missing `blob:`
 * in connect-src that tripped every meshopt-compressed garment on load. Both were
 * invisible to the suite for the same reason everything else here has been —
 * nothing exercised the policy that actually ships.
 */

const API = 'https://cms.wear-run.help'

/** Pull one directive out of the `a; b; c` policy string. */
function directive(csp: string, name: string): string {
  const found = csp.split('; ').find((d) => d === name || d.startsWith(`${name} `))
  expect(found, `directive ${name} missing from policy`).toBeDefined()
  return found as string
}

const countHashes = (csp: string) => (csp.match(/'sha256-[A-Za-z0-9+/=]+'/g) ?? []).length

const THEME_BOOTSTRAP = `<script>document.documentElement.dataset.theme='dark'</script>`
const BEACON =
  `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" ` +
  `data-cf-beacon='{"token":"abc123"}'></script>`

describe('buildCsp — inline script hashing', () => {
  it('hashes the inline theme bootstrap', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    expect(countHashes(csp)).toBe(1)
  })

  // The whole reason the Cloudflare beacon can be embedded at all. Automatic Setup
  // injected an INLINE bootstrap at the edge, after the build had already computed
  // its hashes, so the policy blocked it on every page load and the beacon never
  // ran. A `src` script needs no hash — but only if the builder agrees.
  it('adding the beacon <script src> does not add a hash', () => {
    const withBeacon = buildCsp({ html: THEME_BOOTSTRAP + BEACON, apiBaseUrl: API })
    const without = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    expect(countHashes(withBeacon)).toBe(countHashes(without))
    expect(countHashes(withBeacon)).toBe(1)
  })

  // This is what actually exercises the negative lookahead. A src script normally
  // has an empty body, which the `if (!body) continue` guard would skip anyway —
  // so without a body here, a broken lookahead would still pass.
  it('does not hash a src script that also has a body', () => {
    const html = `<script src="/fallback.js">console.log('never executed')</script>`
    expect(buildCsp({ html, apiBaseUrl: API })).not.toMatch(/sha256-/)
  })
})

describe('buildCsp — origins the live viewer cannot work without', () => {
  it('allows the Cloudflare beacon to load and to report', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    // Manual embeds load from static.cloudflareinsights.com and POST to
    // cloudflareinsights.com/cdn-cgi/rum — automatic setup posts to the site's own
    // origin instead, so dropping either of these silently kills analytics.
    expect(directive(csp, 'script-src')).toContain('https://static.cloudflareinsights.com')
    expect(directive(csp, 'connect-src')).toContain('https://cloudflareinsights.com')
  })

  // 2026-07-29: the Meshopt decoder builds its worker from a Blob and Chromium
  // checks that fetch against connect-src as well as worker-src. EVERY production
  // GLB is EXT_meshopt_compression, so without these the real garment trips a CSP
  // violation on load — while the uncompressed seeded placeholder passed.
  it('keeps blob: in both connect-src and worker-src for the Meshopt decoder', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    expect(directive(csp, 'connect-src')).toContain('blob:')
    expect(directive(csp, 'worker-src')).toContain('blob:')
  })

  it('lets the app reach whichever API origin it was built against', () => {
    const csp = buildCsp({
      html: THEME_BOOTSTRAP,
      apiBaseUrl: 'https://staging-cms.example.com/api',
    })
    expect(directive(csp, 'connect-src')).toContain('https://staging-cms.example.com')
    expect(directive(csp, 'img-src')).toContain('https://staging-cms.example.com')
  })

  it('falls back to the production API origin when the build-time URL is unusable', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: 'not a url' })
    expect(directive(csp, 'connect-src')).toContain('https://cms.wear-run.help')
  })

  it('adds a Sentry ingest origin only when a DSN is configured', () => {
    const withDsn = buildCsp({
      html: THEME_BOOTSTRAP,
      apiBaseUrl: API,
      sentryDsn: 'https://key@o123.ingest.sentry.io/456',
    })
    expect(directive(withDsn, 'connect-src')).toContain('https://o123.ingest.sentry.io')

    const without = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    expect(directive(without, 'connect-src')).not.toContain('sentry')
    // A missing DSN must not leave a double space or a dangling separator behind.
    expect(directive(without, 'connect-src')).not.toMatch(/\s{2,}|\s$/)
  })
})

/**
 * Every third-party (non-wear-run.help) https origin the policy admits, across every
 * directive — PF-15. Only the Cloudflare beacon and Sentry are meant to ever appear
 * here; a future addition (a new analytics vendor, a CDN, an embed) would slip in
 * silently unless something enumerates the WHOLE policy rather than checking one
 * directive at a time, which is what every other test in this file does.
 *
 * `new URL(token).origin` normalises `report-uri`'s full path down to its origin, so
 * it dedupes against the same host's `connect-src` entry rather than counting twice.
 */
function thirdPartyOrigins(csp: string): string[] {
  const origins = new Set<string>()
  for (const directive of csp.split('; ')) {
    for (const token of directive.split(' ').slice(1)) {
      if (!/^https?:\/\//.test(token)) continue
      let origin: string
      try {
        origin = new URL(token).origin
      } catch {
        continue
      }
      // The app's own zone (the API origin and media.wear-run.help alike) — first
      // party, not what this test is about. So is the one wear-run.com host the policy
      // names since the domain move (2026-09-28), the same media bucket; that zone's
      // other hosts are the email project's, so it is named exactly, not by suffix.
      if (origin.endsWith('wear-run.help') || origin === 'https://media.wear-run.com') continue
      origins.add(origin)
    }
  }
  return [...origins].sort()
}

describe('buildCsp — third-party allow-list (PF-15)', () => {
  const DSN = 'https://abc123@o4511868350496768.ingest.us.sentry.io/4509876'

  /*
   * The trackers joined on 2026-09-30 (Google, Apollo) and 2026-10-04 (PostHog), by owner
   * decision; they run only after a visitor accepts the cookie choice. Still an EXACT list: a host added to the policy without
   * being added here fails, which is the whole job of this test.
   */
  const TRACKERS = [
    'https://*.analytics.google.com',
    'https://*.google-analytics.com',
    'https://*.googletagmanager.com',
    // Ahrefs Web Analytics, after Accept only (owner, 2026-11-26).
    'https://analytics.ahrefs.com',
    'https://aplo-evnt.com',
    'https://assets.apollo.io',
    // The Meta Pixel, after Accept and on wear-run.com only (owner, 2026-12-09): its code, and
    // its events as images (measured).
    'https://connect.facebook.net',
    'https://www.facebook.com',
    'https://www.google.com',
    'https://www.googletagmanager.com',
  ]

  it('the policy admits no third party beyond the beacon, the trackers and Sentry', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API, sentryDsn: DSN })
    expect(thirdPartyOrigins(csp)).toEqual(
      [
        'https://cloudflareinsights.com',
        'https://o4511868350496768.ingest.us.sentry.io',
        'https://static.cloudflareinsights.com',
        ...TRACKERS,
      ].sort(),
    )
  })

  it('is exactly the beacon and the trackers when no Sentry DSN is configured', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    expect(thirdPartyOrigins(csp)).toEqual(
      [
        'https://cloudflareinsights.com',
        'https://static.cloudflareinsights.com',
        ...TRACKERS,
      ].sort(),
    )
  })

  /*
   * csp.mjs runs under plain Node and cannot import the shared TypeScript, so it keeps a
   * pinned copy of the tracker hosts. This is what stops the copy drifting: each directive
   * must carry every host the shared list names for it.
   */
  it('carries every tracker host the shared list names, in the right directive', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    for (const host of TRACKER_CSP.script) expect(directive(csp, 'script-src')).toContain(host)
    for (const host of TRACKER_CSP.connect) expect(directive(csp, 'connect-src')).toContain(host)
    for (const host of TRACKER_CSP.img) expect(directive(csp, 'img-src')).toContain(host)
  })

  /*
   * ⚠️ LIVEINTENT STAYS OUT. Apollo's script tries to load `d-code.liadm.com` to identify a
   * visitor as a PERSON. The owner chose company-level tracking only; the missing host is
   * what makes the browser enforce it. Adding it "because Apollo logs a CSP error" undoes
   * a privacy promise the privacy page makes.
   */
  it('never admits LiveIntent', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API, sentryDsn: DSN })
    expect(csp).not.toMatch(/liadm/)
  })
})

describe('buildCsp — the standing rules', () => {
  // CLAUDE.md: never widen to 'unsafe-inline' to make an inline script work. That
  // is the shortcut this policy exists to refuse, and the one a future session
  // reaching for a quick fix will be tempted by.
  it("never allows 'unsafe-inline' in script-src", () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP + BEACON, apiBaseUrl: API })
    expect(directive(csp, 'script-src')).not.toContain(`'unsafe-inline'`)
  })

  it('keeps the lockdown directives that have no reason to change', () => {
    const csp = buildCsp({ html: THEME_BOOTSTRAP, apiBaseUrl: API })
    expect(csp).toContain(`object-src 'none'`)
    // NOT `'none'` since 2026-08-11. The CMS shows the live customer page beside
    // the edit form, which is an iframe, so exactly two origins may embed the
    // viewer and everything else is still refused. Pinned here because widening
    // this list is the one change to this directive that would matter, and it
    // must never happen by accident.
    expect(csp).toContain(`frame-ancestors 'self' https://cms.wear-run.help`)
    expect(csp).toContain(`base-uri 'self'`)
    expect(csp).toContain(`default-src 'self'`)
  })
})

/**
 * The directive lines belonging to a path rule in a `_headers` file.
 *
 * Module scope rather than inside the describe below: the Worker-drift block at
 * the bottom of this file reads the same `/*` rule, and two copies of the parser
 * would be one more thing able to disagree.
 */
function ruleFor(out: string, path: string): string[] {
  const lines = out.split('\n')
  const start = lines.findIndex((l) => l.trim() === path)
  expect(start, `no rule for ${path}`).toBeGreaterThan(-1)
  const body: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] as string
    if (!line.startsWith('  ')) break
    body.push(line.trim())
  }
  return body
}

describe('buildHeadersFile — the _headers file', () => {
  // NOT a caching tweak, despite sitting on a Cache-Control line. Cloudflare
  // injects Bot Fight Mode's JavaScript Detections into HTML responses; that
  // inline script trips the CSP on every page load, and no hash can ever cover it
  // because it embeds a per-request ray id (three different sha256 values measured
  // inside a minute, 2026-08-06). JSD cannot be disabled separately — Cloudflare
  // bundles it with Bot Fight Mode — so refusing the transform is the only fix
  // that neither widens the policy to 'unsafe-inline' nor turns off bot protection
  // for the whole zone, CMS login included.
  //
  // ⚠️ It only reaches the LITERAL /index.html, not the SPA routes visitors open —
  // measured after deploying on 2026-08-06. So the violation is NOT yet fixed; see
  // the comment in csp.mjs. This test pins the directive that is there, it does not
  // certify that the injection has stopped. Only a live page load can say that.
  it('keeps no-transform on the SPA shell — this is what suppresses the CSP violation', () => {
    const cc = ruleFor(
      buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }),
      '/index.html',
    ).find((l) => l.toLowerCase().startsWith('cache-control:'))
    expect(cc).toBeDefined()
    expect(cc).toContain('no-transform')
  })

  // no-transform must NOT be moved to /* to widen its reach. Cloudflare joins
  // duplicate headers from multiple matching rules with a comma instead of picking
  // a winner, so a Cache-Control on /* would append to this one and ship
  //   public, max-age=31536000, immutable, public, max-age=0, must-revalidate
  // on every hashed bundle. This test is the tripwire for that edit.
  it('leaves hashed assets on immutable caching, untouched by the shell rule', () => {
    const cc = ruleFor(
      buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }),
      '/assets/*',
    ).find((l) => l.toLowerCase().startsWith('cache-control:'))
    expect(cc).toContain('immutable')
    expect(cc).toContain('max-age=31536000')
    expect(cc).not.toContain('max-age=0')
  })

  // SE-05. The machine-read files never reach the Worker (wrangler.jsonc run_worker_first
  // excludes them), so their cross-origin headers live here, on their own rules. `/*`
  // must stay free of both: Cloudflare comma-joins duplicates from every matching rule.
  it.each(['/robots.txt', '/sitemap.xml', '/llms.txt'])('%s says anyone may fetch it', (file) => {
    const rule = ruleFor(buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }), file)
    expect(rule).toContain('Cross-Origin-Opener-Policy: same-origin')
    expect(rule).toContain('Cross-Origin-Resource-Policy: cross-origin')
  })

  it('keeps the cross-origin headers out of the /* rule', () => {
    const rule = ruleFor(buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }), '/*')
    expect(rule.some((line) => /^cross-origin-/i.test(line))).toBe(false)
  })

  it('emits the CSP and the other security headers on every path', () => {
    const rule = ruleFor(buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }), '/*')
    const joined = rule.join('\n')
    expect(joined).toContain('Content-Security-Policy:')
    expect(joined).toContain('X-Content-Type-Options: nosniff')
    expect(joined).toContain('Strict-Transport-Security:')
    // No Cache-Control here: /* would match hashed assets too.
    expect(joined.toLowerCase()).not.toContain('cache-control:')
  })

  /**
   * FA-O-03 — the policy is ENFORCED, and the difference is one suffix.
   *
   * Audited 2026-09-06 and scored 9: both surfaces send `Content-Security-Policy`
   * and neither sends `Content-Security-Policy-Report-Only`. Nothing held it
   * there.
   *
   * ⚠️ REPORT-ONLY IS THE FAILURE MODE THAT LOOKS LIKE SUCCESS. A
   * `-Report-Only` header is parsed, validated, and reported on — the Sentry
   * `report-uri` two describes above keeps working, so the dashboard keeps
   * filling with violations — and it blocks NOTHING. A visitor's browser
   * executes every script the policy names as forbidden. The whole reason this
   * repo carries a CSP is two production incidents where a real directive was
   * missing (the self-hosted decoder location, and `blob:` in `connect-src`);
   * shipping the same policy in report-only is indistinguishable from shipping
   * it correctly in every log, in every test that reads the policy STRING, and
   * in every browser devtools panel except the one line naming the header.
   *
   * It is a plausible edit, not a fanciful one: "switch it to report-only for a
   * day while we work out which directive is blocking X" is the standard way to
   * debug a CSP, and the standard way to forget to switch it back.
   *
   * Both halves are checked because they are written in different files — the
   * `_headers` copy in `csp.mjs`, and the copy a Worker-built response would
   * carry in `worker/securityHeaders.ts` (called by `worker/index.ts`,
   * `oldViewerHost.ts` and `securityTxt.ts`, and there so the next Worker-built response does
   * not re-learn that `_headers` never reaches it).
   */
  it('sends an enforcing CSP, never a report-only one', () => {
    const out = buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API })

    const cspHeaders = out
      .split('\n')
      .filter((line) => /^\s+/.test(line))
      .map((line) => line.trim().split(':')[0]?.trim() ?? '')
      .filter((name) => name.toLowerCase().startsWith('content-security-policy'))

    // Positive control first: a parser that found nothing would make the
    // "no report-only" assertion below pass against a file with no CSP at all.
    expect(cspHeaders.length, 'no Content-Security-Policy header found in _headers').toBe(1)
    expect(
      cspHeaders,
      'the viewer ships a REPORT-ONLY CSP. It still reports to Sentry and it blocks\n' +
        'nothing — the policy is present in every log and enforcing in no browser.\n' +
        'See audit FA-O-03.',
    ).toEqual(['Content-Security-Policy'])

    expect(
      Object.keys(workerResponseHeaders()).filter((name) =>
        name.toLowerCase().startsWith('content-security-policy'),
      ),
      'a Worker-built response would carry a report-only CSP',
    ).toEqual(['Content-Security-Policy'])
  })
})

/**
 * `_headers` is applied by the STATIC ASSET HANDLER, so a response the Worker
 * builds itself (`new Response(...)`) carries none of it. Measured on the live
 * edge 2026-08-12: `/render`'s asset-served 200 carried all five security
 * headers and its Worker-built 400 carried none — see worker/securityHeaders.ts.
 *
 * That fix necessarily restates four header values in Worker code. This is the
 * test that stops the two copies drifting: it reads the `/*` rule out of the
 * builder that actually WRITES `_headers` and compares it to what the Worker
 * sends. Editing one HSTS max-age and not the other now fails here rather than
 * in production, where only a header dump would ever have shown it.
 *
 * The CSP is deliberately NOT compared — the Worker's is tighter on purpose
 * (`default-src 'none'`, no framing) because those responses are plain text.
 * That difference is pinned in worker/securityHeaders.test.ts.
 */
describe('Worker-built responses do not drift from _headers', () => {
  it('sends byte-identical values for every header the /* rule also sets', () => {
    const rule = ruleFor(buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }), '/*')

    for (const [name, value] of Object.entries(SHARED_SECURITY_HEADERS)) {
      const shipped = rule.find((line) => line.toLowerCase().startsWith(`${name.toLowerCase()}:`))
      expect(shipped, `${name} is not in the /* rule of _headers`).toBeDefined()
      expect(shipped?.slice(name.length + 1).trim()).toBe(value)
    }
  })

  it('covers every non-CSP header the /* rule sets, so a new one cannot be missed', () => {
    // The failure this guards is additive: someone adds a sixth security header
    // to _headers, every existing assertion still passes, and Worker-built
    // responses quietly lack it. Compare the SETS, not just the values.
    const shipped = ruleFor(buildHeadersFile({ html: THEME_BOOTSTRAP, apiBaseUrl: API }), '/*')
      .map((line) => line.split(':')[0]?.trim())
      .filter((name): name is string => Boolean(name) && name !== 'Content-Security-Policy')

    expect(shipped.slice().sort()).toEqual(Object.keys(SHARED_SECURITY_HEADERS).slice().sort())
  })
})

/**
 * A policy with nowhere to report a block is a policy nobody hears refuse anything.
 *
 * Thirteen directives shipped without one until 2026-08-31. The stakes are concrete:
 * when the Meshopt decoder's `blob:` URL was missing from `connect-src`, EVERY
 * production garment tripped a CSP violation on load while 177 tests stayed green,
 * because the seeded fixture was uncompressed and no test could exhibit it. A CSP
 * report is how that would have been heard on the first real page view.
 */
describe('CSP violation reporting', () => {
  const DSN = 'https://abc123@o4511868350496768.ingest.us.sentry.io/4509876'

  it('derives Sentry\u2019s documented security endpoint from the DSN', () => {
    const directive = buildCsp({ html: '', apiBaseUrl: API, sentryDsn: DSN })
      .split('; ')
      .find((d) => d.startsWith('report-uri '))

    // Format per Sentry docs: https://<ingestHost>/api/<projectId>/security/?sentry_key=<publicKey>
    expect(directive).toBe(
      'report-uri https://o4511868350496768.ingest.us.sentry.io/api/4509876/security/?sentry_key=abc123',
    )
  })

  it('omits the directive entirely when there is no DSN, rather than emitting a broken one', () => {
    expect(buildCsp({ html: '', apiBaseUrl: API })).not.toContain('report-uri')
  })

  it('omits it for an unparseable DSN, and for one missing its project id', () => {
    expect(buildCsp({ html: '', apiBaseUrl: API, sentryDsn: 'not-a-url' })).not.toContain(
      'report-uri',
    )
    // Host but no path -> no project id. `report-uri .../api//security/` would 404
    // forever and look exactly like "no violations have happened".
    expect(
      buildCsp({ html: '', apiBaseUrl: API, sentryDsn: 'https://abc123@o1.ingest.sentry.io/' }),
    ).not.toContain('report-uri')
  })

  it('reports to the SAME origin connect-src already allows (negative control on the pair)', () => {
    const policy = buildCsp({ html: '', apiBaseUrl: API, sentryDsn: DSN })
    const connect = policy.split('; ').find((d) => d.startsWith('connect-src')) ?? ''
    const report = policy.split('; ').find((d) => d.startsWith('report-uri')) ?? ''
    const reportOrigin = new URL(report.replace('report-uri ', '')).origin

    expect(connect).toContain(reportOrigin)
    // The control: a policy built WITHOUT a DSN allows neither, so the pairing above
    // is a real relation and not two strings that happen to coexist.
    const bare = buildCsp({ html: '', apiBaseUrl: API })
    expect(bare).not.toContain(reportOrigin)
    expect(bare).not.toContain('report-uri')
  })
})

/**
 * The comment and the code it guards must describe the same product.
 *
 * ⚠️ THIS IS A TEST OF PROSE, AND IT EARNS ITS PLACE. `csp.mjs`'s docblock said
 * "`camera=()` WILL block `<model-viewer ar>`. There is no AR mode today (no `ar`
 * attribute anywhere in src/, no USDZ)" — while `Stage.tsx` had been shipping
 * `ar ar-modes="quick-look"` since 2026-09-05 (audit FA-O-11). Both halves were
 * wrong, and the file's whole purpose is to stop someone loosening a header: a
 * stale premise here is how `camera=()` gets deleted for a reason that is not true.
 *
 * Measured in the installed `@google/model-viewer@4.3.1` before the comment was
 * rewritten: `getUserMedia` appears in ZERO files under `lib/` (positive control —
 * the same grep does find `relList.supports`), and the quick-look gate is
 * `IS_AR_QUICKLOOK_CANDIDATE` in `lib/constants.js:67`, i.e. a LINK into an OS
 * viewer. So the header does not block what shipped, and stays.
 */
describe('the AR comment matches the AR that ships', () => {
  const read = (relative: string) => readFileSync(join(import.meta.dirname, '..', relative), 'utf8')

  it('does not claim there is no AR mode while Stage.tsx ships one', () => {
    const stage = read('src/components/Stage.tsx')
    const csp = read('scripts/csp.mjs')

    // The negative control for this test is the file itself: if Stage ever stops
    // shipping AR, this assertion fails and the comment is free to say so again.
    expect(stage, 'Stage.tsx no longer ships an AR mode — revisit csp.mjs').toMatch(
      /ar-modes=["']quick-look["']/,
    )
    // ⚠️ A POSITIVE MATCH, not "the old sentence is absent". The corrected comment
    // QUOTES the sentence it replaced — this repo keeps its history — so a matcher
    // hunting the old wording fails against the fix itself, which is exactly what
    // the first draft of this test did. What must hold is that the file names the
    // AR mode that ships; the paragraph explaining why `camera=()` is still right
    // cannot be written without doing so.
    expect(
      csp,
      'csp.mjs does not mention the AR mode Stage.tsx ships, so its Permissions-Policy ' +
        'reasoning is about a viewer that no longer exists. See FA-O-11.',
    ).toMatch(/ar-modes/)
  })

  it('still denies the camera, because quick-look does not need it', () => {
    // The header itself, not the comment: the correction must not have quietly
    // widened the policy while explaining it.
    expect(buildHeadersFile({ apiBaseUrl: API, html: '<html></html>' })).toContain('camera=()')
  })
})

describe('buildCsp — the products’ 360° films (2026-11-20)', () => {
  it('lets a <video> load from the host the films are served from, and nowhere else', () => {
    const media = directive(buildCsp({ html: '', apiBaseUrl: API }), 'media-src')
    // Tied to the constant the page builds its <source> addresses from, so the two cannot drift:
    // a film moved to another host without this line is refused, silently, as a black box.
    expect(media.split(' ')).toEqual(['media-src', "'self'", PRODUCT_FILM_ORIGIN])
    // The control: the CMS host is in img-src and connect-src, and must NOT be a film source.
    expect(media).not.toContain('cms.wear-run.help')
    expect(media).not.toContain('*')
  })
})
