/**
 * Nothing in this repository may call our garment pipeline without `run`.
 *
 * WHY (24 Dec 2026). pnpm 12.4.0 added a command of its own with our script's name
 * (https://pnpm.io/cli/pipeline), and a pnpm command wins over a script of the same name
 * (https://pnpm.io/cli/run). From the move to pnpm 12.6.0 on 26 Sep 2026 every documented command
 * reached pnpm instead of our tool: "error: unexpected argument … Usage: pnpm pipeline [OPTIONS]
 * [NAME]". With `run` it is always our script. Renaming the script would hold only until pnpm took
 * that name too.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const SELF = 'scripts/pipeline-command.test.mjs'

/** pnpm, an optional version and flags, then `pipeline`: on one line, or as a list of arguments. */
const GAP = String.raw`(?:[ \t]+|["'],\s*["'])`
const OLD_FORM = new RegExp(String.raw`pnpm(?:@[\w.-]+)?(?:${GAP}-[\w-]+)*${GAP}pipeline\b`, 'g')

function oldForms(text) {
  return [...text.matchAll(OLD_FORM)].map((m) => text.slice(0, m.index).split('\n').length)
}

test('no tracked file calls the pipeline without `run`', () => {
  const files = execFileSync('git', ['grep', '-lI', 'pipeline'], { cwd: REPO, encoding: 'utf8' })
    .split('\n')
    .filter((file) => file && file !== SELF)
  assert.ok(files.length > 20, `read only ${files.length} files, so this check proves nothing`)
  const found = files.flatMap((file) =>
    oldForms(readFileSync(`${REPO}/${file}`, 'utf8')).map((line) => `${file}:${line}`),
  )
  assert.ok(!found.length, `write \`pnpm run pipeline …\`, or pnpm answers:\n${found.join('\n')}`)
})

test('negative control: the forms that were broken are seen, the working ones are not', () => {
  const broken = [
    'npx --yes pnpm@12.15.0 pipeline posters output/a.glb --product rxps',
    'pnpm pipeline render   out.glb --out output/after',
    'pnpm --silent pipeline validate out.glb',
    // .claude/launch.json's "review" server: a search for the words on one line missed it.
    '["--yes",\n        "pnpm@12.15.0",\n        "pipeline",\n        "review"]',
  ]
  for (const text of broken) assert.equal(oldForms(text).length, 1, text)
  const working = [
    'npx --yes pnpm@12.15.0 run pipeline posters output/a.glb',
    '["pnpm@12.15.0", "run", "pipeline", "review"]',
    'pnpm --filter @run-apparel/asset-pipeline start',
    'the hook guards (bare pnpm, pipeline input, commits on main)',
  ]
  for (const text of working) assert.deepEqual(oldForms(text), [], text)
})
