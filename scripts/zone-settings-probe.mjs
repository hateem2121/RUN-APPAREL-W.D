/**
 * Assert the zone settings that live ONLY in Cloudflare's dashboard and are read through its API.
 *
 * WHAT IT GUARDS. "Share site and page insights" (`site_insights_sharing`) is OFF on wear-run.com
 * and wear-run.help since 2026-12-09 (owner's decision, switched in the dashboard at 15:27-15:28
 * UTC that day and read back off). From 15 January 2027 Cloudflare shares, for every site where
 * it is on, each page's hostname and path with search and AI services (blog.cloudflare.com/
 * ai-discovery, 8 Dec 2026: "turn the setting off before January 15 and nothing is shared"), and
 * the private document links put their secret code in the path (catalogue./profile.wear-run.com
 * /<code>; .claude/rules/apex-and-private-pdfs.md). The setting is in no file, so a click in the
 * dashboard could turn it back on and nothing here would notice: the same shape as
 * `queue-settings-probe.mjs`, whose rules this follows.
 *
 * ⚠️ THE CENTRAL RULE: "I could not read the setting" MUST NOT LOOK LIKE "the setting is off".
 * A missing token, an API refusal, a zone that cannot be found, or a value this script does not
 * know all exit INCONCLUSIVE (2) and say which. Only a real reading of "off" on both zones passes;
 * a real reading of anything else fails (1).
 *
 * PERMISSIONS. Two read-only permissions on the CI token, scoped to the two zones: Zone → Zone →
 * Read (to find each zone's id by name: `GET /zones?name=`) and Zone → Zone Settings → Read
 * (`GET /zones/<id>/settings/site_insights_sharing`, Cloudflare's "Share site and page insights"
 * page, read 2026-12-09). Until both exist this reports INCONCLUSIVE, by design.
 */
import { realpathSync } from 'node:fs'

/** The setting's API name, as Cloudflare's page gives it. Valid values: "on" and "off". */
export const SETTING = 'site_insights_sharing'

/** Both zones whose pages could carry a link code. A rename fails loudly, never passes. */
export const REQUIRED_ZONES = ['wear-run.com', 'wear-run.help']

export const EXPECTED_VALUE = 'off'

const INCONCLUSIVE = 2

function inconclusive(reason) {
  console.log(`::warning::zone-settings-probe INCONCLUSIVE — ${reason}`)
  console.log('   Not a pass and not a failure. Nothing was measured.')
  process.exit(INCONCLUSIVE)
}

/**
 * The whole decision, as a pure function, so the PASS path can be tested without a token
 * (apps/cms/src/zoneSettingsProbe.test.ts).
 *
 * @param {Record<string, unknown>} readings zone name → the `value` the API returned
 * @returns {{ ok: boolean, inconclusive: string | null, failures: string[], checked: number }}
 */
export function evaluateZones(readings) {
  const failures = []
  const unknown = []
  let checked = 0
  for (const zone of REQUIRED_ZONES) {
    const value = readings?.[zone]
    if (value === EXPECTED_VALUE) checked += 1
    else if (value === 'on') {
      failures.push(
        `${zone}: ${SETTING} is ON. Cloudflare shares this zone's page addresses with search and ` +
          'AI services from 15 Jan 2027. Switch it off: dashboard → the domain → Agent Readiness → ' +
          'Overview → "Share site and page insights".',
      )
    } else unknown.push(`${zone}: ${value === undefined ? 'not read' : JSON.stringify(value)}`)
  }
  if (unknown.length > 0 && failures.length === 0) {
    return {
      ok: false,
      inconclusive: `no "on"/"off" reading for ${unknown.join('; ')}`,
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

  const verdict = evaluateZones(readings)
  if (verdict.inconclusive) inconclusive(verdict.inconclusive)
  if (!verdict.ok) {
    console.error(`\n::error::${SETTING} is not off on every zone:`)
    for (const line of verdict.failures) console.error(`   • ${line}`)
    process.exit(1)
  }
  for (const zone of REQUIRED_ZONES) console.log(`   ${zone.padEnd(14)} ${SETTING} off  OK`)
  console.log('OK    "Share site and page insights" is off on both zones.')
}

const isMain = process.argv[1] && import.meta.filename === realpathSync(process.argv[1])
if (isMain) await main()
