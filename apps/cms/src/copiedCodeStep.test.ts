import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

/**
 * Runs ci.yml's own "New copied code" shell, with the real jscpd and the real `copycheck` command,
 * on a small throwaway repository.
 *
 * WHY. Until 30 Dec 2026 the step printed every copy in the repository (413 to 515) as if the pull
 * request had added them. So `main` here already holds one old copy: a step that counts the total
 * says 1 where the right answer is 0. The other trap is jscpd's "Found 0 clones" on a scan of no
 * files, which only its exit code tells apart from a real 0.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')
const STEP = 'New copied code (jscpd, report only)'

const workflow = parse(readFileSync(join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8')) as {
  jobs: Record<string, { steps?: { name?: string; run?: string }[] }>
}
const step = Object.values(workflow.jobs)
  .flatMap((job) => job.steps ?? [])
  .find((candidate) => candidate.name === STEP)
const { copycheck } = (
  JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as {
    scripts: { copycheck: string }
  }
).scripts

/** One function; `shape` makes the code differ, `name` only renames, as a careless copy does. */
const block = (name: string, shape: 'sum' | 'list') =>
  shape === 'sum'
    ? `export function ${name}(${name}Rows) {
  let ${name}Total = 0
  for (const ${name}Row of ${name}Rows) {
    if (${name}Row.width > 10 && ${name}Row.height > 20) {
      ${name}Total += ${name}Row.width * ${name}Row.height
    } else if (${name}Row.depth < 5) {
      ${name}Total -= ${name}Row.depth / 2
    }
  }
  return Math.round(${name}Total * 100) / 100
}
`
    : `export async function ${name}(${name}Url) {
  const ${name}Answer = await fetch(${name}Url, { method: 'GET', redirect: 'manual' })
  if (!${name}Answer.ok) throw new Error('status ' + ${name}Answer.status)
  const ${name}Body = await ${name}Answer.json()
  return ${name}Body.items
    .filter((item) => item.live === true)
    .map((item) => ({ slug: item.slug, title: item.title.trim() }))
    .sort((a, b) => a.slug.localeCompare(b.slug))
}
`

const made: string[] = []
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A checkout whose `main` holds one old copy (`sum`) and one function with no copy (`list`). */
function checkout() {
  const root = mkdtempSync(join(tmpdir(), 'copied-code-'))
  made.push(root)
  const repo = join(root, 'repo')
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: repo, stdio: 'pipe' },
    )
  for (const dir of ['apps', 'packages', 'tools', 'scripts', 'infra']) {
    mkdirSync(join(repo, dir), { recursive: true })
  }
  copyFileSync(join(REPO_ROOT, '.jscpd.json'), join(repo, '.jscpd.json'))
  writeFileSync(join(repo, 'scripts/old-a.mjs'), block('area', 'sum'))
  writeFileSync(join(repo, 'scripts/old-b.mjs'), block('size', 'sum'))
  writeFileSync(join(repo, 'scripts/only.mjs'), block('items', 'list'))
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-qm', 'main')
  execFileSync('git', ['clone', '-q', '--bare', repo, join(root, 'origin.git')], { stdio: 'pipe' })
  git('remote', 'add', 'origin', `file://${join(root, 'origin.git')}`)
  git('checkout', '-qb', 'change')

  // `pnpm copycheck` as CI runs it, without starting pnpm: the package.json command, real jscpd.
  const bin = join(root, 'bin')
  mkdirSync(bin)
  const pnpm = join(bin, 'pnpm')
  writeFileSync(pnpm, `#!/bin/sh\n[ "$1" = copycheck ] || exit 64\n${copycheck}\n`)
  chmodSync(pnpm, 0o755)

  const run = () => {
    const summary = join(root, 'summary.md')
    const result = spawnSync('bash', ['-e', '-c', step?.run ?? 'exit 99'], {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        CI: 'true',
        PATH: `${bin}:${join(REPO_ROOT, 'node_modules/.bin')}:${process.env.PATH}`,
        RUNNER_TEMP: root,
        GITHUB_STEP_SUMMARY: summary,
      },
    })
    return {
      status: result.status,
      log: result.stdout + result.stderr,
      summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
    }
  }
  return { repo, git, pnpm, run }
}

describe('ci.yml "New copied code" step', () => {
  it('says 0 when the change adds no copy, although main already holds one', () => {
    const { repo, run } = checkout()
    writeFileSync(join(repo, 'scripts/plain.mjs'), 'export const plain = 1\n')
    const { status, summary, log } = run()
    expect(status, log).toBe(0)
    expect(summary).toMatch(/compared with main: 0 /)
  }, 30_000)

  it('says 1 for one planted copy with its names changed, lists it, and still passes', () => {
    const { repo, run } = checkout()
    writeFileSync(join(repo, 'scripts/planted.mjs'), block('goods', 'list'))
    const { status, summary, log } = run()
    expect(status, log).toBe(0)
    expect(summary).toMatch(/compared with main: 1 /)
    expect(log).toContain('scripts/planted.mjs')
    expect(log).not.toContain('scripts/old-a.mjs')
  }, 30_000)

  const failures: [string, (c: ReturnType<typeof checkout>) => void][] = [
    ['jscpd crashes', ({ pnpm }) => writeFileSync(pnpm, '#!/bin/sh\nexit 134\n')],
    ['main cannot be fetched', ({ git }) => git('remote', 'set-url', 'origin', 'file:///nowhere')],
    [
      'the scan finds no files',
      // The folder stays: a missing one is another error, without the false "Found 0 clones".
      ({ repo, git }) => {
        git('rm', '-rqf', 'scripts')
        mkdirSync(join(repo, 'scripts'), { recursive: true })
      },
    ],
    [
      'the count line is worded differently',
      ({ pnpm }) => writeFileSync(pnpm, '#!/bin/sh\necho "Done: 0"\n'),
    ],
  ]
  it.each(failures)(
    'says NOT MEASURED, never 0, when %s, and still passes',
    (_name, breakIt) => {
      const made = checkout()
      breakIt(made)
      const { status, summary, log } = made.run()
      expect(status, log).toBe(0)
      expect(summary).toContain('NOT MEASURED')
      expect(summary).not.toMatch(/main: \d/)
      expect(log).toContain('::warning')
    },
    30_000,
  )
})
