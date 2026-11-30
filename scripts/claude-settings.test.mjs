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
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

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

test('negative control: the checks above fail on the shapes that were ignored on 27 Nov', () => {
  // A relative rule is not counted as a rule at all, so the name reads as missing.
  assert.deepEqual(deniedNames(['Read(.env)', 'Read(./.dev.vars)']), [])
  // A wildcard and a `!` exception fail the shape check.
  for (const bad of ['Read(//**/.env.*)', 'Read(!.env.example)']) {
    assert.doesNotMatch(bad, /^Read\(\/\/\*\*\/[^*!?[\]/()]+\)$/)
  }
})
