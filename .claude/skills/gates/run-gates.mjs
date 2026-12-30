#!/usr/bin/env node
/**
 * Run this repo's gates in CI's order, stopping at the first failure.
 *
 * WHY A SCRIPT RATHER THAN A LIST IN PROSE. The order is not decorative and three of
 * the gates are invisible from the workspace, which is why "it passed locally" has
 * failed here twice:
 *
 *   - `apps/shrink/container` is not a pnpm member, so `pnpm -r` skips it entirely
 *     and it gets its own `npm install && npx tsc --noEmit` step in CI.
 *   - `eval:artwork` runs in a job of its own.
 *   - `check-bundle-budget` reads `apps/viewer/dist`, so it exits 1 unless `build`
 *     has already run — which is why it sits AFTER build below, not with the other
 *     node scripts.
 *
 * Reconstructing that from CLAUDE.md costs minutes and gets the order wrong
 * occasionally; this cannot.
 *
 * `pnpm` IS NOT ON PATH RELIABLY HERE. Every pnpm gate below uses the npx form. A
 * bare `pnpm` exits 127, and a child process that shells out to one (as
 * `apps/viewer/e2e/prepare.mjs` did until 2026-09-29) surfaces that 127 as a two-minute
 * Playwright timeout naming nothing at all. Do not "simplify" these commands.
 *
 * Usage:
 *   node .claude/skills/gates/run-gates.mjs --quick      # before a push: the light checks only
 *   node .claude/skills/gates/run-gates.mjs              # everything, in order (heavy: see QUICK)
 *   node .claude/skills/gates/run-gates.mjs --from build # resume from a gate
 *   node .claude/skills/gates/run-gates.mjs --list       # names only, run nothing
 *   node .claude/skills/gates/run-gates.mjs --dirty      # run although files are uncommitted
 *   node .claude/skills/gates/run-gates.mjs --site-e2e   # also the website's Chromium browser tests
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const PNPM = ['npx', '--yes', 'pnpm@12.15.0']

/**
 * The tool versions CI pins, read from ci.yml so the lines below cannot drift from it. They
 * did, typed here by hand: "zizmor 1.30.1" while CI ran 1.32.0, and "gh actions-lock 0.4.1"
 * after CI moved to 0.5.1 (found 29 Nov 2026, AI-mistake audit). A key that is gone prints
 * as such in the gate's heading, never as a stale number.
 */
const CI_YML = readFileSync(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8')
function ciPin(key) {
  const line = CI_YML.split('\n').find((text) => text.trim().startsWith(`${key}:`))
  return line ? line.slice(line.indexOf(':') + 1).trim() : `(${key} not in ci.yml)`
}

/**
 * In CI's order. `cwd` is repo-relative.
 */
const GATES = [
  {
    name: 'install',
    why: 'the lockfile moves often here; run after every merge',
    argv: [...PNPM, 'install', '--frozen-lockfile'],
  },
  {
    name: 'lint',
    why: 'biome check . --error-on-warnings --max-diagnostics=none — the cheapest gate to fail on',
    argv: [...PNPM, 'lint'],
  },
  {
    // BLOCKING in CI as well since 2026-10-25 (owner decision, knip.jsonc): an unused file,
    // export or package fails it. Added here 2026-10-25 so the runner's list is CI's list.
    name: 'knip',
    why: 'unused files, exports and packages — blocks, as in CI',
    argv: [...PNPM, 'exec', 'knip'],
    // Knip loads the Playwright configs, and those throw while another session's test server holds
    // their port: 122 "unused" files on a clean commit (30 Dec 2026). CI=1, as on GitHub, skips that.
    setEnv: { CI: '1' },
  },
  {
    // Added 2026-11-29 with ci.yml's "New copied code" step, right after Knip as there. Renamed
    // copies count (.jscpd.json), compared with origin/main. It lists the copies this branch
    // adds and never stops the run for them (owner, 30 Dec). It fails only when jscpd itself did not run.
    name: 'copycheck',
    why: 'new copied code against main, renamed copies included — reports, as in CI',
    argv: [...PNPM, 'copycheck'],
  },
  {
    // A single Go binary CI downloads (pinned in ci.yml). Not installed here unless the owner did:
    // then it is SKIPPED BY NAME and the closing summary says so. Never a silent pass.
    name: 'actionlint',
    why: `workflow files are valid (CI: actionlint ${ciPin('ACTIONLINT_VERSION')}) — skipped, loudly, if not installed`,
    argv: ['actionlint'],
    requires: 'actionlint',
  },
  {
    // CI's wheel also gets a GH_TOKEN for the online audits; without one the online audits
    // are skipped by the tool itself, which is weaker than CI, not different.
    name: 'zizmor',
    why: `workflow security (CI: zizmor ${ciPin('ZIZMOR_VERSION')}) — skipped, loudly, if not installed`,
    argv: ['zizmor', '--config', '.github/zizmor.yml', '.'],
    requires: 'zizmor',
  },
  {
    // Preinstalled on ubuntu-26.04 in CI; optional locally, so skipped loudly when absent.
    name: 'shellcheck',
    why: 'tracked *.sh and .githooks/* shell scripts — skipped, loudly, if not installed',
    argv: [
      'sh',
      '-c',
      'count=$(git ls-files -- "*.sh" ".githooks/*" | grep -c .); [ "$count" -ge 4 ] || { echo "expected at least 4 tracked shell files, found $count" >&2; exit 1; }; git ls-files -z -- "*.sh" ".githooks/*" | xargs -0 shellcheck --',
    ],
    requires: 'shellcheck',
  },
  {
    // Added 2026-11-08 with CI's step of the same check. Needs the gh extension
    // (`gh extension install github/gh-actions-lock`); without it the report is empty and the
    // judge says "NOT checked" (exit 2) — loud, never a pass. Judged on JSON, not the exit code:
    // a timeout once exited 0 having verified nothing (scripts/check-actions-lock.mjs).
    name: 'actions-lock',
    why: `actions.lock checked against GitHub (CI: gh actions-lock ${ciPin('GH_ACTIONS_LOCK_VERSION')} --verify)`,
    argv: [
      'sh',
      '-c',
      'f="$TMPDIR/actions-lock-report.json"; gh actions-lock --verify --json > "$f" || true; node scripts/check-actions-lock.mjs "$f"',
    ],
    requires: 'gh',
  },
  { name: 'typecheck', why: '5 workspaces', argv: [...PNPM, 'typecheck'] },
  {
    name: 'container-install',
    why: 'NOT a pnpm member — pnpm -r skips it, and npm ci is where a desynced second lockfile bites',
    // `ci`, as CI and the Dockerfile do: exactly the lockfile, never a fresh resolve.
    argv: ['npm', 'ci', '--no-audit', '--no-fund'],
    cwd: 'apps/shrink/container',
  },
  {
    name: 'container-typecheck',
    why: 'its own CI step; invisible to every workspace command',
    argv: ['npx', 'tsc', '--noEmit'],
    cwd: 'apps/shrink/container',
  },
  {
    name: 'test',
    why: 'full suite plus the MEASURED coverage floors — never lower one to go green',
    argv: [...PNPM, 'test:coverage'],
    // CI's unit job (`verify-tests`) sets none of these, so a shell that exports one fails tests CI
    // passes. Measured 18 Dec 2026, CMS suite, one at a time: PAYLOAD_SECRET 26 failed,
    // SUBMISSION_PROOF_SECRET 26 (both switch the form proof on), REQUIRE_BUILD_ARTIFACTS 25 (no
    // build yet; `routes` and `built-config` set it themselves), TURNSTILE_SECRET 22,
    // NEXT_PUBLIC_SITE_ORIGIN 12, INQUIRY_FROM 4, CMS_PUBLIC_URL 1, SITE_INDEXING 1,
    // SEED_DEV_ADMIN 1 (twice). Fourteen others the CMS reads changed nothing. Other gates keep
    // them (the website's browser tests need PAYLOAD_SECRET).
    clearEnv: [
      'PAYLOAD_SECRET',
      'SUBMISSION_PROOF_SECRET',
      'REQUIRE_BUILD_ARTIFACTS',
      'TURNSTILE_SECRET',
      'NEXT_PUBLIC_SITE_ORIGIN',
      'INQUIRY_FROM',
      'CMS_PUBLIC_URL',
      'SITE_INDEXING',
      'SEED_DEV_ADMIN',
    ],
  },
  {
    name: 'alert-shell',
    why: 'the alert branch nothing else exercises',
    argv: ['bash', 'scripts/test-alert-shell.sh'],
  },
  {
    // Missing from this list until 2026-09-30, though CI's `verify` job runs it right here:
    // the runner said "All gates passed" without it. apps/cms/src/gateRunnerParity.test.ts
    // now fails when CI's gate jobs run a command this list does not.
    name: 'docs-index',
    why: 'every maintained document reachable from docs/README.md; reads git ls-files, no build',
    argv: ['node', 'scripts/check-docs-index.mjs'],
  },
  {
    // node:test files under scripts/ match no vitest include; CI runs them since 2026-10-24.
    name: 'script-tests',
    why: 'scripts/*.test.mjs (node:test) — outside every vitest include',
    // No shell here: Node (21+) expands the glob itself, to the same files CI's shell does.
    argv: ['node', '--test', 'scripts/*.test.mjs'],
  },
  { name: 'seed', why: 'fixtures the build needs', argv: [...PNPM, 'seed:assets'] },
  {
    name: 'build',
    why: 'the gate that catches dependency breaks typecheck does not',
    argv: [...PNPM, 'build'],
  },
  {
    // The three guards below read what the build wrote; REQUIRE_BUILD_ARTIFACTS=1 (in each
    // package script) turns a missing build into a failure, not a skip. Missing here until
    // 2026-10-25.
    name: 'preload',
    why: 'the viewer shell does not preload the 3D renderer — needs the build above',
    argv: [...PNPM, '--filter', '@run-apparel/viewer', 'test:preload'],
  },
  {
    name: 'routes',
    why: 'the site host rules, read back from .next/routes-manifest.json — needs the build',
    argv: [...PNPM, '--filter', '@run-apparel/cms', 'test:routes'],
  },
  {
    name: 'built-config',
    why: 'settings that exist only if they reached the CMS build — needs the build',
    argv: [...PNPM, '--filter', '@run-apparel/cms', 'test:built-config'],
  },
  {
    name: 'bundle-budget',
    why: 'reads apps/viewer/dist — MUST run after build or it exits 1 for the wrong reason',
    argv: ['node', 'scripts/check-bundle-budget.mjs'],
  },
  {
    // The CMS Worker from the `build` above (2026-10-07): at 99% of Cloudflare's limit it
    // broke the live site under load, and nothing had measured it before a deploy.
    // Its own full build: `--skipNextBuild` needs Next's standalone output, which a plain
    // `next build` does not write.
    name: 'cms-worker-build',
    why: 'builds the CMS Worker as the deploy does (~3 min), as CI verify does',
    argv: [...PNPM, '--filter', '@run-apparel/cms', 'exec', 'opennextjs-cloudflare', 'build'],
  },
  {
    // The admin split (22 Nov 2026): the app is built twice, and only the WHOLE build may
    // become the CMS Worker. A build that lost the `.cms.` route files has no admin and no API.
    name: 'whole-build-routes',
    why: 'the CMS Worker’s build still has the admin and the CMS API — needs cms-worker-build',
    argv: ['node', 'scripts/check-site-only-build.mjs', '--whole'],
  },
  {
    name: 'cms-worker-size',
    why: 'fails over 80% of the 64 MiB limit — needs cms-worker-build',
    argv: ['node', 'scripts/check-cms-worker-size.mjs'],
  },
  {
    // ⚠️ It REPLACES `.next` and `.open-next` with the site-only build, so it comes after every
    // gate that reads the whole one. Rebuild before previewing the CMS afterwards.
    name: 'site-only-build',
    why: 'builds the site-only Worker (SITE_ONLY=1: no admin, no CMS API), as CI verify does',
    argv: [...PNPM, '--filter', '@run-apparel/cms', 'build:site-only'],
  },
  {
    name: 'site-only-routes',
    why: 'the site-only build has the website and neither CMS route — needs site-only-build',
    argv: ['node', 'scripts/check-site-only-build.mjs', '--site'],
  },
  {
    name: 'site-only-size',
    why: 'fails over 18,000 KiB (measured 16,182) — needs site-only-build',
    argv: ['node', 'scripts/check-cms-worker-size.mjs', '--site'],
  },
  {
    name: 'eval-artwork',
    why: 'separate CI job — gates the deploy',
    argv: [...PNPM, 'eval:artwork'],
  },
  {
    name: 'pipeline-browser-tests',
    why: 'asset-pipeline Chromium tests under REQUIRE_CHROMIUM=1 (CI artwork job)',
    argv: [...PNPM, '--filter', '@run-apparel/asset-pipeline', 'test:browser'],
  },
  {
    // CI runs it FIRST in the e2e job, so a red browser test cannot hide it; here too.
    // Needs Chromium (the same one e2e uses). Missing until 2026-09-30, like docs-index.
    name: 'doc-visuals',
    why: 'every picture in the docs described, every diagram draws — needs Chromium',
    argv: ['node', 'apps/cms/scripts/check-doc-visuals.mjs'],
  },
  {
    name: 'e2e',
    why: 'separate CI job — ALSO gates the deploy. Slowest in CI (11 machines on trial since 2026-11-28, 16 before), ~45s locally',
    argv: [...PNPM, '--filter', '@run-apparel/viewer', 'test:e2e'],
    // ⚠️ THE VIEWER'S TEST SERVER MUST BE THIS RUN'S OWN (2026-11-24). Playwright reuses whatever
    // already answers on 4173 (`reuseExistingServer` off CI). Two sessions ran this gate in two
    // worktrees at once: the second tested the FIRST one's build, and when the first run ended
    // its server went with it. Seen twice that day as 52 and then 2,020 "connection refused"
    // failures on a branch that changed no viewer file. A busy port stops the gate, by name.
    freePort: 4173,
  },
]

/**
 * The .claude/ guard tests. Separate from GATES because .claude/ is not a workspace
 * package, so vitest never sees them, and because each is its own entry point rather
 * than a suite. CI runs them too since 2026-09-29 (`verify` → "Hook guard tests").
 */
const HOOK_TESTS = [
  'guard-bare-pnpm',
  'guard-pipeline-input',
  'guard-main-branch',
  'guard-coverage-floor',
  'guard-live-form',
  'note-piped-test',
  'log-instructions-loaded',
  'explain-failure',
  'recall-nested-instructions',
  'format-edited-file',
  'check-doc-citations',
  'shell',
]

/**
 * What CI's gate jobs run that this script does NOT, each with the reason. Printed by --list and
 * by the closing summary, so "All gates passed" can never be read as "everything CI runs".
 * `apps/cms/src/gateRunnerParity.test.ts` holds this list to CI: a command CI adds must be in
 * GATES or here, or the test fails.
 */
const NOT_RUN = [
  {
    name: 'runner-tools',
    why: "CI's first `verify` step checks that the GitHub runner image has docker, gh, chrome… — nothing to check on this Mac",
  },
  {
    name: 'cms-e2e',
    why: 'browser tests of the website (CI e2e-shard): needs `pnpm seed:assets`, `pnpm --filter @run-apparel/cms migrate`, `pnpm seed:cms` on a local D1, then `pnpm --filter @run-apparel/cms exec playwright test`; run by hand, or its Chromium part with --site-e2e',
  },
]

/**
 * Gates that run only when asked for by flag, after GATES and before the hooks.
 *
 * `--site-e2e` (2026-11-28, owner's yes): the website's Chromium browser tests. Over the 300 CI
 * runs of 11 to 27 Nov the website's browser tests failed 50 steps, against 17 for the unit tests
 * and 15 for the viewer's browser tests, and nothing here ran them before a push. Opt-in because
 * it needs a seeded local database first (the three commands in NOT_RUN's `cms-e2e`; a fresh
 * worktree without them fails with "no such table"), and Chromium only because that is where a
 * changed page shows first. Its local time was not measured when it was added: the summary
 * prints it on each run. The CMS's test server must be this run's own, as for `e2e` above.
 */
const OPT_IN = [
  {
    // `site-only-build` above leaves the site-only `.next` in place, and `e2e/prepare.mjs` reuses
    // any build it finds locally, so the admin and API tests ran against a build without them
    // (theme A, 17 Dec 2026: 8 false failures; 128 of 128 passed after a whole rebuild).
    flag: '--site-e2e',
    name: 'cms-whole-rebuild',
    why: 'rebuilds the whole CMS (admin and API included) for the website browser tests',
    argv: [...PNPM, '--filter', '@run-apparel/cms', 'build'],
  },
  {
    flag: '--site-e2e',
    name: 'site-e2e-chromium',
    why: "the website's Chromium browser tests (opt-in). Needs the local database seeded first: see --list",
    argv: [
      ...PNPM,
      '--filter',
      '@run-apparel/cms',
      'exec',
      'playwright',
      'test',
      '--project=chromium',
    ],
    freePort: 4174,
  },
]

/**
 * `--quick` (owner, 30 Dec 2026): what a session runs on this Mac before it pushes. The builds,
 * browser tests and print checks run on GitHub only, which must run them before a merge anyway:
 * running them here first heated the Mac and made every push wait for the same answer twice.
 * Names from GATES, plus the tests that import a file this branch changed (Vitest `--changed`).
 * ⚠️ A test that reads a file as text imports nothing, so `--changed` does not see it: a green
 * quick run is not a pass, and the summary says so.
 */
const QUICK = ['lint', 'knip', 'typecheck', 'docs-index']
const CHANGED_TESTS = {
  name: 'changed-tests',
  why: 'the unit tests that import a file this branch changed, in every workspace',
  // packages/ui is CSS only and has no Vitest.
  argv: [
    ...PNPM,
    '-r',
    '--filter',
    '!@run-apparel/ui',
    'exec',
    'vitest',
    'run',
    '--changed',
    'origin/main',
  ],
  clearEnv: GATES.find((gate) => gate.name === 'test').clearEnv,
}

const args = process.argv.slice(2)
const quick = args.includes('--quick')
const PLAN = quick ? [...GATES.filter((gate) => QUICK.includes(gate.name)), CHANGED_TESTS] : GATES
if (quick && args.includes('--list')) {
  for (const g of PLAN) console.log(`  ${g.name.padEnd(20)} ${g.why}`)
  process.exit(0)
}
if (args.includes('--list')) {
  for (const g of GATES) console.log(`  ${g.name.padEnd(20)} ${g.why}`)
  for (const o of OPT_IN) console.log(`  ${`(${o.flag}) ${o.name}`.padEnd(20)} ${o.why}`)
  console.log(`  ${'hooks'.padEnd(20)} the .claude/ guards (also CI's verify since 2026-09-29)`)
  for (const n of NOT_RUN) console.log(`  ${`(not run) ${n.name}`.padEnd(20)} ${n.why}`)
  process.exit(0)
}

/**
 * One line per command, for apps/cms/src/gateRunnerParity.test.ts, which compares them with
 * ci.yml: `gate<TAB>name<TAB>command`, `hook<TAB>file<TAB>command`, `not-run<TAB>name<TAB>why`.
 * Runs nothing.
 */
if (args.includes('--commands')) {
  for (const g of GATES) console.log(`gate\t${g.name}\t${g.argv.join(' ')}`)
  for (const t of HOOK_TESTS) console.log(`hook\t${t}\tnode .claude/hooks/${t}.test.mjs`)
  for (const n of NOT_RUN) console.log(`not-run\t${n.name}\t${n.why}`)
  process.exit(0)
}

const fromIndex = args.indexOf('--from')
const from = fromIndex === -1 ? null : args[fromIndex + 1]

/**
 * ⚠️ AN UNCOMMITTED CHANGE IS NAMED BEFORE ANYTHING RUNS (2026-11-24). The `routes` gate refuses a
 * build made from uncommitted files ("REQUIRE_BUILD_ARTIFACTS=1 but .next is stale … current
 * source is uncommitted"), which is right, but it said so only after lint, typecheck, every test
 * suite and the build had run. That cost a full pass on 2026-11-23 and again on 2026-11-24, the
 * second time with the lesson already written in a note nobody had open. So: when the run will
 * reach `routes` and tracked files differ from the last commit, stop here and say what to do.
 * `--dirty` runs anyway (lint and tests on work in progress), and `routes` will then fail.
 */
const routesAt = GATES.findIndex((gate) => gate.name === 'routes')
const fromAt = from === null ? 0 : GATES.findIndex((gate) => gate.name === from)
if (!quick && fromAt !== -1 && fromAt <= routesAt) {
  const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {
    encoding: 'utf8',
  })
  const changed = status.status === 0 ? status.stdout.split('\n').filter(Boolean) : []
  if (changed.length > 0) {
    console.log(`${changed.length} tracked file(s) differ from the last commit:`)
    for (const line of changed.slice(0, 10)) console.log(`  ${line}`)
    if (args.includes('--dirty')) {
      console.log('--dirty: running anyway. The `routes` gate will refuse the build.\n')
    } else {
      console.log(
        '\nNOTHING RAN. The `routes` gate refuses a build made from uncommitted files, after\n' +
          'everything before it has already run. Commit first, then run this again; or pass\n' +
          '--dirty to run the gates before it on work in progress.',
      )
      process.exit(2)
    }
  }
}
let started = from === null
const startedAt = process.hrtime.bigint()
const results = []

/** Is a program on PATH? (`requires` names a constant from GATES, never user input.) */
function isInstalled(program) {
  return spawnSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }).status === 0
}

/** Does anything accept a connection on this local port? (A constant from GATES, never user input.) */
function portIsBusy(port) {
  const probe =
    "const s=require('node:net').connect(Number(process.argv[1]),'127.0.0.1');" +
    "s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1));" +
    'setTimeout(()=>process.exit(1),1500)'
  return spawnSync('node', ['-e', probe, String(port)], { stdio: 'ignore' }).status === 0
}

/** Run one gate. Returns true on success. */
function runGate(name, argv, cwd, why, requires, freePort, clearEnv = [], setEnv = {}) {
  console.log(`\n=== ${name} === ${why}`)
  if (freePort && portIsBusy(freePort)) {
    console.log(
      `STOPPED: something already answers on port ${freePort}, so this gate would test ITS files, not\n` +
        'these. Another session is probably running the same tests: wait for it, then resume.',
    )
    results.push({ name, status: 'FAIL' })
    return false
  }
  if (requires && !isInstalled(requires)) {
    // Never a silent pass: it is counted, named in the summary, and the final line says so.
    console.log(`SKIPPED: ${requires} is not installed here, so this gate did NOT run.`)
    results.push({ name, status: 'SKIPPED' })
    return true
  }
  const env = { ...process.env, ...setEnv }
  const cleared = clearEnv.filter((key) => key in env)
  for (const key of cleared) delete env[key]
  if (cleared.length > 0) {
    // Names only: some of these are secrets.
    console.log(
      `⚠️  CLEARED for this gate, as CI's unit job has none of them: ${cleared.join(', ')}\n` +
        '   (exported in your shell; with them set, tests fail that pass in CI)',
    )
  }
  console.log(`$ ${argv.join(' ')}${cwd ? `   (in ${cwd})` : ''}`)
  const began = process.hrtime.bigint()
  const run = spawnSync(argv[0], argv.slice(1), { cwd, stdio: 'inherit', env })
  const seconds = Number(process.hrtime.bigint() - began) / 1e9
  results.push({ name, status: run.status === 0 ? 'pass' : 'FAIL', seconds })
  return run.status === 0
}

function summarise() {
  for (const r of results) {
    const time = r.seconds === undefined ? '' : ` (${r.seconds.toFixed(1)}s)`
    console.log(`  ${r.status.padEnd(7)} ${r.name}${time}`)
  }
}

for (const gate of PLAN) {
  if (!started) {
    if (gate.name === from) started = true
    else {
      results.push({ name: gate.name, status: 'skipped' })
      continue
    }
  }
  if (
    runGate(
      gate.name,
      gate.argv,
      gate.cwd,
      gate.why,
      gate.requires,
      gate.freePort,
      gate.clearEnv,
      gate.setEnv,
    )
  )
    continue

  console.log(`\n${gate.name} FAILED.`)
  summarise()
  const remaining = PLAN.slice(PLAN.indexOf(gate) + 1).map((g) => g.name)
  if (remaining.length > 0) {
    console.log(`\nNot run: ${remaining.join(', ')}`)
    console.log(
      `Resume with: node .claude/skills/gates/run-gates.mjs ${quick ? '--quick ' : ''}--from ${gate.name}`,
    )
  }
  process.exit(1)
}

if (quick) {
  console.log(
    '\nThe quick checks passed. This is NOT a full pass: GitHub runs the rest on the push.',
  )
  summarise()
  const left = GATES.filter((gate) => !QUICK.includes(gate.name)).map((gate) => gate.name)
  console.log(
    `Left to GitHub: ${left.join(', ')}, hooks, ${NOT_RUN.map((n) => n.name).join(', ')}.`,
  )
  // GitHub's Linux machines skip this one, so nobody else would run it.
  console.log(
    'Mac only: if a font, a headline style or a garment name changed, also run\n' +
      '  npx --yes pnpm@12.15.0 --filter @run-apparel/viewer exec playwright test fontSwap --project=viewer-webkit',
  )
  console.log(`\nTotal ${(Number(process.hrtime.bigint() - startedAt) / 1e9).toFixed(1)}s.`)
  process.exit(0)
}

for (const gate of OPT_IN) {
  if (!args.includes(gate.flag)) continue
  if (runGate(gate.name, gate.argv, undefined, gate.why, undefined, gate.freePort)) continue
  console.log(`\n${gate.name} FAILED.`)
  summarise()
  process.exit(1)
}

let hooksOk = true
console.log('\n=== hooks === the .claude/ guards (CI runs them in verify too).')
for (const test of HOOK_TESTS) {
  const run = spawnSync('node', [`.claude/hooks/${test}.test.mjs`], {
    stdio: 'inherit',
    env: process.env,
  })
  if (run.status !== 0) hooksOk = false
}
results.push({ name: 'hooks', status: hooksOk ? 'pass' : 'FAIL' })

if (!hooksOk) {
  console.log('\nhooks FAILED.')
  summarise()
  process.exit(1)
}

// "All gates passed" would be false while a gate was skipped or CI runs one this script does
// not; say exactly what ran and what did not.
const skipped = results.filter((r) => r.status === 'SKIPPED').map((r) => r.name)
console.log(
  skipped.length === 0 && from === null
    ? '\nEvery gate this script runs passed.'
    : '\nThe gates that ran passed.',
)
summarise()
if (from !== null) console.log(`Started from "${from}": the gates before it were not run.`)
if (skipped.length > 0) console.log(`SKIPPED (tool not installed): ${skipped.join(', ')}`)
console.log(
  `Not run by this script (CI runs them): ${NOT_RUN.map((n) => n.name).join(', ')}. See --list.`,
)
console.log(`\nTotal ${(Number(process.hrtime.bigint() - startedAt) / 1e9).toFixed(1)}s.`)
