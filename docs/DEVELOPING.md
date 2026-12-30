# Developing — how to build, test and ship this code

**In plain words:** this page is for people who change the code.
It lists the tools you need, the checks to run, and how a change goes live.

## What this is (the README's introduction, plus one update below it)

One reusable, QR-deep-linkable 3D apparel viewer for B2B buyers, plus the private
CMS that feeds it. A buyer scans a QR code on a garment tag (or in the PDF
catalogue) and lands directly on e.g.:

```
https://wear-run.com/products/rxps/wine
```

Older printed tags carry `viewer.wear-run.help/rxps/wine`; that address forwards here for ever.

They see an instant static render, the interactive 3D garment loads behind it,
and they can rotate, zoom, switch colourways, jump back to the catalogue, or
contact RUN by email/WhatsApp. **No shop, no cart, no prices — this is a
development reference for partners, not a retail page.**

**One update since that was written:** `apps/cms` now also builds the whole public
website at `wear-run.com` — the buyer pages, the guides, about, the factory, careers and
more. Still no shop, no cart and no prices.

## What's in this repository

| Folder | What it is |
|---|---|
| `apps/viewer` | The public viewer site (Cloudflare Worker + Static Assets; draws the garment pages at `wear-run.com/products/…`) |
| `apps/cms` | Payload CMS — private admin + public read-only API (Cloudflare Workers, `cms.wear-run.help`) — and the public website it builds: every page at `wear-run.com` |
| `apps/shrink` | The auto-shrink service — queue consumer Worker + Container that runs the asset pipeline on raw CLO uploads |
| `packages/shared` | Shared types, size ceilings and the shrink job contract, used by all of the above |
| `tools/asset-pipeline` | The GLB processing tool (merge colourways, decimate, validate, placeholders) |
| `docs/` | see the index below |

First-time deployment: follow **`docs/CLOUDFLARE-SETUP.md`** once, top to bottom.

### Documentation index

**Start here, depending on what you're doing:**

| I want to… | Read |
|---|---|
| Get this running on my machine for the first time | [`docs/ONBOARDING.md`](ONBOARDING.md) — a timed 30-minute path |
| Upload a garment and get it on the site | [`docs/FIRST-GARMENT-UPLOAD.md`](FIRST-GARMENT-UPLOAD.md) — plain English, no code |
| Set the project up on Cloudflare for the first time | [`docs/CLOUDFLARE-SETUP.md`](CLOUDFLARE-SETUP.md) |
| Deploy, migrate, rotate a secret, or fix something live | [`docs/RUNBOOK.md`](RUNBOOK.md) |
| Understand the raw-upload → auto-shrink pipeline | [`docs/RAW-UPLOAD-PIPELINE.md`](RAW-UPLOAD-PIPELINE.md) |
| Check the site before announcing anything | [`docs/QA-CHECKLIST.md`](QA-CHECKLIST.md) |
| Process a GLB by hand | [`tools/asset-pipeline/README.md`](../tools/asset-pipeline/README.md) |
| Know *why* something is built the way it is | [`docs/HARDENING-LOG.md`](HARDENING-LOG.md) |
| Add UI — which library, and why we are not on Tailwind | [`docs/DECISION-UI-LIBRARIES.md`](DECISION-UI-LIBRARIES.md) |
| Know whether to buy Zaraz or Log Explorer (we are not) | [`docs/DECISION-ZARAZ-AND-LOG-EXPLORER.md`](DECISION-ZARAZ-AND-LOG-EXPLORER.md) |
| Know why the 90-day backup artifact stays that long | [`docs/DECISION-BACKUP-RETENTION.md`](DECISION-BACKUP-RETENTION.md) |
| Back up or restore the database | [`docs/BACKUP-RESTORE.md`](BACKUP-RESTORE.md) |
| Deploy without the command line | [`docs/DEPLOY-BY-CLICKING.md`](DEPLOY-BY-CLICKING.md) |
| See how the AI agent tooling is wired | [`docs/AI-TOOLING.md`](AI-TOOLING.md) |
| Work on this repo (human or AI) — the traps that cost sessions | [`CLAUDE.md`](../CLAUDE.md) |
| Diagnose damaged printed artwork | [`docs/OPEN-ISSUE-ARTWORK.md`](OPEN-ISSUE-ARTWORK.md) |
| Contribute a change — the full gate list, and the rules that are not style | [`CONTRIBUTING.md`](../CONTRIBUTING.md) |
| Report a security problem (**do not open an issue**) | [`SECURITY.md`](../SECURITY.md) |
| **See every document in `docs/`, including the ones not listed above** | [`docs/README.md`](README.md) |

**No working documents live at the repository root.** The last one, a hand-off
prompt for the next AI session, was archived on 2026-09-26 with the old
instruction files in [docs/archive/agent-memory/](https://github.com/hateem2121/RUN-APPAREL-W.D/tree/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/agent-memory/).

**Maintainer** — [@hateem2121](https://github.com/hateem2121), sole maintainer.

**Getting help** — for the live site (a deploy, a rollback, a rotated secret, a
garment that will not process) start at [`docs/RUNBOOK.md`](RUNBOOK.md). For a
change to this repository, [`CONTRIBUTING.md`](../CONTRIBUTING.md) has the full gate
list. For anything that looks like a security problem, follow
[`SECURITY.md`](../SECURITY.md) and **do not open an issue**.

**Session logs** — narrative records of expensive debugging, kept because
re-deriving them costs days: [SESSION-2026-07-27.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-07-27.md)
(why raw uploads never worked) · [SESSION-2026-07-28.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-07-28.md)
(audit of those fixes; texture-aware decimation; CI token scope) ·
[SESSION-2026-07-29.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-07-29.md) (the first real
garment; five first-run bugs; a data-loss incident) ·
[SESSION-2026-07-31.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-07-31.md) (artwork fixes, and
why fixtures that cannot fail keep letting bugs through) ·
[SESSION-2026-08-03.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-08-03.md) (production audit —
the live site was serving the wrong garment in wrongly-named colours with a torn
wordmark; automatic colour naming and a blocking artwork gate).

## For developers

### How work ships (pull requests into `main`)

Branch off `main` and open a pull request — see
[CONTRIBUTING.md](../CONTRIBUTING.md). GitHub Actions
(`.github/workflows/ci.yml`) runs lint, typecheck, all unit tests, the build and
the Playwright e2e suite, then deploys on merge (once `DEPLOY_ENABLED` is set —
see [docs/CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md)). A red build never
deploys. Operational playbooks live in [docs/RUNBOOK.md](RUNBOOK.md).

> ⚠️ This section said **"one branch, `main`, and no pull requests. Commit to
> `main` and push"** until 2026-08-30. That stopped being true on 2026-08-19,
> when ruleset `21016174` began requiring a pull request on `main` and blocking
> direct pushes — so following this paragraph produced a rejected push, and it
> contradicted [CONTRIBUTING.md](../CONTRIBUTING.md), which has said *"Branch off
> `main`; never commit directly to it"* the whole time.

**Five jobs gate the deploy**: `verify` (lint, typecheck, tests **+ coverage**,
build, bundle weight), `e2e` (Playwright, four engines — split out of `verify`
on 2026-08-20 and a separate required check ever since; since 2026-09-29 the
suites run on parallel `e2e-shard` machines — eleven on trial since 2026-11-28 —
and `e2e` merges their reports and passes only if every shard did), `audit` (dependency
advisories **+ SBOM and licence policy**), `secrets` (gitleaks over the full
history) and — since 2026-08-06 — `artwork`, which renders the printed wordmark
before and after the real decimation chain and fails if too much of it moved.
That last one is the only gate that looks at what a buyer actually sees; the
others cannot detect a smeared logo. Lighthouse runs alongside as an
informational check and deliberately does **not** gate: its category scores swung
0.64 / 0.88 / 0.87 across three runs of an identical build.

A fifth check, `pnpm eval:artwork:real`, runs the same artwork measurement on the
real 382 MB CLO export, which the per-commit fixture cannot represent. It is
**manual and local** — run it before shipping a pipeline or preset change. It used
to run monthly from CI; that workflow was deleted on 2026-08-07 because the R2 copy
it pulled expires after 14 days and the surviving copy is local, where no runner can
reach it. See `docs/RUNBOOK.md` → "The canonical raw garment".

**Scheduled workflows** — the first eight pause when `DEPLOY_ENABLED` is not `true`
(off means no backups and no monitoring); the last four watch the repository itself and
run either way:

| Workflow | Cadence | What it does |
|---|---|---|
| `uptime.yml` | every 6 h since 2026-09-29 (daily from 2026-08-18) *(requested — GitHub delivers 19–90 min late, measured n=11)* | health + viewer + **every** live product's model payload + both apex PDFs; opens an `outage` issue |
| `nightly-backup.yml` | nightly | D1 export; R2 media mirror on Mondays |
| `heartbeat.yml` | every 6 h | checks the other scheduled workflows have actually *run* — its `WATCHED` list names eighteen; opens a `monitoring` issue |
| `diagnostics-digest.yml` | Mondays | reads the Events table — the client errors the viewer records |
| `perf-watch.yml` | Mondays | live response times vs the thresholds in `docs/QA-CHECKLIST.md`; a 403 is inconclusive, never a failure |
| `lighthouse-live.yml` | Tuesdays, and after each deploy | Lighthouse 13.6.0 on the four pages `scripts/lighthouse-robot.mjs` measures (home, products, contact, one garment) — a corner of a site that now has 22 top-level pages and 27 guides — phone and computer, five runs each, judged on the median; a 403 is inconclusive, never a failure |
| `link-crawl.yml` | Mondays | walks the public website's links and reports a broken one — a link can break from several ordinary, unrelated changes |
| `r2-budget.yml` | Mondays | watches R2 storage use against its budget and shows the trend |
| `required-checks.yml` | daily, and after each `ci.yml` change on `main` | compares the ruleset's required checks with `deploy.needs` (never gates a pull request) |
| `security-scans.yml` | Wednesdays, and after each merge to `main` | publishes OpenSSF Scorecard and the other report-only security scans |
| `tool-versions.yml` | Mondays | says when a newer actionlint, zizmor, gitleaks or Trivy has been out a week |
| `gate-health.yml` | Mondays | one issue with the week's check times, the browser tests that failed or needed a retry, and whether Cloudflare offers Encrypted Client Hello again |

`refresh-skills.yml` has no timer since 2026-12-30 (owner decision). Run it by hand with
`gh workflow run refresh-skills.yml`; it opens a pull request refreshing the vendored agent skills.

`heartbeat.yml` exists because a monitor that fails **before** it measures anything
opens no alert at all — which is how the uptime check sat dead for ~23 hours on
2026-08-05 while looking healthy. Silence is not success.

> ⚠️ **Never run `git` from your home directory or a parent folder.** This
> project has its own `.git`; keep git commands scoped to this directory.

### Local development

**New here?** [`docs/ONBOARDING.md`](ONBOARDING.md) is a timed 30-minute path
from a clean checkout to a running viewer. The summary:

```bash
pnpm install
git config --get core.hooksPath   # should print `.githooks` (set by `prepare` via scripts/git-hooks/install.mjs)
pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build   # 8,662 unit tests, 2026-11-08

# `test:coverage` rather than `test`: same suites, once, with v8 coverage on. Each
# package fails its own run against a threshold MEASURED on 2026-08-13, and
# scripts/check-coverage.mjs then applies the repo-wide floor — which exists for the
# one failure per-package thresholds cannot catch, a package dropping OUT of the
# measurement. (Verified: removing one package's report made the repo figure RISE
# from 71.4% to 83.75%, and the gate still failed.)

# THREE GATES CI RUNS THAT THE LINE ABOVE DOES NOT. Each is invisible from the
# workspace root, and "it passed locally" has failed here because of exactly that:
# `pnpm -r` skips the shrink container (not a workspace member), and the artwork
# eval and the alert-shell checks are separate CI steps.
bash scripts/test-alert-shell.sh                  # the alert branch nothing else exercises
node scripts/check-bundle-budget.mjs              # deterministic shell-weight gate (needs a build)
pnpm eval:artwork                                 # artwork legibility — gates the deploy
cd apps/shrink/container && npm ci --no-audit --no-fund && npx tsc --noEmit

pnpm seed:assets   # placeholder GLBs/posters + merged N001 file
pnpm dev:cms       # Payload admin on http://localhost:3000 (local D1/R2 emulation)
pnpm --filter @run-apparel/cms migrate     # apply migrations to local D1 (first run)
pnpm seed:cms      # seed product N001 + colourways + settings + dev admin user
pnpm dev:viewer    # viewer on http://localhost:5173 (VITE_API_BASE_URL=http://localhost:3000)

cd apps/viewer && pnpm test:e2e   # Playwright suite (mock API + real-WebGL) from a cold checkout
```

For local CMS runs, put a `PAYLOAD_SECRET` in `apps/cms/.env`
(`openssl rand -hex 32`). Other env vars: see `.env.example`.

### Roles

Two roles by design: **Admin / Director** (`admin` — full control incl. users
and settings) and **Editor** (products/colourways/media only). "Director" is the
admin role's label, not a separate permission tier.

### Versions

Dependencies are pinned to the latest stable releases. Deliberate exceptions:

- **TypeScript is 7.0.2 in all five workspaces** as of 2026-08-12. The CMS was
  pinned to TypeScript 6 because Next.js 16.2.12 rejected the TS7 native compiler
  (*"TypeScript 7.0.2 does not provide the compiler API required by Next.js"*);
  **Next 16.3.0 resolved it** and the pin is gone — measured, `apps/cms` builds
  clean with no compiler-API error and no fallback warning. Dependabot still blocks
  *major* TS bumps (`.github/dependabot.yml`) so no workspace crosses that line
  silently. The lesson that outlived the pin is in `CLAUDE.md`: `tsc --noEmit`
  passed the whole time it was broken, so only `pnpm build` caught it.
- `@cloudflare/workers-types` is **one version in all three packages again since
  2026-10-03** (`5.20260926.1` that day). From 2026-08-12 it was held at `5.20260804.1`
  for `apps/shrink`, whose typecheck failed on every release from `5.20260808.1` in one
  15-line function (`readGlbGenerator`) of `tools/asset-pipeline/src/validate.ts`, because
  `apps/shrink` sets `types: ["@cloudflare/workers-types"]` with no node types and its
  report imported that file. The report now imports from the node-free
  `tools/asset-pipeline/src/glb-report.ts` instead, and `dependencyPolicy.test.ts` fails if
  `apps/shrink` reaches `validate.ts` again — even through `import type`, which still pulls
  the whole file into the typecheck. History: `docs/DEPENDENCY-HOLDS.md`.
- `packageManager` is pinned to **pnpm 12.15.0** (since 2026-10-27, for the supply-chain fixes in 12.7,
  12.10 and 12.15; 12.6.0 from 2026-09-26; 10.34.5 before).
  The `minimumReleaseAge` supply-chain policy is declared **in-repo**
  (`pnpm-workspace.yaml` → `minimumReleaseAge: 1440`, i.e. 24h, with the trusted
  fast-moving build toolchain excluded), so it does not depend on a machine-global
  config. `--frozen-lockfile` installs (CI/deploy) are never affected; if a
  `pnpm add`/update is ever blocked by a too-fresh version, wait out the cooldown
  or add that package to `minimumReleaseAgeExclude`.

  > **Every pnpm setting lives in `pnpm-workspace.yaml`, never in `package.json`.**
  > From pnpm 11 on, the `pnpm` field in `package.json` is not read at all — pnpm
  > says so once (`The "pnpm" field in package.json is no longer read by pnpm.`)
  > and carries on, so the security `overrides` put there would silently stop
  > applying. The move to 12.6.0 migrated them, and `onlyBuiltDependencies`
  > became the `allowBuilds` map. Measured on the move: with the overrides left
  > only in `package.json`, `install --frozen-lockfile` stopped with
  > `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`; the lockfile's `overrides:` block is what
  > catches it. (The `@payloadcms/storage-r2` patch this note once warned about
  > was retired with Payload 3.90.1 in #29, before the move.)

`sharp` is de-duplicated to a single version via an `overrides` pin in
`pnpm-workspace.yaml` (it is a
build-time/optional dependency — image transforms are unavailable on Workers, so
posters are optimised by the asset pipeline before upload). CI additionally runs
secret scanning (gitleaks), a dependency-vulnerability gate (audit-ci, high/
critical), a Lighthouse performance budget, and an axe accessibility check — see
`docs/RUNBOOK.md` → "CI quality gates".

The seeded product **N001** demonstrates both variant modes: it publishes as
`single-glb-variants` with the merged GLB, and every colourway also carries its
own per-colour GLB so switching the product to `separate-glb-per-colour` in the
admin works immediately.
