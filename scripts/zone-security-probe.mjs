/**
 * Assert the live TLS and HSTS posture of every customer-facing host.
 *
 * WHY THIS EXISTS. The 2026-08-30 audit's headline finding was a Cloudflare Worker
 * hand-edited in the dashboard that no one could see from this repository. The
 * remediation then applied six more changes of exactly that shape — min TLS, SSL
 * mode, HSTS, CAA, an R2 custom-domain TLS floor, queue retention — all of which live
 * in Cloudflare's control plane and none of which any test could notice being undone.
 * The owner's private copy of the 2026-08-30 audit (`CLOUDFLARE-LIVE-CHANGES.md`; not in this
 * public repository) records them; this measures them.
 *
 * ⚠️ THE OBVIOUS VERSION OF THIS CHECK REPORTS SUCCESS WHILE MEASURING NOTHING, AND
 * IT DID SO FOR TWENTY MINUTES ON 2026-08-30. Two separate ways:
 *
 * 1. THE SHELL VERSION READ BACK ITS OWN QUESTION.
 *      openssl s_client -tls1 ... | grep 'Protocol *: *TLSv1$'
 *    `Protocol : TLSv1` is openssl echoing the version REQUESTED. It is printed even
 *    when the server answered with a protocol-version alert and no connection was
 *    made. Run against github.com — which refuses TLS 1.0 — it still matched. It
 *    returned the SAME verdict for the three hosts that were correctly refusing and
 *    the one that was not, which is how `media.wear-run.help` stayed open unnoticed.
 *
 * 2. THE NODE VERSION REFUSES CLIENT-SIDE UNLESS YOU LOWER THE SECURITY LEVEL.
 *    Measured here, against cloudflare.com, which genuinely DOES accept TLS 1.0:
 *      with    ciphers: 'DEFAULT@SECLEVEL=0'  ->  ACCEPTED   (the truth)
 *      without                                ->  ERR_SSL_NO_PROTOCOLS_AVAILABLE
 *    Without the override, OpenSSL 3 never puts a TLS 1.0 cipher suite on the wire,
 *    so every host on earth looks locked down. A probe written the obvious way would
 *    have gone green on a zone with min TLS 1.0 — the exact state it exists to catch.
 *
 * SO THE CENTRAL RULE HERE: a failed handshake is only evidence of a closed door when
 * the failure came from the SERVER. `ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION` is the
 * server refusing. `ERR_SSL_NO_PROTOCOLS_AVAILABLE` is this process refusing, and is
 * reported INCONCLUSIVE, never as a pass. See `classifyHandshake`.
 *
 * AND THE BUILT-IN CONTROL: every host is also probed at TLS 1.2, which must SUCCEED.
 * That makes each host its own negative control — if 1.2 fails too, the host is
 * unreachable or blocked and the 1.0 refusal proves nothing, so the whole host is
 * inconclusive. Without this, `unplug the network` and `perfect security` produce
 * identical output. No third-party control host is used, deliberately: depending on
 * github.com refusing TLS 1.0 forever makes this probe break on someone else's change.
 *
 * A 403/429/503 from a runner is INCONCLUSIVE, not a failure — free-plan Bot Fight
 * Mode blocks datacenter IPs intermittently and has already forced a rollback on this
 * repo. Same discipline as `scripts/apex-probe.mjs`.
 *
 * SINCE 2026-09-17 (audit IM-13) IT ALSO READS A POSTER AND A MODEL. Their
 * `Cross-Origin-Resource-Policy: same-site` is the one thing that stops another website
 * drawing our pictures — measured that day, a page on another origin got nothing in
 * Chromium, Firefox and WebKit — and it comes from a Cloudflare Transform Rule this
 * repository cannot see. The owner chose this check over a WAF change.
 *
 * SINCE 2026-12-08 IT ALSO READS `X-Robots-Tag`, ON BOTH MEDIA HOSTS. On 2026-12-06 a Bing
 * search listed raw `.glb` files from media.wear-run.com among the site's results, and a buyer
 * who clicks one gets the hotlink block page. One Response Header Transform Rule per zone now
 * adds `X-Robots-Tag: noindex` to `.glb` files only (bodies in `infra/cloudflare/`, added live
 * on 2026-12-08). A model must answer exactly `noindex`; `noindex, noindex` means a second
 * rule sets it, because this domain comma-joins a header two rules set. A poster must answer
 * no `X-Robots-Tag` at all: `none` means "noindex, nofollow", and a rule widened past `.glb`
 * would take our pictures out of image search. `scripts/media-noindex-check.mjs` is the same
 * test run by hand; this is the daily one. Decision: `docs/DECISION-MEDIA-GLB-NOINDEX.md`.
 *
 * SINCE 2026-12-24 IT ALSO ASKS wear-run.com FOR A GARMENT PAGE FILE THAT DOES NOT EXIST. The viewer
 * answers one with the page's HTML and `max-age=31536000, immutable`, so a browser that asked during
 * a release kept the HTML as the script: Chrome stayed broken after a reload and in a new tab. The
 * Transform Rule in `infra/cloudflare/viewer-missing-files.wear-run.com.json` is there to make it
 * `no-store`; docs/RUNBOOK.md, "A garment page opened while a deploy is spreading", says since when.
 */

import tls from 'node:tls'
import { DEFAULT_PRODUCT } from './live-products.mjs'
import { realpathSync } from 'node:fs'

/**
 * Lowering OpenSSL's security level is what lets a TLS 1.0 ClientHello onto the wire
 * at all. It weakens THIS probe's own connection and nothing else — we are trying to
 * be refused. Removing it silently turns every result into a false pass.
 */
const LEGACY_CIPHERS = 'DEFAULT@SECLEVEL=0'

const HANDSHAKE_TIMEOUT_MS = 10_000

/** One year. Anything shorter is not a meaningful HSTS commitment. */
const MIN_HSTS_MAX_AGE = 31_536_000

/** Statuses that mean "ask again later", not "the host is broken". */
const INCONCLUSIVE_STATUSES = new Set([403, 429, 503])

/** Where the live payload is read from, to name a poster and a model the viewer loads. */
const API_BASE = 'https://cms.wear-run.help'

/**
 * The media bucket's address on the website's own domain, which is what the public payload
 * names since the domain move of 2026-09-28 (apps/cms/src/lib/siteMedia.ts). The same bucket
 * still answers on media.wear-run.help for the admin.
 */
export const SITE_MEDIA_HOST = 'media.wear-run.com'

/**
 * What every picture and model on the media host must answer (audit IM-13).
 *
 * `same-site`, not `same-origin`: the viewer and the site share the registrable domain
 * wear-run.help, so their own pages draw the files, while a page on another site is refused
 * BY THE BROWSER — the half a Referer rule cannot do, because a Referer can be forged.
 */
export const MEDIA_CORP = 'same-site'

/**
 * A poster and a model the viewer really loads, read out of the live payload rather than typed:
 * a re-export renames the model and a re-render renames a poster, and a typed address would then
 * measure an error page. Anything not on the media host is not a sample of the media host.
 *
 * @param {unknown} body `GET /api/public/viewer/<product>/<colourway>`
 * @returns {{ poster: string, model: string } | { error: string }}
 */
export function samplesFromPayload(body) {
  const payload = /** @type {any} */ (body)
  const poster = payload?.selectedColourway?.poster?.url
  // Separate-file mode (projectViewer.ts) puts the model on the COLOURWAY, not the
  // product — product.glbUrl is null there BY CONSTRUCTION, not a missing value
  // (M5, 2026-09-23). Without the fallback, this probe goes inconclusive for good
  // the day the default product switches mode.
  const model = payload?.product?.glbUrl ?? payload?.selectedColourway?.glbUrl
  if (typeof poster !== 'string' || typeof model !== 'string') {
    return { error: 'the live payload named no poster or no model' }
  }
  for (const url of [poster, model]) {
    let host = ''
    try {
      host = new URL(url).host
    } catch {
      return { error: `the live payload named "${url}", which is not an absolute address` }
    }
    if (host !== SITE_MEDIA_HOST) return { error: `${url} is not on ${SITE_MEDIA_HOST}` }
  }
  return { poster, model }
}

/**
 * The same two files on another name of the same bucket. The payload names only
 * `media.wear-run.com`; `media.wear-run.help` is the admin's name for the very same objects
 * (docs/CLOUDFLARE-SETUP.md section 11.9), and each zone carries its own copy of the media
 * rules, so each is read. Only the host changes: the path is the object's key.
 *
 * @param {{ poster: string, model: string }} samples from `samplesFromPayload`
 * @param {string} host
 * @returns {{ poster: string, model: string }}
 */
export function samplesOnHost(samples, host) {
  const move = (/** @type {string} */ url) => {
    const moved = new URL(url)
    moved.host = host
    return moved.href
  }
  return { poster: move(samples.poster), model: move(samples.model) }
}

/** A file no release has. Its answer is what a browser gets for a script a release has not brought yet. */
export const MISSING_FILE = '/assets/zone-probe-no-such-file.js'

/** What a model must answer. Exactly this: `noindex, noindex` means two rules set it. */
export const MODEL_ROBOTS = 'noindex'

/**
 * @typedef {{ host: string, hsts: boolean, subdomains?: boolean, media?: boolean, samples?: boolean, missingFile?: boolean }} ZoneTarget
 *
 * `media` asks for the Rank 8 headers (no-store on a miss, timing-allow-origin) AND reads a
 * poster and a model. `samples` reads the poster and the model only (CORP and X-Robots-Tag):
 * media.wear-run.help has its own copy of those rules, while its Rank 8 copies were never part
 * of this probe. `missingFile` asks for `MISSING_FILE`, which only the garment pages' host has.
 */

/**
 * Every host a customer's browser actually reaches.
 *
 * `media.wear-run.help` earns its place twice over: it is an R2 CUSTOM DOMAIN, and an
 * R2 custom domain carries its own `min_tls_version` that the zone setting does not
 * govern. On 2026-08-30 the zone was raised to 1.2 and this host stayed on 1.0,
 * serving every 3D garment over TLS 1.0, while three sibling hosts reported clean.
 *
 * @type {ZoneTarget[]}
 */
export const TARGETS = [
  // Only forwards since the domain move (2026-09-28) — but it is the host printed on the QR
  // tags, so its TLS floor still matters most.
  { host: 'viewer.wear-run.help', hsts: true },
  { host: 'cms.wear-run.help', hsts: true },
  /**
   * `media` adds the two Rank 8 rules (fix plan, 2026-09-03): a MISS on this host must
   * answer `cache-control: no-store` — the Cache Rules' browser TTL stamped a YEAR on
   * 404s until then (audit DV-03) — and every response must carry
   * `timing-allow-origin` for the viewer, or Resource Timing reads the 20 MB model as
   * 0 bytes (LIVE-11). Both are Cloudflare rulesets, so nothing in the repo can see them
   * drift except this probe. Since 2026-09-17 it also reads one poster and one model for
   * `cross-origin-resource-policy: same-site` (audit IM-13), the header that keeps both
   * off other websites — see `MEDIA_CORP`.
   */
  { host: 'media.wear-run.com', hsts: true, subdomains: false, media: true },
  // The admin's address for the same bucket (the site's moved to .com on 2026-09-28). Its
  // poster and model are read too: its zone has its own CORP and noindex rules (2026-12-08).
  { host: 'media.wear-run.help', hsts: true, samples: true },
  { host: 'wear-run.help', hsts: true },
  /**
   * ⚠️ `subdomains: false` ON wear-run.com, AND IT IS NOT AN OVERSIGHT. The zone's HSTS
   * setting wins over the site's own header (measured 2026-09-28), and on wear-run.com it
   * is a year WITHOUT includeSubDomains — that zone also carries the email-signature
   * project's hosts (go., mta-sts.), which the owner has not asked to bind. A year's
   * max-age is still required. Raising it is an owner decision, then flip these two.
   */
  { host: 'wear-run.com', hsts: true, subdomains: false, missingFile: true },
]

/**
 * Turn a handshake outcome into one of four meanings. Pure, so the branch that only
 * happens on a misconfigured runtime is testable without one.
 *
 * @param {{ connected: boolean, code?: string, message?: string }} result
 * @returns {'accepted' | 'refused-by-server' | 'blocked-by-client' | 'unknown'}
 */
export function classifyHandshake(result) {
  if (result.connected) return 'accepted'

  const code = result.code ?? ''

  // This process could not offer the protocol, so the server never got a say.
  // Treating this as "the server refused" is the false-pass this probe exists to avoid.
  if (code === 'ERR_SSL_NO_PROTOCOLS_AVAILABLE') return 'blocked-by-client'
  if (code === 'ERR_TLS_INVALID_PROTOCOL_VERSION') return 'blocked-by-client'

  // The server sent a protocol-version alert. This is a genuine refusal.
  if (code === 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION') return 'refused-by-server'
  if (code === 'ERR_SSL_UNSUPPORTED_PROTOCOL') return 'refused-by-server'
  if (code === 'ERR_SSL_WRONG_VERSION_NUMBER') return 'refused-by-server'

  // Timeouts, resets and DNS failures say nothing about TLS policy.
  return 'unknown'
}

/**
 * Parse a Strict-Transport-Security header.
 *
 * @param {string | null | undefined} header
 * @returns {{ present: boolean, maxAge: number | null, includeSubDomains: boolean, preload: boolean }}
 */
export function parseHsts(header) {
  if (!header) return { present: false, maxAge: null, includeSubDomains: false, preload: false }
  const lower = header.toLowerCase()
  const match = /max-age\s*=\s*"?(\d+)"?/.exec(lower)
  return {
    present: true,
    maxAge: match ? Number(match[1]) : null,
    includeSubDomains: lower.includes('includesubdomains'),
    preload: lower.includes('preload'),
  }
}

/**
 * Turn observations into a verdict. Pure — no network.
 *
 * @param {{
 *   host: string,
 *   tls10: string,
 *   tls11: string,
 *   tls12: string,
 *   hstsHeader?: string | null,
 *   hstsStatus?: number,
 *   hstsError?: string,
 *   cacheControl?: string | null,
 *   timingAllowOrigin?: string | null,
 *   posterStatus?: number,
 *   posterCorp?: string | null,
 *   posterRobots?: string | null,
 *   posterError?: string,
 *   modelStatus?: number,
 *   modelCorp?: string | null,
 *   modelRobots?: string | null,
 *   modelError?: string,
 *   expectHsts: boolean,
 *   expectSubdomains?: boolean,
 *   expectMedia?: boolean,
 *   expectSamples?: boolean,
 *   expectMissingFile?: boolean,
 *   missingStatus?: number,
 *   missingCache?: string | null,
 *   missingError?: string,
 * }[]} observations
 * @returns {{ ok: boolean, measured: number, failures: string[], inconclusive: string[], lines: string[] }}
 */
export function evaluate(observations) {
  const failures = []
  const inconclusive = []
  const lines = []
  /**
   * How many hosts this run actually reached a verdict on.
   *
   * ⚠️ WITHOUT THIS, "EVERY HOST WAS BLOCKED" AND "EVERYTHING IS SECURE" PRODUCE THE
   * SAME EXIT CODE. Bot Fight Mode blocking all four hosts must not read as a clean
   * run — that is precisely how `uptime.yml` sat dead for 17 days reporting success.
   * Inconclusive still must not FAIL the build (an alarm that fires on Cloudflare's
   * mood gets muted, which is the same outcome by a different route), so the caller
   * gets the count and decides. `scripts/apex-probe.mjs` does not yet make this
   * distinction and has the same blind spot.
   */
  let measured = 0

  for (const o of observations) {
    const label = o.host.padEnd(24)

    // Judged on its own, like the media files below: another header's trouble must not hide it.
    if (o.expectMissingFile) {
      if (o.missingStatus === undefined || INCONCLUSIVE_STATUSES.has(o.missingStatus)) {
        const why = o.missingError ?? `HTTP ${o.missingStatus ?? 'not measured'}`
        inconclusive.push(`${o.host}: could not read a missing file's answer (${why}). NOT a pass.`)
        lines.push(`  ${label} missing file unread — inconclusive`)
      } else if (!(o.missingCache ?? '').toLowerCase().includes('no-store')) {
        failures.push(
          `${o.host}: a missing garment page file answers "cache-control: ${o.missingCache ?? '(none)'}" — ` +
            'a browser that asks during a release keeps that answer as the script. The zone needs the rule in ' +
            'infra/cloudflare/viewer-missing-files.wear-run.com.json (docs/RUNBOOK.md, "A garment page opened while a deploy is spreading").',
        )
        lines.push(`  ${label} missing file cache-control ${o.missingCache ?? '(none)'}  FAIL`)
      } else {
        lines.push(`  ${label} missing file no-store ok`)
      }
    }

    /**
     * IM-13, evaluated INDEPENDENTLY of every other check on this host (M5,
     * 2026-09-23). It used to sit inside the HSTS success path below, so a 403 on
     * the media host's HSTS read, a short max-age, or even TLS 1.2 itself failing
     * to connect, silently skipped it with no line printed at all — the one host
     * that carries this check must never go quiet just because a DIFFERENT header
     * had a problem. It still prints its own explicit inconclusive line for
     * anything it cannot judge; it is never silently absent.
     */
    if (o.expectMedia || o.expectSamples) {
      for (const [what, status, corp, error, robots] of [
        ['poster', o.posterStatus, o.posterCorp, o.posterError, o.posterRobots],
        ['model', o.modelStatus, o.modelCorp, o.modelError, o.modelRobots],
      ]) {
        if (error) {
          inconclusive.push(`${o.host}: could not read a ${what}'s headers (${error}). NOT a pass.`)
          lines.push(`  ${label} ${what} CORP unread — inconclusive`)
          continue
        }
        if (status === undefined) {
          inconclusive.push(`${o.host}: no ${what} was measured. NOT a pass.`)
          lines.push(`  ${label} ${what} CORP not measured — inconclusive`)
          continue
        }
        if (INCONCLUSIVE_STATUSES.has(status)) {
          inconclusive.push(
            `${o.host}: the ${what} answered HTTP ${status} — Bot Fight Mode, inconclusive rather than a failure.`,
          )
          lines.push(`  ${label} ${what} ${status} — inconclusive`)
          continue
        }
        if (status < 200 || status >= 300) {
          inconclusive.push(
            `${o.host}: the ${what} answered HTTP ${status}, so no file was served to judge — ` +
              'scripts/smoke-live-products.mjs reports that. NOT a pass.',
          )
          lines.push(`  ${label} ${what} ${status} — inconclusive`)
          continue
        }
        if (corp !== MEDIA_CORP) {
          failures.push(
            `${o.host}: a ${what} answered cross-origin-resource-policy: ${corp ?? '(none)'}, not ${MEDIA_CORP}, ` +
              'so another website can now show it (IM-13). Restore it in the Cloudflare response-header ' +
              'Transform Rule "media headers …" on that host\'s zone — docs/CLOUDFLARE-SETUP.md → ' +
              '"Response-header Transform Rule — media.wear-run.help". Add it to THAT rule: headers from a ' +
              'second rule are comma-joined.',
          )
          lines.push(`  ${label} ${what} CORP ${corp ?? '(none)'}  FAIL`)
        } else {
          lines.push(`  ${label} ${what} CORP ${MEDIA_CORP} ok`)
        }

        // X-Robots-Tag (2026-12-08), judged on the same 2xx response as CORP above.
        const zone = o.host.replace(/^media\./, '')
        if (what === 'model') {
          if (robots !== MODEL_ROBOTS) {
            const twice = typeof robots === 'string' && robots.split(',').length > 1
            failures.push(
              `${o.host}: a model answered x-robots-tag: ${robots ?? '(none)'}, not ${MODEL_ROBOTS}, so ` +
                'search engines may list the raw 3D file again. ' +
                (twice
                  ? `Two rules in the ${zone} zone set it (this domain comma-joins them): keep one. `
                  : `Restore the Response Header Transform Rule "media: noindex on 3D model files" in the ${zone} zone. `) +
                `Body: infra/cloudflare/media-glb-noindex.${zone}.json; steps: docs/RUNBOOK.md → "Model files kept out of search results".`,
            )
            lines.push(`  ${label} model X-Robots-Tag ${robots ?? '(none)'}  FAIL`)
          } else {
            lines.push(`  ${label} model X-Robots-Tag ${MODEL_ROBOTS} ok`)
          }
        } else if (robots !== null && robots !== undefined) {
          // Any value fails, `none` included ("noindex, nofollow"): pictures must stay findable.
          failures.push(
            `${o.host}: a ${what} answered x-robots-tag: ${robots}, so search engines may drop our pictures. ` +
              `The noindex rule in the ${zone} zone must match .glb files only ` +
              `(infra/cloudflare/media-glb-noindex.${zone}.json).`,
          )
          lines.push(`  ${label} ${what} X-Robots-Tag ${robots}  FAIL`)
        } else {
          lines.push(`  ${label} ${what} X-Robots-Tag absent ok`)
        }
      }
    }

    // THE CONTROL, FIRST. If the modern handshake did not succeed, this host told us
    // nothing at all and its 1.0/1.1 refusals are worthless. Reporting them as a pass
    // is how "the network is down" becomes indistinguishable from "we are secure".
    if (o.tls12 !== 'accepted') {
      inconclusive.push(
        `${o.host}: TLS 1.2 did not connect (${o.tls12}), so this host is unreachable ` +
          'or blocked. Its TLS 1.0/1.1 results prove nothing and are ignored.',
      )
      lines.push(`  ${label} TLS1.2 ${o.tls12} — inconclusive, host not measured`)
      continue
    }
    measured += 1

    for (const [version, outcome] of [
      ['1.0', o.tls10],
      ['1.1', o.tls11],
    ]) {
      if (outcome === 'refused-by-server') continue

      if (outcome === 'accepted') {
        failures.push(
          `${o.host}: TLS ${version} is ACCEPTED. If this host is an R2 custom domain, ` +
            'the zone min_tls_version does NOT govern it — raise it with ' +
            '`wrangler r2 bucket domain update <bucket> --domain <host> --min-tls 1.2`.',
        )
        lines.push(`  ${label} TLS${version} ACCEPTED  FAIL`)
        continue
      }

      if (outcome === 'blocked-by-client') {
        inconclusive.push(
          `${o.host}: this process would not offer TLS ${version} (SECLEVEL), so the ` +
            'server never answered. NOT a pass — see the header of this file.',
        )
        lines.push(`  ${label} TLS${version} client-blocked — inconclusive`)
        continue
      }

      inconclusive.push(`${o.host}: TLS ${version} handshake was ${outcome}.`)
      lines.push(`  ${label} TLS${version} ${outcome} — inconclusive`)
    }

    if (!o.expectHsts) continue

    if (o.hstsError) {
      inconclusive.push(`${o.host}: could not read headers (${o.hstsError}).`)
      lines.push(`  ${label} HSTS   unread — inconclusive`)
      continue
    }
    if (o.hstsStatus !== undefined && INCONCLUSIVE_STATUSES.has(o.hstsStatus)) {
      inconclusive.push(
        `${o.host}: HTTP ${o.hstsStatus} from a datacenter IP — Bot Fight Mode, ` +
          'inconclusive rather than a failure.',
      )
      lines.push(`  ${label} HSTS   ${o.hstsStatus} — inconclusive`)
      continue
    }

    const hsts = parseHsts(o.hstsHeader)
    if (!hsts.present) {
      failures.push(`${o.host}: no Strict-Transport-Security header.`)
      lines.push(`  ${label} HSTS   MISSING  FAIL`)
      continue
    }
    if (hsts.maxAge === null || hsts.maxAge < MIN_HSTS_MAX_AGE) {
      failures.push(`${o.host}: HSTS max-age is ${hsts.maxAge}, below ${MIN_HSTS_MAX_AGE}.`)
      lines.push(`  ${label} HSTS   max-age=${hsts.maxAge}  FAIL`)
      continue
    }
    if (!hsts.includeSubDomains && o.expectSubdomains !== false) {
      failures.push(`${o.host}: HSTS lacks includeSubDomains.`)
      lines.push(`  ${label} HSTS   no includeSubDomains  FAIL`)
      continue
    }
    // preload is deliberately absent — an owner ruling of 2026-08-30, recorded in
    // the owner's private copy of the audit's CLOUDFLARE-LIVE-CHANGES.md (not in this repository).
    // It is NOT asserted either way:
    // asserting its absence would fight the owner if they later choose to enable it.
    lines.push(`  ${label} TLS1.0/1.1 closed · TLS1.2 ok · HSTS ${hsts.maxAge}s ok`)

    // The media host's two Rank 8 rules, read off the same response (the root of the
    // media host is itself a miss, so one GET measures both).
    if (o.expectMedia) {
      const cc = (o.cacheControl ?? '').toLowerCase()
      if (o.hstsStatus !== undefined && o.hstsStatus >= 400 && !cc.includes('no-store')) {
        failures.push(
          `${o.host}: a miss answers "cache-control: ${o.cacheControl ?? '(none)'}" — a browser would keep that 404 (DV-03: must be no-store).`,
        )
        lines.push(`  ${label} 404 cache-control ${o.cacheControl ?? '(none)'}  FAIL`)
      } else {
        lines.push(`  ${label} 404 no-store ok`)
      }
      if (!o.timingAllowOrigin) {
        failures.push(
          `${o.host}: no timing-allow-origin header — the viewer's Resource Timing reads the model as 0 bytes (LIVE-11).`,
        )
        lines.push(`  ${label} timing-allow-origin missing  FAIL`)
      } else {
        lines.push(`  ${label} timing-allow-origin ${o.timingAllowOrigin} ok`)
      }
      // IM-13 (poster/model CORP) is evaluated ABOVE, independently of HSTS.
    }
  }

  return { ok: failures.length === 0, measured, failures, inconclusive, lines }
}

/**
 * One handshake at exactly one protocol version.
 *
 * @param {string} host
 * @param {string} version
 * @returns {Promise<string>} a `classifyHandshake` verdict
 */
export function handshake(host, version) {
  return new Promise((resolve) => {
    let settled = false
    const finish = (/** @type {any} */ result) => {
      if (settled) return
      settled = true
      resolve(classifyHandshake(result))
    }

    let socket
    try {
      socket = tls.connect(
        {
          host,
          port: 443,
          servername: host,
          minVersion: version,
          maxVersion: version,
          ciphers: LEGACY_CIPHERS,
          timeout: HANDSHAKE_TIMEOUT_MS,
        },
        () => {
          socket.destroy()
          finish({ connected: true })
        },
      )
    } catch (error) {
      // tls.connect throws synchronously when Node itself rejects the version.
      finish({ connected: false, code: error.code, message: error.message })
      return
    }

    socket.on('error', (error) => {
      socket.destroy()
      finish({ connected: false, code: error.code, message: error.message })
    })
    socket.on('timeout', () => {
      socket.destroy()
      finish({ connected: false, code: 'ETIMEDOUT' })
    })
  })
}

/**
 * Fetch one host's response headers, tolerating every way that can fail.
 *
 * ⚠️ `redirect: 'manual'`: the HOST's own answer, never the one it forwards to. Since the
 * domain move (2026-09-28) `/` on wear-run.help, cms. and viewer. forwards to wear-run.com,
 * so a followed redirect read wear-run.com's HSTS for all three and failed them for lacking
 * includeSubDomains — while each sent `max-age=63072000; includeSubDomains` itself. A
 * browser records HSTS from the response of the host it asked, redirect or not.
 */
async function readHeaders(host) {
  try {
    const response = await fetch(`https://${host}/`, {
      method: 'GET',
      redirect: 'manual',
      headers: { range: 'bytes=0-0' },
      signal: AbortSignal.timeout(20_000),
    })
    return {
      hstsHeader: response.headers.get('strict-transport-security'),
      hstsStatus: response.status,
      cacheControl: response.headers.get('cache-control'),
      timingAllowOrigin: response.headers.get('timing-allow-origin'),
    }
  } catch (error) {
    return { hstsError: error.message ?? String(error) }
  }
}

/**
 * One media file's status and CORP, as a browser's GET gets them. A plain GET, never HEAD — on
 * this domain the two land on different edge cache entries (root CLAUDE.md) — and the body is
 * cancelled once the headers are in, so a 4 MB model costs a few kilobytes, as it does in
 * scripts/smoke-viewer-payload.mjs.
 */
async function readCorp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    const result = {
      status: response.status,
      corp: response.headers.get('cross-origin-resource-policy'),
      // `get` comma-joins a header sent twice, which is how a second rule shows (2026-12-08).
      robots: response.headers.get('x-robots-tag'),
    }
    await response.body?.cancel()
    return result
  } catch (error) {
    return { error: error.message ?? String(error) }
  }
}

/**
 * A poster and a model from the live payload, with their CORP (IM-13) and X-Robots-Tag, read on
 * `host` (the payload names media.wear-run.com; media.wear-run.help serves the same objects).
 */
async function readMediaSamples(host = SITE_MEDIA_HOST, product = DEFAULT_PRODUCT) {
  let body
  try {
    const response = await fetch(
      `${API_BASE}/api/public/viewer/${product.slug}/${product.colourway}`,
      { signal: AbortSignal.timeout(20_000) },
    )
    if (!response.ok) {
      const error = `the live payload answered HTTP ${response.status}`
      return { posterError: error, modelError: error }
    }
    body = await response.json()
  } catch (error) {
    const message = `the live payload could not be read (${error.message ?? String(error)})`
    return { posterError: message, modelError: message }
  }
  const found = samplesFromPayload(body)
  if ('error' in found) return { posterError: found.error, modelError: found.error }
  const samples = samplesOnHost(found, host)
  const [poster, model] = await Promise.all([readCorp(samples.poster), readCorp(samples.model)])
  return {
    posterStatus: poster.status,
    posterCorp: poster.corp,
    posterRobots: poster.robots,
    posterError: poster.error,
    modelStatus: model.status,
    modelCorp: model.corp,
    modelRobots: model.robots,
    modelError: model.error,
  }
}

/** What a garment page file that does not exist answers. A plain GET, as a browser's. */
async function readMissingFile(host) {
  try {
    const response = await fetch(`https://${host}${MISSING_FILE}`, {
      signal: AbortSignal.timeout(20_000),
    })
    await response.body?.cancel()
    return {
      missingStatus: response.status,
      missingCache: response.headers.get('cache-control'),
    }
  } catch (error) {
    return { missingError: error.message ?? String(error) }
  }
}

/** Gather every observation. All network lives here. */
export async function probe(targets = TARGETS) {
  return Promise.all(
    targets.map(async (target) => {
      const [tls10, tls11, tls12, headers, media, missing] = await Promise.all([
        handshake(target.host, 'TLSv1'),
        handshake(target.host, 'TLSv1.1'),
        handshake(target.host, 'TLSv1.2'),
        target.hsts ? readHeaders(target.host) : Promise.resolve({}),
        target.media || target.samples ? readMediaSamples(target.host) : Promise.resolve({}),
        target.missingFile ? readMissingFile(target.host) : Promise.resolve({}),
      ])
      return {
        host: target.host,
        tls10,
        tls11,
        tls12,
        expectHsts: target.hsts,
        expectSubdomains: target.subdomains !== false,
        expectMedia: target.media === true,
        expectSamples: target.samples === true,
        expectMissingFile: target.missingFile === true,
        ...headers,
        ...media,
        ...missing,
      }
    }),
  )
}

const isMain = process.argv[1] && import.meta.filename === realpathSync(process.argv[1])
if (isMain) {
  const observations = await probe()
  const { ok, measured, failures, inconclusive, lines } = evaluate(observations)

  console.log('zone security probe — TLS floor and HSTS on every customer-facing host\n')
  for (const line of lines) console.log(line)

  if (inconclusive.length) {
    console.log('\ninconclusive (NOT a pass, NOT a failure):')
    for (const note of inconclusive) console.log(`  - ${note}`)
  }

  if (!ok) {
    console.log('\nFAILURES:')
    for (const failure of failures) console.log(`  - ${failure}`)
    console.log(
      '\nBaseline to restore from: kept privately by the owner (not in this repository)\n' +
        'What each setting is and why: the same private copy, CLOUDFLARE-LIVE-CHANGES.md',
    )
    process.exit(1)
  }

  if (measured === 0) {
    // Deliberately a warning and exit 0, not a failure: every host being unreachable
    // from a runner is Bot Fight Mode, not an outage. But it is NOT a pass either, and
    // silence here is how a dead check goes unnoticed for weeks.
    console.log(
      '::warning::zone-security-probe reached NO host — this run asserted nothing ' +
        'about TLS or HSTS. Not a failure (datacenter IPs are blocked intermittently), ' +
        'but do not read the green tick as evidence.',
    )
    console.log(`\n⚠ 0 of ${observations.length} hosts measured. Nothing was verified.`)
  } else {
    console.log(
      `\n✓ ${measured}/${observations.length} hosts measured: TLS 1.0 and 1.1 refused, ` +
        `TLS 1.2 negotiates, HSTS in force, media CORP ${MEDIA_CORP} (M5), ` +
        `models ${MODEL_ROBOTS} and pictures without X-Robots-Tag on both media hosts.`,
    )
  }
}
