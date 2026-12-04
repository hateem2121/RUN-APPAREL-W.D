/**
 * The project's Claude Code settings keep Claude's file tools away from secret files
 * (audit finding CMS-10, 30 Nov 2026; docs/AI-TOOLING.md, "Secret files").
 *
 * Until then `.claude/settings.json` denied seven destructive commands and no file at all, so
 * only the owner's personal settings protected `.env` and `.dev.vars`. The rule shape is the
 * owner's lesson of 27 Nov 2026: a relative pattern and a `!` exception were both ignored, so
 * every rule is `Read(//**\/<full name>)`, one per name, and no wildcard may hide
 * `.env.example`, the one env file meant to be read.
 *
 * Run: node --test scripts/claude-settings.test.mjs
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const settings = JSON.parse(
  readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8'),
)
const deny = settings.permissions?.deny ?? []

const SECRET_FILE_NAMES = [
  '.env',
  '.env.local',
  '.env.development',
  '.env.development.local',
  '.env.production',
  '.env.production.local',
  '.env.test',
  '.env.test.local',
  '.env.staging',
  '.dev.vars',
  '.dev.vars.production',
]

/** The file names the deny list's `Read(//**\/name)` rules cover. */
function deniedNames(rules) {
  return rules.flatMap((rule) => {
    const match = /^Read\(\/\/\*\*\/([^/()]+)\)$/.exec(rule)
    return match ? [match[1]] : []
  })
}

test('every secret file name has its own full-path Read deny rule', () => {
  const names = deniedNames(deny)
  for (const name of SECRET_FILE_NAMES) {
    assert.ok(names.includes(name), `missing "Read(//**/${name})" in .claude/settings.json`)
  }
})

test('no Read rule is relative, a `!` exception, or a wildcard that would hide .env.example', () => {
  const readRules = deny.filter((rule) => rule.startsWith('Read('))
  for (const rule of readRules) {
    assert.match(rule, /^Read\(\/\/\*\*\/[^*!?[\]/()]+\)$/, `rule not in the tested shape: ${rule}`)
  }
  assert.ok(!deniedNames(deny).includes('.env.example'), '.env.example must stay readable')
})

/*
 * The five guards fail closed (owner's yes, setup audit batch 7, 4 Dec 2026). On 4 Dec 2026 a
 * guard script that could not be found exited 1, and Anthropic's hooks page (read that day,
 * "Block the action when a hook fails") says a failed hook lets the action through unless it
 * sets `"onFailure": "block"`. With it, any exit other than 0 or 2 blocks the call, so a guard
 * must allow by exiting 0 (each does) and never exit 1 to warn.
 */
const GUARDS = [
  'guard-pipeline-input.mjs',
  'guard-bare-pnpm.mjs',
  'guard-main-branch.mjs',
  'guard-live-form.mjs',
  'guard-coverage-floor.mjs',
]

/** The guards that are missing from PreToolUse or present without `onFailure: "block"`. */
function guardsNotFailingClosed(config) {
  const hooks = (config.hooks?.PreToolUse ?? []).flatMap((group) => group.hooks ?? [])
  return GUARDS.filter((guard) => {
    const hook = hooks.find((h) => h.command?.endsWith(`/.claude/hooks/${guard}"`))
    return hook?.onFailure !== 'block'
  })
}

test('every guard hook blocks the action when the guard itself fails', () => {
  assert.deepEqual(guardsNotFailingClosed(settings), [])
})

test('negative control: a guard without onFailure, or gone, is named', () => {
  const copy = structuredClone(settings)
  const hooks = copy.hooks.PreToolUse.flatMap((group) => group.hooks)
  delete hooks.find((h) => h.command.includes('guard-main-branch.mjs')).onFailure
  for (const group of copy.hooks.PreToolUse) {
    group.hooks = group.hooks.filter((h) => !h.command.includes('guard-live-form.mjs'))
  }
  assert.deepEqual(guardsNotFailingClosed(copy), ['guard-main-branch.mjs', 'guard-live-form.mjs'])
})

/** Exit codes of running a script with `input` on stdin, as Claude Code feeds a hook. */
function exitCode(script, input) {
  const run = spawnSync(process.execPath, [script], { input, encoding: 'utf8' })
  return run.status
}

/*
 * Since a guard that throws now refuses the command, each must answer 0 to input it does not
 * expect. On 4 Dec 2026 two of them threw on a payload of JSON `null` (`payload.tool_name`).
 */
const ODD_INPUTS = [
  '',
  'not json',
  'null',
  '{}',
  '{"tool_name":"Bash"}',
  '{"tool_name":"Bash","tool_input":{}}',
  '{"tool_name":"Bash","tool_input":{"command":"echo \\"unterminated"}}',
  '{"tool_name":"Bash","tool_input":{"command":"(cd /nonexistent && ls)"}}',
  '{"tool_name":"Edit","tool_input":{}}',
  '{"tool_name":"Write","tool_input":{"file_path":"/nonexistent/x.ts","content":""}}',
]

test('every guard exits 0 on input it does not expect, so a quirk never blocks a command', () => {
  for (const guard of GUARDS) {
    const script = fileURLToPath(new URL(`../.claude/hooks/${guard}`, import.meta.url))
    for (const input of ODD_INPUTS) {
      assert.equal(
        exitCode(script, input),
        0,
        `${guard} exited non-zero on ${JSON.stringify(input)}`,
      )
    }
  }
})

test('negative control: a script that reads a property of null exits non-zero', () => {
  const dir = mkdtempSync(join(tmpdir(), 'guard-control-'))
  const script = join(dir, 'crashing-guard.mjs')
  // The 4 Dec defect, in one line: a null payload read without `?.`.
  writeFileSync(
    script,
    "const payload = JSON.parse('null')\nif (payload.tool_name !== 'Bash') {}\n",
  )
  try {
    assert.notEqual(exitCode(script, 'null'), 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

/*
 * Anthropic's security-guidance plugin runs with its pattern warnings only (owner's choice,
 * 4 Dec 2026). Its README says its AI reviews run on Opus after every turn and on every commit
 * and push, against the subscription's limits; `ENABLE_CODE_SECURITY_REVIEW=0` turns both off,
 * and its `_base.py` then also skips installing the Agent SDK.
 */
function aiSecurityReviewsOn(config) {
  const enabled = config.enabledPlugins?.['security-guidance@claude-plugins-official'] === true
  return enabled && config.env?.ENABLE_CODE_SECURITY_REVIEW !== '0'
}

test('the security plugin, when enabled, runs without its AI reviews', () => {
  assert.equal(aiSecurityReviewsOn(settings), false)
})

test('negative control: the plugin enabled with the switch gone reads as reviews on', () => {
  const copy = structuredClone(settings)
  copy.enabledPlugins['security-guidance@claude-plugins-official'] = true
  delete copy.env.ENABLE_CODE_SECURITY_REVIEW
  assert.equal(aiSecurityReviewsOn(copy), true)
})

test('negative control: the checks above fail on the shapes that were ignored on 27 Nov', () => {
  // A relative rule is not counted as a rule at all, so the name reads as missing.
  assert.deepEqual(deniedNames(['Read(.env)', 'Read(./.dev.vars)']), [])
  // A wildcard and a `!` exception fail the shape check.
  for (const bad of ['Read(//**/.env.*)', 'Read(!.env.example)']) {
    assert.doesNotMatch(bad, /^Read\(\/\/\*\*\/[^*!?[\]/()]+\)$/)
  }
})
