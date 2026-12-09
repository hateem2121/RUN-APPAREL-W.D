#!/usr/bin/env node
/**
 * Check that the 3D model files on both media hosts answer `X-Robots-Tag: noindex`, and that
 * their pictures do not.
 *
 * WHY THIS EXISTS. On 2026-12-06 a Bing search for `site:wear-run.com` showed `.glb` files from
 * `media.wear-run.com` among about 53 results. The owner chose to stop that with one
 * Cloudflare Response Header Transform Rule per zone (plan:
 * `docs/superpowers/plans/2026-12-06-media-glb-noindex.md`; decision:
 * `docs/DECISION-MEDIA-GLB-NOINDEX.md`). The rules live in Cloudflare only, so this script is
 * how anyone can see whether they are in force. Their bodies are kept, for the record and for
 * the API call, in `infra/cloudflare/media-glb-noindex.*.json`. The hosts fetched here are the
 * fixed list `MEDIA_HOSTS` below, NOT text read from those files (CodeQL alert 211,
 * `js/file-access-to-http`, 2026-12-06: file data reached `fetch`). A rule naming any other host
 * throws, and the test file checks that the two lists match, so the record and the check still
 * cannot name different hosts.
 *
 * It must fail in TWO directions, and the second is the one that costs money:
 * - a model WITHOUT `noindex` (the rule is missing or switched off), and
 * - a picture WITH it. Posters and renders are what Google Images shows, and the sitemap lists
 *   480 of them. A rule widened to the whole host would quietly take them out of search.
 *
 * ⚠️ PLAIN GETs, NEVER HEAD. On this domain HEAD and GET land on different edge cache entries
 * (`.claude/rules/deploy-and-live-checks.md`), and the rule must hold on what a crawler gets.
 * The body is cancelled once the headers arrive: only the headers are judged.
 *
 * ⚠️ NO REFERER IS SENT. The hotlink WAF rule blocks a `.glb` whose Referer is a foreign site
 * (a Bing referer reads 403, measured 2026-12-06), and it lets a request with no Referer
 * through. A 403/429/503 is reported INCONCLUSIVE, never as a pass.
 *
 * ⚠️ A PICTURE WITH `X-Robots-Tag: none` IS A FAILURE. `none` means "noindex, nofollow", so a
 * picture passes only when the header is missing altogether.
 *
 * ⚠️ `noindex, noindex` IS A FAILURE. This domain joins the same header from two matching rules
 * with a comma (`docs/CLOUDFLARE-SETUP.md`, the media Transform Rule). The value must be
 * exactly `noindex`, or a second rule has appeared.
 *
 * Run: `node scripts/media-noindex-check.mjs`. Exits 0 only when every line passes. Before the
 * rules go live it MUST exit 1 on the model lines: that is its negative control (2026-12-06).
 * Not wired into a workflow yet, on purpose: the daily run would go red until the rules are
 * live (plan, section 7).
 */

import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_PRODUCT } from './live-products.mjs'

/** Where the live payload is read from, to name a model, a poster and a render. */
const API_BASE = 'https://cms.wear-run.help'

/** Statuses that mean "ask again later", not "the header is wrong". */
const INCONCLUSIVE_STATUSES = new Set([403, 429, 503])

/** One file per zone. The host each one names must be one of `MEDIA_HOSTS`. */
export const RULE_FILES = [
  'media-glb-noindex.wear-run.com.json',
  'media-glb-noindex.wear-run.help.json',
]

/**
 * The only hosts this script ever fetches, one per zone. Written here rather than read from the
 * rule files, so no file data reaches an outbound request; `knownMediaHost` is the one door
 * between a rule's host and a URL.
 */
export const MEDIA_HOSTS = ['media.wear-run.com', 'media.wear-run.help']

/**
 * The entry of `MEDIA_HOSTS` that equals `host`. The returned string comes from the list, never
 * from the argument, which is what keeps a rule file's text out of the URL.
 *
 * @param {string} host
 * @returns {string}
 */
export function knownMediaHost(host) {
  const known = MEDIA_HOSTS.find((candidate) => candidate === host)
  if (known === undefined) {
    throw new Error(`a rule names "${host}", which is not one of the media hosts this check reads`)
  }
  return known
}

/**
 * The one expression shape these rules may have. Anything else (a whole-host rule, a `contains`,
 * a second clause) is refused rather than guessed at, so a widened rule fails the tests.
 */
const EXPRESSION =
  /^\(http\.host eq "([a-z0-9.-]+)" and ends_with\(lower\(http\.request\.uri\.path\), "(\.[a-z0-9]+)"\)\)$/

/**
 * @typedef {{ description: string, expression: string, action: string,
 *   action_parameters: { headers: Record<string, { operation: string, value?: string }> },
 *   enabled: boolean }} RuleBody
 */

/** @returns {{ file: string, rule: RuleBody }[]} */
export function loadRules() {
  const dir = join(import.meta.dirname, '..', 'infra', 'cloudflare')
  return RULE_FILES.map((file) => ({
    file,
    rule: JSON.parse(readFileSync(join(dir, file), 'utf8')),
  }))
}

/**
 * The host and suffix a rule matches, read from its expression.
 *
 * @param {RuleBody} rule
 * @returns {{ host: string, suffix: string }}
 */
export function parseRule(rule) {
  const match = EXPRESSION.exec(rule.expression)
  if (!match) throw new Error(`unrecognised expression: ${rule.expression}`)
  return { host: match[1], suffix: match[2] }
}

/**
 * Whether Cloudflare would apply this rule to a request, for the one shape `parseRule` accepts:
 * the host is equal, and the lower-cased path ends with the suffix.
 *
 * @param {RuleBody} rule
 * @param {string} host
 * @param {string} path
 */
export function ruleMatches(rule, host, path) {
  const { host: ruleHost, suffix } = parseRule(rule)
  return rule.enabled === true && host === ruleHost && path.toLowerCase().endsWith(suffix)
}

/**
 * A model, a poster and a render the viewer really loads, read out of the live payload rather
 * than typed: a re-export renames the model, and a typed address would then measure a 404.
 *
 * @param {unknown} body `GET /api/public/viewer/<product>/<colourway>`
 * @returns {{ model: string, poster: string, render: string } | { error: string }}
 */
export function samplesFromPayload(body) {
  const payload = /** @type {any} */ (body)
  // Separate-file mode puts the model on the colourway; product.glbUrl is null there by
  // construction (the same fallback as scripts/zone-security-probe.mjs).
  const model = payload?.product?.glbUrl ?? payload?.selectedColourway?.glbUrl
  const poster = payload?.selectedColourway?.poster?.url
  const render = payload?.selectedColourway?.render?.url
  if (![model, poster, render].every((url) => typeof url === 'string')) {
    return { error: 'the live payload named no model, poster or render' }
  }
  for (const url of [model, poster, render]) {
    try {
      new URL(url)
    } catch {
      return { error: `the live payload named "${url}", which is not an absolute address` }
    }
  }
  return { model, poster, render }
}

/**
 * Every address to read, and what it must answer: the payload's three paths on every host a
 * rule names. A path is expected to carry `noindex` exactly when the rule for that host matches
 * it, so the expectation comes from the rule body, not from a second list.
 *
 * @param {{ model: string, poster: string, render: string }} samples
 * @param {RuleBody[]} rules
 * @returns {{ url: string, want: 'noindex' | 'absent' }[]}
 */
export function expectations(samples, rules) {
  const paths = [samples.model, samples.poster, samples.render].map((url) => new URL(url).pathname)
  const out = []
  for (const rule of rules) {
    const host = knownMediaHost(parseRule(rule).host)
    for (const path of paths) {
      out.push({
        url: `https://${host}${path}`,
        want: /** @type {'noindex' | 'absent'} */ (
          ruleMatches(rule, host, path) ? 'noindex' : 'absent'
        ),
      })
    }
  }
  return out
}

/**
 * @typedef {{ url: string, want: 'noindex' | 'absent', status?: number,
 *   robots?: string | null, error?: string }} Observation
 */

/**
 * @param {Observation} o
 * @returns {{ verdict: 'pass' | 'fail' | 'inconclusive', line: string }}
 */
export function judge(o) {
  // ⚠️ "absent" is judged by the header being MISSING, never by comparing a word: `none` is a
  // real X-Robots-Tag value meaning "noindex, nofollow", and a check that printed a missing
  // header as `none` passed a poster that carried it (spec review, 2026-12-06).
  const present = o.robots != null && o.robots.trim() !== ''
  const got = present ? /** @type {string} */ (o.robots).trim() : 'absent'
  const head = `want=${o.want}  got=${got}  http=${o.status ?? '-'}  ${o.url}`
  if (o.error) return { verdict: 'inconclusive', line: `?    ${head}  (${o.error})` }
  if (o.status !== undefined && INCONCLUSIVE_STATUSES.has(o.status)) {
    return { verdict: 'inconclusive', line: `?    ${head}  (blocked or busy: not a pass)` }
  }
  if (o.status !== 200) return { verdict: 'fail', line: `no   ${head}  (not 200)` }
  const ok = o.want === 'noindex' ? present && got.toLowerCase() === 'noindex' : !present
  return { verdict: ok ? 'pass' : 'fail', line: `${ok ? 'yes' : 'no '}  ${head}` }
}

/**
 * @param {Observation[]} observations
 * @returns {{ ok: boolean, lines: string[], counts: Record<string, number> }}
 */
export function evaluate(observations) {
  const counts = { pass: 0, fail: 0, inconclusive: 0 }
  const lines = []
  for (const o of observations) {
    const { verdict, line } = judge(o)
    counts[verdict] += 1
    lines.push(line)
  }
  const ok = observations.length > 0 && counts.pass === observations.length
  return { ok, lines, counts }
}

/** One plain GET; the status and `X-Robots-Tag`, then the body is dropped. */
export async function readRobots(url) {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'run-apparel-media-noindex-check' },
      signal: AbortSignal.timeout(120_000),
    })
    const result = { status: response.status, robots: response.headers.get('x-robots-tag') }
    await response.body?.cancel()
    return result
  } catch (error) {
    return { error: error.message ?? String(error) }
  }
}

async function main() {
  const rules = loadRules().map(({ rule }) => rule)
  const payloadUrl = `${API_BASE}/api/public/viewer/${DEFAULT_PRODUCT.slug}/${DEFAULT_PRODUCT.colourway}`
  let body
  try {
    const response = await fetch(payloadUrl, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    body = await response.json()
  } catch (error) {
    console.log(`? the live payload could not be read (${error.message ?? String(error)})`)
    console.log('INCONCLUSIVE: nothing was checked')
    process.exit(1)
  }
  const samples = samplesFromPayload(body)
  if ('error' in samples) {
    console.log(`? ${samples.error}`)
    console.log('INCONCLUSIVE: nothing was checked')
    process.exit(1)
  }

  const observations = []
  for (const expected of expectations(samples, rules)) {
    observations.push({ ...expected, ...(await readRobots(expected.url)) })
  }
  const { ok, lines, counts } = evaluate(observations)
  console.log('media noindex check: X-Robots-Tag on models and pictures, both media hosts\n')
  for (const line of lines) console.log(line)
  console.log(
    `\n${ok ? 'PASS' : 'FAIL'}: ${counts.pass} passed, ${counts.fail} failed, ` +
      `${counts.inconclusive} inconclusive, of ${observations.length}`,
  )
  process.exit(ok ? 0 : 1)
}

const isMain = process.argv[1] && import.meta.filename === realpathSync(process.argv[1])
if (isMain) await main()
