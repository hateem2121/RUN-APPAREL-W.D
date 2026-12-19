#!/usr/bin/env node
/**
 * Generate a CycloneDX 1.6 SBOM (Software Bill of Materials — a machine-readable
 * inventory of every dependency and its licence) and enforce a licence policy.
 *
 * WHY THIS, AND WHY NOT GitHub'S BUILT-IN.
 *
 * ⚠️ THE ORIGINAL ANSWER HERE WAS HALF FALSE, CORRECTED 2026-08-31 (L11-08) AND
 * CORRECTED AGAIN 2026-10-23, kept as history rather than deleted, because a stale
 * reason is worse than none: it argues the next reader out of a feature they
 * already have.
 *
 * It said `actions/attest-build-provenance` and CodeQL "both want a public
 * repository or a paid tier; this repo is private". Measured 2026-08-31, while the
 * repository was private:
 *   - the organisation was on plan `enterprise`;
 *   - the repository was `private: true`;
 *   - and CodeQL was `state: configured` across FOUR languages, with live alerts,
 *     RUNNING since 2026-08-18.
 * Neither premise holds today. The organisation was deleted on 2026-09-02, and the
 * repository has been PUBLIC since 2026-09-10 (root CLAUDE.md), so the "private
 * repository" objection is gone outright and the "paid tier" one no longer applies.
 * CodeQL (Extended) still runs and blocks a merge on new alerts.
 *
 * The provenance half is therefore plausible and NOT YET PROVEN: no workflow in
 * `.github/workflows/` calls `actions/attest-build-provenance`, so nothing here has
 * produced an attestation, and `GET /repos/.../attestations/{digest}` cannot answer
 * the question without a real artifact to ask about. Treat "we cannot have
 * provenance" as unverified rather than true.
 *
 * What has NOT changed is why this script exists: an SBOM plus an enforced licence
 * policy is evidence the repo produces itself, and it answers a different question
 * from provenance — what is IN the tree, versus who built the artifact.
 *
 * NO NEW DEPENDENCY. Adding an SBOM generator to fix a supply-chain gap would mean
 * trusting one more package to audit the packages — and `pnpm-workspace.yaml`'s
 * 24-hour `minimumReleaseAge` exists precisely because a freshly-published dependency
 * is the risk. This reads `pnpm licenses list --json`, which pnpm already computes
 * from the lockfile it already resolved.
 *
 * TWO OUTPUTS, and the second is the one with teeth:
 *
 *   1. sbom.cdx.json — the inventory. Uploaded as a 90-day CI artifact, so when the
 *      next npm compromise is announced the question "were we running that version
 *      on the day?" has an answer that does not depend on the lockfile's git history
 *      still being readable.
 *   2. A LICENCE GATE. This is a private, commercial B2B product. A strong-copyleft
 *      dependency (AGPL, SSPL, GPL) reaching runtime is a legal problem, not a style
 *      one, and it arrives the same way every other supply-chain problem does — as a
 *      transitive nobody chose. Measured 2026-08-13: 932 distinct packages, 1,067
 *      components (a package pinned at two versions is two components, because "which
 *      version were we running" is the question), 22 licences, zero denied. The gate
 *      starts clean.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/**
 * Standalone npm v3 lockfiles installed into the production shrink container
 * (`apps/shrink/Dockerfile`). `tools/asset-pipeline` is installed with
 * `npm ci --omit=dev` (runtime only); `apps/shrink/container` is installed
 * with `npm ci` (devDependencies include `tsx` and `typescript` which run
 * `server.ts` at runtime).
 *
 * `ci-installs/*` lockfiles are intentionally excluded: they run only in
 * scheduled CI jobs and never ship to production.
 */
const SHRINK_NPM_LOCKFILES = [
  { path: 'tools/asset-pipeline/package-lock.json', omitDev: true },
  { path: 'apps/shrink/container/package-lock.json', omitDev: false },
]

/**
 * Licences that must never appear. Strong copyleft and source-available licences
 * whose obligations a proprietary hosted product cannot meet.
 *
 * NOT on this list, deliberately, with the packages that make it matter:
 *   MPL-2.0            file-level copyleft; using the library unmodified is fine.
 *                      (axe-core, lightningcss — both build/test-time here anyway.)
 *   LGPL-3.0-or-later  @img/sharp-libvips-darwin-arm64, a platform binary sharp
 *                      links. LGPL permits this; it is also a build-time optional
 *                      dependency and never reaches the Workers.
 *   FSL-1.1-MIT        @sentry/cli. Source-available with a non-compete, and it
 *                      converts to MIT after two years. It is a CLI that uploads
 *                      source maps at build time; nothing ships.
 * Each of those was read rather than waved through. Add to the deny list only what
 * the product genuinely cannot carry.
 */
export const DENIED_LICENCE_PATTERNS = [
  /\bAGPL\b/i,
  /\bSSPL\b/i,
  // GPL but NOT LGPL — the negative lookbehind is what keeps @img/sharp-libvips out
  // of the deny list. Without it this rule would fail the build on a platform binary
  // whose licence is entirely compatible.
  /(?<!L)\bGPL-[23]/i,
  /\bBUSL\b/i,
  /Commons[- ]Clause/i,
]

/** @param {string} licence */
export function isDenied(licence) {
  return DENIED_LICENCE_PATTERNS.some((pattern) => pattern.test(licence))
}

/**
 * Build a Package URL (purl) for an npm package.
 * purl spec: only the LEADING `@` of a scope is percent-encoded, and the `/`
 * separating scope from name is not.
 *
 * @param {string} name
 * @param {string} version
 */
function makePurl(name, version) {
  return `pkg:npm/${name.startsWith('@') ? `%40${name.slice(1)}` : name}@${version}`
}

/**
 * Parse a `lockfileVersion: 3` npm `package-lock.json` object into CycloneDX
 * library components.
 *
 * Pure — takes the parsed JSON object, returns sorted, deduplicated components.
 * When `omitDev` is true (matching `npm ci --omit=dev`), entries marked
 * `dev: true` or `devOptional: true` are excluded.
 *
 * @param {{ lockfileVersion?: number, packages?: Record<string, { name?: string, version?: string, license?: string, dev?: boolean, devOptional?: boolean, link?: boolean }> }} lockfile
 * @param {{ omitDev?: boolean }} [options]
 */
export function parseNpmLockfile(lockfile, { omitDev = false } = {}) {
  if (
    lockfile?.lockfileVersion !== 3 ||
    !lockfile.packages ||
    typeof lockfile.packages !== 'object'
  ) {
    throw new Error(
      `Expected an npm lockfileVersion 3 object with a packages map (got lockfileVersion=${String(lockfile?.lockfileVersion)})`,
    )
  }

  const marker = 'node_modules/'
  const byPurl = new Map()

  for (const [key, pkg] of Object.entries(lockfile.packages)) {
    if (key === '' || !pkg || pkg.link) continue
    if (omitDev && (pkg.dev || pkg.devOptional)) continue

    const idx = key.lastIndexOf(marker)
    if (idx === -1) continue
    const name = pkg.name ?? key.slice(idx + marker.length)
    if (!name || !pkg.version) continue

    const purl = makePurl(name, pkg.version)
    if (byPurl.has(purl)) continue

    byPurl.set(purl, {
      type: 'library',
      name,
      version: pkg.version,
      purl,
      licenses: [{ license: { name: pkg.license || 'UNKNOWN' } }],
    })
  }

  return [...byPurl.values()].sort((a, b) => a.purl.localeCompare(b.purl))
}

/**
 * Assemble a deterministic, purl-sorted CycloneDX 1.6 document from components.
 * Duplicate purls are deduplicated keeping the first occurrence (so richer
 * metadata such as description/homepage from pnpm wins over minimal npm lockfile
 * entries).
 *
 * @param {{ type: string, name: string, version: string, purl: string, licenses?: { license: { name: string } }[], description?: string, externalReferences?: { type: string, url: string }[] }[]} components
 * @param {{ timestamp: string, serialNumber: string }} meta
 * @param {string} [appName]
 */
export function buildCycloneDx(components, meta, appName = 'run-apparel-viewer-monorepo') {
  const byPurl = new Map()
  for (const component of components) {
    if (!byPurl.has(component.purl)) {
      byPurl.set(component.purl, component)
    }
  }

  const sorted = [...byPurl.values()].sort((a, b) => a.purl.localeCompare(b.purl))

  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    serialNumber: meta.serialNumber,
    version: 1,
    metadata: {
      timestamp: meta.timestamp,
      component: {
        type: 'application',
        name: appName,
        version: '1.0.0',
      },
    },
    components: sorted,
  }
}

/**
 * Convert pnpm's licence report (and optional extra CycloneDX components, e.g.
 * from standalone npm lockfiles) into a CycloneDX 1.6 document.
 *
 * Pure — takes the parsed report, returns the document — so the shape can be tested
 * without running pnpm. `serialNumber` and `timestamp` are injected rather than
 * generated here, so two runs on the same tree produce byte-identical output apart
 * from those two fields; a diffable SBOM is far more useful than a fresh one.
 *
 * @param {Record<string, {name: string, versions: string[], license?: string, homepage?: string, description?: string}[]>} report
 * @param {{ timestamp: string, serialNumber: string }} meta
 * @param {ReturnType<typeof parseNpmLockfile>} [extraComponents]
 */
export function toCycloneDx(report, meta, extraComponents = []) {
  const components = []

  for (const [licence, packages] of Object.entries(report)) {
    for (const pkg of packages) {
      for (const version of pkg.versions) {
        components.push({
          type: 'library',
          name: pkg.name,
          version,
          purl: makePurl(pkg.name, version),
          licenses: [{ license: { name: licence } }],
          ...(pkg.description ? { description: pkg.description } : {}),
          ...(pkg.homepage ? { externalReferences: [{ type: 'website', url: pkg.homepage }] } : {}),
        })
      }
    }
  }

  return buildCycloneDx([...components, ...extraComponents], meta)
}

/**
 * @param {ReturnType<typeof toCycloneDx>} sbom
 * @returns {{ denied: string[], byLicence: Map<string, number> }}
 */
export function auditLicences(sbom) {
  const denied = []
  const byLicence = new Map()

  for (const component of sbom.components) {
    const licence = component.licenses?.[0]?.license?.name ?? 'UNKNOWN'
    byLicence.set(licence, (byLicence.get(licence) ?? 0) + 1)
    if (isDenied(licence)) denied.push(`${component.name}@${component.version} — ${licence}`)
  }

  return { denied, byLicence }
}

function main() {
  const out = process.argv[2] ?? 'sbom.cdx.json'
  const shrinkOut = process.argv[3] ?? join(dirname(out), 'shrink-sbom.cdx.json')
  const repoRoot = resolve(import.meta.dirname, '..')

  const raw = execFileSync('npx', ['--yes', 'pnpm@12.15.0', 'licenses', 'list', '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })

  const shrinkComponents = []
  for (const { path: relPath, omitDev } of SHRINK_NPM_LOCKFILES) {
    const lockfile = JSON.parse(readFileSync(resolve(repoRoot, relPath), 'utf8'))
    shrinkComponents.push(...parseNpmLockfile(lockfile, { omitDev }))
  }

  const meta = {
    // Deterministic apart from these two. SOURCE_DATE_EPOCH is honoured so a
    // reproducible build can pin them.
    timestamp: new Date(
      Number(process.env.SOURCE_DATE_EPOCH ?? Date.now() / 1000) * 1000,
    ).toISOString(),
    serialNumber: `urn:uuid:${process.env.SBOM_UUID ?? '00000000-0000-4000-8000-000000000000'}`,
  }

  const sbom = toCycloneDx(JSON.parse(raw), meta, shrinkComponents)
  const shrinkSbom = buildCycloneDx(shrinkComponents, meta, 'run-apparel-shrink-container')

  writeFileSync(out, `${JSON.stringify(sbom, null, 2)}\n`)
  writeFileSync(shrinkOut, `${JSON.stringify(shrinkSbom, null, 2)}\n`)

  const { denied, byLicence } = auditLicences(sbom)
  const { denied: shrinkDenied } = auditLicences(shrinkSbom)
  const allDenied = [...new Set([...denied, ...shrinkDenied])]

  console.log(`[sbom] ${sbom.components.length} components → ${out}`)
  console.log(`[sbom] ${shrinkSbom.components.length} shrink container components → ${shrinkOut}`)
  for (const [licence, count] of [...byLicence].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(count).padStart(4)}  ${licence}`)
  }

  if (allDenied.length > 0) {
    console.error('\n::error::Denied licence(s) found in the dependency tree:')
    for (const entry of allDenied) console.error(`::error::  ${entry}`)
    console.error(
      '\nThis is a private commercial product. A strong-copyleft dependency is a legal\n' +
        'problem, not a style one. Remove it, or — if its obligations genuinely can be\n' +
        "met — add it to DENIED_LICENCE_PATTERNS' documented exceptions with the reason.\n",
    )
    process.exit(1)
  }
  console.log('[sbom] licence policy passed.')
}

if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  main()
}
