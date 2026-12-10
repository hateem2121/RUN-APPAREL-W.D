#!/usr/bin/env node
/**
 * SC-7: no private-link code outside Cloudflare's secret store (audit INF-02, owner's choice
 * 30 Nov 2026). Weekly, from .github/workflows/private-links.yml; watched for SUCCESS by
 * heartbeat.yml, so a red run or a run that stops running both raise an alarm.
 *
 * WHY (29–30 Nov 2026). Two UptimeRobot monitors fetched code-bearing paths on the private
 * document hosts ~566 times a day, and every visit's URL — the code is the path — was stored in
 * Workers Logs (audit evidence E-036). The rule "never log or print a code" lived only in prose.
 * This is the check behind it. It fails when:
 *   monitors — an UptimeRobot monitor mentions a document host with any path other than a known
 *              code-free one (the health address, security.txt, robots.txt, or the bare host). Every string
 *              field of a monitor is searched, not only `url`: a header or keyword can hold one.
 *   setting  — the private-link Worker's deployed log setting writes the automatic request log
 *              again (`observability.logs.invocation_logs` not false). infra/apex-404/wrangler.jsonc
 *              holds the intended value; this reads what is LIVE.
 *   events   — a log event since the Worker's latest deployment (at most 7 days back) carries a
 *              request URL other than the health address. Counted, never read.
 *
 * 🔴 IT NEVER PRINTS A URL, A PATH OR A MONITOR'S NAME. GitHub Actions logs are public (the
 * 11 Sep 2026 presigned-link leak). It prints monitor IDs, counts and fixed sentences only; the
 * tests in check-private-links.test.mjs feed it a code and assert the code never reaches output.
 *
 * Needs CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID (CI's existing pair: it already queries
 * Workers Logs in scripts/page-store-digest.mjs) and UPTIMEROBOT_READ_KEY, a READ-ONLY UptimeRobot
 * key the owner creates and saves himself (owner's choice 30 Nov 2026). A missing input is a
 * failure, never a skipped pass.
 *
 * APIs read 30 Nov 2026: UptimeRobot v3 `GET /v3/monitors` (cdn.uptimerobot.com/api/openapi.yaml,
 * version 3.0: `limit` ≤ 200, `nextLink`, monitor `id`); Cloudflare script-settings, deployments and
 * Workers observability telemetry query (Cloudflare OpenAPI).
 *
 * Usage: node scripts/check-private-links.mjs
 */

import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { DOCUMENT_HOSTS, RETIRED_DOCUMENT_HOSTS } from '../infra/apex-404/documents.js'
import { HEALTH_PATH } from '../infra/apex-404/health.js'

export const SCRIPT = 'run-apparel-apex-404'

/** The only URLs allowed in this Worker's log events: each host's bare health address. */
export const HEALTH_URLS = Object.freeze(
  DOCUMENT_HOSTS.map((host) => `https://${host}${HEALTH_PATH}`),
)

/**
 * An error this script raised itself, whose message is fixed text. ONLY its message is printed.
 * Any other error prints its name alone: a JSON parser's message quotes the body it choked on,
 * and UptimeRobot's body holds monitor URLs (spec review, 30 Nov 2026).
 */
class Plain extends Error {}

/** @param {unknown} error */
export function describeError(error) {
  if (error instanceof Plain) return error.message
  return error instanceof Error ? error.name : 'unknown error'
}

/** Paths on a document host that can never hold a code (codes.js alphabet; index.js). */
export const CODE_FREE_PATHS = Object.freeze([
  '',
  '/',
  HEALTH_PATH,
  '/.well-known/security.txt',
  // Since 2026-12-10 (the Cloudflare-Verifier shield, index.js ROBOTS_TXT): a monitor may watch it.
  '/robots.txt',
])

/**
 * The retired .help hosts too (2026-12-01): they no longer open anything, but a code written
 * after one is still the LIVE code — the same words open the wear-run.com address — so a
 * monitor holding one is still a leak.
 */
const MENTIONED_HOSTS = [...DOCUMENT_HOSTS, ...RETIRED_DOCUMENT_HOSTS]

const HOST_PATTERN = new RegExp(
  `(?:^|[^a-z0-9.-])(${MENTIONED_HOSTS.map((h) => h.replaceAll('.', '\\.')).join('|')})(?::\\d+)?([^\\s"'<>]*)`,
  'gi',
)

/**
 * Every place a document host appears in a value, with whether the path after it is code-free.
 * The whole rest of the address counts, query and fragment included.
 *
 * @param {unknown} value any JSON value
 * @returns {{ codeFree: boolean }[]}
 */
export function hostMentions(value) {
  const text = JSON.stringify(value ?? null).replaceAll('\\/', '/')
  const found = []
  for (const match of text.matchAll(HOST_PATTERN)) {
    // The WHOLE rest must be code-free: a query or fragment can carry a code too, and the
    // Worker answers only a bare `/_health` (spec review, 30 Nov 2026).
    found.push({ codeFree: CODE_FREE_PATHS.includes((match[2] ?? '').toLowerCase()) })
  }
  return found
}

/**
 * @param {{ id?: unknown }[]} monitors
 * @returns {{ watched: (string)[], offending: string[] }} monitor IDs only
 */
export function judgeMonitors(monitors) {
  const watched = []
  const offending = []
  for (const monitor of monitors) {
    const mentions = hostMentions(monitor)
    if (mentions.length === 0) continue
    const id = String(monitor.id ?? 'unknown')
    watched.push(id)
    if (mentions.some((m) => !m.codeFree)) offending.push(id)
  }
  return { watched, offending }
}

/**
 * @param {unknown} observability the deployed script settings' `observability`
 * @returns {boolean} true when no automatic request log can be written
 */
export function requestLogOff(observability) {
  // A missing block is judged NOT off: the check must not pass on a shape it cannot read.
  const o =
    /** @type {{ enabled?: boolean, logs?: { enabled?: boolean, invocation_logs?: boolean } } | null} */ (
      observability
    )
  return o?.enabled === false || o?.logs?.enabled === false || o?.logs?.invocation_logs === false
}

/**
 * A count query, never an events query: nothing it returns can hold a URL. It counts this
 * Worker's events whose URL is anything but one of the bare health addresses (two since the .help pair was retired, 2026-12-01) (`not_in`,
 * exact match). Measured live 30 Nov 2026, count-only: `not_in` left exactly the rest
 * (4,518 − 143 = 4,375) and `in` splits its comma list (143 + 130 = 273). A looser match
 * forgives a code: `not_includes "/_health"` hid `/_health?<code>`, `ends_with` hid
 * `/<code>/_health` (spec review, 30 Nov 2026).
 *
 * @param {number} from
 * @param {number} to
 */
export function eventCountQuery(from, to) {
  return {
    queryId: 'sc7-non-health-urls',
    view: 'calculations',
    dry: true,
    ignoreSeries: true,
    timeframe: { from, to },
    parameters: {
      calculations: [{ operator: 'count' }],
      filters: [
        { key: '$workers.scriptName', operation: 'eq', type: 'string', value: SCRIPT },
        { key: '$workers.event.request.url', operation: 'exists', type: 'string' },
        {
          key: '$workers.event.request.url',
          operation: 'not_in',
          type: 'string',
          value: HEALTH_URLS.join(','),
        },
      ],
    },
  }
}

/**
 * ⚠️ A SAMPLED COUNT IS NOT A COUNT. The query API samples: `result.statistics.abr_level` came
 * back 10 and even 1000 on 30 Nov 2026, and a rare path then read 0 although it had a real hit
 * (project note "workers-logs-query-sampling"). One code-bearing line is exactly such a rare
 * event, so only an exact answer (`abr_level` 1) is believed; anything else is UNREADABLE.
 */
export const DAY_MS = 24 * 3600 * 1000

/** @param {any} body the query response */
export function countFrom(body) {
  const level = body?.result?.statistics?.abr_level
  if (level !== 1) throw new Plain(`a sampled count (abr_level ${Number(level) || 'missing'})`)
  const aggregates = body?.result?.calculations?.[0]?.aggregates
  if (!Array.isArray(aggregates)) throw new Plain('count missing from the query response')
  return aggregates.reduce((sum, a) => sum + (Number(a?.value) || 0), 0)
}

/**
 * @param {{ monitors: { watched: string[], offending: string[] } | null, logOff: boolean | null, events: number | null, unreadable: string[] }} r
 * @returns {{ ok: boolean, lines: string[] }}
 */
export function report(r) {
  const lines = []
  let ok = r.unreadable.length === 0
  for (const what of r.unreadable)
    lines.push(`UNREADABLE: ${what} could not be read (see this run).`)
  if (r.monitors) {
    lines.push(
      `Monitors on the private document hosts: ${r.monitors.watched.length} (IDs ${r.monitors.watched.join(', ') || 'none'}).`,
    )
    if (r.monitors.offending.length > 0) {
      ok = false
      lines.push(
        `FAIL monitors: ${r.monitors.offending.join(', ')} watch a path that is not code-free. Point them at ${HEALTH_PATH} (docs/RUNBOOK.md → "Private document links").`,
      )
    }
  }
  if (r.logOff === false) {
    ok = false
    lines.push(
      `FAIL setting: ${SCRIPT} writes the automatic request log again (invocation_logs is not false).`,
    )
  }
  if (r.events !== null && r.events > 0) {
    ok = false
    lines.push(
      `FAIL events: ${r.events} log event(s) since the latest deploy carry a URL other than ${HEALTH_PATH}.`,
    )
  }
  if (ok)
    lines.push(
      'PASS: no private-link path in a monitor, the request log is off, 0 events carry a link URL.',
    )
  return { ok, lines }
}

/** @param {typeof fetch} fetchImpl @param {Record<string, string | undefined>} env */
export async function run(fetchImpl, env, now = Date.now()) {
  /** @type {string[]} */
  const unreadable = []
  const token = env.CLOUDFLARE_API_TOKEN
  const account = env.CLOUDFLARE_ACCOUNT_ID
  const urKey = env.UPTIMEROBOT_READ_KEY
  const cf = async (path, init = {}) => {
    const response = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${account}${path}`,
      {
        ...init,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
      },
    )
    if (!response.ok) throw new Plain(`HTTP ${response.status}`)
    return response.json()
  }

  let monitors = null
  if (!urKey) unreadable.push('UptimeRobot (UPTIMEROBOT_READ_KEY is not set)')
  else {
    try {
      const all = []
      let next = 'https://api.uptimerobot.com/v3/monitors?limit=200'
      for (let page = 0; next && page < 50; page += 1) {
        // Follow only UptimeRobot's own API: the key must never go anywhere else.
        if (new URL(next).origin !== 'https://api.uptimerobot.com')
          throw new Plain('foreign nextLink')
        const response = await fetchImpl(next, {
          headers: { authorization: `Bearer ${urKey}` },
          signal: AbortSignal.timeout(30_000),
        })
        if (!response.ok) throw new Plain(`HTTP ${response.status}`)
        const body = await response.json()
        if (!Array.isArray(body?.data)) throw new Plain('no data array')
        all.push(...body.data)
        next = body.nextLink ?? null
      }
      if (next) throw new Plain('more than 50 pages')
      monitors = judgeMonitors(all)
    } catch (error) {
      unreadable.push(`UptimeRobot monitors (${describeError(error)})`)
    }
  }

  let logOff = null
  let events = null
  if (!token || !account)
    unreadable.push('Cloudflare (CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set)')
  else {
    try {
      const settings = await cf(`/workers/scripts/${SCRIPT}/script-settings`)
      logOff = requestLogOff(settings?.result?.observability)
    } catch (error) {
      unreadable.push(`the Worker's log setting (${describeError(error)})`)
    }
    try {
      const deployments = await cf(`/workers/scripts/${SCRIPT}/deployments`)
      // The newest by date, not by list position (the API's order was newest-first on 30 Nov
      // 2026, but nothing promises it).
      const dates = (deployments?.result?.deployments ?? [])
        .map((d) => Date.parse(d?.created_on ?? ''))
        .filter((t) => !Number.isNaN(t))
      if (dates.length === 0) throw new Plain('no deployment date')
      const latest = Math.max(...dates)
      const from = Math.max(latest, now - 7 * 24 * 3600 * 1000)
      // One query per day: a short window is what came back exact on 30 Nov (24 h at
      // abr_level 1), and every window must be exact or the whole check is unreadable.
      let total = 0
      for (let start = from; start < now; start += DAY_MS) {
        total += countFrom(
          await cf('/workers/observability/telemetry/query', {
            method: 'POST',
            body: JSON.stringify(eventCountQuery(start, Math.min(start + DAY_MS, now))),
          }),
        )
      }
      events = total
    } catch (error) {
      unreadable.push(`the Worker's log events (${describeError(error)})`)
    }
  }
  return report({ monitors, logOff, events, unreadable })
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
if (invokedDirectly) {
  const { ok, lines } = await run(fetch, process.env)
  for (const line of lines) console.log(line)
  process.exit(ok ? 0 : 1)
}
