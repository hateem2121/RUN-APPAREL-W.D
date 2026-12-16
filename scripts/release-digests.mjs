#!/usr/bin/env node
/**
 * Deterministic SHA-256 digest manifests for release SLSA attestations.
 *
 * WHY THIS EXISTS. `deploy` and `deploy-shrink` hold production Cloudflare secrets
 * (`environment: production`), so they must never receive `id-token: write` or
 * `attestations: write`. Instead, those jobs record public SHA-256 digests of the
 * built Worker bundles and deployed shrink container image into non-secret JSON
 * manifests (`release-digests.json` and `shrink-digest.json`), and the isolated,
 * secret-free `attest-release` job attests them with `actions/attest-build-provenance`.
 *
 * SECURITY. Manifests carry only public artifact names, SHA-256 digests, file counts,
 * commit SHAs, and run tags — never secrets, account IDs, or backup paths.
 *
 * Subcommands:
 *   hash          --manifest <file> --name <subject> --path <p> [--path <p> ...] [--commit <sha>] [--tag <tag>]
 *   record-digest --manifest <file> --name <subject> --digest <sha256:...> [--commit <sha>] [--tag <tag>]
 *   to-checksums  --manifest <file> --out <file>
 *   to-output     --manifest <file>
 */
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, posix, relative, resolve, sep } from 'node:path'

const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/

/** @param {string} a @param {string} b */
function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

/** @param {unknown} value */
export function isSha256Digest(value) {
  return typeof value === 'string' && SHA256_DIGEST.test(value)
}

/**
 * Walk a file or directory and collect sorted `{ key, absPath }` pairs.
 * @param {string} targetPath
 * @param {string} baseDir
 * @returns {Array<{ key: string, absPath: string }>}
 */
function collectFiles(targetPath, baseDir) {
  const abs = resolve(baseDir, targetPath)
  const st = statSync(abs)
  if (st.isFile()) {
    const rel = relative(baseDir, abs).split(sep).join(posix.sep)
    return [{ key: rel, absPath: abs }]
  }
  if (!st.isDirectory()) {
    throw new Error(`Unsupported path type (not file or directory): ${targetPath}`)
  }

  /** @type {Array<{ key: string, absPath: string }>} */
  const out = []
  /** @param {string} dir */
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      compareCodeUnits(a.name, b.name),
    )
    for (const entry of entries) {
      const full = resolve(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile()) {
        const rel = relative(baseDir, full).split(sep).join(posix.sep)
        out.push({ key: rel, absPath: full })
      }
    }
  }
  walk(abs)
  return out
}

/**
 * Compute a deterministic SHA-256 digest over one or more files/directories.
 * Each file is hashed individually, then `${relPath}\0${fileSha256}\n` lines are
 * hashed in UTF-8 code-unit order so directory traversal order never affects output.
 *
 * @param {string[]} paths
 * @param {string} [baseDir]
 * @returns {{ digest: string, files: number }}
 */
export function hashPaths(paths, baseDir = process.cwd()) {
  if (!Array.isArray(paths) || paths.length === 0) {
    throw new Error('At least one --path is required')
  }

  /** @type {Map<string, string>} */
  const byKey = new Map()
  for (const p of paths) {
    for (const item of collectFiles(p, baseDir)) {
      byKey.set(item.key, item.absPath)
    }
  }

  const keys = [...byKey.keys()].sort(compareCodeUnits)
  if (keys.length === 0) {
    throw new Error(`No files found under: ${paths.join(', ')}`)
  }

  const manifestHash = createHash('sha256')
  for (const key of keys) {
    const fileHash = createHash('sha256')
      .update(readFileSync(byKey.get(key)))
      .digest('hex')
    manifestHash.update(`${key}\0${fileHash}\n`, 'utf8')
  }

  return {
    digest: `sha256:${manifestHash.digest('hex')}`,
    files: keys.length,
  }
}

/**
 * Insert or replace a subject in a manifest object, keeping subjects sorted by name.
 *
 * @param {{ schemaVersion?: number, commit?: string, tag?: string, subjects?: Array<{ name: string, digest: string, files?: number }> } | null} existing
 * @param {{ name: string, digest: string, files?: number }} subject
 * @param {{ commit?: string, tag?: string }} [meta]
 */
export function upsertSubject(existing, subject, meta = {}) {
  if (!subject.name || /\s/.test(subject.name)) {
    throw new Error(`Subject name must be non-empty without whitespace (got '${subject.name}')`)
  }
  if (!isSha256Digest(subject.digest)) {
    throw new Error(`Invalid sha256 digest for ${subject.name}: '${subject.digest}'`)
  }

  const subjects = new Map()
  for (const entry of existing?.subjects ?? []) {
    subjects.set(entry.name, entry)
  }
  subjects.set(subject.name, {
    name: subject.name,
    digest: subject.digest,
    ...(subject.files !== undefined ? { files: subject.files } : {}),
  })

  return {
    schemaVersion: 1,
    ...((meta.commit ?? existing?.commit) ? { commit: meta.commit ?? existing?.commit } : {}),
    ...((meta.tag ?? existing?.tag) ? { tag: meta.tag ?? existing?.tag } : {}),
    subjects: [...subjects.values()].sort((a, b) => compareCodeUnits(a.name, b.name)),
  }
}

/**
 * Format a manifest into standard sha256sum lines (`<64-hex>  <subject-name>\n`)
 * accepted by `actions/attest-build-provenance`'s `subject-checksums` input.
 *
 * @param {{ subjects?: Array<{ name: string, digest: string }> }} manifest
 */
export function formatChecksums(manifest) {
  const subjects = manifest?.subjects ?? []
  if (subjects.length === 0) {
    throw new Error('Manifest contains no subjects')
  }
  const lines = []
  for (const subject of subjects) {
    if (!subject.name || /\s/.test(subject.name)) {
      throw new Error(`Invalid subject name: '${subject.name}'`)
    }
    if (!isSha256Digest(subject.digest)) {
      throw new Error(`Invalid sha256 digest for ${subject.name}: '${subject.digest}'`)
    }
    lines.push(`${subject.digest.slice('sha256:'.length)}  ${subject.name}`)
  }
  return `${lines.join('\n')}\n`
}

/**
 * Format a single-subject manifest as `name=...` / `digest=...` lines for `$GITHUB_OUTPUT`.
 *
 * @param {{ subjects?: Array<{ name: string, digest: string }> }} manifest
 */
export function formatSingleOutput(manifest) {
  const subjects = manifest?.subjects ?? []
  if (subjects.length !== 1) {
    throw new Error(`Expected exactly 1 subject, found ${subjects.length}`)
  }
  const [subject] = subjects
  if (!subject.name || /\s/.test(subject.name)) {
    throw new Error(`Invalid subject name: '${subject.name}'`)
  }
  if (!isSha256Digest(subject.digest)) {
    throw new Error(`Invalid sha256 digest for ${subject.name}: '${subject.digest}'`)
  }
  return `name=${subject.name}\ndigest=${subject.digest}\n`
}

/** @param {string} file */
function readManifestIfPresent(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null
    }
    throw err
  }
}

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, string[]>} */
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const val = argv[i + 1]
    if (val === undefined || val.startsWith('--')) {
      throw new Error(`Missing value for --${key}`)
    }
    flags[key] = [...(flags[key] ?? []), val]
    i += 1
  }
  return flags
}

function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv
  const flags = parseArgs(rest)
  const one = (key) => flags[key]?.[0]

  if (cmd === 'hash') {
    const manifestPath = one('manifest')
    const name = one('name')
    const paths = flags.path ?? []
    if (!manifestPath || !name || paths.length === 0) {
      throw new Error('Usage: release-digests.mjs hash --manifest <file> --name <name> --path <p>')
    }
    const { digest, files } = hashPaths(paths)
    const existing = readManifestIfPresent(manifestPath)
    const updated = upsertSubject(
      existing,
      { name, digest, files },
      { commit: one('commit'), tag: one('tag') },
    )
    mkdirSync(dirname(resolve(manifestPath)), { recursive: true })
    writeFileSync(manifestPath, `${JSON.stringify(updated, null, 2)}\n`)
    console.log(`[release-digests] ${name}: ${digest} (${files} files)`)
    return
  }

  if (cmd === 'record-digest') {
    const manifestPath = one('manifest')
    const name = one('name')
    const digest = one('digest')
    if (!manifestPath || !name || !digest) {
      throw new Error(
        'Usage: release-digests.mjs record-digest --manifest <file> --name <name> --digest <sha256:...>',
      )
    }
    const existing = readManifestIfPresent(manifestPath)
    const updated = upsertSubject(
      existing,
      { name, digest },
      { commit: one('commit'), tag: one('tag') },
    )
    mkdirSync(dirname(resolve(manifestPath)), { recursive: true })
    writeFileSync(manifestPath, `${JSON.stringify(updated, null, 2)}\n`)
    console.log(`[release-digests] ${name}: ${digest}`)
    return
  }

  if (cmd === 'to-checksums') {
    const manifestPath = one('manifest')
    const outPath = one('out')
    if (!manifestPath || !outPath) {
      throw new Error('Usage: release-digests.mjs to-checksums --manifest <file> --out <file>')
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const checksums = formatChecksums(manifest)
    mkdirSync(dirname(resolve(outPath)), { recursive: true })
    writeFileSync(outPath, checksums)
    return
  }

  if (cmd === 'to-output') {
    const manifestPath = one('manifest')
    if (!manifestPath) {
      throw new Error('Usage: release-digests.mjs to-output --manifest <file>')
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    process.stdout.write(formatSingleOutput(manifest))
    return
  }

  throw new Error(
    `Unknown subcommand '${cmd ?? ''}'. Expected hash|record-digest|to-checksums|to-output`,
  )
}

if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  try {
    main()
  } catch (err) {
    console.error(`[release-digests] ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }
}
