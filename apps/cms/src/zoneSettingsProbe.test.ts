import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROBOTS_TXT } from '../../../infra/apex-404/index.js'
import {
  EXPECTED,
  REQUIRED_ZONES,
  SETTING,
  SHIELDED_HOSTS,
  evaluateZones,
  everyoneBlocked,
  getRobots,
  runProbe,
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
 * robots.txt it could not read must be INCONCLUSIVE, never a pass. `runProbe` takes its `fetch`,
 * so every path from a live answer to a verdict runs here against a fake Cloudflare.
 */

/**
 * What both document hosts served at /robots.txt before the shield, saved as fetched: Cloudflare's
 * content-signals comments and not one rule. Re-fetched 2026-12-10T05:56:24Z with `curl -D`: both
 * hosts `HTTP/2 200`, `content-type: text/plain; charset=utf-8`, 1,248 bytes, byte-identical to
 * each other and to this file (SHA-256 8fa3036c68bfcbd3…).
 */
const LIVE_BEFORE = readFileSync(
  join(import.meta.dirname, '..', 'e2e', 'fixtures', 'live-document-robots-2026-12-10.txt'),
  'utf8',
)

const shielded = () => Object.fromEntries(SHIELDED_HOSTS.map((host) => [host, ROBOTS_TXT]))
const asChosen = () => ({ ...EXPECTED })

describe('evaluateZones', () => {
  it('passes only when each zone reads as chosen and the shield is up', () => {
    const verdict = evaluateZones(asChosen(), shielded())
    expect(verdict).toEqual({ ok: true, inconclusive: null, failures: [], unread: [], checked: 2 })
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

  it('FAILS on the live file from before the shield, while wear-run.com shares', () => {
    const verdict = evaluateZones(asChosen(), {
      ...shielded(),
      'profile.wear-run.com': LIVE_BEFORE,
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures).toHaveLength(1)
    expect(verdict.failures[0]).toContain('profile.wear-run.com/robots.txt does not block')
  })

  it('FAILS, not inconclusive, on a missing file (404 or 410: RFC 9309 allows everything)', () => {
    const verdict = evaluateZones(asChosen(), { ...shielded(), 'catalogue.wear-run.com': '' })
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures[0]).toContain('(empty or missing)')
  })

  it('FAILS when the shield shuts out every crawler too (link previews would stop)', () => {
    const verdict = evaluateZones(asChosen(), {
      ...shielded(),
      'catalogue.wear-run.com': `User-agent: *\n${ROBOTS_TXT}`,
    })
    expect(verdict.ok).toBe(false)
    expect(verdict.failures[0]).toContain('shuts out every crawler')
  })

  it('is INCONCLUSIVE when a document host’s robots.txt was not read, never a pass', () => {
    for (const missing of [null, undefined]) {
      const verdict = evaluateZones(asChosen(), {
        ...shielded(),
        'catalogue.wear-run.com': missing,
      })
      expect(verdict.ok).toBe(false)
      expect(verdict.inconclusive).toMatch(/catalogue\.wear-run\.com\/robots\.txt: not read/)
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

  it('reports a real mismatch even when the other zone could not be read, and keeps the unread', () => {
    // A measured failure outranks an unknown: one zone known to be wrong is already the problem.
    const verdict = evaluateZones({ 'wear-run.help': 'on' }, shielded())
    expect(verdict.inconclusive).toBeNull()
    expect(verdict.failures[0]).toContain('wear-run.help')
    expect(verdict.unread).toEqual(['wear-run.com: not read'])
  })
})

describe('verifierBlocked', () => {
  it('accepts the text the document hosts serve (infra/apex-404 ROBOTS_TXT)', () => {
    expect(verifierBlocked(ROBOTS_TXT)).toBe(true)
  })

  it('still accepts it with the live content-signals comments in front of it', () => {
    // How Cloudflare combines its managed file with the Worker's own answer is NOT known before
    // the deploy; the first Monday run after it reads the real file.
    expect(verifierBlocked(`${LIVE_BEFORE}\n${ROBOTS_TXT}`)).toBe(true)
    expect(everyoneBlocked(`${LIVE_BEFORE}\n${ROBOTS_TXT}`)).toBe(false)
  })

  it('refuses the live file from before the shield', () => {
    expect(verifierBlocked(LIVE_BEFORE)).toBe(false)
  })

  it('the shield blocks only the verifier, never every crawler', () => {
    expect(everyoneBlocked(ROBOTS_TXT)).toBe(false)
    expect(everyoneBlocked('User-agent: *\nDisallow: /\n')).toBe(true)
    // RFC 9309 reads consecutive User-agent lines as ONE group.
    expect(everyoneBlocked(`User-agent: *\n${ROBOTS_TXT}`)).toBe(true)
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
    [
      // The case that splitting groups decides (spec review, 10 Dec): read as one group, the
      // OtherBot `Disallow: /` would pass for the verifier's and the probe would exit 0.
      'another agent’s Disallow: / after the verifier’s own partial rule',
      'User-agent: Cloudflare-Verifier\nDisallow: /private\nUser-agent: OtherBot\nDisallow: /\n',
    ],
    ['an empty file', ''],
    ['nothing read', null],
    // RFC 9309 §2.2.2: the longest match wins and an equal Allow beats a Disallow.
    ['Disallow: / undone by Allow: /', 'User-agent: Cloudflare-Verifier\nDisallow: /\nAllow: /\n'],
    [
      'Disallow: / with an Allow reopening codes that start with "a"',
      'User-agent: Cloudflare-Verifier\nDisallow: /\nAllow: /a\n',
    ],
    [
      // §2.2.1: every group naming the same agent is combined.
      'an Allow in a SECOND group naming the verifier',
      'User-agent: Cloudflare-Verifier\nDisallow: /\n\nUser-agent: Cloudflare-Verifier\nAllow: /a\n',
    ],
  ])('refuses %s', (_label: string, text: string | null) => {
    expect(verifierBlocked(text)).toBe(false)
  })
})

/** A fake Cloudflare: the API for both zones, and each document host's robots.txt. */
type RobotsAnswer = { status: number; type?: string; body?: string } | 'network-error'
function fakeCloudflare(
  over: {
    zones?: Record<string, unknown>
    lookups?: Record<string, { status: number; payload: unknown }>
    robots?: Record<string, RobotsAnswer>
  } = {},
) {
  const values: Record<string, unknown> = { ...asChosen(), ...over.zones }
  const requested: string[] = []
  const impl = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    requested.push(url.hostname + url.pathname)
    if (url.hostname === 'api.cloudflare.com') {
      const name = url.searchParams.get('name')
      if (name !== null) {
        const custom = over.lookups?.[name]
        if (custom) return Response.json(custom.payload, { status: custom.status })
        return Response.json({ success: true, result: [{ id: `id-${name}` }] })
      }
      const zone = /\/zones\/id-([^/]+)\//.exec(url.pathname)?.[1] ?? ''
      return Response.json({ success: true, result: { id: SETTING, value: values[zone] } })
    }
    const answer = over.robots?.[url.hostname] ?? { status: 200, body: ROBOTS_TXT }
    if (answer === 'network-error') throw new TypeError('fetch failed')
    return new Response(answer.body ?? '', {
      status: answer.status,
      headers: { 'content-type': answer.type ?? 'text/plain; charset=utf-8' },
    })
  }) as typeof fetch
  return { impl, requested }
}

describe('getRobots: a live answer becomes text, "missing" or "not read"', () => {
  const host = 'catalogue.wear-run.com'
  it.each([
    ['200 plain text: the file', { status: 200, body: ROBOTS_TXT }, ROBOTS_TXT],
    ['404: missing (a FAILURE later)', { status: 404, body: 'Not found.' }, ''],
    ['410: missing (a FAILURE later)', { status: 410 }, ''],
    ['403: not read (a refusal to a runner proves nothing)', { status: 403 }, null],
    ['429: not read', { status: 429 }, null],
    ['500: not read', { status: 500 }, null],
    [
      '200 HTML (a challenge page): not read',
      { status: 200, type: 'text/html', body: '<html>' },
      null,
    ],
    ['a network error: not read', 'network-error', null],
  ] as const)('%s', async (_label, answer, expected) => {
    const { impl } = fakeCloudflare({ robots: { [host]: answer as RobotsAnswer } })
    expect(await getRobots(host, impl)).toBe(expected)
  })
})

describe('runProbe: every path from Cloudflare’s answers to an exit code', () => {
  it('exits 0 when both zones read as chosen and both hosts are shielded', async () => {
    const { impl, requested } = fakeCloudflare()
    const result = await runProbe({ token: 't', fetchImpl: impl })
    expect(result.code).toBe(0)
    expect(requested).toContain('catalogue.wear-run.com/robots.txt')
    expect(requested).toContain('profile.wear-run.com/robots.txt')
  })

  it('exits 1 when a zone differs from the owner’s choice', async () => {
    const { impl } = fakeCloudflare({ zones: { 'wear-run.help': 'on' } })
    expect((await runProbe({ token: 't', fetchImpl: impl })).code).toBe(1)
  })

  it('exits 1 on the live pre-shield file, and on a 404', async () => {
    for (const answer of [{ status: 200, body: LIVE_BEFORE }, { status: 404 }]) {
      const { impl } = fakeCloudflare({ robots: { 'profile.wear-run.com': answer } })
      const result = await runProbe({ token: 't', fetchImpl: impl })
      expect(result.code).toBe(1)
      expect(result.lines.join('\n')).toContain('profile.wear-run.com/robots.txt does not block')
    }
  })

  it('exits 1 on a mismatch even when the OTHER zone’s API call fails (spec review, 10 Dec)', async () => {
    for (const lookups of [
      { 'wear-run.help': { status: 503, payload: { success: false, errors: [] } } },
      { 'wear-run.help': { status: 200, payload: { success: true, result: [] } } },
    ]) {
      const { impl } = fakeCloudflare({ zones: { 'wear-run.com': 'off' }, lookups })
      const result = await runProbe({ token: 't', fetchImpl: impl })
      expect(result.code).toBe(1)
      expect(result.lines.join('\n')).toContain('wear-run.com: site_insights_sharing is OFF')
      expect(result.lines.join('\n')).toMatch(/also not read: .*wear-run\.help/)
    }
  })

  it('exits 1 and still says what it could not read when both happen', async () => {
    const { impl } = fakeCloudflare({
      robots: {
        'catalogue.wear-run.com': { status: 404 },
        'profile.wear-run.com': { status: 503 },
      },
    })
    const result = await runProbe({ token: 't', fetchImpl: impl })
    expect(result.code).toBe(1)
    expect(result.lines.join('\n')).toContain('also not read: profile.wear-run.com/robots.txt')
  })

  it.each([
    ['no token', {}, undefined, /CLOUDFLARE_API_TOKEN is not set/],
    [
      'the token cannot look the zone up (403)',
      {
        lookups: {
          'wear-run.com': {
            status: 403,
            payload: { success: false, errors: [{ message: 'Authentication error' }] },
          },
        },
      },
      't',
      /could not look up wear-run\.com \(403 — Authentication error\)/,
    ],
    [
      'no zone of that name',
      { lookups: { 'wear-run.com': { status: 200, payload: { success: true, result: [] } } } },
      't',
      /returned 0 zones/,
    ],
    [
      'two zones of that name',
      {
        lookups: {
          'wear-run.com': {
            status: 200,
            payload: { success: true, result: [{ id: 'a' }, { id: 'b' }] },
          },
        },
      },
      't',
      /returned 2 zones/,
    ],
    ['a value the probe does not know', { zones: { 'wear-run.com': 'auto' } }, 't', /"auto"/],
    [
      'robots.txt refused (403)',
      { robots: { 'catalogue.wear-run.com': { status: 403 } } },
      't',
      /not read/,
    ],
    [
      'robots.txt rate-limited (429)',
      { robots: { 'catalogue.wear-run.com': { status: 429 } } },
      't',
      /not read/,
    ],
    [
      'robots.txt unreachable',
      { robots: { 'profile.wear-run.com': 'network-error' } },
      't',
      /not read/,
    ],
  ] as const)('exits 2 when %s, never 0', async (_label, over, token, reason) => {
    const { impl } = fakeCloudflare(over as never)
    const result = await runProbe({ token, fetchImpl: impl })
    expect(result.code).toBe(2)
    expect(result.lines[0]).toMatch(/INCONCLUSIVE — /)
    expect(result.lines[0]).toMatch(reason)
  })
})

/**
 * THE WORKFLOW RUNS THIS PROBE BEHIND A NETWORK GUARD THAT BLOCKS (diagnostics-digest.yml).
 * The first version of the shield check could never reach the two document hosts from there, so
 * every run would have been inconclusive by construction (spec review, 10 Dec 2026). As in
 * beaconProbe.test.ts, the fixture is the guard itself: a `fetch` that refuses every host the job
 * does not list.
 */
describe('the probe inside the diagnostics-digest job', () => {
  const workflow = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/diagnostics-digest.yml'),
    'utf8',
  )
  const allowed = (/allowed-endpoints: >-\n((?: {12}\S+\n)+)/.exec(workflow)?.[1] ?? '')
    .split('\n')
    .map((line) => line.trim().replace(/:\d+$/, ''))
    .filter(Boolean)
  const guarded = (list: string[]) => {
    const { impl } = fakeCloudflare()
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!list.includes(new URL(String(input)).hostname)) throw new TypeError('fetch failed')
      return impl(input, init)
    }) as typeof fetch
  }

  it('the job blocks, runs this probe, and lists the API and both document hosts', () => {
    expect(workflow).toContain('egress-policy: block')
    expect(workflow).toContain('node scripts/zone-settings-probe.mjs')
    expect(allowed).toContain('api.cloudflare.com')
    for (const host of SHIELDED_HOSTS) expect(allowed).toContain(host)
  })

  it('passes behind the job’s own guard', async () => {
    expect((await runProbe({ token: 't', fetchImpl: guarded(allowed) })).code).toBe(0)
  })

  it('CONTROL: with a document host taken off the list it is inconclusive, as it was before', async () => {
    const without = allowed.filter((host) => host !== 'profile.wear-run.com')
    expect((await runProbe({ token: 't', fetchImpl: guarded(without) })).code).toBe(2)
  })
})

/**
 * HOW EACH EXIT CODE REACHES THE OWNER (spec review, 10 Dec 2026; the queue step joined it the
 * same day, owner's choice). Each step's own shell script is cut out of the workflow and run here,
 * with its probe replaced by a stub that prints what the real one prints and exits 0, 1 or 2. So
 * swapping its branches, or stopping the job on exit 1 (which skipped the rest of the digest, the
 * growth alarm included), fails a test.
 */
const DIGEST = readFileSync(
  join(import.meta.dirname, '../../../.github/workflows/diagnostics-digest.yml'),
  'utf8',
)

describe.each([
  {
    id: 'zones',
    probe: 'node scripts/zone-settings-probe.mjs',
    label: 'Zone',
    failure: '::error::not as chosen:\n   • wear-run.help: site_insights_sharing is ON',
    reason: '• wear-run.help: site_insights_sharing is ON',
    summary: 'ZONES_SUMMARY',
  },
  {
    id: 'queue',
    probe: 'node scripts/queue-settings-probe.mjs',
    label: 'Queue',
    failure: '::error::queue retention has drifted:\n   • glb-shrink: 86400 s, expected 1209600 s',
    reason: '• glb-shrink: 86400 s, expected 1209600 s',
    summary: 'QUEUE_SUMMARY',
  },
])(
  'the $id step’s script, as the workflow runs it',
  ({ id, probe, label, failure, reason, summary }) => {
    const step = DIGEST.slice(DIGEST.indexOf(`        id: ${id}\n`))
    const script = (/ {8}run: \|\n((?: {10}.*\n|\n)+)/.exec(step)?.[1] ?? '')
      .split('\n')
      .map((line) => line.replace(/^ {10}/, ''))
      .join('\n')
    const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    function runStep(code: number, printed: string) {
      const dir = mkdtempSync(join(tmpdir(), `${id}-step-`))
      const stub = join(dir, 'probe.sh')
      writeFileSync(stub, `#!/bin/sh\nprintf '%s\\n' "$STUB_PRINT"\nexit ${code}\n`)
      chmodSync(stub, 0o755)
      const output = join(dir, 'output')
      writeFileSync(output, '')
      const body = script.replace(probe, `"${stub}"`)
      let exit = 0
      try {
        execFileSync('bash', ['-c', body], {
          env: {
            PATH: process.env.PATH,
            RUNNER_TEMP: dir,
            GITHUB_OUTPUT: output,
            STUB_PRINT: printed,
          } as unknown as NodeJS.ProcessEnv,
          stdio: 'pipe',
        })
      } catch (error) {
        exit = (error as { status?: number }).status ?? -1
      }
      return { exit, outputs: readFileSync(output, 'utf8') }
    }

    it('is the step that runs the probe (the cut found it)', () => {
      expect(script).toContain(probe)
    })

    it('exit 0: nothing for the issue, and the step passes', () => {
      expect(runStep(0, 'OK')).toEqual({ exit: 0, outputs: '' })
    })

    it('exit 1: the step still passes, and says FAILED with the first reason', () => {
      const { exit, outputs } = runStep(1, failure)
      expect(exit).toBe(0)
      expect(outputs).toContain('failed=true')
      expect(outputs).not.toContain('inconclusive=true')
      expect(outputs).toMatch(
        new RegExp(`summary=❌ \\*\\*${label} check FAILED\\*\\*.*${escaped(reason)}`),
      )
    })

    it('exit 2: the step passes, and says it could not run, with the reason', () => {
      const { exit, outputs } = runStep(2, `::warning::${id} probe INCONCLUSIVE — no token`)
      expect(exit).toBe(0)
      expect(outputs).toContain('inconclusive=true')
      expect(outputs).not.toContain('failed=true')
      expect(outputs).toMatch(
        new RegExp(`summary=⚠️ \\*\\*${label} check could not run this week\\*\\*.*no token`),
      )
    })

    it('both reach the weekly issue, and a failure turns the run red only in the last step', () => {
      expect(DIGEST).toMatch(
        new RegExp(
          `if: [^\\n]*steps\\.${id}\\.outputs\\.failed == 'true'[^\\n]*steps\\.${id}\\.outputs\\.inconclusive == 'true'`,
        ),
      )
      expect(DIGEST).toContain(`${summary}: \${{ steps.${id}.outputs.summary }}`)
      expect(DIGEST).toContain(`"\${${summary}:-`)
      const last = DIGEST.slice(DIGEST.lastIndexOf('\n      - name: '))
      expect(last).toContain('- name: A weekly setting check failed')
      expect(last).toContain(`steps.${id}.outputs.failed == 'true'`)
      expect(last).toContain('exit 1')
    })
  },
)
