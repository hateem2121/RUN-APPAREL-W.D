import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

/*
 * codebase-memory-mcp 0.12.1 deprecated raw JSON positional arguments to `cli <tool>`.
 * These tests run the REAL scripts/index-ai.mjs with a fake `codebase-memory-mcp` first on PATH
 * that rejects positional raw JSON and records every `--args-file` invocation and payload, while
 * pointing TMPDIR at an isolated directory so we can prove no temp directories leak on success or
 * failure.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const work = mkdtempSync(join(tmpdir(), 'index-ai-test-'))
after(() => {
  rmSync(work, { recursive: true, force: true })
})

const FAKE_CBM = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
const logFile = process.env.FAKE_LOG
const repoRoot = process.env.FAKE_REPO_ROOT
const projectName = 'run-apparel-test-project'

if (args[0] === '--version') {
  process.stdout.write('codebase-memory-mcp ' + (process.env.FAKE_VERSION || '0.12.1') + '\\n')
  process.exit(0)
}

if (args[0] !== 'cli' || args[1] !== '--json' || !args[2]) {
  process.stderr.write('fake cbm: unexpected invocation: ' + JSON.stringify(args) + '\\n')
  process.exit(2)
}

const tool = args[2]
const rest = args.slice(3)

// Reject positional raw JSON arguments so any regression back to raw JSON fails loudly.
if (rest.some((a) => a.trim().startsWith('{'))) {
  process.stderr.write(
    "passing raw JSON to 'cli " + tool + "' is deprecated and rejected by test fake\\n",
  )
  process.exit(2)
}

const flagIdx = rest.indexOf('--args-file')
if (flagIdx === -1 || !rest[flagIdx + 1]) {
  process.stderr.write('fake cbm: missing --args-file for ' + tool + '\\n')
  process.exit(2)
}

const argsFile = rest[flagIdx + 1]
const payload = JSON.parse(readFileSync(argsFile, 'utf8'))
appendFileSync(logFile, JSON.stringify({ tool, argv: args, argsFile, payload }) + '\\n')

if (process.env.FAKE_FAIL_TOOL === tool) {
  process.stderr.write('simulated failure in ' + tool + '\\n')
  process.exit(1)
}

let structuredContent
if (tool === 'list_projects') {
  structuredContent = { projects: [{ name: projectName, root_path: repoRoot }] }
} else if (tool === 'delete_project') {
  structuredContent = { deleted: true }
} else if (tool === 'index_repository') {
  structuredContent = { nodes: 16687, edges: 65062 }
} else if (tool === 'manage_adr' && payload.mode === 'update') {
  structuredContent = { updated: true }
} else if (tool === 'manage_adr' && payload.mode === 'sections') {
  structuredContent = { sections: ['What this is', 'Where things are', 'Commands'] }
} else {
  process.stderr.write('fake cbm: unhandled tool ' + tool + '\\n')
  process.exit(2)
}

process.stdout.write(JSON.stringify({ structuredContent }) + '\\n')
process.exit(0)
`

const bin = join(work, 'bin')
mkdirSync(bin, { recursive: true })
writeFileSync(join(bin, 'codebase-memory-mcp'), FAKE_CBM)
chmodSync(join(bin, 'codebase-memory-mcp'), 0o755)

let runs = 0
function runIndexAi(cliArgs = [], envOverrides = {}) {
  runs += 1
  const runTmp = join(work, `tmp-${runs}`)
  mkdirSync(runTmp, { recursive: true })
  const logFile = join(work, `calls-${runs}.jsonl`)
  writeFileSync(logFile, '')

  const result = spawnSync(process.execPath, [join(root, 'scripts', 'index-ai.mjs'), ...cliArgs], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: [bin, dirname(process.execPath), process.env.PATH].join(delimiter),
      TMPDIR: runTmp,
      TMP: runTmp,
      TEMP: runTmp,
      FAKE_LOG: logFile,
      FAKE_REPO_ROOT: root,
      ...envOverrides,
    },
  })

  const raw = readFileSync(logFile, 'utf8').trim()
  const calls = raw ? raw.split('\n').map((line) => JSON.parse(line)) : []
  const leftoverTmp = readdirSync(runTmp)
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    log: `${result.stdout}${result.stderr}`,
    calls,
    leftoverTmp,
  }
}

test('normal run passes --args-file with valid payloads including full CLAUDE.md and cleans up temp dirs', () => {
  const run = runIndexAi()
  assert.equal(run.status, 0, run.log)

  assert.deepEqual(
    run.calls.map((c) => c.tool),
    ['index_repository', 'list_projects', 'manage_adr', 'manage_adr'],
  )

  for (const call of run.calls) {
    assert.equal(call.argv[0], 'cli')
    assert.equal(call.argv[1], '--json')
    assert.equal(call.argv[2], call.tool)
    assert.equal(call.argv[3], '--args-file')
    assert.ok(call.argv[4], 'expected a path after --args-file')
    assert.equal(call.argv.length, 5, `unexpected extra args: ${JSON.stringify(call.argv)}`)
    assert.equal(
      call.argv.some((a) => a.trim().startsWith('{')),
      false,
      'must never pass raw JSON positionally',
    )
  }

  assert.deepEqual(run.calls[0].payload, { repo_path: root, mode: 'full' })
  assert.deepEqual(run.calls[1].payload, { format: 'json' })

  const claudeMd = readFileSync(join(root, 'CLAUDE.md'), 'utf8')
  assert.deepEqual(run.calls[2].payload, {
    project: 'run-apparel-test-project',
    mode: 'update',
    content: claudeMd,
    format: 'json',
  })
  assert.deepEqual(run.calls[3].payload, {
    project: 'run-apparel-test-project',
    mode: 'sections',
    format: 'json',
  })

  assert.match(run.stdout, /indexed: 16687 nodes \/ 65062 edges/)
  assert.match(run.stdout, /ADR re-seeded from CLAUDE\.md: 3 sections/)
  assert.deepEqual(run.leftoverTmp, [], 'all index-ai-* temp directories must be removed')
})

test('--cold run deletes existing project via --args-file before re-indexing and cleans up temp dirs', () => {
  const run = runIndexAi(['--cold'])
  assert.equal(run.status, 0, run.log)

  assert.deepEqual(
    run.calls.map((c) => c.tool),
    [
      'list_projects',
      'delete_project',
      'index_repository',
      'list_projects',
      'manage_adr',
      'manage_adr',
    ],
  )
  assert.deepEqual(run.calls[0].payload, { format: 'json' })
  assert.deepEqual(run.calls[1].payload, { project: 'run-apparel-test-project' })
  assert.match(run.stdout, /deleted existing index \(run-apparel-test-project\)/)
  assert.deepEqual(run.leftoverTmp, [], 'all index-ai-* temp directories must be removed')
})

test('cleans up temp directory when codebase-memory-mcp fails', () => {
  const run = runIndexAi([], { FAKE_FAIL_TOOL: 'index_repository' })
  assert.notEqual(run.status, 0, 'expected non-zero exit when tool fails')
  assert.match(run.stderr, /index_repository failed: simulated failure in index_repository/)
  assert.equal(run.calls.length, 1)
  assert.deepEqual(run.leftoverTmp, [], 'temp directory must be removed even on error')
})
