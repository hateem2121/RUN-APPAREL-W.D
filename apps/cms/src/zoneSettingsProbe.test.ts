import { describe, expect, it } from 'vitest'
import {
  EXPECTED_VALUE,
  REQUIRED_ZONES,
  SETTING,
  evaluateZones,
} from '../../../scripts/zone-settings-probe.mjs'

/**
 * Tests for the zone-settings probe (scripts/zone-settings-probe.mjs).
 *
 * WHAT IT GUARDS. "Share site and page insights" was switched off on wear-run.com and
 * wear-run.help on 2026-12-09 (owner): from 15 Jan 2027 Cloudflare would share each page's
 * hostname and path with search and AI services, and the private document links carry their
 * secret code in the path. The setting lives in no file.
 *
 * ⚠️ AS IN queueSettingsProbe.test.ts, THE TESTS THAT MATTER MOST ARE THE ONES WHERE NOTHING WAS
 * READ: a missing zone, a value the API did not send, or a value this probe does not know must be
 * INCONCLUSIVE, never a pass. These are fixtures because the probe's success path needs a token
 * with zone read permissions that the dev machine does not have.
 */

const allOff = () => Object.fromEntries(REQUIRED_ZONES.map((zone) => [zone, EXPECTED_VALUE]))

describe('evaluateZones', () => {
  it('passes only when every zone reads "off"', () => {
    const verdict = evaluateZones(allOff())
    expect(verdict).toEqual({ ok: true, inconclusive: null, failures: [], checked: 2 })
  })

  it('watches both zones that can carry a link code', () => {
    expect(REQUIRED_ZONES).toEqual(['wear-run.com', 'wear-run.help'])
    expect(SETTING).toBe('site_insights_sharing')
  })

  it('fails when one zone has been switched back on, and names the zone and the fix', () => {
    const verdict = evaluateZones({ ...allOff(), 'wear-run.help': 'on' })
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures).toHaveLength(1)
    expect(verdict.failures[0]).toContain('wear-run.help')
    expect(verdict.failures[0]).toContain('Agent Readiness')
  })

  it('fails on both zones when both are on', () => {
    const verdict = evaluateZones({ 'wear-run.com': 'on', 'wear-run.help': 'on' })
    expect(verdict.failures).toHaveLength(2)
  })

  it('is INCONCLUSIVE when a zone was not read, never a pass', () => {
    const verdict = evaluateZones({ 'wear-run.com': 'off' })
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toMatch(/wear-run\.help: not read/)
    expect(verdict.failures).toEqual([])
  })

  it('is INCONCLUSIVE for a value it does not know, rather than guessing', () => {
    const verdict = evaluateZones({ 'wear-run.com': 'off', 'wear-run.help': 'auto' })
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toContain('"auto"')
  })

  it('is INCONCLUSIVE when nothing at all was read', () => {
    for (const readings of [{}, null, undefined]) {
      const verdict = evaluateZones(readings as never)
      expect(verdict.ok).toBe(false)
      expect(verdict.inconclusive).toBeTruthy()
      expect(verdict.checked).toBe(0)
    }
  })

  it('reports a real "on" even when the other zone could not be read', () => {
    // A measured failure outranks an unknown: one zone known to be on is already the problem.
    const verdict = evaluateZones({ 'wear-run.com': 'on' })
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures[0]).toContain('wear-run.com')
  })
})
