/**
 * Assert the zone settings that live ONLY in Cloudflare's dashboard and are read through its API.
 *
 * WHAT IT GUARDS. "Share site and page insights" (`site_insights_sharing`). From 15 January 2027
 * Cloudflare shares, for every domain where it is on, page addresses (hostname and path) with
 * search and AI services (blog.cloudflare.com/ai-discovery, 8 Dec 2026). The owner's choices:
 * - wear-run.help OFF (2026-12-09, switched in the dashboard at 15:27-15:28 UTC that day);
 * - wear-run.com ON (2026-12-10, switched back on in the dashboard at 04:06:47 UTC "in hope that
 *   more AI will refer to our company"), with the private document links SHIELDED.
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

function inconclusive(reason) {
  console.log(`::warning::zone-settings-probe INCONCLUSIVE — ${reason}`)
  console.log('   Not a pass and not a failure. Nothing was measured.')
  process.exit(INCONCLUSIVE)
}

/**
 * Does this robots.txt keep Cloudflare's verifier off the whole host? True only for a group
 * whose `User-agent` lines name the verifier itself (a `*` does not count: the verifier ignores
 * wildcard disallows) and which holds `Disallow: /`. Groups follow RFC 9309: consecutive
 * `User-agent` lines start one, and its rules run until the next `User-agent` after a rule.
 *
 * @param {unknown} text
 * @returns {boolean}
 */
export function verifierBlocked(text) {
  if (typeof text !== 'string') return false
  let agents = []
  let inRules = false
  let blocked = false
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim()
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line)
    if (!match) continue
    const field = match[1].toLowerCase()
    const value = match[2].trim()
    if (field === 'user-agent') {
      if (inRules) {
        agents = []
        inRules = false
      }
      agents.push(value.toLowerCase())
    } else if (field === 'allow' || field === 'disallow') {
      inRules = true
      if (field === 'disallow' && value === '/' && agents.includes(VERIFIER.toLowerCase())) {
        blocked = true
      }
    }
  }
  return blocked
}

/**
 * The whole decision, as a pure function, so the PASS path can be tested without a token
 * (apps/cms/src/zoneSettingsProbe.test.ts).
 *
 * @param {Record<string, unknown>} readings zone name → the `value` the API returned
 * @param {Record<string, unknown>} [robots] shielded host → its robots.txt text (anything not a
 *   string means it could not be fetched)
 * @returns {{ ok: boolean, inconclusive: string | null, failures: string[], checked: number }}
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
          unknown.push(`${host}/robots.txt: not fetched`)
        } else if (!verifierBlocked(text)) {
          failures.push(
            `${host}/robots.txt does not block ${VERIFIER}, while ${zone} shares page addresses: ` +
              'the private link codes could be shared from 15 Jan 2027. Deploy infra/apex-404 ' +
              '(ROBOTS_TXT), or switch the setting off.',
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
      checked,
    }
  }
  return { ok: failures.length === 0, inconclusive: null, failures, checked }
}

async function getJson(url, token) {
  const res = await fetch(url, {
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

/** robots.txt as a visitor gets it; null when it cannot be read (status, network). */
async function getRobots(host) {
  try {
    const res = await fetch(`https://${host}/robots.txt`, { signal: AbortSignal.timeout(20_000) })
    return res.ok ? await res.text() : null
  } catch {
    return null
  }
}

async function main() {
  const TOKEN = process.env.CLOUDFLARE_API_TOKEN
  if (!TOKEN) inconclusive('CLOUDFLARE_API_TOKEN is not set')

  const readings = {}
  try {
    for (const zone of REQUIRED_ZONES) {
      const found = await getJson(
        `https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(zone)}`,
        TOKEN,
      )
      if (found.error) {
        inconclusive(
          `could not look up ${zone} (${found.error}); the token needs Zone → Zone → Read`,
        )
      }
      const id =
        Array.isArray(found.result) && found.result.length === 1 ? found.result[0]?.id : null
      if (!id) {
        inconclusive(
          `${zone}: the API returned ${Array.isArray(found.result) ? found.result.length : 'no'} ` +
            'zones for that name, so nothing was checked',
        )
      }
      const setting = await getJson(
        `https://api.cloudflare.com/client/v4/zones/${id}/settings/${SETTING}`,
        TOKEN,
      )
      if (setting.error) {
        inconclusive(
          `could not read ${SETTING} on ${zone} (${setting.error}); the token needs Zone → Zone Settings → Read`,
        )
      }
      readings[zone] = setting.result?.value
    }
  } catch (error) {
    inconclusive(`the request failed: ${error instanceof Error ? error.message : String(error)}`)
  }

  const robots = {}
  for (const host of SHIELDED_HOSTS) robots[host] = await getRobots(host)

  const verdict = evaluateZones(readings, robots)
  if (verdict.inconclusive) inconclusive(verdict.inconclusive)
  if (!verdict.ok) {
    console.error(`\n::error::${SETTING} is not as the owner chose, or the shield is missing:`)
    for (const line of verdict.failures) console.error(`   • ${line}`)
    process.exit(1)
  }
  for (const zone of REQUIRED_ZONES) {
    console.log(`   ${zone.padEnd(14)} ${SETTING} ${EXPECTED[zone].padEnd(3)}  OK`)
  }
  for (const host of SHIELDED_HOSTS) console.log(`   ${host} blocks ${VERIFIER}  OK`)
  console.log(
    'OK    "Share site and page insights" is as chosen, and the private links are shielded.',
  )
}

const isMain = process.argv[1] && import.meta.filename === realpathSync(process.argv[1])
if (isMain) await main()
