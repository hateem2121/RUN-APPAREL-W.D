---
name: gates
description: Run this repo's CI gates locally, in CI's order, stopping at the first failure. Before a push use --quick; the full run is for when GitHub cannot run them.
argument-hint: "[--quick] [--from <gate>] [--list] [--dirty]"
disable-model-invocation: true
allowed-tools: Bash(node .claude/skills/gates/run-gates.mjs:*)
---

# Run the gates

**Before a push, a session runs the quick mode itself:**

```bash
node .claude/skills/gates/run-gates.mjs --quick
```

Style, unused code, types, the docs index, and the unit tests that import a file the branch
changed: 8.2 seconds on 30 December 2026. GitHub runs everything else on the push, and a merge
needs it green, so the builds, browser tests and print checks no longer run on the owner's Mac
(his decision that day: less heat, less waiting). A test that reads a file as text imports
nothing, so the quick mode does not pick it: a green quick run is not a pass.

**Only the owner starts the full run.** It is the slowest thing in the repo and is for days
when GitHub cannot run the checks — hence the frontmatter.

```bash
node .claude/skills/gates/run-gates.mjs
```

Pass `--from <gate>` to resume after fixing one, `--list` to see the order without
running anything.

**Commit first.** With tracked files uncommitted the runner stops before it starts and
says so, because the `routes` gate refuses a build made from uncommitted files, and used
to say it only after every earlier gate had run (twice, 2026-11-23 and 24). `--dirty`
runs anyway, for lint and tests on work in progress.

## Why a script owns the order

Three gates are invisible from the workspace, which is why "it passed locally" has
failed twice here:

- `apps/shrink/container` is not a pnpm workspace member, so `pnpm -r` skips it.
- `eval:artwork` runs in a CI job of its own.
- `check-bundle-budget` reads the viewer's build output, so it exits 1 for the wrong
  reason unless `build` ran first.

The list must match CI. Until 2026-09-30 it silently lacked the docs-index and
doc-pictures checks that CI runs, so "All gates passed" did not cover them, and until
2026-10-25 it still lacked knip, actionlint, zizmor, the three post-build guards and the
script tests, because the parity test compared only `node <x>.mjs` lines.
`apps/cms/src/gateRunnerParity.test.ts` now compares every gate command CI's `verify` and
`e2e-shard` jobs run (pnpm, npm, bash and node) and fails on one this script neither runs nor
lists as "not run" (`--list` shows them: the runner-image check, and the website's browser
tests, which need a seeded local database and are run by hand).

`actionlint` and `zizmor` are single binaries CI downloads. Where they are not installed the
script prints `SKIPPED` for them and names them in its closing summary; it never counts them
as passed.

The script also runs the `.claude/` guard tests. `.claude/` is not a workspace package,
so vitest never sees them; since 2026-09-29 CI runs them too, as the `verify` step
"Hook guard tests (.claude/hooks)" in `.github/workflows/ci.yml`.

## When a gate fails

Report the failure and stop. Do not re-run the whole sequence to "check"; use
`--from <gate>`.

Two failures mean something other than what they say, and the PostToolUseFailure
hook will surface both automatically:

- `Timed out waiting 120000ms from config.webServer` — a bare `pnpm` exiting 127
  inside a child process. Use `npx --yes pnpm@12.15.0` before reading any code.
- `npm ci` failing at `container-install` — the second lockfile in
  `tools/asset-pipeline`, which no workspace tooling maintains.

**Never lower a coverage floor to go green.** They are measured, not chosen.
Since 2026-10-09 `.claude/hooks/guard-coverage-floor.mjs` refuses an Edit or Write that
lowers one.
