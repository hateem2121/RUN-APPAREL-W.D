# CLAUDE.md — RUN-APPAREL-W.D

<!-- Owner: @hateem2121. Review every change to this file like code.
Rebuilt 2026-09-26 from a 550-line file. The old text is `git show 53ab7012^:CLAUDE.md`
(the archive copy was deleted 2026-10-23), and where each of its rules went is in
docs/CLAUDE-MD-MAINTENANCE.md ("Where the root file's rules went").
Limits: under 200 lines (Anthropic's target) and under 39,000 characters
(apps/cms/src/claudeMd.test.ts fails CI above that). HTML comments like this one are
stripped before Claude reads the file, so they cost no context. -->

🔴 = stop, do not proceed. 🟡 = read before acting. 🟢 = context.

## What this is

A QR-deep-linkable 3D apparel viewer for RUN APPAREL's B2B buyers, plus the CMS and the
public website that feed it. A CLO 3D export goes in, a compressed GLB comes out, and a
buyer scans a garment tag and turns the garment in 3D. **For a garment reference the
printed artwork IS the product** — "the 3D loads" is not success; look at the print.

🔴 **The repository is public (since 2026-09-10).** Commit code, tests and docs only: no
audits, supplier or factory data, D1 dumps, customer data, secrets or PDF link codes.
Why: on 2026-09-11 a public Actions log carried a presigned link to the whole database
(`.github/CLAUDE.md`). Before a CI step runs a CLI against production, ask what it prints.

## Where things are

```
apps/viewer           Public 3D viewer: React + <model-viewer>, Worker + Static Assets
apps/cms              Payload CMS, its API and the public website: Workers + D1 + R2
apps/shrink           Queue-consumer Worker driving a Container that runs the pipeline
tools/asset-pipeline  The GLB pipeline: merge / optimize / validate / diagnostics
packages/shared       Types + constants both sides must agree on
packages/ui           The shared "Paper & Ink" design system (tokens.css, base.css)
infra/apex-404        The Worker behind the private catalogue./profile. PDF links
```

Hosts (since 2026-09-28): `wear-run.com` (website; garment pages at
`/products/<product>/<colour>`, drawn by the viewer Worker), `cms.wear-run.help` (admin +
API), `media.wear-run.com` (models and posters for public pages; the admin uses the
same bucket's `media.wear-run.help`). `wear-run.help` and `viewer.wear-run.help` forward
for ever: printed QR tags carry them.

**The path a garment takes:** CLO export → CMS `RawUploads` → R2 **ingest** bucket →
queue → `apps/shrink` → Container runs `tools/asset-pipeline` → GLB + posters to R2
**media** → written back onto the product → the viewer reads
`GET /api/public/viewer/:product/:colourway`. The buckets are not interchangeable:
**ingest** expires after 14 days and is in no backup; **media** is mirrored by
`scripts/backup-r2.mjs` (with the two apex PDFs from `run-assets`). So keep the raw CLO
export locally — it is the only copy.

## Commands

`pnpm` below means `npx --yes pnpm@12.15.0`. **The pnpm note:** bare `pnpm` has measured
absent, present and present-but-broken on this Mac (`/opt/homebrew/bin/pnpm` can be a
dangling symlink), and a script that shells out to it fails far from the cause — exit
127 in an e2e `prepare.mjs` (both use the npx form since 2026-09-29) surfaced as
`Timed out waiting 120000ms from config.webServer`. A hook rewrites a bare `pnpm` in
your own commands; for a script, put a shim on `PATH` that execs
`npx --yes pnpm@12.15.0 "$@"`.

**Before a push run `node .claude/skills/gates/run-gates.mjs --quick` (8 s) and the browser test you are writing, nothing heavier** (owner, 30 Dec 2026): GitHub runs every gate below, in this order, and the Mac stays free. Its last lines name the one Mac-only test:

```bash
pnpm install --frozen-lockfile     # after every merge; the lockfile moves often
pnpm lint && pnpm typecheck        # biome check . --error-on-warnings --max-diagnostics=none; 5 workspaces (packages/ui is CSS only)
(cd apps/shrink/container && npm ci --no-audit --no-fund && npx tsc --noEmit)  # not a pnpm member
pnpm test:coverage                 # every suite + the measured coverage floors
bash scripts/test-alert-shell.sh && node scripts/check-docs-index.mjs  # alert branch; docs reachable
for t in .claude/hooks/*.test.mjs; do node "$t"; done   # the hook guards
pnpm seed:assets && pnpm build     # the gate that catches dependency breaks
node scripts/check-bundle-budget.mjs         # reads apps/viewer/dist: build first
pnpm --filter @run-apparel/cms exec opennextjs-cloudflare build && node scripts/check-cms-worker-size.mjs
pnpm eval:artwork && pnpm --filter @run-apparel/asset-pipeline test:browser  # artwork CI job; gates the deploy
node apps/cms/scripts/check-doc-visuals.mjs  # needs Chromium (CI artwork)
pnpm --filter @run-apparel/viewer test:e2e   # its own CI job; gates the deploy (~6 min here, 2026-10-24; 2,470 tests listed 2026-11-30)
```

Without `--quick` it runs these, stopping at the first failure, plus knip, actionlint, zizmor and shellcheck (SKIPPED loudly if not installed), `node --test scripts/*.test.mjs` and
`test:preload`/`test:routes`/`test:built-config`; `--list` names what it skips (the website's e2e).
One unit test: `pnpm --filter @run-apparel/<pkg> exec vitest run <file>`; one e2e spec:
`pnpm --filter @run-apparel/viewer exec playwright test <spec> --project=viewer`.

## How work is done here

- **Branch off `main`; never commit to it** (a hook refuses both). Commit messages are plain English,
  "Area — what changed" — e.g. *Viewer — retry a model download that stops sending*.
  Why: the owner is not a developer and reads the history.
- **Comments explain *why*, citing the incident.** Several traps are discoverable only
  from those comments. State a measurement rather than an adjective ("27.0 MB", not
  "large").
- **A test must be able to fail the way production fails.** Three production bugs hid
  behind green suites because the fixtures could not show them (no compression, no
  textures). If production compresses, seed compressed; if it prints, seed a print.
  Prove a check sees a defect you plant on purpose — a negative control, run both ways.
- **Judge the pipeline by the rendered print, never by file size.** A preset that
  protected artwork *less* once shipped as "Smallest file" (deleted 2026-08-05).
- 🔴 **Start the pipeline from the raw CLO export, every time.** A second pass over its
  own output silently drops artwork protection. A hook refuses it.
- 🟡 **A colourway slug is printed on physical QR tags**, so no automated process may
  change one, and **row order decides the default colourway**, so nothing may reorder
  rows.
- 🟡 **Read `cf-cache-status` off a GET, never a HEAD** — on this domain they hit
  different edge cache entries. After the shrink writes a model, fetch it with a plain
  GET before pointing a product at it.
- **Lint blocks** node builtins in Worker code (`packages/shared/src`, `apps/shrink/src`,
  `apps/viewer/src`, `apps/viewer/worker`) and imports between apps (`biome.jsonc` →
  `noRestrictedImports`). Test files are exempt; `apps/shrink/container/` is plain Node.
- 🟡 **CodeQL (Extended) blocks a merge on new alerts.** Strip markup with `scripts/strip-until-stable.mjs`
  and escape text for a RegExp with `apps/cms/regexEscape.mjs`; a one-pass `replace` or a home-made escape raises one.
- **Look for the decision before re-deciding.** Settled calls live in `docs/DECISION-*.md`,
  `docs/DECISIONS-BETA-WEBSITE.md` and `.agents/skills/`. On 2026-08-15 a session
  re-researched Tailwind while `.agents/skills/pick-ui-library/SKILL.md` had already
  picked `base-ui`. Two of the seven `.agents` skills are `disable-model-invocation:
  true` and never appear in the skill list, so grep `.agents/` too.
- **Cloudflare API writes:** put the JSON body in a file and `curl … -d @file`; the
  auto-mode classifier refuses the same request with inline JSON.

## Guards that run on their own

These hooks (wired in `.claude/settings.json`, each with a test) hold even when a rule
is missed:

| Hook in `.claude/hooks/` | What it does |
|---|---|
| `guard-bare-pnpm.mjs`, `guard-pipeline-input.mjs`, `guard-main-branch.mjs`, `guard-coverage-floor.mjs`, `guard-live-form.mjs` | Rewrite a bare `pnpm` to the `npx` form; refuse the pipeline on its own output, a commit or push on `main`, an edit that lowers a coverage floor, and a post to the live contact or careers form (every post emails the team; never fill it in a browser either — test on localhost:4174) |
| `format-edited-file.mjs`, `check-doc-citations.mjs` | After each edit: Biome formats the file; a Markdown edit re-checks citations |
| `explain-failure.mjs`, `note-piped-test.mjs` | Names the real cause when an error blames the wrong thing; says when a test piped into `grep` or `tail` hides its exit code |
| `note-compaction.mjs`, `recall-nested-instructions.mjs` | After `/compact`, name the instruction files no longer loaded |
| `log-instructions-loaded.mjs` | Logs which instruction file loaded, when and why |

## Where the other rules live

Only this file loads in every session. The rest load when Claude reads a matching file:
the Read, Write or Edit tool, or a plain `cat`, `head`, `tail`, `sed -n 'X,Yp'` or `grep`
of one file. A pipe or a redirect (`… | head`, `> out`) makes it not count, so in a
Bash-first session read the matching file on its own before changing anything
(Anthropic's memory and tools-reference pages, read 2026-10-23). After `/compact` only
this file comes back; a hook names the others.

- **The viewer's 34 traps are in four `viewer-*` path rules** (table below);
  `apps/viewer/CLAUDE.md` indexes them and keeps what every viewer session needs.
- **The pipeline's 26 traps are in three `pipeline-*` path rules** (table below); read
  `tools/asset-pipeline/CLAUDE.md` before changing any preset, threshold or export setting.
- **Fifteen more traps live in `apps/cms/CLAUDE.md`** — Payload and its gotchas; the
  website and scripted product writes are in `cms-*` path rules.
- **Seventeen more traps live in `.github/CLAUDE.md`** — workflows, the ruleset, and
  reading CI.

Path rules in `.claude/rules/`:

| Rule | Loads when you open |
|---|---|
| `viewer-headers.md`, `viewer-model-viewer.md`, `viewer-layout.md`, `viewer-bundling.md` | the viewer's matching files — table in `apps/viewer/CLAUDE.md` |
| `pipeline-materials.md`, `pipeline-geometry.md`, `pipeline-evals.md` | the pipeline's matching files and `packages/shared/src/shrink.ts` — table in `tools/asset-pipeline/CLAUDE.md` |
| `cms-site.md` | the website's pages, `components/site/`, the CMS `e2e/` |
| `cms-scripted-writes.md` | `scripts/`, `apps/cms/scripts/`, `apps/shrink/src/cms.ts` |
| `cms-media-deletion.md` | `apps/shrink/src/cms.ts`, `scripts/find-orphan-media.mjs`, CMS collections |
| `d1-migrations.md` | migrations, the migration replay, the D1 backup scripts (and reading production D1) |
| `products-and-colours.md` | `Products.ts`, colourway fields, colour naming |
| `shrink-container.md` | anything in `apps/shrink/`, the pipeline's `package.json` |
| `dependencies.md` | any `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` |
| `tests-and-fixtures.md` | test files, `e2e/`, Playwright and Vitest configs |
| `docs-and-instructions.md` | any `CLAUDE.md`, `AGENTS.md`, `docs/`, rules, skills |
| `deploy-and-live-checks.md` | smoke scripts, probes, `wrangler.jsonc`, deploy and check-live skills |
| `apex-and-private-pdfs.md` | `infra/`, the CMS Worker entry and its `wrangler.jsonc` |

Longer reading: `docs/README.md` (every document), `docs/RUNBOOK.md` (operations),
`docs/HARDENING-LOG.md` (why things are built the way they are).

## Deploying

A merge to `main` backs up D1, applies migrations, then deploys the apex Worker, the CMS
and the viewer, plus the shrink when `apps/shrink` changed; a docs-or-tests-only merge deploys
nothing. To undo one, `wrangler rollback` or Deployments → Rollback restores a recent version.

- 🟡 **Check `git config user.email` before the first commit.** An unset one makes the
  commit unattributed, and `main`'s ruleset then blocks the merge.
- 🟡 **Before a merge that touches the CMS or a migration, take a D1 backup and capture
  `GET /api/public/viewer/rxps/wine`.** That before/after diff caught the last data-loss
  incident when the migration logs said success. `.claude/skills/deploy-preflight/`
  walks it; `docs/BACKUP-RESTORE.md` has the detail.
- 🟡 **Group small finished changes into one release** (owner, 25 Dec 2026). Each website release redraws every page, about 0.25M ms of CPU; 127 releases in 15 days caused most of the Cloudflare extra. Keep a session's group 1 and 2 work on its one
  branch and open the pull request when that work is finished, not after each change. Auto-fix and auto-merge stay on. One pull request at a time: if another is still running, wait for it (on 28 Dec one job waited 22 min for a machine). Release at once for a live fault, a security fix, or anything Hateem wants live now. Group 3 stays in its own draft.
- 🔴 **Push once, then wait, and judge a run by its `conclusion`.** A second push cancels a pull
  request's running CI, and `gh run watch --exit-status` returns 1 for `cancelled` exactly as for
  `failure`: `gh run view <id> --json conclusion -q .conclusion`.
- 🟡 **The live product is `rxps`** (it was `n001` until 2026-08-15). Before changing a product identity field (`slug`,
  `productCode`), grep `scripts/smoke-*.mjs` and `ci.yml` for it — renames have broken the post-deploy gates twice.
- 🔴 **Each PDF link code is a Worker secret: never commit, log or print one.** The rest
  of `wear-run.com` (all but the apex, `www.` and `media.`), `mta-sts.wear-run.help` and the
  `/map` + `/meeting` redirects belong to the owner's email-signature project: never list or
  delete one.

## Keeping this file useful

Put a rule here only if every session needs it; otherwise put it where it applies (a
nested `CLAUDE.md`, a path rule, a skill or `docs/`). `docs/CLAUDE-MD-MAINTENANCE.md`
explains the limits and how loading works.
