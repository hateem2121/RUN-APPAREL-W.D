import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every Worker version a deploy creates must carry the run's tag (audit INF-03, 30 Nov 2026).
 *
 * WHY. The deploy stages the CMS, site-only, door and viewer versions by `DEPLOY_TAG`
 * (`r<run id>a<attempt>`), so each live version names the run that made it. Two did not: the apex
 * Worker deployed with a message only, and the shrink's live version came from `wrangler secret
 * put`, which creates AND deploys a version with no message and no tag (Cloudflare, "Wrangler
 * commands → Workers", read 2026-11-30: `secret put` takes neither flag). From Cloudflare alone
 * neither could be traced to a commit.
 *
 * The rule, read off the workflow text: every command that creates a Worker version (`wrangler
 * deploy`, `versions upload`, `versions secret put`, and `pnpm deploy:apex`, whose script is read
 * from package.json) passes `--tag`, and nothing runs a bare `wrangler secret put`.
 */

const ROOT = join(import.meta.dirname, '..', '..', '..')
const CI = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
const ROOT_PACKAGE = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>
}

/**
 * Known exceptions, each to be removed by the change that fixes it. Empty since 30 Nov 2026: the
 * shrink's `wrangler secret put SENTRY_DSN`, the last one, became `wrangler deploy --secrets-file`
 * (owner's yes, risk group 3). Add one only with the reason and the change that will remove it.
 */
const KNOWN_UNTAGGED: string[] = []

/** Pure: each version-making command in a workflow, joined across `\` continuations. */
function versionCommands(workflow: string, scripts: Record<string, string>): string[] {
  const joined = workflow.replace(/\\\n\s*/g, ' ')
  const commands: string[] = []
  for (const line of joined.split('\n')) {
    if (/^\s*#/.test(line)) continue
    const viaScript = /\bpnpm (deploy:[\w-]+)/.exec(line)
    if (viaScript) {
      commands.push(`${line.trim()} => ${scripts[viaScript[1] ?? ''] ?? '(no such script)'}`)
      continue
    }
    if (/\bwrangler (deploy|versions upload|versions secret put|secret put)\b/.test(line)) {
      commands.push(line.trim())
    }
  }
  return commands
}

/** Pure: the commands that make a version without `--tag`, less the known exceptions. */
function untagged(commands: string[], known: string[] = KNOWN_UNTAGGED): string[] {
  return commands.filter(
    (command) => !/--tag\b/.test(command) && !known.some((k) => command.includes(k)),
  )
}

describe('every deploy tags the Worker version it makes (INF-03)', () => {
  const commands = versionCommands(CI, ROOT_PACKAGE.scripts)

  it('finds the deploy commands, so the rule below cannot pass on nothing', () => {
    // apex, site-only (upload + 2 secrets), CMS (upload + 2 secrets), viewer, door, shrink: at
    // least eight. Not an exact count: a retired Worker is not a finding.
    expect(commands.length).toBeGreaterThanOrEqual(8)
    expect(commands.some((c) => c.includes('deploy:apex'))).toBe(true)
  })

  it('passes --tag on every one', () => {
    expect(untagged(commands), 'a deploy command that makes an untraceable version').toEqual([])
  })

  it('negative control: the apex script as it stood before 30 Nov is caught', () => {
    const before = versionCommands('        run: pnpm deploy:apex\n', {
      // The script as package.json held it: the `${…}` is shell text, not a template.
      'deploy:apex':
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a shell variable, quoted verbatim
        'pnpm --filter @run-apparel/viewer exec wrangler deploy --config x --message "${DEPLOY_MESSAGE:-manual}"',
    })
    expect(untagged(before)).toHaveLength(1)
  })

  it('negative control: a bare `secret put` is caught when it is not a known exception', () => {
    const line = '          printf \'%s\' "$X" | pnpm exec wrangler secret put OTHER_KEY\n'
    expect(untagged(versionCommands(line, {}))).toHaveLength(1)
  })

  it('negative control: the shrink secret step as it stood before 30 Nov is caught again', () => {
    const line =
      '          printf \'%s\' "$SHRINK_SENTRY_DSN" | pnpm --filter @run-apparel/shrink exec wrangler secret put SENTRY_DSN\n'
    expect(untagged(versionCommands(line, {}))).toHaveLength(1)
  })

  it('the shrink deploy carries its secret in the same tagged version', () => {
    const shrink = commands.filter((c) => c.includes('@run-apparel/shrink exec wrangler'))
    expect(shrink, 'the shrink makes exactly one version per deploy').toHaveLength(1)
    expect(shrink[0]).toMatch(
      /wrangler deploy .*--tag "\$DEPLOY_TAG".*\$\{with_secret\[@\]\+"\$\{with_secret\[@\]\}"\}/,
    )
    expect(commands.filter((c) => /wrangler secret put/.test(c))).toEqual([])
  })

  it('negative control: a multi-line upload with --tag on its second line passes', () => {
    const block = '          wrangler versions upload \\\n            --tag "$DEPLOY_TAG"\n'
    expect(untagged(versionCommands(block, {}))).toEqual([])
  })
})

/**
 * The shrink deploy step's own shell, run under `bash -e` with a stand-in `pnpm` that records what
 * wrangler would receive. Written after this harness, run by hand on 30 Nov 2026, found the first
 * draft dying on `with_secret[@]: unbound variable` whenever the DSN was unset (bash 3.2, set -u).
 */
describe('the shrink deploy step, run as GitHub runs it', () => {
  const start = CI.indexOf(
    '- name: Deploy shrink worker + container image (with its Sentry secret)',
  )
  const body = CI.slice(
    CI.indexOf('        run: |\n', start) + 15,
    CI.indexOf('\n      # ASSERT THE ARCH', start),
  )
  const script = body
    .split('\n')
    .map((line) => line.replace(/^ {10}/, ''))
    .join('\n')
  const STAND_IN = `#!/usr/bin/env node
const { appendFileSync, readFileSync, statSync, writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
const countFile = process.env.COUNT_FILE
const attempt = Number(readFileSync(countFile, 'utf8') || '0') + 1
writeFileSync(countFile, String(attempt))
appendFileSync(process.env.LOG, 'ARGS ' + JSON.stringify(args) + '\\n')
const i = args.indexOf('--secrets-file')
if (i >= 0) {
  const f = args[i + 1]
  appendFileSync(process.env.LOG, 'MODE ' + (statSync(f).mode & 0o777).toString(8) + '\\n')
  appendFileSync(process.env.LOG, 'FILE ' + readFileSync(f, 'utf8') + '\\n')
}
if (process.env.OUTCOMES) {
  const outcomes = JSON.parse(process.env.OUTCOMES)
  const outcome = outcomes[attempt - 1] ?? outcomes[outcomes.length - 1] ?? { status: 0 }
  if (outcome.stdout) process.stdout.write(outcome.stdout)
  if (outcome.stderr) process.stderr.write(outcome.stderr)
  process.exit(outcome.status ?? 0)
}
if (process.env.FAIL_DEPLOY) process.exit(1)
`
  const STUB_SLEEP = `#!/usr/bin/env bash
printf 'SLEEP %s\\n' "$*" >> "$LOG"
`
  type AttemptOutcome = { status: number; stdout?: string; stderr?: string }
  const run = (dsn: string, failDeploy = false, outcomes?: AttemptOutcome[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'shrink-step-'))
    mkdirSync(join(dir, 'bin'))
    mkdirSync(join(dir, 'rt'))
    writeFileSync(join(dir, 'bin', 'pnpm'), STAND_IN)
    chmodSync(join(dir, 'bin', 'pnpm'), 0o755)
    writeFileSync(join(dir, 'bin', 'sleep'), STUB_SLEEP)
    chmodSync(join(dir, 'bin', 'sleep'), 0o755)
    writeFileSync(join(dir, 'step.sh'), script)
    const log = join(dir, 'log.txt')
    const countFile = join(dir, 'count.txt')
    writeFileSync(log, '')
    writeFileSync(countFile, '0')
    const result = spawnSync('bash', ['-e', join(dir, 'step.sh')], {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        LOG: log,
        COUNT_FILE: countFile,
        RUNNER_TEMP: join(dir, 'rt'),
        SHRINK_SENTRY_DSN: dsn,
        DEPLOY_TAG: 'r1a1',
        GITHUB_SHA: 'abcdef0123',
        GITHUB_REF_NAME: 'main',
        FAIL_DEPLOY: failDeploy ? '1' : '',
        ...(outcomes ? { OUTCOMES: JSON.stringify(outcomes) } : {}),
      },
    })
    return {
      result,
      log: readFileSync(log, 'utf8'),
      attempts: Number(readFileSync(countFile, 'utf8')),
      left: readdirSync(join(dir, 'rt')),
    }
  }

  it('found the step', () => {
    expect(script).toContain('wrangler deploy')
  })

  it('with the DSN: one tagged deploy carrying the secret file, mode 600, removed after', () => {
    const fake = 'https://fake@o1.ingest.example/9'
    const { result, log, left } = run(fake)
    expect(result.status, result.stderr).toBe(0)
    expect(log).toContain('"--tag","r1a1"')
    expect(log).toContain('"--secrets-file"')
    expect(log).toContain('MODE 600')
    expect(log).toContain(`FILE {"SENTRY_DSN":"${fake}"}`)
    expect(`${result.stdout}${result.stderr}`).not.toContain('fake@o1')
    expect(left).toEqual([])
  })

  it('a failed deploy fails the step and still removes the secret file (the trap)', () => {
    const { result, log, left } = run('https://fake@o1.ingest.example/9', true)
    expect(result.status).not.toBe(0)
    expect(log).toContain('"--secrets-file"')
    expect(left).toEqual([])
  })

  it('without the DSN: a loud warning, and the tagged deploy still runs with no file', () => {
    const { result, log } = run('')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('SHRINK_SENTRY_DSN secret is not set')
    expect(log).toContain('"--tag","r1a1"')
    expect(log).not.toContain('--secrets-file')
  })

  it('retries transient 5xx errors with exponential backoff (15s, 30s) and succeeds on retry', () => {
    const fake = 'https://fake@o1.ingest.example/9'
    const { result, log, attempts, left } = run(fake, false, [
      {
        status: 1,
        stderr:
          'Error rolling out application "run-apparel-viewer-shrink-shrinkcontainer": Internal Server Error\n',
      },
      {
        status: 1,
        stderr: 'Request failed with status 502 Bad Gateway\n',
      },
      {
        status: 0,
        stdout: 'Deployed run-apparel-viewer-shrink\n',
      },
    ])
    expect(result.status, result.stderr).toBe(0)
    expect(attempts).toBe(3)
    expect(log.match(/^SLEEP \d+$/gm)).toEqual(['SLEEP 15', 'SLEEP 30'])
    expect(result.stdout).toContain('::warning::shrink deploy attempt 1 of 3')
    expect(result.stdout).toContain('::warning::shrink deploy attempt 2 of 3')
    expect(result.stdout).toContain('Deployed run-apparel-viewer-shrink')
    expect(`${result.stdout}${result.stderr}`).not.toContain('fake@o1')
    expect(left).toEqual([])
  })

  it('fails immediately without retrying on non-transient errors and cleans up temp files', () => {
    const { result, log, attempts, left } = run('https://fake@o1.ingest.example/9', false, [
      {
        status: 1,
        stderr: 'Authentication error [code: 10000]: invalid API token\n',
      },
    ])
    expect(result.status).toBe(1)
    expect(attempts).toBe(1)
    expect(log).not.toContain('SLEEP')
    expect(result.stdout).toContain('non-transient error')
    expect(left).toEqual([])
  })

  it('exhausts 3 attempts on persistent transient 5xx errors and cleans up temp files', () => {
    const { result, log, attempts, left } = run('https://fake@o1.ingest.example/9', false, [
      { status: 1, stderr: 'HTTP 503 Service Unavailable\n' },
      { status: 1, stderr: 'HTTP 504 Gateway Timeout\n' },
      { status: 1, stderr: 'HTTP 500\n' },
    ])
    expect(result.status).toBe(1)
    expect(attempts).toBe(3)
    expect(log.match(/^SLEEP \d+$/gm)).toEqual(['SLEEP 15', 'SLEEP 30'])
    expect(result.stdout).toContain(
      '::error::shrink deploy failed with a transient 5xx error after 3 attempts',
    )
    expect(left).toEqual([])
  })
})
