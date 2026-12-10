/**
 * Assert the zone settings that live ONLY in Cloudflare's dashboard and are read through its API.
 *
 * WHAT IT GUARDS. "Share site and page insights" (`site_insights_sharing`). From 15 January 2027
 * Cloudflare shares, for every domain where it is on, page addresses (hostname and path) with
 * search and AI services (blog.cloudflare.com/ai-discovery, 8 Dec 2026). The owner's choices:
 * - wear-run.help OFF (2026-12-09, switched in the dashboard);
 * - wear-run.com ON (2026-12-10, switched back on in the dashboard "in hope that more AI will
 *   refer to our company"), with the private document links SHIELDED.
 * Both changes are in the account's Cloudflare audit log (Manage account → Audit logs, resource
 * `site_insights_sharing`): wear-run.com switched OFF on 2026-12-09 at 15:27:50 UTC and back ON
 * on 2026-12-10 at 04:06:47 UTC (read 10 Dec 2026).
 *
 * THE SHIELD. The setting is one per domain and covers every hostname in it, and the private
 * document links (catalogue./profile.wear-run.com/<code>) are in wear-run.com and put their
 * secret code in the path (.claude/rules/apex-and-private-pdfs.md). Cloudflare's page "Share site
 * and page insights" (read 9 Dec 2026): sharing "will exclude sites or pages where the verifier is
 * blocked by a WAF rule or robots.txt rules explicitly targeting its user agent", and the verifier
 * "will ignore wildcard disallows". So while wear-run.com shares, both document hosts must serve
 * a robots.txt group naming `Cloudflare-Verifier` with `Disallow: /` (infra/apex-404 `ROBOTS_TXT`).
 * This reads it live, because a deploy, a rollback or a zone rule could take it away.
 *
 * Each setting is in no file, so a click in the dashboard could change it and nothing here would
 * notice: the same shape as `queue-settings-probe.mjs`, whose rules this follows.
 *
 * ⚠️ THE CENTRAL RULE: "I could not read it" MUST NOT LOOK LIKE "it is as expected". A missing
 * token, an API refusal, a zone that cannot be found, a value this script does not know, or a
 * robots.txt that cannot be fetched all exit INCONCLUSIVE (2) and say which. Only real readings
 * that match every expectation pass; a real reading of anything else fails (1).
 *
 * PERMISSIONS. Read-only on the CI token, in a Zone policy scoped to the two zones (added
 * 2026-12-10, docs/CLOUDFLARE-SETUP.md 11.7): Zone → Zone → Read (to find each zone's id by
 * name: `GET /zones?name=`) and Zone → Zone Settings → Read
 * (`GET /zones/<id>/settings/site_insights_sharing`). robots.txt is public and needs no token.
 */
import { realpathSync } from 'node:fs'

/** The setting's API name, as Cloudflare's page gives it. Valid values: "on" and "off". */
export const SETTING = 'site_insights_sharing'

/** Each zone the probe reads, and the value the owner chose for it. A rename fails loudly. */
export const EXPECTED = Object.freeze({ 'wear-run.com': 'on', 'wear-run.help': 'off' })

/** Zones checked, in a fixed order. */
export const REQUIRED_ZONES = Object.keys(EXPECTED)

/** The zone whose sharing must come with the shield, and the hosts the shield covers. */
export const SHIELDED_ZONE = 'wear-run.com'
export const SHIELDED_HOSTS = ['catalogue.wear-run.com', 'profile.wear-run.com']

/** Cloudflare's verifier, as its page names the user agent. */
export const VERIFIER = 'Cloudflare-Verifier'

const INCONCLUSIVE = 2

/** The answer for "nothing was measured": exit 2 and the reason, in the workflow's words. */
function inconclusive(reason) {
  return {
    code: INCONCLUSIVE,
    lines: [
      `::warning::zone-settings-probe INCONCLUSIVE — ${reason}`,
      '   Not a pass and not a failure. Nothing was measured.',
    ],
  }
}

/**
 * A robots.txt as RFC 9309 groups it: consecutive `User-agent` lines start a group, and its
 * `Allow`/`Disallow` rules run until the next `User-agent` that follows a rule. Comments and
 * other fields are dropped; agents are lower-cased.
 *
 * @param {string} text
 * @returns {{ agents: string[], rules: { allow: boolean, path: string }[] }[]}
 */
function robotsGroups(text) {
  const groups = []
  let group = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim()
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line)
    if (!match) continue
    const field = match[1].toLowerCase()
    const value = match[2].trim()
    if (field === 'user-agent') {
      if (!group || group.rules.length > 0) {
        group = { agents: [], rules: [] }
        groups.push(group)
      }
      group.agents.push(value.toLowerCase())
    } else if ((field === 'allow' || field === 'disallow') && group) {
      group.rules.push({ allow: field === 'allow', path: value })
    }
  }
  return groups
}

/** Every rule that applies to `agent`, all of its groups combined (RFC 9309 §2.2.1). */
function rulesFor(groups, agent) {
  return groups.filter((g) => g.agents.includes(agent)).flatMap((g) => g.rules)
}

/**
 * Does this robots.txt keep Cloudflare's verifier off the WHOLE host? Only when the groups that
 * name the verifier itself (a `*` does not count: the verifier ignores wildcard disallows) hold
 * `Disallow: /` and no non-empty `Allow`: under RFC 9309 §2.2.2 the longest match wins and an
 * equal Allow beats a Disallow, so `Allow: /` reopens everything and `Allow: /a` reopens every
 * code that starts with "a" (spec review, 10 Dec 2026).
 *
 * @param {unknown} text
 * @returns {boolean}
 */
export function verifierBlocked(text) {
  if (typeof text !== 'string') return false
  const rules = rulesFor(robotsGroups(text), VERIFIER.toLowerCase())
  return (
    rules.some((r) => !r.allow && r.path === '/') && !rules.some((r) => r.allow && r.path !== '')
  )
}

/**
 * Does this robots.txt shut out EVERY crawler (`User-agent: *` with `Disallow: /`)? The shield
 * must not: link previews of a shared document fetch the page. It could happen without anyone
 * writing it, if a line `User-agent: *` were put directly in front of the verifier's group,
 * which RFC 9309 then reads as one group (spec review, 10 Dec 2026).
 *
 * @param {unknown} text
 * @returns {boolean}
 */
export function everyoneBlocked(text) {
  if (typeof text !== 'string') return false
  return rulesFor(robotsGroups(text), '*').some((r) => !r.allow && r.path === '/')
}

/**
 * The whole decision, as a pure function, so the PASS path can be tested without a token
 * (apps/cms/src/zoneSettingsProbe.test.ts).
 *
 * @param {Record<string, unknown>} readings zone name → the `value` the API returned
 * @param {Record<string, unknown>} [robots] shielded host → its robots.txt text (`''` for a 404
 *   or 410, which RFC 9309 reads as "no rules"; anything not a string means it was not read)
 * @returns {{ ok: boolean, inconclusive: string | null, failures: string[], unread: string[],
 *   checked: number }}
 */
export function evaluateZones(readings, robots = {}) {
  const failures = []
  const unknown = []
  let checked = 0
  for (const zone of REQUIRED_ZONES) {
    const value = readings?.[zone]
    const expected = EXPECTED[zone]
    if (value !== 'on' && value !== 'off') {
      unknown.push(`${zone}: ${value === undefined ? 'not read' : JSON.stringify(value)}`)
      continue
    }
    if (value !== expected) {
      failures.push(
        `${zone}: ${SETTING} is ${value.toUpperCase()}, but the owner chose ${expected.toUpperCase()} ` +
          `(scripts/zone-settings-probe.mjs, EXPECTED). Set it back in the dashboard → the domain → ` +
          'Agent Readiness → Overview → "Share site and page insights", or record a new decision here.',
      )
      continue
    }
    checked += 1
    if (zone === SHIELDED_ZONE && value === 'on') {
      for (const host of SHIELDED_HOSTS) {
        const text = robots?.[host]
        if (typeof text !== 'string') {
          unknown.push(`${host}/robots.txt: not read (refused, server error or not plain text)`)
        } else if (!verifierBlocked(text)) {
          failures.push(
            `${host}/robots.txt does not block ${VERIFIER}${text === '' ? ' (empty or missing)' : ''}, ` +
              `while ${zone} shares page addresses: the private link codes could be shared from ` +
              '15 Jan 2027. Deploy infra/apex-404 (ROBOTS_TXT), or switch the setting off.',
          )
        } else if (everyoneBlocked(text)) {
          failures.push(
            `${host}/robots.txt shuts out every crawler (User-agent: * with Disallow: /), so link ` +
              `previews of a shared document stop working; only ${VERIFIER} should be blocked.`,
          )
        }
      }
    }
  }
  if (unknown.length > 0 && failures.length === 0) {
    return {
      ok: false,
      inconclusive: `no reading for ${unknown.join('; ')}`,
      failures: [],
      unread: unknown,
      checked,
    }
  }
  return { ok: failures.length === 0, inconclusive: null, failures, unread: unknown, checked }
}

async function getJson(fetchImpl, url, token) {
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
  })
  const payload = await res.json().catch(() => null)
  if (!res.ok || !payload?.success) {
    const messages = (payload?.errors ?? []).map((e) => e.message).join('; ')
    return { error: `${res.status}${messages ? ` — ${messages}` : ''}` }
  }
  return { result: payload.result }
}

/**
 * robots.txt as a visitor gets it.
 * - 2xx plain text: the file.
 * - 404 or 410: `''`. The host has no robots.txt, and RFC 9309 §2.3.1.3 lets a crawler take
 *   the whole host then, so the verifier is NOT blocked: a FAILURE. (The Worker answers 404
 *   when its robots path is gone, e.g. after a rollback.)
 * - Anything else is `null`, INCONCLUSIVE: a 403 or 429 (`.github/CLAUDE.md`: a refusal sent to
 *   a runner says nothing about what Cloudflare's verifier gets, spec review 10 Dec 2026), a
 *   5xx, a 2xx that is not plain text (a challenge page), or a network error.
 *
 * @param {string} host
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<string | null>}
 */
export async function getRobots(host, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`https://${host}/robots.txt`, {
      signal: AbortSignal.timeout(20_000),
    })
    if (res.status === 404 || res.status === 410) return ''
    const type = res.headers.get('content-type') ?? ''
    if (res.ok && type.startsWith('text/plain')) return await res.text()
    return null
  } catch {
    return null
  }
}

/**
 * The whole probe, with `fetch` passed in so every path from a live answer to a verdict can be
 * tested (apps/cms/src/zoneSettingsProbe.test.ts). Prints nothing and never exits.
 *
 * @param {{ token?: string, fetchImpl?: typeof fetch }} options
 * @returns {Promise<{ code: 0 | 1 | 2, lines: string[] }>}
 */
export async function runProbe({ token, fetchImpl = fetch }) {
  if (!token) return inconclusive('CLOUDFLARE_API_TOKEN is not set')

  // EACH ZONE IS READ ON ITS OWN, AND AN ERROR ON ONE DOES NOT END THE RUN (spec review, 10 Dec
  // 2026): giving up at the first error threw away a mismatch already read on the other zone, and
  // the weekly issue then said "nothing was checked". Errors are kept per zone, and evaluateZones
  // ranks a measured failure above anything unread, as it does for robots.txt.
  const readings = {}
  const reasons = {}
  for (const zone of REQUIRED_ZONES) {
    try {
      const found = await getJson(
        fetchImpl,
        `https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(zone)}`,
        token,
      )
      if (found.error) {
        reasons[zone] =
          `could not look up ${zone} (${found.error}); the token needs Zone → Zone → Read`
        continue
      }
      const id =
        Array.isArray(found.result) && found.result.length === 1 ? found.result[0]?.id : null
      if (!id) {
        reasons[zone] =
          `${zone}: the API returned ${Array.isArray(found.result) ? found.result.length : 'no'} ` +
          'zones for that name, so nothing was checked'
        continue
      }
      const setting = await getJson(
        fetchImpl,
        `https://api.cloudflare.com/client/v4/zones/${id}/settings/${SETTING}`,
        token,
      )
      if (setting.error) {
        reasons[zone] =
          `could not read ${SETTING} on ${zone} (${setting.error}); the token needs Zone → Zone Settings → Read`
        continue
      }
      readings[zone] = setting.result?.value
    } catch (error) {
      reasons[zone] =
        `${zone}: the request failed: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  const robots = {}
  for (const host of SHIELDED_HOSTS) robots[host] = await getRobots(host, fetchImpl)

  const verdict = evaluateZones(readings, robots)
  /** An unread item, with the API's own reason when there is one. */
  const explain = (item) => {
    const zone = REQUIRED_ZONES.find((z) => item.startsWith(`${z}:`) && reasons[z])
    return zone ? reasons[zone] : item
  }
  if (verdict.inconclusive) return inconclusive(verdict.unread.map(explain).join('; '))
  if (!verdict.ok) {
    return {
      code: 1,
      lines: [
        `::error::${SETTING} is not as the owner chose, or the shield is missing:`,
        ...verdict.failures.map((line) => `   • ${line}`),
        // Said, not dropped, when a real failure and an unread item meet in one run.
        ...verdict.unread.map((item) => `   (also not read: ${explain(item)})`),
      ],
    }
  }
  return {
    code: 0,
    lines: [
      ...REQUIRED_ZONES.map(
        (zone) => `   ${zone.padEnd(14)} ${SETTING} ${EXPECTED[zone].padEnd(3)}  OK`,
      ),
      ...SHIELDED_HOSTS.map((host) => `   ${host} blocks ${VERIFIER}  OK`),
      'OK    "Share site and page insights" is as chosen, and the private links are shielded.',
    ],
  }
}

const isMain = process.argv[1] && import.meta.filename === realpathSync(process.argv[1])
if (isMain) {
  const { code, lines } = await runProbe({ token: process.env.CLOUDFLARE_API_TOKEN })
  for (const line of lines) (code === 1 ? console.error : console.log)(line)
  process.exit(code)
}
