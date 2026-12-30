# Contributing

> **What is this?** How to help with this project, in plain words first.
> The full rules come after the short part.

## 🙋 Who can help

- **Anyone** can report a problem. Open an issue and pick the form that fits.
- **To change the code**, email info@wear-run.com first. The code is not open source (see [LICENSE](LICENSE)).
- **Security problems** go by private email only. See [SECURITY.md](SECURITY.md).

## ✍️ How we name commits

Write what changed, in plain English: **"Area: what changed"**.

| ✅ Like this | ❌ Not like this |
| --- | --- |
| Viewer: retry a model download that stops | fix(viewer): retry dl |
| Docs: a picture guide for RUN staff | docs: add guide |

The owner is not a developer and reads the history, so plain words matter.

## 🌿 One branch per job

```mermaid
flowchart TB
  A["🌿 Make a branch from main"] --> B["✏️ Make one change"]
  B --> C["✅ Run the checks"]
  C --> D["📬 Open a pull request"]
  D --> E["👀 The owner reviews and merges"]
```

Never change `main` directly. A robot refuses it.
How to run the checks is in [docs/DEVELOPING.md](docs/DEVELOPING.md).

## 📜 The full rules

This is a small, public, single-maintainer repository. The point of this file is
not process for its own sake — it is to stop the three things that have actually
cost time here: running the wrong command, running a *subset* of the gates and
believing it was all of them, and changing a number that only a rendered image
could have justified.

## Read this first

**[`CLAUDE.md`](CLAUDE.md) is the authority.** It is short on purpose and holds
only the traps that have caused real incidents. **Four** more load automatically
when you work in those directories — this said "two" until 2026-08-31, so half of
them were invisible to anyone reading only this page:

- [`apps/viewer/CLAUDE.md`](apps/viewer/CLAUDE.md) — the viewer's index: its 34 traps
  (CSP, `_headers`, `<model-viewer>`, layout) are in four `viewer-*` rules it lists
- [`tools/asset-pipeline/CLAUDE.md`](tools/asset-pipeline/CLAUDE.md) — the whole
  pipeline procedure and the raw garment; its traps are in three `pipeline-*` rules
- [`apps/cms/CLAUDE.md`](apps/cms/CLAUDE.md) — Payload CLI against production D1 and
  why `withPayload` overrides headers you set in a handler; migrations, scripted writes
  and the website are in `d1-migrations`, `cms-scripted-writes` and `cms-site` rules
- [`.github/CLAUDE.md`](.github/CLAUDE.md) — the workflow traps, including that an
  unparseable workflow is not a failed check and a `permissions:` block REPLACES
  the defaults rather than adding to them

## Bare `pnpm` does not reliably run here

Every documented `pnpm <script>` in this repository means:

```bash
npx --yes pnpm@12.15.0 <script>
```

Bare `pnpm` has measured absent, present, and present-but-broken on the
maintainer's Mac. When it does not run it fails with exit **127**, and the
failure surfaces somewhere misleading: `apps/viewer/e2e/prepare.mjs` shells out
to `pnpm build`, so the whole e2e suite dies as `Timed out waiting 120000ms from
config.webServer` with the real `status: 127` buried in a child process. A
PreToolUse hook (`.claude/hooks/guard-bare-pnpm.mjs`) rewrites a bare `pnpm` in
an AI session's command to the `npx` form, and refuses one hidden in quotes or a
heredoc; humans still have to remember `npx --yes pnpm@12.15.0`. Core commit and
push guardrails (main-branch protection, Biome formatting, coverage floors, and
Markdown doc citations) run for everyone through the tracked `.githooks/` scripts,
activated automatically by `pnpm install` (`git config core.hooksPath .githooks`).

## The gates, in CI's order

Before you push, run `node .claude/skills/gates/run-gates.mjs --quick` (style, unused code,
types, docs index and the unit tests your change touches; 8 seconds on 30 December 2026).
GitHub runs **all** of the gates below on every pull request, and a merge needs them green.
Three of them are invisible from the workspace root, and "it passed locally" has failed here
twice because of exactly that. Without `--quick` the script runs every gate in CI's order, including
the docs index, the CMS Worker build and its size limit, which this list leaves out, and
stops at the first failure.

```bash
npx --yes pnpm@12.15.0 install --frozen-lockfile   # the lockfile moves often
npx --yes pnpm@12.15.0 lint                        # biome check . --error-on-warnings --max-diagnostics=none
npx --yes pnpm@12.15.0 typecheck                   # 5 workspaces
npx --yes pnpm@12.15.0 test:coverage                # NOT `test` — see below
bash scripts/test-alert-shell.sh                   # the alert branch nothing else exercises
npx --yes pnpm@12.15.0 --filter @run-apparel/viewer test:e2e   # its OWN required check
npx --yes pnpm@12.15.0 seed:assets
npx --yes pnpm@12.15.0 build                       # catches dependency breaks typecheck misses
node scripts/check-bundle-budget.mjs               # deterministic shell-weight gate
npx --yes pnpm@12.15.0 eval:artwork                # separate CI job — gates the deploy

# NOT a workspace member — pnpm -r skips it entirely, CI runs it separately:
cd apps/shrink/container && npm ci --no-audit --no-fund && npx tsc --noEmit
```

⚠️ **`pnpm test` IS NOT THE GATE, AND THIS SAID IT WAS UNTIL 2026-08-30.** Vitest
evaluates a `thresholds:` block only when coverage is on, and only `test:coverage`
passes `--coverage` — so the bare runner enforces **none** of the measured coverage
floors, and it also skips `scripts/check-coverage.mjs`, the repo-wide gate that
catches a package dropping out of the measurement entirely. The same slip was live
in `.github/workflows/deploy-shrink.yml` until that date.

⚠️ **`e2e` IS ITS OWN REQUIRED CHECK**, split out of `verify` on 2026-08-20, and it
was missing from this list. It is the slowest gate in CI (21.5 min on one machine on
2026-09-27; split across machines since 2026-09-29 — eight since 2026-11-07 — the viewer
suite in thirds and the site suite split by engine, chromium and firefox in halves), and
locally it takes about six minutes for 1,936
viewer tests on four engines (measured 2026-10-24; it was ~45 s for 352 tests when this
was first written). GitHub runs it; before pushing, run only the spec you changed.

`pnpm build` is the one that matters most on a dependency change. `tsc --noEmit`
passed cleanly for the entire time the CMS was broken on TypeScript 7 — only the
build failed. Typecheck and tests will lie to you about the next one too.

## Two rules that are not style preferences

**1. If production compresses, seed compressed. If production prints, seed a
print.** Three production bugs in three consecutive sessions were invisible for
the same reason: the test fixtures could not exhibit the failure. Before adding a
test, ask what would have to break for it to fail. If the answer is "nothing that
happens in production", it is not a test.

**2. Do not tune the pipeline against file size.** That is exactly how a preset
that protected artwork *less* shipped as "Smallest file". Look at the rendered
output. A relative invariant cannot pin an absolute value — changing a decimation
number means producing a new rendered crop, not editing the line.

## Comments explain *why*

Match the surrounding code. Comments here cite the incident that motivated them,
and that convention is load-bearing: several of the traps in `CLAUDE.md` are only
discoverable from those comments, and `git blame` is how you find the incident.
See [`.git-blame-ignore-revs`](.git-blame-ignore-revs).

Prefer stating a measurement over an adjective. "0.49pp low on a busy machine"
beats "slightly off".

## Branches, commits and merges

- Branch off `main`; never commit directly to it. The tracked Git hooks
  (`.githooks/pre-commit` and `.githooks/pre-push`, configured on `pnpm install`) and
  the Claude Code hook (`.claude/hooks/guard-main-branch.mjs`) refuse a commit made on
  `main` and a push to it. Verify local hook wiring with `git config --get core.hooksPath`.
- Commit messages are plain English: **"Area: what changed"**, for example
  *Viewer — retry a model download that stops sending*. The owner reads the history and
  is not a developer, so a subject should make sense without knowing the code. (Until
  2026-09-26 this line said conventional prefixes such as `feat:` were used; only 16 of
  the 100 commits before that date did, so the rule now describes what is done.)
- **Do not push twice in a row.** On a pull request, a second push cancels the
  running CI mid-flight (on `main` a second merge waits instead, since 2026-08-31,
  because that run migrates the database and deploys) — and
  `gh run watch --exit-status` returns **1** for a `cancelled` run exactly as it
  does for a `failure`. Check
  `gh run view <id> --json conclusion -q .conclusion` before believing anything
  broke.

## Before merging to `main`

Merging to `main` runs the pre-deploy D1 migration and deploys the apex Worker, the CMS
and the viewer to production — plus the shrink when `apps/shrink` changed; a docs-or-tests-only
merge deploys nothing. **Take a D1 backup and capture
`GET /api/public/viewer/rxps/wine` first** — that before/after diff is what caught
the last data-loss incident when the migration logs said success.
[`.claude/skills/deploy-preflight/`](.claude/skills/deploy-preflight/) walks the
whole sequence.

## Migrations

Run [`apps/cms/src/migrationReplay/replay.test.ts`](apps/cms/src/migrationReplay/replay.test.ts)
before changing anything under `apps/cms/src/migrations/`. And put **nothing but
migrations** in that directory — Payload imports every `.ts`/`.js` there and
treats each as a migration. A test file added there once stopped a production
deploy.

## Reporting a security problem

See [`SECURITY.md`](SECURITY.md). Do not open an issue.
