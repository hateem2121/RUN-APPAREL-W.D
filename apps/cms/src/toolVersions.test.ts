import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  COOLDOWN_DAYS,
  compareVersions,
  judge,
  readPins,
  summarize,
  TOOLS,
} from '../../../scripts/check-tool-versions.mjs'

/*
 * The weekly "newer tool released?" check (25 Oct 2026). What would have to break: a pin
 * renamed or duplicated in its workflow and silently skipped, a release a week old reported as
 * fine, a fresh release reported as overdue, 1.31.1 read as older than 1.30.10, a prefixed tag
 * accepted without its prefix, or a SHA-256-verified binary download added to a workflow without
 * being registered in TOOLS.
 */
const root = join(import.meta.dirname, '..', '..', '..')
const workflowsDir = join(root, '.github', 'workflows')
const readWorkflow = (name: string) => readFileSync(join(workflowsDir, name), 'utf8')
const ciYml = readWorkflow('ci.yml')
const toolWorkflowSources: Record<string, string> = Object.fromEntries(
  [...new Set(TOOLS.map((t) => t.workflow))].map((name) => [name, readWorkflow(name)]),
)
const DAY = 86_400_000
const NOW = Date.parse('2026-10-25T12:00:00Z')
const released = (tag: string, daysAgo: number) => ({
  tag,
  publishedAt: new Date(NOW - daysAgo * DAY).toISOString(),
})

const SHA256_HEX = /^[0-9a-f]{64}$/
const MULTI_ARCH_PINS = new Set([
  'ACTIONLINT_VERSION',
  'ZIZMOR_VERSION',
  'GITLEAKS_VERSION',
  'TRIVY_VERSION',
  'GH_ACTIONS_LOCK_VERSION',
])

function readChecksumPins(sources: Record<string, string>): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const { pin, workflow } of TOOLS) {
    const source = sources[workflow] ?? ''
    const prefix = pin.replace(/_VERSION$/, '')
    const arches = MULTI_ARCH_PINS.has(pin) ? ['X64', 'ARM64'] : ['X64']
    for (const arch of arches) {
      const key = `${prefix}_SHA256_${arch}`
      const found = [...source.matchAll(new RegExp(`^\\s+${key}:\\s*(\\S+)\\s*$`, 'gm'))]
      const value = found.length === 1 ? (found[0]?.[1] ?? '').replace(/^['"]|['"]$/g, '') : ''
      out[key] = SHA256_HEX.test(value) ? value : null
    }
  }
  return out
}

describe('the pins are read from each tool workflow', () => {
  it('finds every tool exactly once in its declared workflow, as a plain version', () => {
    const pins = readPins(toolWorkflowSources)
    for (const { pin } of TOOLS) expect(pins[pin], pin).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('finds 64-hex X64 checksums for every tool and ARM64 checksums for multi-arch tools', () => {
    const checksums = readChecksumPins(toolWorkflowSources)
    for (const { pin } of TOOLS) {
      const prefix = pin.replace(/_VERSION$/, '')
      expect(checksums[`${prefix}_SHA256_X64`], `${prefix}_SHA256_X64`).toMatch(SHA256_HEX)
      if (MULTI_ARCH_PINS.has(pin)) {
        expect(checksums[`${prefix}_SHA256_ARM64`], `${prefix}_SHA256_ARM64`).toMatch(SHA256_HEX)
      }
    }
  })

  it('NEGATIVE CONTROL: a pin removed, doubled or not a version is unreadable, never skipped', () => {
    const removed = {
      ...toolWorkflowSources,
      'ci.yml': ciYml.replace(/^\s+ZIZMOR_VERSION:.*$/m, ''),
    }
    const doubled = {
      ...toolWorkflowSources,
      'ci.yml': ciYml.replace(
        /^(\s+)GITLEAKS_VERSION:(.*)$/m,
        '$1GITLEAKS_VERSION:$2\n$1GITLEAKS_VERSION:$2',
      ),
    }
    const wrong = {
      ...toolWorkflowSources,
      'ci.yml': ciYml.replace(/^(\s+)ACTIONLINT_VERSION:.*$/m, '$1ACTIONLINT_VERSION: latest'),
    }
    const removedAge = {
      ...toolWorkflowSources,
      'nightly-backup.yml': (toolWorkflowSources['nightly-backup.yml'] ?? '').replace(
        /^\s+AGE_VERSION:.*$/m,
        '',
      ),
    }
    expect(readPins(removed).ZIZMOR_VERSION).toBeNull()
    expect(readPins(doubled).GITLEAKS_VERSION).toBeNull()
    expect(readPins(wrong).ACTIONLINT_VERSION).toBeNull()
    expect(readPins(removedAge).AGE_VERSION).toBeNull()
    const rows = judge(readPins(removed), { 'zizmorcore/zizmor': released('v9.9.9', 30) }, NOW)
    expect(rows.find((r) => r.pin === 'ZIZMOR_VERSION')?.state).toBe('unreadable')
  })

  it('NEGATIVE CONTROL: a removed or truncated SHA-256 checksum pin is caught', () => {
    const removed = {
      ...toolWorkflowSources,
      'ci.yml': ciYml.replace(/^\s+ACTIONLINT_SHA256_X64:.*$/m, ''),
    }
    const truncated = {
      ...toolWorkflowSources,
      'ci.yml': ciYml.replace(
        /^(\s+ACTIONLINT_SHA256_X64:\s*)[0-9a-f]{64}$/m,
        '$18aca8db96f1b9477',
      ),
    }
    const removedAgeSha = {
      ...toolWorkflowSources,
      'nightly-backup.yml': (toolWorkflowSources['nightly-backup.yml'] ?? '').replace(
        /^\s+AGE_SHA256_X64:.*$/m,
        '',
      ),
    }
    expect(removed['ci.yml']).not.toBe(ciYml)
    expect(truncated['ci.yml']).not.toBe(ciYml)
    expect(removedAgeSha['nightly-backup.yml']).not.toBe(toolWorkflowSources['nightly-backup.yml'])
    expect(readChecksumPins(removed).ACTIONLINT_SHA256_X64).toBeNull()
    expect(readChecksumPins(truncated).ACTIONLINT_SHA256_X64).toBeNull()
    expect(readChecksumPins(removedAgeSha).AGE_SHA256_X64).toBeNull()
  })
})

describe('versions compare part by part', () => {
  it('orders dotted numbers numerically, not as text', () => {
    expect(compareVersions('1.31.1', '1.30.10')).toBe(1)
    expect(compareVersions('1.7.12', '1.7.9')).toBe(1)
    expect(compareVersions('8.30.1', '8.30.1')).toBe(0)
    expect(compareVersions('2.0', '2.0.0')).toBe(0)
  })
})

describe('the verdict follows the same 7-day wait as Dependabot', () => {
  const pins = {
    ACTIONLINT_VERSION: '1.7.12',
    ZIZMOR_VERSION: '1.30.1',
    GITLEAKS_VERSION: '8.30.1',
    TRIVY_VERSION: '0.70.0',
    GH_ACTIONS_LOCK_VERSION: '0.4.1',
    AGE_VERSION: '1.3.2',
    LYCHEE_VERSION: '0.24.2',
  }

  it('NEGATIVE CONTROL: a newer release out a week is behind; out less is waiting', () => {
    const rows = judge(
      pins,
      {
        'rhysd/actionlint': released('v1.7.12', 200),
        'zizmorcore/zizmor': released('v1.31.1', COOLDOWN_DAYS),
        'gitleaks/gitleaks': released('v8.31.0', COOLDOWN_DAYS - 1),
        'aquasecurity/trivy': released('v0.70.0', 200),
        'github/gh-actions-lock': released('v0.4.1', 6),
        'FiloSottile/age': released('v1.4.0', COOLDOWN_DAYS + 10),
        'lycheeverse/lychee': released('lychee-v0.25.0', COOLDOWN_DAYS),
      },
      NOW,
    )
    expect(rows.map((r) => r.state)).toEqual([
      'current',
      'behind',
      'waiting',
      'current',
      'current',
      'behind',
      'behind',
    ])
    const { failing, text } = summarize(rows)
    expect(failing).toBe(3)
    expect(text).toContain(
      'zizmor: 1.31.1 has been out 7 days, pinned 1.30.1. Bump ZIZMOR_VERSION in ci.yml with its checksum',
    )
    expect(text).toContain('gitleaks: 8.31.0 is out (6 days), pinned 8.30.1')
    expect(text).toContain(
      'age: 1.4.0 has been out 17 days, pinned 1.3.2. Bump AGE_VERSION in nightly-backup.yml with its checksum',
    )
    expect(text).toContain(
      'lychee: 0.25.0 has been out 7 days, pinned 0.24.2. Bump LYCHEE_VERSION in guide-sources.yml with its checksum',
    )
  })

  it('parses lychee-v prefixed release tags as current when up to date', () => {
    const rows = judge(pins, { 'lycheeverse/lychee': released('lychee-v0.24.2', 30) }, NOW)
    const lychee = rows.find((r) => r.pin === 'LYCHEE_VERSION')
    expect(lychee?.state).toBe('current')
    expect(lychee?.latest).toBe('0.24.2')
  })

  it('NEGATIVE CONTROL: rejects release tags omitting a required tagPrefix as unreadable', () => {
    const unprefixed = judge(pins, { 'lycheeverse/lychee': released('v0.24.2', 30) }, NOW)
    expect(unprefixed.find((r) => r.pin === 'LYCHEE_VERSION')?.state).toBe('unreadable')
    const bare = judge(pins, { 'lycheeverse/lychee': released('0.25.0', 30) }, NOW)
    expect(bare.find((r) => r.pin === 'LYCHEE_VERSION')?.state).toBe('unreadable')
  })

  it('a pin ahead of the latest release (a pulled release) is current, not behind', () => {
    const rows = judge(pins, { 'zizmorcore/zizmor': released('v1.29.0', 90) }, NOW)
    expect(rows.find((r) => r.pin === 'ZIZMOR_VERSION')?.state).toBe('current')
  })

  it('an unreadable release (failed fetch, odd tag) fails the check rather than passing', () => {
    const rows = judge(
      pins,
      {
        'rhysd/actionlint': null,
        'zizmorcore/zizmor': released('nightly', 1),
        'gitleaks/gitleaks': { tag: 'v8.31.0', publishedAt: 'not a date' },
        'aquasecurity/trivy': null,
        'github/gh-actions-lock': released('v0.5.0', 0.5),
        'FiloSottile/age': released('v1.3.2', 30),
        'lycheeverse/lychee': released('v0.24.2', 30),
      },
      NOW,
    )
    expect(rows.map((r) => r.state)).toEqual([
      'unreadable',
      'unreadable',
      'unreadable',
      'unreadable',
      'waiting',
      'current',
      'unreadable',
    ])
    expect(summarize(rows).failing).toBe(5)
  })
})

/*
 * LYCHEE HAS TWO COPIES TOO (30 Dec 2026): the weekly check in guide-sources.yml runs it, and ci.yml
 * installs it so `scripts/guide-source-links.test.mjs` meets the real program before a merge. That
 * test skipped itself, green, on every run until then. A copy bumped alone would test another version.
 */
const LYCHEE_PINS = /^\s+(LYCHEE_VERSION|LYCHEE_SHA256_X64):\s*(\S+)\s*$/gm
const lycheePins = (source: string) =>
  Object.fromEntries([...source.matchAll(LYCHEE_PINS)].map((m) => [m[1], m[2]]))

describe('CI tests the link checker with the version the weekly run uses', () => {
  const weekly = readWorkflow('guide-sources.yml')

  it('pins the same version and checksum, and installs it before the script tests', () => {
    expect(Object.keys(lycheePins(weekly)).sort()).toEqual(['LYCHEE_SHA256_X64', 'LYCHEE_VERSION'])
    expect(lycheePins(ciYml)).toEqual(lycheePins(weekly))
    const install = ciYml.indexOf('releases/download/lychee-v')
    expect(install).toBeGreaterThan(-1)
    expect(install).toBeLessThan(ciYml.indexOf('run: node --test scripts/*.test.mjs'))
  })

  it('NEGATIVE CONTROL: a copy bumped alone is caught', () => {
    const bumped = weekly.replace(/(LYCHEE_VERSION:\s*)\S+/, '$10.99.0')
    expect(lycheePins(bumped)).not.toEqual(lycheePins(weekly))
  })
})

/*
 * TRIVY HAS TWO COPIES (4 Nov 2026). trivy-action's installer downloads from get.trivy.dev, which
 * stopped resolving on 3 Nov, so ci.yml and security-scans.yml each install Trivy from its GitHub
 * release with pinned checksums. What would have to break: one copy bumped and the other not (the
 * gitleaks fix lived in one of two workflows for three months, .github/CLAUDE.md), or a Trivy step
 * left on the action's own installer, which fails with curl exit 6 before scanning anything.
 */
const TRIVY_PINS = /^\s+(TRIVY_VERSION|TRIVY_SHA256_X64|TRIVY_SHA256_ARM64):\s*(\S+)\s*$/gm
const trivyPins = (source: string) =>
  Object.fromEntries([...source.matchAll(TRIVY_PINS)].map((m) => [m[1], m[2]]))
/** Every trivy-action step's text, from its `uses:` line to the next step. */
const trivySteps = (source: string) =>
  source.split(/\n(?= {6}- )/).filter((step) => step.includes('aquasecurity/trivy-action@'))
const workflows = ['ci.yml', 'security-scans.yml'].map((name) => ({
  name,
  source: readWorkflow(name),
}))

describe('Trivy is installed the same way in both workflows that run it', () => {
  it('pins the same version and both checksums in each', () => {
    const [ci, scans] = workflows.map(({ source }) => trivyPins(source))
    expect(Object.keys(ci ?? {}).sort()).toEqual([
      'TRIVY_SHA256_ARM64',
      'TRIVY_SHA256_X64',
      'TRIVY_VERSION',
    ])
    expect(ci?.TRIVY_SHA256_X64).toMatch(/^[0-9a-f]{64}$/)
    expect(ci?.TRIVY_SHA256_ARM64).toMatch(/^[0-9a-f]{64}$/)
    expect(scans).toEqual(ci)
    expect(readPins(toolWorkflowSources).TRIVY_VERSION).toBe(ci?.TRIVY_VERSION)
  })

  it('no Trivy step falls back to the action installer', () => {
    for (const { name, source } of workflows) {
      const steps = trivySteps(source)
      expect(steps.length, name).toBeGreaterThan(0)
      for (const step of steps) expect(step, name).toContain("skip-setup-trivy: 'true'")
    }
  })

  it('NEGATIVE CONTROL: a drifted copy or a step without the skip is caught', () => {
    const [ci, scans] = workflows
    const bumped = (scans?.source ?? '').replace(/(TRIVY_VERSION:\s*)\S+/, '$10.71.0')
    expect(trivyPins(bumped)).not.toEqual(trivyPins(ci?.source ?? ''))
    const unskipped = (ci?.source ?? '').replace("skip-setup-trivy: 'true'\n", '')
    expect(trivySteps(unskipped).every((step) => step.includes("skip-setup-trivy: 'true'"))).toBe(
      false,
    )
  })
})

/*
 * WORKFLOW-WIDE REGISTRATION PARITY. Every workflow step that verifies a downloaded binary with
 * `sha256sum -c` / `sha256sum --check` must declare a `*_VERSION` env pin registered in `TOOLS`
 * (or be an explicitly mirrored copy whose parity is already tested, like TRIVY_VERSION in
 * security-scans.yml and LYCHEE_VERSION in ci.yml). Non-verification mentions such as `for tool in ... sha256sum` in ci.yml
 * are excluded by requiring `-c` or `--check`.
 */
const SHA256_VERIFY = /\bsha256sum\s+(?:.*\s)?(?:-c|--check)\b/
const VERSION_PIN = /^\s+([A-Z0-9_]+_VERSION):\s*\S+\s*$/gm
const MIRRORED_PINS: Record<string, ReadonlySet<string>> = {
  'security-scans.yml': new Set(['TRIVY_VERSION']),
  'ci.yml': new Set(['LYCHEE_VERSION']),
}

function findUnregisteredSha256Downloads(workflowSources: Record<string, string>): {
  checked: number
  issues: string[]
} {
  const registered = new Map<string, string>(TOOLS.map((t) => [t.pin, t.workflow]))
  const issues: string[] = []
  let checked = 0

  for (const [file, source] of Object.entries(workflowSources)) {
    const steps = source.split(/\n(?= {6}- )/)
    for (const step of steps) {
      const nonComment = step
        .split('\n')
        .filter((line) => !line.trim().startsWith('#'))
        .join('\n')
      if (!SHA256_VERIFY.test(nonComment)) continue
      checked++

      const stepName = /^- name:\s*(.+)$/m.exec(step.trimStart())?.[1]?.trim() ?? '(unnamed step)'
      const pins = [...nonComment.matchAll(VERSION_PIN)].map((m) => m[1] ?? '')
      if (pins.length === 0) {
        issues.push(`${file} (${stepName}): sha256sum verification without a *_VERSION pin`)
        continue
      }
      for (const pin of pins) {
        const expectedWorkflow = registered.get(pin)
        if (!expectedWorkflow) {
          issues.push(`${file} (${stepName}): ${pin} is not registered in TOOLS`)
        } else if (expectedWorkflow !== file && !MIRRORED_PINS[file]?.has(pin)) {
          issues.push(
            `${file} (${stepName}): ${pin} is registered for ${expectedWorkflow}, not ${file}`,
          )
        }
      }
    }
  }

  return { checked, issues }
}

describe('every SHA-256-verified workflow binary download is registered in TOOLS', () => {
  const allWorkflowSources: Record<string, string> = Object.fromEntries(
    readdirSync(workflowsDir)
      .filter((name) => name.endsWith('.yml'))
      .sort()
      .map((name) => [name, readWorkflow(name)]),
  )

  it('maps every sha256sum -c / --check step across all workflows to a registered TOOLS entry', () => {
    const { checked, issues } = findUnregisteredSha256Downloads(allWorkflowSources)
    expect(checked).toBeGreaterThanOrEqual(8)
    expect(issues).toEqual([])
  })

  it('NEGATIVE CONTROL: catches unregistered or unpinned sha256sum downloads and ignores tool presence checks', () => {
    const shaVar = `$${'{'}MYSTERY_SHA256_X64}`
    const synthetic = {
      'ci.yml': [
        '      - name: Runner image has the tools the workflows rely on',
        '        run: |',
        '          for tool in curl sha256sum unzip; do command -v "$tool"; done',
      ].join('\n'),
      'inline-download.yml': [
        '      - name: Install mystery tool inline',
        '        run: |',
        '          curl -sSfL -o /tmp/mystery.tar.gz https://example.com/mystery-1.0.0.tar.gz',
        '          echo "0000000000000000000000000000000000000000000000000000000000000000  /tmp/mystery.tar.gz" | sha256sum -c -',
      ].join('\n'),
      'unregistered-pin.yml': [
        '      - name: Install unregistered pinned tool',
        '        env:',
        '          MYSTERY_VERSION: 1.0.0',
        '          MYSTERY_SHA256_X64: 0000000000000000000000000000000000000000000000000000000000000000',
        '        run: |',
        `          echo "${shaVar}  /tmp/mystery.tar.gz" | sha256sum --check --strict -`,
      ].join('\n'),
    }
    const { checked, issues } = findUnregisteredSha256Downloads(synthetic)
    expect(checked).toBe(2)
    expect(issues).toEqual([
      'inline-download.yml (Install mystery tool inline): sha256sum verification without a *_VERSION pin',
      'unregistered-pin.yml (Install unregistered pinned tool): MYSTERY_VERSION is not registered in TOOLS',
    ])
  })
})

describe('tool-versions.yml runs it weekly with a read-only token', () => {
  const workflow = readWorkflow('tool-versions.yml')

  it('runs the script on a weekly schedule', () => {
    expect(workflow).toContain('run: node scripts/check-tool-versions.mjs')
    expect(workflow).toMatch(/cron: '\d+ \d+ \* \* 1'/)
  })

  it('asks for nothing beyond reading the repository', () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m)
    expect(workflow).not.toContain('secrets.')
  })
})
