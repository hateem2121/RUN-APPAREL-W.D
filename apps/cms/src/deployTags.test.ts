import { readFileSync } from 'node:fs'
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
 * Known exceptions, each to be removed by the change that fixes it. The shrink's secret step is
 * a Worker-secret change (risk group 3), so it moves to `wrangler deploy --secrets-file` in its
 * own pull request; that PR deletes this entry.
 */
const KNOWN_UNTAGGED = ['wrangler secret put SENTRY_DSN']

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

  it('negative control: a multi-line upload with --tag on its second line passes', () => {
    const block = '          wrangler versions upload \\\n            --tag "$DEPLOY_TAG"\n'
    expect(untagged(versionCommands(block, {}))).toEqual([])
  })
})
