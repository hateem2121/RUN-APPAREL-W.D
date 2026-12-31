import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml, parseAllDocuments as parseAllYamlDocuments } from 'yaml'

/**
 * The repo's dependency policy, made self-checking.
 *
 * TWO THINGS ROT HERE, and both are invisible.
 *
 * 1. VERSION DIVERGENCE. Five workspaces each declare their own `typescript`,
 *    `vitest`, `wrangler`, `@types/node`. README says "TypeScript is 7.0.2 in all
 *    five workspaces" — a claim that was TRUE when written and that nothing keeps
 *    true. Divergence here is not cosmetic: apps/cms was pinned to TypeScript 6 for
 *    weeks because Next 16.2.12 rejected the TS7 compiler API, and the lesson root
 *    CLAUDE.md draws from it is that `tsc --noEmit` passed the entire time — only
 *    `pnpm build` failed. A silent split is the state that produced that.
 *
 * 2. A DELIBERATE HOLD BEING SILENTLY LIFTED. `@cloudflare/workers-types` was held at
 *    5.20260804.1 in apps/shrink from 2026-08-12 to 2026-10-03, because every release
 *    from 5.20260808.1 on broke that package's typecheck — and, critically, broke it
 *    NOWHERE ELSE: tools/asset-pipeline typechecks the same file and passes, because it
 *    sets `types: ["node"]` while the Worker sets `types: ["@cloudflare/workers-types"]`.
 *    So a well-meaning bump looked fine in four workspaces out of five, and root
 *    CLAUDE.md's advice — "Bisect; do not revert the plausible one" — was earned across
 *    four releases. It was released by fixing the cause; the last describe block below
 *    keeps it released.
 *
 * The holds below are the ones the repo documents in prose. Restating them as an
 * assertion is what makes the prose checkable; the reason string is required so an
 * entry can never become a bare version number nobody dares touch.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')
const WORKSPACES = [
  'apps/viewer',
  'apps/cms',
  'apps/shrink',
  'packages/shared',
  'tools/asset-pipeline',
]

const readPkg = (rel: string) =>
  JSON.parse(readFileSync(join(REPO_ROOT, rel, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
    packageManager?: string
    engines?: Record<string, string>
  }

const allDeps = (rel: string) => {
  const pkg = readPkg(rel)
  return { ...pkg.dependencies, ...pkg.devDependencies }
}

interface Hold {
  dep: string
  version: string
  /** The only workspaces held. */
  scope: readonly string[]
  /** What the unaffected workspaces run, asserted so a narrow hold cannot quietly widen. */
  elsewhere: string
  why: string
  releaseWhen: string
}

/**
 * Deliberate holds. Each MUST carry the reason and the condition that would release
 * it — an entry without one is indistinguishable from a version nobody has updated.
 *
 * NONE SINCE 2026-10-03. The last held `@cloudflare/workers-types` at 5.20260804.1 in
 * apps/shrink (narrowed to that package on 2026-08-29) and ended when its cause did: the
 * shrink report stopped importing tools/asset-pipeline/src/validate.ts. Its measurements
 * are in docs/DEPENDENCY-HOLDS.md; the last describe block below keeps it released.
 */
const HOLDS: readonly Hold[] = []

describe('shared dependency versions', () => {
  /**
   * Every dependency declared by two or more workspaces must be declared at the SAME
   * version. Measured 2026-08-13: 15 dependencies are shared and all 15 already agree,
   * so this pins an existing property rather than demanding a cleanup.
   */
  it('never diverge between workspaces', () => {
    const byDep = new Map<string, Map<string, string[]>>()

    for (const workspace of WORKSPACES) {
      for (const [dep, version] of Object.entries(allDeps(workspace))) {
        if (version.startsWith('workspace:')) continue
        const versions = byDep.get(dep) ?? new Map<string, string[]>()
        versions.set(version, [...(versions.get(version) ?? []), workspace])
        byDep.set(dep, versions)
      }
    }

    const divergent: string[] = []
    for (const [dep, versions] of byDep) {
      if (versions.size <= 1) continue
      const detail = [...versions]
        .map(([version, workspaces]) => `${version} (${workspaces.join(', ')})`)
        .join(' vs ')
      divergent.push(`${dep}: ${detail}`)
    }

    /*
     * A split a HOLD explains is not drift. `@cloudflare/workers-types` is deliberately
     * on two versions since 2026-08-29 — held in apps/shrink, current everywhere else —
     * and the two tests below pin BOTH ends of that, so removing this exemption without
     * removing the hold makes those fail rather than letting anything slide.
     */
    const explained = new Set<string>(HOLDS.map((hold) => hold.dep))
    const unexplained = divergent.filter((line) => !explained.has(line.split(':')[0] as string))

    expect(
      unexplained,
      'Two workspaces declare different versions of the same dependency. apps/cms sat on\n' +
        'TypeScript 6 while everything else was on 7, and `tsc --noEmit` passed the whole\n' +
        'time — only `pnpm build` failed. If a split is deliberate, it belongs in HOLDS\n' +
        'in this file with its reason.',
    ).toEqual([])
  })

  it('checks a meaningful number of shared dependencies (the guard must not pass by finding nothing)', () => {
    const counts = new Map<string, number>()
    for (const workspace of WORKSPACES) {
      for (const dep of Object.keys(allDeps(workspace))) {
        counts.set(dep, (counts.get(dep) ?? 0) + 1)
      }
    }
    const shared = [...counts.values()].filter((n) => n >= 2).length
    expect(shared).toBeGreaterThanOrEqual(10)
  })
})

describe('deliberate version holds', () => {
  it.each(HOLDS)('$dep is held at $version in $scope', ({ dep, version, scope }) => {
    const wrong: string[] = []
    for (const workspace of scope) {
      const declared = allDeps(workspace)[dep]
      if (declared !== version) wrong.push(`${workspace} declares ${declared ?? 'nothing'}`)
    }

    expect(
      wrong,
      `${dep} is HELD at ${version} in ${scope.join(', ')}. Raising it there is not a ` +
        'routine bump — read the reason in HOLDS in this file first.',
    ).toEqual([])
  })

  it.each(HOLDS)(
    '$dep is NOT held outside $scope — the hold stays as narrow as it should be',
    ({ dep, scope, elsewhere }) => {
      /*
       * The half that stops a narrow hold quietly widening again. Until 2026-08-29 this
       * one was applied to all three workspaces that declare it, freezing 24 days of
       * updates across apps/cms and apps/viewer for a fault neither of them has. A hold
       * with no upper bound looks identical to a version nobody dares touch.
       */
      const stuck: string[] = []
      for (const workspace of WORKSPACES) {
        if ((scope as readonly string[]).includes(workspace)) continue
        const declared = allDeps(workspace)[dep]
        if (declared !== undefined && declared !== elsewhere)
          stuck.push(`${workspace} declares ${declared}, expected ${elsewhere}`)
      }

      expect(
        stuck,
        `${dep} is held only in ${scope.join(', ')}. Everywhere else should be on ` +
          `${elsewhere}. If the break has spread, widen \`scope\` and say why.`,
      ).toEqual([])
    },
  )

  it('every hold states why it exists and what would release it', () => {
    for (const hold of HOLDS) {
      expect(hold.why.length, `${hold.dep} has no reason`).toBeGreaterThan(40)
      expect(hold.releaseWhen.length, `${hold.dep} has no release condition`).toBeGreaterThan(20)
    }
  })

  it('is still documented in prose where a human would look', () => {
    // Belt and braces with the assertion above: the machine-readable hold and the
    // human-readable explanation must both exist. Deleting one silently leaves the
    // other looking authoritative.
    const claudeMd = readFileSync(join(REPO_ROOT, 'CLAUDE.md'), 'utf8')
    const readme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8')

    for (const { dep, version } of HOLDS) {
      expect(
        claudeMd + readme,
        `${dep} is held but neither CLAUDE.md nor README says so`,
      ).toContain(version)
      expect(claudeMd + readme).toContain(dep)
    }
  })
})

describe('toolchain pins', () => {
  it('pins pnpm and Node at the root, where every documented command assumes them', () => {
    const root = readPkg('.')

    // Root CLAUDE.md: bare `pnpm` fails with exit 127 on the owner's machine, and
    // every documented `pnpm <script>` means `npx --yes pnpm@<this version>`. The
    // literal version appears in .claude/settings.json's allowlist too, so a bump
    // here without one there silently re-introduces permission prompts.
    expect(root.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/)
    expect(root.engines?.node).toBeDefined()
  })

  it('agrees with the pnpm version .claude/settings.json allowlists', () => {
    const root = readPkg('.')
    const pinned = root.packageManager?.split('@')[1]
    const settings = readFileSync(join(REPO_ROOT, '.claude', 'settings.json'), 'utf8')

    expect(pinned).toBeDefined()
    expect(
      settings,
      `package.json pins pnpm@${pinned} but .claude/settings.json allowlists a different ` +
        'version — every allowed command would start prompting again.',
    ).toContain(`pnpm@${pinned}`)
  })
})

/**
 * Every .ts file the entry files reach through RELATIVE imports, type-only ones included:
 * what tsc puts in a program, packages aside. `import type` counts because tsc still loads
 * and checks the file it names (measured 2026-10-03 with `tsc --explainFiles`).
 */
function reachableFiles(entries: string[]): Set<string> {
  const seen = new Set<string>()
  const queue = entries.map((entry) => join(REPO_ROOT, entry))
  while (queue.length > 0) {
    const file = queue.pop() as string
    if (seen.has(file)) continue
    seen.add(file)
    for (const match of readFileSync(file, 'utf8').matchAll(
      /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g,
    )) {
      const spec = match[1]
      if (!spec) continue
      const base = join(dirname(file), spec)
      const target = [
        base,
        base.replace(/\.js$/, '.ts'),
        `${base}.ts`,
        join(base, 'index.ts'),
      ].find((candidate) => candidate.endsWith('.ts') && existsSync(candidate))
      if (target) queue.push(target)
    }
  }
  return seen
}

describe('the @cloudflare/workers-types hold stays released (2026-10-03)', () => {
  /*
   * apps/shrink typechecks src/ and container/report.ts under Cloudflare's Worker types and
   * no Node types (apps/shrink/tsconfig.json). Until 2026-10-03 the report imported
   * tools/asset-pipeline/src/validate.ts, and every workers-types release from 5.20260808.1 on
   * failed there on readGlbGenerator's Node Buffer calls, so apps/shrink was held at
   * 5.20260804.1. Reaching validate.ts again, directly or through another file, even with
   * `import type`, brings the failure back (one planted `import type` returned all four
   * errors), and tsc's message names neither the import nor the fix. This names both.
   */
  const shrinkSrc = join(REPO_ROOT, 'apps', 'shrink', 'src')
  const entries = [
    'apps/shrink/container/report.ts',
    ...readdirSync(shrinkSrc, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('.ts'))
      .map((file) => join('apps', 'shrink', 'src', file)),
  ]
  const reached = reachableFiles(entries)
  const pipeline = (file: string) => join(REPO_ROOT, 'tools', 'asset-pipeline', 'src', file)

  it("nothing apps/shrink typechecks reaches the pipeline's validate.ts", () => {
    expect(
      reached.has(pipeline('validate.ts')),
      'apps/shrink reaches tools/asset-pipeline/src/validate.ts. Under Worker types its\n' +
        'readGlbGenerator fails ("readUInt32LE does not exist on type NonSharedBuffer"). Import\n' +
        "the report's shape, SIZE_WARNING_BYTES and describeSoftArtwork from glb-report.ts.",
    ).toBe(false)
  })

  it('follows the imports it guards (the guard must not pass by finding nothing)', () => {
    expect(entries.length).toBeGreaterThan(5)
    // The report imports glb-report.ts, and glb-report.ts imports texture-artwork.ts.
    expect(reached.has(pipeline('glb-report.ts'))).toBe(true)
    expect(reached.has(pipeline('texture-artwork.ts'))).toBe(true)
  })
})

interface SemverVersion {
  major: number
  minor: number
  patch: number
  prerelease: string | null
}

interface RangeInterval {
  min: SemverVersion | null
  minInclusive: boolean
  max: SemverVersion | null
  maxInclusive: boolean
}

interface CallerEdge {
  callerName: string
  callerVersion: string | null
  targetName: string
  declaredRange: string
  resolvedVersion: string
}

interface ParsedOverride {
  key: string
  overrideRange: string
  parentName: string | null
  parentSelector: string | null
  targetName: string
  targetSelector: string | null
}

function parseVersion(raw: string): SemverVersion | null {
  const cleaned = raw.trim().replace(/^v/, '').split('+')[0] ?? ''
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(cleaned)
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
  }
}

function compareVersions(a: SemverVersion, b: SemverVersion): number {
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  if (a.patch !== b.patch) return a.patch - b.patch
  if (a.prerelease === b.prerelease) return 0
  if (a.prerelease === null) return 1
  if (b.prerelease === null) return -1
  return a.prerelease < b.prerelease ? -1 : 1
}

function parsePartialVersion(raw: string): {
  major: number
  minor: number | null
  patch: number | null
  prerelease: string | null
} | null {
  const cleaned = raw.trim().replace(/^v/, '').split('+')[0] ?? ''
  const [core, prerelease] = cleaned.split('-', 2)
  const parts = (core ?? '').split('.')
  if (parts.length < 1 || parts.length > 3) return null
  const parsePart = (p: string | undefined): number | null | 'invalid' => {
    if (p === undefined || p === '' || p === 'x' || p === 'X' || p === '*') return null
    if (!/^\d+$/.test(p)) return 'invalid'
    return Number(p)
  }
  const major = parsePart(parts[0])
  if (major === null || major === 'invalid') return null
  const minor = parsePart(parts[1])
  if (minor === 'invalid') return null
  const patch = parsePart(parts[2])
  if (patch === 'invalid') return null
  return { major, minor, patch, prerelease: prerelease ?? null }
}

function intersectIntervals(a: RangeInterval, b: RangeInterval): RangeInterval | null {
  let min = a.min
  let minInclusive = a.minInclusive
  if (b.min !== null) {
    if (min === null) {
      min = b.min
      minInclusive = b.minInclusive
    } else {
      const cmp = compareVersions(b.min, min)
      if (cmp > 0) {
        min = b.min
        minInclusive = b.minInclusive
      } else if (cmp === 0) {
        minInclusive = minInclusive && b.minInclusive
      }
    }
  }

  let max = a.max
  let maxInclusive = a.maxInclusive
  if (b.max !== null) {
    if (max === null) {
      max = b.max
      maxInclusive = b.maxInclusive
    } else {
      const cmp = compareVersions(b.max, max)
      if (cmp < 0) {
        max = b.max
        maxInclusive = b.maxInclusive
      } else if (cmp === 0) {
        maxInclusive = maxInclusive && b.maxInclusive
      }
    }
  }

  if (min !== null && max !== null) {
    const cmp = compareVersions(min, max)
    if (cmp > 0) return null
    if (cmp === 0 && !(minInclusive && maxInclusive)) return null
  }
  return { min, minInclusive, max, maxInclusive }
}

function parseSingleComparator(token: string): RangeInterval | null {
  const trimmed = token.trim()
  if (!trimmed || trimmed === '*' || trimmed === 'x' || trimmed === 'X' || trimmed === 'latest') {
    return {
      min: { major: 0, minor: 0, patch: 0, prerelease: null },
      minInclusive: true,
      max: null,
      maxInclusive: false,
    }
  }

  const opMatch = /^(>=|<=|>|<|\^|~|=)?(.+)$/.exec(trimmed)
  if (!opMatch) return null
  const op = opMatch[1] ?? ''
  const partial = parsePartialVersion(opMatch[2] ?? '')
  if (!partial) return null

  const { major, minor, patch, prerelease } = partial
  const lo: SemverVersion = { major, minor: minor ?? 0, patch: patch ?? 0, prerelease }

  if (op === '^') {
    let max: SemverVersion
    if (major > 0) {
      max = { major: major + 1, minor: 0, patch: 0, prerelease: null }
    } else if (minor !== null && minor > 0) {
      max = { major: 0, minor: minor + 1, patch: 0, prerelease: null }
    } else if (minor === null) {
      max = { major: 1, minor: 0, patch: 0, prerelease: null }
    } else {
      max = { major: 0, minor: 0, patch: (patch ?? 0) + 1, prerelease: null }
    }
    return { min: lo, minInclusive: true, max, maxInclusive: false }
  }

  if (op === '~') {
    const max: SemverVersion =
      minor === null
        ? { major: major + 1, minor: 0, patch: 0, prerelease: null }
        : { major, minor: minor + 1, patch: 0, prerelease: null }
    return { min: lo, minInclusive: true, max, maxInclusive: false }
  }

  if (op === '>=') return { min: lo, minInclusive: true, max: null, maxInclusive: false }
  if (op === '>') {
    if (minor === null) {
      return {
        min: { major: major + 1, minor: 0, patch: 0, prerelease: null },
        minInclusive: true,
        max: null,
        maxInclusive: false,
      }
    }
    if (patch === null) {
      return {
        min: { major, minor: minor + 1, patch: 0, prerelease: null },
        minInclusive: true,
        max: null,
        maxInclusive: false,
      }
    }
    return { min: lo, minInclusive: false, max: null, maxInclusive: false }
  }
  if (op === '<=') {
    if (minor === null) {
      return {
        min: null,
        minInclusive: false,
        max: { major: major + 1, minor: 0, patch: 0, prerelease: null },
        maxInclusive: false,
      }
    }
    if (patch === null) {
      return {
        min: null,
        minInclusive: false,
        max: { major, minor: minor + 1, patch: 0, prerelease: null },
        maxInclusive: false,
      }
    }
    return { min: null, minInclusive: false, max: lo, maxInclusive: true }
  }
  if (op === '<') return { min: null, minInclusive: false, max: lo, maxInclusive: false }

  // Exact version or partial major/minor range (e.g. `10`, `14`, `1.2`, `1.2.3`)
  if (minor === null) {
    return {
      min: lo,
      minInclusive: true,
      max: { major: major + 1, minor: 0, patch: 0, prerelease: null },
      maxInclusive: false,
    }
  }
  if (patch === null) {
    return {
      min: lo,
      minInclusive: true,
      max: { major, minor: minor + 1, patch: 0, prerelease: null },
      maxInclusive: false,
    }
  }
  return { min: lo, minInclusive: true, max: lo, maxInclusive: true }
}

function parseRangeIntervals(range: string): RangeInterval[] {
  const intervals: RangeInterval[] = []
  for (const branch of range.split('||')) {
    const trimmed = branch.trim()
    if (!trimmed) continue
    const hyphenMatch = /^(\S+)\s+-\s+(\S+)$/.exec(trimmed)
    if (hyphenMatch) {
      const low = parseSingleComparator(`>=${hyphenMatch[1]}`)
      const high = parseSingleComparator(`<=${hyphenMatch[2]}`)
      if (low && high) {
        const combined = intersectIntervals(low, high)
        if (combined) intervals.push(combined)
      }
      continue
    }
    const tokens = trimmed.replace(/([<>]=?|\^|~|=)\s+/g, '$1').split(/\s+/)
    let acc: RangeInterval | null = {
      min: null,
      minInclusive: false,
      max: null,
      maxInclusive: false,
    }
    for (const token of tokens) {
      const part = parseSingleComparator(token)
      if (!part || !acc) {
        acc = null
        break
      }
      acc = intersectIntervals(acc, part)
    }
    if (acc) intervals.push(acc)
  }
  return intervals
}

function rangesIntersect(rangeA: string, rangeB: string): boolean {
  const aIntervals = parseRangeIntervals(rangeA)
  const bIntervals = parseRangeIntervals(rangeB)
  for (const a of aIntervals) {
    for (const b of bIntervals) {
      if (intersectIntervals(a, b) !== null) return true
    }
  }
  return false
}

function rangeFloor(range: string): SemverVersion | null {
  const intervals = parseRangeIntervals(range)
  if (intervals.length === 0) return null
  let floor: SemverVersion | null = null
  for (const interval of intervals) {
    const candidate = interval.min ?? { major: 0, minor: 0, patch: 0, prerelease: null }
    if (floor === null || compareVersions(candidate, floor) < 0) {
      floor = candidate
    }
  }
  return floor
}

function splitNameAndSelector(segment: string): { name: string; selector: string | null } {
  const trimmed = segment.trim()
  const atIdx = trimmed.indexOf('@', 1)
  if (atIdx === -1) return { name: trimmed, selector: null }
  return { name: trimmed.slice(0, atIdx), selector: trimmed.slice(atIdx + 1) }
}

function parseOverrideEntry(key: string, overrideRange: string): ParsedOverride {
  const segments = key.split('>')
  const targetSeg = segments[segments.length - 1] ?? key
  const target = splitNameAndSelector(targetSeg)
  const parentSeg = segments.length > 1 ? segments[segments.length - 2] : null
  const parent = parentSeg ? splitNameAndSelector(parentSeg) : null
  return {
    key,
    overrideRange,
    parentName: parent?.name ?? null,
    parentSelector: parent?.selector ?? null,
    targetName: target.name,
    targetSelector: target.selector,
  }
}

function findMatchingCallers(
  override: ParsedOverride,
  callers: readonly CallerEdge[],
): CallerEdge[] {
  return callers.filter((edge) => {
    if (edge.targetName !== override.targetName) return false
    if (override.parentName !== null) {
      if (edge.callerName !== override.parentName) return false
      if (
        override.parentSelector !== null &&
        edge.callerVersion !== null &&
        !rangesIntersect(edge.callerVersion, override.parentSelector)
      ) {
        return false
      }
    }
    if (override.targetSelector !== null) {
      return rangesIntersect(edge.declaredRange, override.targetSelector)
    }
    return true
  })
}

function findZeroMatchOverrides(
  overrides: Record<string, string>,
  callers: readonly CallerEdge[],
): string[] {
  const zeroMatch: string[] = []
  for (const [key, range] of Object.entries(overrides)) {
    const parsed = parseOverrideEntry(key, range)
    if (findMatchingCallers(parsed, callers).length === 0) {
      zeroMatch.push(`${key}: ${range}`)
    }
  }
  return zeroMatch
}

function findDowngradingOverrides(
  overrides: Record<string, string>,
  callers: readonly CallerEdge[],
): string[] {
  const downgrades: string[] = []
  for (const [key, range] of Object.entries(overrides)) {
    const parsed = parseOverrideEntry(key, range)
    const overrideFloor = rangeFloor(range)
    for (const edge of findMatchingCallers(parsed, callers)) {
      const callerFloor = rangeFloor(edge.declaredRange)
      if (!callerFloor) continue
      const resolved = parseVersion(edge.resolvedVersion)
      const floorDowngraded =
        overrideFloor !== null && compareVersions(overrideFloor, callerFloor) < 0
      const resolvedDowngraded = resolved !== null && compareVersions(resolved, callerFloor) < 0
      if (floorDowngraded || resolvedDowngraded) {
        const callerLabel = edge.callerVersion
          ? `${edge.callerName}@${edge.callerVersion}`
          : edge.callerName
        downgrades.push(
          `${key}: ${range} downgrades ${callerLabel} (declares ${edge.declaredRange}, resolved ${edge.resolvedVersion})`,
        )
      }
    }
  }
  return downgrades
}

function findOrphanAllowBuilds(
  allowBuilds: Record<string, boolean>,
  lockPackageNames: ReadonlySet<string>,
): string[] {
  const orphans: string[] = []
  for (const pkgName of Object.keys(allowBuilds)) {
    if (!lockPackageNames.has(pkgName)) {
      orphans.push(pkgName)
    }
  }
  return orphans
}

function stripPeerSuffix(version: string): string {
  return version.split('(')[0] ?? version
}

function splitLockPackageKey(key: string): { name: string; version: string } {
  const base = stripPeerSuffix(key)
  const atIdx = base.lastIndexOf('@')
  return { name: base.slice(0, atIdx), version: base.slice(atIdx + 1) }
}

interface WorkspaceLockData {
  overrides: Record<string, string>
  allowBuilds: Record<string, boolean>
  lockPackageNames: Set<string>
  callers: CallerEdge[]
}

function loadWorkspaceLockData(): WorkspaceLockData {
  const workspaceConfig = parseYaml(
    readFileSync(join(REPO_ROOT, 'pnpm-workspace.yaml'), 'utf8'),
  ) as {
    overrides?: Record<string, string>
    allowBuilds?: Record<string, boolean>
  }

  const lockDocs = parseAllYamlDocuments(
    readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'),
  ).map(
    (doc) =>
      doc.toJS() as {
        importers?: Record<
          string,
          {
            dependencies?: Record<string, { specifier: string; version: string }>
            devDependencies?: Record<string, { specifier: string; version: string }>
            optionalDependencies?: Record<string, { specifier: string; version: string }>
          }
        >
        packages?: Record<string, unknown>
        snapshots?: Record<
          string,
          {
            dependencies?: Record<string, string>
            optionalDependencies?: Record<string, string>
          }
        >
      },
  )

  const lockPackageNames = new Set<string>()
  const callersByKey = new Map<string, CallerEdge>()

  const pnpmStoreDir = join(REPO_ROOT, 'node_modules', '.pnpm')
  const pnpmDirs = existsSync(pnpmStoreDir) ? readdirSync(pnpmStoreDir) : []
  const manifestCache = new Map<
    string,
    {
      dependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
    } | null
  >()

  const readInstalledManifest = (pkgName: string, pkgVersion: string) => {
    const cacheKey = `${pkgName}@${pkgVersion}`
    if (manifestCache.has(cacheKey)) return manifestCache.get(cacheKey) ?? null
    const prefix = `${pkgName.replace(/\//g, '+')}@${pkgVersion}`
    const dir = pnpmDirs.find((entry) => entry === prefix || entry.startsWith(`${prefix}_`))
    if (!dir) {
      manifestCache.set(cacheKey, null)
      return null
    }
    const pkgPath = join(pnpmStoreDir, dir, 'node_modules', pkgName, 'package.json')
    if (!existsSync(pkgPath)) {
      manifestCache.set(cacheKey, null)
      return null
    }
    const manifest = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
    }
    manifestCache.set(cacheKey, manifest)
    return manifest
  }

  for (const doc of lockDocs) {
    for (const pkgKey of Object.keys(doc?.packages ?? {})) {
      lockPackageNames.add(splitLockPackageKey(pkgKey).name)
    }

    for (const [importerPath, importer] of Object.entries(doc?.importers ?? {})) {
      for (const section of ['dependencies', 'devDependencies', 'optionalDependencies'] as const) {
        for (const [targetName, dep] of Object.entries(importer?.[section] ?? {})) {
          if (dep.specifier.startsWith('workspace:')) continue
          const resolvedVersion = stripPeerSuffix(dep.version)
          const edgeKey = `importer:${importerPath}->${targetName}`
          callersByKey.set(edgeKey, {
            callerName: `importer:${importerPath}`,
            callerVersion: null,
            targetName,
            declaredRange: dep.specifier,
            resolvedVersion,
          })
        }
      }
    }

    for (const [snapKey, snap] of Object.entries(doc?.snapshots ?? {})) {
      const { name: callerName, version: callerVersion } = splitLockPackageKey(snapKey)
      const manifest = readInstalledManifest(callerName, callerVersion)
      for (const section of ['dependencies', 'optionalDependencies'] as const) {
        for (const [targetName, rawResolved] of Object.entries(snap?.[section] ?? {})) {
          const declaredRange =
            manifest?.dependencies?.[targetName] ??
            manifest?.optionalDependencies?.[targetName] ??
            manifest?.peerDependencies?.[targetName]
          if (!declaredRange) continue
          const resolvedVersion = stripPeerSuffix(rawResolved)
          const edgeKey = `${callerName}@${callerVersion}->${targetName}`
          callersByKey.set(edgeKey, {
            callerName,
            callerVersion,
            targetName,
            declaredRange,
            resolvedVersion,
          })
        }
      }
    }
  }

  return {
    overrides: workspaceConfig.overrides ?? {},
    allowBuilds: workspaceConfig.allowBuilds ?? {},
    lockPackageNames,
    callers: [...callersByKey.values()],
  }
}

describe('pnpm-workspace.yaml overrides and allowBuilds', () => {
  /*
   * pnpm overrides REPLACE a caller's declared semver range rather than raising a floor,
   * so an unmaintained override silently downgrades packages once upstream callers move
   * ahead (measured 2026-12-18: `@lhci/cli>uuid` held uuid at 11.1.1 under ^14.0.3,
   * `nanoid` held 3.3.19 under postcss's ^3.3.20, `undici` held 7.30.1 under jsdom's
   * ^8.12.3, and `postcss` held 8.5.31 under vite's ^8.5.34), while dead overrides and
   * orphan `allowBuilds` entries accumulate after parent upgrades.
   */
  const { overrides, allowBuilds, lockPackageNames, callers } = loadWorkspaceLockData()

  it('every override matches at least one active caller in pnpm-lock.yaml', () => {
    const zeroMatch = findZeroMatchOverrides(overrides, callers)
    expect(
      zeroMatch,
      'One or more overrides in pnpm-workspace.yaml match zero callers in pnpm-lock.yaml.\n' +
        'Delete dead overrides so pnpm-workspace.yaml reflects only active pins.',
    ).toEqual([])
  })

  it('no override downgrades a transitive dependency below its caller semver floor', () => {
    const downgrades = findDowngradingOverrides(overrides, callers)
    expect(
      downgrades,
      'One or more overrides in pnpm-workspace.yaml downgrade a dependency below its\n' +
        'caller range. Scope the override to the vulnerable range or remove it once upstream\n' +
        'callers require a newer version.',
    ).toEqual([])
  })

  it('every allowBuilds entry appears in pnpm-lock.yaml', () => {
    const orphans = findOrphanAllowBuilds(allowBuilds, lockPackageNames)
    expect(
      orphans,
      'One or more allowBuilds entries in pnpm-workspace.yaml reference packages absent\n' +
        'from pnpm-lock.yaml. Remove unused entries to keep install-script permissions minimal.',
    ).toEqual([])
  })

  it('inspects a meaningful number of overrides, callers, and allowBuilds entries', () => {
    expect(Object.keys(overrides).length).toBeGreaterThanOrEqual(10)
    expect(callers.length).toBeGreaterThan(100)
    expect(Object.keys(allowBuilds).length).toBeGreaterThanOrEqual(2)
  })

  it('negative control: detects a zero-match override', () => {
    const syntheticCallers: CallerEdge[] = [
      {
        callerName: '@sentry/bundler-plugins',
        callerVersion: '11.24.0',
        targetName: 'glob',
        declaredRange: '^14.0.6',
        resolvedVersion: '14.0.7',
      },
    ]
    const zeroMatch = findZeroMatchOverrides(
      {
        'glob@10': '^14.0.6',
        'nonexistent-pkg': '^1.0.0',
        'glob@14': '^14.0.6',
      },
      syntheticCallers,
    )
    expect(zeroMatch).toEqual(['glob@10: ^14.0.6', 'nonexistent-pkg: ^1.0.0'])
  })

  it('negative control: detects a downgrading override', () => {
    const syntheticCallers: CallerEdge[] = [
      {
        callerName: 'postcss',
        callerVersion: '8.5.31',
        targetName: 'nanoid',
        declaredRange: '^3.3.20',
        resolvedVersion: '3.3.19',
      },
      {
        callerName: 'jsdom',
        callerVersion: '31.0.1',
        targetName: 'undici',
        declaredRange: '^8.12.3',
        resolvedVersion: '7.30.1',
      },
      {
        callerName: 'ajv',
        callerVersion: '8.20.0',
        targetName: 'fast-uri',
        declaredRange: '^3.0.1',
        resolvedVersion: '3.1.9',
      },
    ]
    const downgrades = findDowngradingOverrides(
      {
        nanoid: '^3.3.18',
        undici: '^7.30.1',
        'fast-uri': '^3.1.9',
      },
      syntheticCallers,
    )
    expect(downgrades).toHaveLength(2)
    expect(downgrades[0]).toContain('nanoid: ^3.3.18')
    expect(downgrades[1]).toContain('undici: ^7.30.1')
  })

  it('negative control: detects an orphan allowBuilds entry', () => {
    const orphans = findOrphanAllowBuilds(
      { '@sentry/cli': true, esbuild: true },
      new Set(['esbuild', 'sharp', 'workerd']),
    )
    expect(orphans).toEqual(['@sentry/cli'])
  })
})

// `glob@14` is overridden to 15 (2026-12-31, docs/DEPENDENCY-HOLDS.md). Version 15's ignore check
// calls `isDirectory()` on what it is given, and `@sentry/bundler-plugins` 11.29.0 and 11.30.0 hand
// it an object without one, but only when `sourcemaps.ignore` is set: the upload would throw, the
// plugin's `errorHandler` would swallow it, and releases would ship with no source maps. It runs
// only in a real release, so no build on a pull request would show it.
describe('the glob 15 override', () => {
  const config = readFileSync(join(REPO_ROOT, 'apps', 'viewer', 'vite.config.ts'), 'utf8')

  it('the viewer gives Sentry no `sourcemaps.ignore`', () => {
    const sourcemaps = /sourcemaps:\s*\{[^}]*\}/.exec(config)?.[0]
    expect(sourcemaps).toContain('filesToDeleteAfterUpload')
    expect(sourcemaps).not.toMatch(/\bignore\b/)
  })
})
