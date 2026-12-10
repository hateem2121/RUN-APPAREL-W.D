import { describe, expect, it } from 'vitest'
import { ROBOTS_TXT } from '../../../infra/apex-404/index.js'
import {
  EXPECTED,
  REQUIRED_ZONES,
  SETTING,
  SHIELDED_HOSTS,
  evaluateZones,
  verifierBlocked,
} from '../../../scripts/zone-settings-probe.mjs'

/**
 * Tests for the zone-settings probe (scripts/zone-settings-probe.mjs).
 *
 * WHAT IT GUARDS. "Share site and page insights": OFF on wear-run.help (owner, 2026-12-09) and ON
 * on wear-run.com (owner, 2026-12-10, for AI referrals) with the private document links shielded.
 * From 15 Jan 2027 Cloudflare shares page addresses for a domain where it is on, every hostname
 * in it, and catalogue./profile.wear-run.com carry their secret code in the path. Cloudflare
 * leaves out pages whose robots.txt names its verifier, not a wildcard. Neither lives in a file
 * the probe can trust, so it reads both live.
 *
 * ⚠️ AS IN queueSettingsProbe.test.ts, THE TESTS THAT MATTER MOST ARE THE ONES WHERE NOTHING WAS
 * READ: a missing zone, a value the API did not send, a value this probe does not know, or a
 * robots.txt it could not fetch must be INCONCLUSIVE, never a pass. These are fixtures because
 * the success path needs a token with zone read permissions that the dev machine does not have.
 */

const shielded = () => Object.fromEntries(SHIELDED_HOSTS.map((host) => [host, ROBOTS_TXT]))
const asChosen = () => ({ ...EXPECTED })

describe('evaluateZones', () => {
  it('passes only when each zone reads as chosen and the shield is up', () => {
    const verdict = evaluateZones(asChosen(), shielded())
    expect(verdict).toEqual({ ok: true, inconclusive: null, failures: [], checked: 2 })
  })

  it('records the owner’s two choices and the two hosts that carry a link code', () => {
    expect(EXPECTED).toEqual({ 'wear-run.com': 'on', 'wear-run.help': 'off' })
    expect(REQUIRED_ZONES).toEqual(['wear-run.com', 'wear-run.help'])
    expect(SHIELDED_HOSTS).toEqual(['catalogue.wear-run.com', 'profile.wear-run.com'])
    expect(SETTING).toBe('site_insights_sharing')
  })

  it('fails when wear-run.help is switched on, and names the zone and the fix', () => {
    const verdict = evaluateZones({ ...asChosen(), 'wear-run.help': 'on' }, shielded())
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures).toHaveLength(1)
    expect(verdict.failures[0]).toContain('wear-run.help')
    expect(verdict.failures[0]).toContain('Agent Readiness')
  })

  it('fails when wear-run.com is switched off against the owner’s choice', () => {
    const verdict = evaluateZones({ ...asChosen(), 'wear-run.com': 'off' }, shielded())
    expect(verdict.ok).toBe(false)
    expect(verdict.failures[0]).toMatch(/wear-run\.com: site_insights_sharing is OFF/)
  })

  it('FAILS while wear-run.com shares and a document host does not block the verifier', () => {
    // The real 9 Dec reading: Cloudflare's content-signals comments and no rules at all.
    const contentSignalsOnly =
      '# As a condition of accessing this website, you agree...\n# ai-train: ...\n'
    const verdict = evaluateZones(asChosen(), {
      ...shielded(),
      'profile.wear-run.com': contentSignalsOnly,
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures).toHaveLength(1)
    expect(verdict.failures[0]).toContain('profile.wear-run.com/robots.txt')
  })

  it('is INCONCLUSIVE when a document host’s robots.txt could not be fetched, never a pass', () => {
    for (const missing of [null, undefined]) {
      const verdict = evaluateZones(asChosen(), {
        ...shielded(),
        'catalogue.wear-run.com': missing,
      })
      expect(verdict.ok).toBe(false)
      expect(verdict.inconclusive).toMatch(/catalogue\.wear-run\.com\/robots\.txt: not fetched/)
    }
  })

  it('does not need the shield when wear-run.com is not sharing (that is a failure of its own)', () => {
    const verdict = evaluateZones({ ...asChosen(), 'wear-run.com': 'off' }, {})
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures).toHaveLength(1)
  })

  it('is INCONCLUSIVE when a zone was not read, never a pass', () => {
    const verdict = evaluateZones({ 'wear-run.com': 'on' }, shielded())
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toMatch(/wear-run\.help: not read/)
    expect(verdict.failures).toEqual([])
  })

  it('is INCONCLUSIVE for a value it does not know, rather than guessing', () => {
    const verdict = evaluateZones({ 'wear-run.com': 'on', 'wear-run.help': 'auto' }, shielded())
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toContain('"auto"')
  })

  it('is INCONCLUSIVE when nothing at all was read', () => {
    for (const readings of [{}, null, undefined]) {
      const verdict = evaluateZones(readings as never, shielded())
      expect(verdict.ok).toBe(false)
      expect(verdict.inconclusive).toBeTruthy()
      expect(verdict.checked).toBe(0)
    }
  })

  it('reports a real mismatch even when the other zone could not be read', () => {
    // A measured failure outranks an unknown: one zone known to be wrong is already the problem.
    const verdict = evaluateZones({ 'wear-run.help': 'on' }, shielded())
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures[0]).toContain('wear-run.help')
  })
})

describe('verifierBlocked', () => {
  it('accepts the text the document hosts serve (infra/apex-404 ROBOTS_TXT)', () => {
    expect(verifierBlocked(ROBOTS_TXT)).toBe(true)
  })

  it('still accepts it with Cloudflare’s content-signals comments put in front', () => {
    expect(verifierBlocked(`# content signals\n# ai-train: ...\n\n${ROBOTS_TXT}`)).toBe(true)
  })

  it('accepts the verifier named in a shared group and in any letter case', () => {
    expect(
      verifierBlocked('User-agent: SomeBot\nUser-agent: cloudflare-verifier\nDisallow: /\n'),
    ).toBe(true)
  })

  it.each([
    ['a wildcard group only (the verifier ignores it)', 'User-agent: *\nDisallow: /\n'],
    ['the verifier allowed', 'User-agent: Cloudflare-Verifier\nAllow: /\n'],
    ['only part of the host disallowed', 'User-agent: Cloudflare-Verifier\nDisallow: /private\n'],
    ['an empty Disallow (allows everything)', 'User-agent: Cloudflare-Verifier\nDisallow:\n'],
    ['the rule commented out', '# User-agent: Cloudflare-Verifier\n# Disallow: /\n'],
    [
      'the Disallow belonging to the NEXT group',
      'User-agent: Cloudflare-Verifier\nAllow: /x\nUser-agent: OtherBot\nDisallow: /\n',
    ],
    ['an empty file', ''],
    ['nothing fetched', null],
  ])('refuses %s', (_label, text) => {
    expect(verifierBlocked(text)).toBe(false)
  })
})
