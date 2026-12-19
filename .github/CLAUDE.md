# CLAUDE.md — .github

🔴 = stops here, do not proceed. 🟡 = read before acting. 🟢 = context.

Loads when you touch `.github/`. Every workflow change is gated by
`apps/cms/src/workflowHardening.test.ts` — twenty-three rules, twenty-one with their own
negative control (counted 2026-12-18), so a failure names the file and line. Run it alongside
`apps/cms/src/toolVersions.test.ts` before pushing a workflow edit:

```bash
npx --yes pnpm@12.15.0 --filter @run-apparel/cms exec vitest run src/workflowHardening.test.ts src/toolVersions.test.ts
```

Where a trap below says "full text in the log", its history and measurements were moved word for
word on 2026-12-03 to `docs/HARDENING-LOG.md` ("More CI history moved out of `.github/CLAUDE.md`").

## Traps

- **🟡 The `secrets` job runs the MIT gitleaks binary, not `gitleaks/gitleaks-action`. Do not
  "restore" the Action.** The Action is **paid for organisations**, and unlicensed it went green
  having scanned almost nothing: run 32140573361 *"1 commits scanned. scanned ~60 bytes"*, run
  32506101672 (2026-08-21) `0 commits scanned.`. There is no `--log-opts` now, so the full history
  is scanned every run against `.gitleaks.toml`. **A fix to one of two copies of a gate is only half
  a fix: grep the other.** `deploy-shrink.yml` kept the Action for three months after `ci.yml`
  dropped it, until its deploy moved into ci.yml as the `deploy-shrink` job (2026-09-29). Full text
  in the log.
- **🟢 No workflow runs `apt` or `playwright install-deps`: the browser jobs run in the
  `mcr.microsoft.com/playwright` image** (its tag must equal `@playwright/test`'s version;
  `workflowHardening.test.ts` enforces it), which ships the browsers and their system libraries. Do
  not add an `apt-get` or an `install-deps` step to a workflow: on 2026-08-18 a degraded Ubuntu
  mirror made a normally 24-second install consume whole job budgets, and raising one job's ceiling
  only moved which job absorbed the outage. The runs and timings are in `docs/HARDENING-LOG.md` ("CI
  history moved out of `.github/CLAUDE.md`").
- **🟡 `main` is guarded by ruleset `22763709` — read 2026-09-11: no deletion or
  force-push, a PR with 0 approvals, `code_scanning`, no bypass actors, and six
  required checks (listed below).** Full text in the log; it began as org ruleset `21016174`
  (with `sha_pinning_required: true`), deleted with the org on 2026-09-02, and was recreated here on
  2026-09-10. 🟡 **A PR no longer has to be up to date with `main` before it merges (owner,
  2026-11-27):** a behind PR merges untested against the newest `main`, which then runs the browser
  tests itself (`scripts/ci-already-tested.mjs` finds the files differ), so a clash shows there,
  before the deploy. 🟡 **Kept on purpose, re-decided by the owner on 2026-11-30 (audit INF-08).**
  Do not set `strict_required_status_checks_policy` back to true without asking him; re-read the
  numbers first: `gh run list --workflow=ci.yml --branch main --event push --limit 100 --json conclusion,createdAt`.
  Secret-scanning validity checks and generic patterns are not on this plan (2026-10-25: a PATCH
  answered 200 and stored `disabled`).
  🟡 **A 40-hex SHA can still be the wrong object, and the hardening test cannot see it.** For an
  annotated tag, `gh api /repos/O/R/git/ref/tags/vX` returns the **tag object's** SHA
  (`"type": "tag"`); Actions resolves `uses: repo@<sha>` only against a commit, so the run fails
  with the action not found. zizmor's online audits (exceptions in `.github/zizmor.yml`) were not
  proven to catch it, so dereference by hand before pinning, and verify:
  ```bash
  gh api /repos/OWNER/REPO/commits/vX.Y.Z --jq .sha        # always the commit
  gh api /repos/OWNER/REPO/git/commits/<sha> --jq .sha      # 404 => not a commit
  ```
  🟡 **Why exact commits matter: on 2026-03-19 attackers force-pushed 76 of 77
  `aquasecurity/trivy-action` tags (CVE-2026-33634).** 🟡 Since 2026-11-04 the action does not
  install Trivy (`get.trivy.dev` stopped resolving): `ci.yml` and `security-scans.yml` install it
  from the GitHub release with pinned SHA-256s and pass `skip-setup-trivy: 'true'`. Bump
  `TRIVY_VERSION` and both hashes in both files; `apps/cms/src/toolVersions.test.ts` fails if they
  differ. Never Trivy v0.69.4, the malicious release. 🟡 `security-scans.yml` publishes Scorecard,
  which forbids workflow/job-level `env` or `defaults`, containers, write permissions at the
  workflow level, and any action in its job beyond checkout, upload-artifact, upload-sarif,
  scorecard-action and harden-runner — break one and the publish fails.
  🟡 **By owner decision (2026-09-03) the repo stays on Free; it is public since 2026-09-09**, so
  `actions/dependency-review-action` (gated `github.event.repository.private == false`) runs, and
  both backup artifacts are age-encrypted before upload: any signed-in account can download a public
  repository's artifacts (`apps/cms/src/publicRepoGuards.test.ts` fails on a plaintext one). The
  repository's retention setting (90 days) caps every `retention-days`.
  🟡 **The required-checks list is a second copy of `deploy.needs`, and one command prints it:**
  ```bash
  gh api repos/hateem2121/RUN-APPAREL-W.D/rulesets \
    --jq '.[].id'   # then: gh api repos/hateem2121/RUN-APPAREL-W.D/rulesets/<id> \
    --jq '[.rules[]|select(.type=="required_status_checks").parameters.required_status_checks[].context]'
  ```
  `.github/workflows/required-checks.yml` compares the two on `main`, daily and after every `ci.yml`
  change (`scripts/check-required-checks.mjs`; it never gates a pull request). It holds 🟡 **six**
  checks (read 2026-09-24): `verify`, `e2e`, `audit`, `secrets`, `artwork` (integration 15368) and
  **`Socket Security: Pull Request Alerts`** (156372) — never *Project Report*. 🟡 **A red
  `github-advanced-security` check is not ours** (GitHub's *AI findings* preview,
  `CAPIError: 400 The requested model is not supported`; switched off 2026-09-11 under Settings →
  Advanced Security). `needs:` stops the deploy; this list stops the merge. Split or rename a
  gating job and you must edit both, or a red gate silently stops blocking
  (`apps/cms/src/workflowHardening.test.ts` covers the `needs:` half only). The `e2e` job over the
  `e2e-shard` matrix fails unless `needs.e2e-shard.result == 'success'`: without it a failed shard
  skips `e2e`, and a skipped required check counts as passed. 🟡 Order matters here too: add a check
  to this list only after a workflow exists on `main` that produces it, or every PR blocks forever
  waiting on a check that never runs. 🟡 One filled seat cannot approve its own PR, hence
  `required_approving_review_count: 0`, with the status checks as the gate and no bypass actors, so a
  direct push to `main` is refused. 🟡 Order matters: setting `production` to protected-branches-only
  *before* `main` is protected blocks every deploy. Create the ruleset first.
  🟡 **Since 2026-11-07 (owner's yes) the `production` environment lets only `main` use its
  six secrets** — a custom deployment-branch policy naming `main`, proved both ways (runs
  42344834070 and 42344944030); a job declaring it on another branch fails before any step runs.
  Read it: `gh api repos/hateem2121/RUN-APPAREL-W.D/environments/production/deployment-branch-policies`.
  Undo: Settings → Environments → production → Deployment branches → No restriction.
  🟡 **Since 2026-12-09 (owner's yes, canary only) an Actions policy, "canary B — planted-fault",
  limits who and what may start `planted-fault.yml`** (actors: the owner, `dependabot[bot]`,
  `github-actions[bot]`; event: `pull_request`). `ci.yml` has no policy yet. A refused run ends
  `startup_failure` with 0 jobs and no check, so do not read it as a test failure. Evidence, the
  bodies and the undo are in `docs/DECISION-ACTIONS-POLICIES.md`; list it with
  `gh api -H "X-GitHub-Api-Version: 2026-03-10" repos/hateem2121/RUN-APPAREL-W.D/actions/policies`.
- **Editing a workflow? `apps/cms/src/workflowHardening.test.ts` gates it — twenty-three rules, twenty-one
  with their own negative control (parsing workflows and `actions.lock` with a YAML AST).** Every workflow declares a top-level `permissions:` block that
  includes `contents` (a block **replaces** the defaults: omitting `contents: read` is how
  `uptime.yml` died silently for 23 hours) and never grants `id-token: write` or
  `attestations: write` at top level; every `uses:` names a full version tag the lockfile
  records in both `dependencies` and that workflow's own `workflows` list, a 40-hex SHA with a
  `# vX.Y.Z` comment, a local `./` path, or a `docker://` ref pinned with a 64-hex `@sha256:`
  digest; every `actions/checkout` step sets `persist-credentials: false` (regardless of key
  order, including named steps); no `run:` scalar interpolates `${{ github.event.* }}`,
  `${{ github.head_ref }}`, `${{ github.ref_name }}`, `${{ inputs.* }}` or `${{ secrets.* }}`
  (including inside `#` comment lines) — carry it in `env:` and test `"$VAR"`; every
  `pnpm <script>` a workflow invokes exists; every job declares `timeout-minutes` (without it a hang
  runs to the 6-hour default); no `pull_request_target`; every `runs-on` names a fixed image, never
  a `*-latest` label (`ubuntu-26.04` since 2026-09-29, listed in `.github/actionlint.yaml`); a
  Playwright `container: image:` tag equals the declared `@playwright/test` version, carries a
  `@sha256:` digest, and sets `container.options` with `--ipc=host` or `--shm-size=`; every job that can host it starts with the Harden-Runner network guard (it
  cannot run in a `container:` job); every job is in `deploy.needs` unless it is on the written
  non-gating allow-list; no key nests under a key that already has a value; every workflow
  `heartbeat.yml` watches exists and parses; `DEPLOY_MESSAGE` has no space; the vulnerability audit
  retries only on the network signature, within its job's timeout; every step that downloads a
  binary (`curl -o`/`--output`/`-O`/`--remote-name`, shell redirects to a file other than
  `/dev/null`, piped `curl | tar`/`sh`, or `wget`) verifies a pinned 64-hex SHA-256 digest with
  `sha256sum -c`/`--check` before extracting or executing it (HTTP readiness probes discarding
  output to `/dev/null` remain excluded); every `actions/upload-artifact` step sets `overwrite: true` or includes
  `${{ github.run_attempt }}` in `name:` so job re-runs never fail with a `409 Conflict`; and 🟡 a job
  that reads a secret
  in its `env:` or a step's `env:`/`with:` declares `environment: production` — every secret lives
  only there, so a job without it gets an empty string and still goes green — and every
  non-container job declaring `environment: production` runs Harden-Runner with
  `egress-policy: block` and at least one host in `allowed-endpoints`. A failure names the file and
  line. Full text in the log. 🟡 **Harden-Runner blocks** on all six production jobs: ci.yml's `deploy` (since 2026-11-07, owner; the 26-host allow-list; the step's
  comment says how to back it out), `r2-budget` and `diagnostics-digest` (2026-11-13),
  `nightly-backup` (2026-11-30), and `private-links` and `deploy-shrink` (2026-12-15), each with
  an explicit `allowed-endpoints: >-` list (diagnostics-digest also lists `catalogue.` and
  `profile.wear-run.com` since 2026-12-10, added by hand for the zone probe's robots.txt reads,
  and `zoneSettingsProbe.test.ts` keeps them there). Block mode stopped a deploy once (2026-11-23,
  #458), so a new connection needs its host listed. Every non-production job stays in watch mode.
  `tool-versions.yml` watches the tools `verify` downloads by version weekly, because Dependabot
  cannot see an `env:` pin. 🟡 **Since 2026-11-07 (owner) every workflow runs from GitHub's workflow
  lockfile**, `.github/workflows/actions.lock`. Change an action and re-run `gh actions-lock`, or
  GitHub refuses the run outright (HTTP 422 at dispatch, or "repository identity has changed" at Set
  up job). `verify` runs `gh actions-lock --verify`, judged by `scripts/check-actions-lock.mjs`, so
  GitHub not answering fails as "not checked", never as a pass. 🟡 **Output release attestation
  (since 2026-12-15):** `deploy` hashes all five built Worker bundles into a non-secret
  `release-digests.json` artifact via `scripts/release-digests.mjs`, `deploy-shrink` records the
  deployed shrink container digest into `shrink-digest.json`, and the isolated, secret-free
  `attest-release` job (no `environment: production`, no production secrets; listed in `NON_GATING`
  in `apps/cms/src/workflowHardening.test.ts`) runs on `refs/heads/main` with job-level
  `id-token: write` and `attestations: write` to publish SLSA v1 provenance
  (`actions/attest-build-provenance`) and CycloneDX SBOM (`actions/attest` binding `sbom.cdx.json`
  to the five Worker bundle digests in `workers.sha256`, and `shrink-sbom.cdx.json` to the deployed
  shrink container digest when `deploy-shrink` succeeds) attestations. Neither `deploy` nor
  `deploy-shrink` ever receives `id-token: write` or `attestations: write`, and
  `apps/cms/src/workflowHardening.test.ts` enforces that rule with a negative control. Verify any
  attested Worker or container build provenance digest with
  `gh attestation verify --digest sha256:<hex> -R hateem2121/RUN-APPAREL-W.D`, or verify a Worker's
  or shrink container's CycloneDX SBOM attestation with
  `gh attestation verify --digest sha256:<hex> --predicate-type https://cyclonedx.org/bom -R hateem2121/RUN-APPAREL-W.D`.
  🟡 **Local vulnerability audit and SBOM commands** (matching `ci.yml`'s `audit` job, covering both
  the pnpm workspace and the two standalone shrink container npm lockfiles):
  ```bash
  npx --yes pnpm@12.15.0 exec audit-ci --config audit-ci.jsonc
  npx --yes pnpm@12.15.0 exec audit-ci --config audit-ci.jsonc --directory tools/asset-pipeline --package-manager npm --skip-dev
  npx --yes pnpm@12.15.0 exec audit-ci --config audit-ci.jsonc --directory apps/shrink/container --package-manager npm
  node scripts/sbom.mjs sbom.cdx.json   # writes sbom.cdx.json + shrink-sbom.cdx.json and runs the licence gate
  ```
  🟢 `actions-changelog.yml` opens one
  issue a week for new Actions changelog entries (`scripts/check-actions-changelog.mjs`); close it
  with what each entry means here. 🟢 `platform-changelog.yml` (Fridays, since 2026-12-09) is the same
  for Cloudflare's changelog (its products are `CLOUDFLARE_CATEGORIES` in
  `scripts/check-platform-changelog.mjs`; a product with no category of its own is filed under another,
  e.g. Static Assets under Workers) and Google Search Central's documentation updates and blog. 🟡 Google's
  documentation feed gives every entry of a month one link, so those entries are keyed by `guid` (printed in
  a code span); a feed that does not answer fails the run, and `heartbeat.yml` watches it. 🟡 The price, accepted: Scorecard's Pinned-Dependencies does not
  read the lockfile (measured 2 against 9 with SHA pins). 🟡 A `run:` step that goes through
  `pnpm --filter <pkg> exec …` executes with its cwd in that package, so anchor repo-relative paths
  on `$GITHUB_WORKSPACE` (nightly-backup's R2 copy failed every night from 2026-09-01 while
  everything else passed).
- **🟡 A 403 or 429 from a runner is *inconclusive*, never a failed assertion — but Bot Fight
  Mode is no longer the explanation.** Free-plan Bot Fight Mode did 403 datacenter traffic in July
  and early August 2026: it forced the `cms.wear-run.help` API cutover to be rolled back within the
  hour, and it failed a deploy through a post-deploy check that treated the 403 as "no model".
  `docs/RUNBOOK.md` records it switched **off** on 2026-08-06 (read through the zone's
  `bot_management` endpoint), and the owner read it off on both zones in the dashboard on
  2026-12-09, with AI Labyrinth off too. ✅ **Re-tested from runners 2026-12-09:** the log of every
  uptime run from 2026-11-11 to 2026-12-08 (53 runs: 45 success, 7 failure, 1 cancelled) holds no
  403 or 429 line outside the script text it echoes, and the 7 failures were a header assertion
  and a beacon check, not a 403. A run started by hand that day (48259053305, 08:14–08:16 UTC)
  got `cms.wear-run.help` health 200, the viewer 200 and 51 model checks OK, with no 403 or 429.
  So a 403 today is **not** known to be Bot Fight Mode: a WAF custom rule, the login rate limit or
  an AI-bot rule could still send one, and the probes' wording says "cause not established".
  Keep the inconclusive handling (listed in the 2026-12-09 entry of `docs/HARDENING-LOG.md`).
  🟡 Not checked: runs before 2026-11-11, and when Bot Fight Mode was last on.
  And use `HEAD`: a `GET` on the model is **1.9-8.2 MB** per garment (measured 2026-09-05; it was
  ~27 MB before the 2026-09-03 re-exports), pointless weight on a job that ran every 15 minutes then
  (every 6 hours since 2026-09-29). (It is not an R2 bill: R2 egress is free, re-read on its pricing
  page 2026-09-25.)
- **🟡 A red `secrets` job can mean gitleaks never downloaded.** Run 33264929752, 2026-08-29: the
  release CDN answered **504**, and the PR showed `secrets: fail` on a branch with no secret in it;
  on 2026-11-08 the same 504s skipped a whole nightly D1 backup. A failed fetch and a failed scan
  must never look the same. Both copies now retry (`--retry 5 --retry-delay 3 --retry-all-errors`)
  and download to a file before extracting. Full text in the log.
  🟡 **Read the count, not the colour.** A healthy run says
  `435 commits scanned. scanned ~6684770 bytes`; since 2026-11-27 (#507) the job fails when the
  count is under 90% of the non-merge commits git counts, or when there is no count at all.
- **🟡 `timeout-minutes` kills the step's shell, not the `apt-get` that step started.** The child
  survives as an orphan, keeps installing, and keeps holding `/var/lib/dpkg/lock-frontend`, so the
  next step runs against a half-unpacked system: all 23 viewer-webkit tests died on
  `libevent-2.1.so.7: cannot open shared object file` while all 119 chromium/firefox tests passed,
  which reads as a WebKit regression and is not one. A retry races the orphan and exits 100 in five
  seconds; waiting longer does not rescue a degraded mirror; and a wait loop's budget must stay
  strictly below the step's own `timeout-minutes`. No workflow runs `apt` since 2026-08-30; the runs
  and timings are in `docs/HARDENING-LOG.md` (same section).
- **🟡 An unparseable workflow is not a failed check — CI goes green.** Found 2026-08-30 in PR #50: a
  key nested under a scalar made GitHub produce a run named after the **file path** with **no jobs**
  and `conclusion: failure`, which is not a pull-request check, so all twelve checks passed. The
  parse guard in `apps/cms/src/workflowHardening.test.ts` now catches it (Biome does not lint YAML).
  Full text in the log. 🟡 After any workflow edit, look for a run named after the path:
  `gh run list --limit 5 --json name,conclusion`
- **🟡 GitHub's scheduled runs are 19–90 minutes late — measured, n=11, every one.** So a `cron:`
  here is a queue position, not a deadline; a watchdog wrong every cycle trains you to ignore the
  one alert that matters. Some runs never happen, so the gap between check-ins is the number that
  matters: worst **818 min (13.6 h)** on 2026-08-30, **1,698 min (28.3 h)** on 2026-12-03 (Sentry
  issue VIEWER-4: 39 false alarms). Since then (owner) Sentry expects a `heartbeat.yml` check-in
  once a day with a 12-hour margin; `apps/cms/src/heartbeatMonitor.test.ts` fails if the window is
  not wider than that gap. UptimeRobot watches uptime itself every 5 minutes. Full text in the log.
  Re-measure the gap, not the delay: `gh run list --workflow=heartbeat.yml --limit 80 --json createdAt,event`
- **The Sentry cron monitor's config lives in `heartbeat.yml`, not in the dashboard.** The check-in
  POSTs a `monitor_config` body and Sentry upserts it, so the schedule and the margin sit beside the
  `cron:` they have to agree with, and a hand-edit in Sentry's UI is corrected on the next ping
  instead of silently outliving the repo. `apps/cms/src/heartbeatMonitor.test.ts` fails if the two
  ever disagree, with a negative control proving it can. The check-in URL is `vars.SENTRY_CRON_URL`
  and is not a secret — it is the same public ingest key already shipped to every browser in
  `VITE_SENTRY_DSN`.
- **🟢 A code-scanning dismissal request is not a dismissal — someone must approve it.** Two requests
  sat `status: pending` from 2026-08-19 to 2026-08-31 with a good justification, and both alerts
  stayed `open` the whole time. Delegated dismissal splits the two, and only the filing half had
  been done. The same account that raised them can approve them:
  `gh api -X PATCH /repos/O/R/dismissal-requests/code-scanning/<n> -f status=approve -f message=…`
  (`approve`/`deny`, and `message` is required — a 422 names the legal values). 🟢 **Alerts carry two
  severities and the ruleset has two thresholds.** `rule.severity` is warning/error and is judged by
  `alerts_threshold`; `rule.security_severity_level` is low…critical and is judged by
  `security_alerts_threshold`. A "medium" alert can be a `warning`, and neither number alone tells
  you whether a merge is blocked.
- **🟡 Read a check's name off a PR head commit, never a merge commit.** A merge commit carries fewer
  check runs: `Socket Security: Pull Request Alerts` appears only on the head, and reading the merge
  commit nearly made every PR wait forever on a name Socket never posts. Confirm across several PR
  HEADs before adding a name to the required-checks list. 🟡 **Reading a red PR run (PR #60,
  2026-09-03):** `gh pr checks` reports a job cancelled by a second push as `fail`; read conclusions
  from `gh run view <id> --json jobs`. The runner is 2–3× slower than the Mac, so a test over ~2 s
  here can trip vitest's 5 s default there, and a bound measured on software WebGL needs seconds.
  For a fresh advisory, the fix is the override floor + `pnpm install --no-frozen-lockfile`
  (audit-ci.jsonc records why), and CI's "Vulnerable advisories are:" list is the one to read, not
  `pnpm audit`'s. 🟡 **CodeQL parses any file named `action.yml`, wherever it sits:** rename a
  fixture that holds a defect on purpose (`action.yml.fixture`) rather than dismissing an alert that
  will come back. 🟡 **Default setup scans `actions`, `javascript-typescript` and `python` at the
  Extended suite** (owner, since 2026-10-01). Its check fails only on new alerts in code the PR
  changed, and editing code inside an old alert's data flow makes that alert count as new: fix at
  the root. Undo: `PATCH …/code-scanning/default-setup` with `languages:["actions"]`. 🟡 `verify`
  runs Knip and it blocks (`pnpm exec knip`, since 2026-10-25): an unused file, export or package
  fails the PR. Every ignore and entry in `knip.jsonc` says why; a new hand-run script fails it
  until listed there with who runs it. 🟡 **`cache-mode` is set on every workflow except
  `security-scans.yml`** (`none`; `read` for android-chrome and lighthouse-live; `write` for
  voiceover so it saves its own macOS pnpm cache, and in ci.yml `write` only on verify, e2e,
  audit and lighthouse). `.github/actionlint.yaml` ignores
  exactly `unexpected key "cache-mode"`; drop the ignore once actionlint knows the key. Scorecard
  rejects any actionlint warning in the file that publishes, so security-scans.yml must never get
  the key. setup-node caches automatically only for npm, so only an explicit `cache: pnpm` uses a
  cache here. Full text in the log.
- **🟡 CI's WebKit reports a stale computed style, and no write beats it.** 2026-09-05: after
  Playwright's `addStyleTag` changes `html { font-size }` the engine never recomputes, and seven
  mechanisms (an `!important` inline style included) all read the previous value; macOS WebKit,
  Chromium and Firefox all recompute. **Confirm a test's setup took effect before asserting on it**
  — six CI rounds went into fixing a page that was never broken. The specs now `test.skip()` with
  the measured numbers when the precondition demonstrably did not apply. Full text in the log.
- **🟡 `gh run rerun --failed` can cancel itself on this workflow, and reports `cancelled` rather
  than an error.** Measured 2026-09-07: a re-run joins its parent run's concurrency group, and
  `ci.yml` cancels in progress on every branch except `main`, so the conclusion flips from `failure`
  to `cancelled` and the original failure vanishes from `gh run list`. Not every time (2026-09-18,
  run 35311293630 succeeded): try it first, then read the run's `conclusion`. Only if it comes back
  `cancelled`, push an empty commit and read the fresh run — confirm nothing is in flight first,
  because a push during a run cancels that one too (root `CLAUDE.md`). Full text in the log.
- **`DEPLOY_ENABLED=false` pauses thirteen workflows, not just deploys:** `ci`'s two deploy jobs
  (`deploy`, and `deploy-shrink` since it moved into ci.yml on 2026-09-29), `nightly-backup`,
  `uptime`, `heartbeat`, `diagnostics-digest`, `perf-watch`, `lighthouse-live` (added 2026-09-16),
  `link-crawl` (added 2026-09-23), `r2-budget` (missing from this list until 2026-09-29),
  `private-links` (#527, 2026-11-30), `fault-drill` (missing from this list until 2026-12-01),
  `live-model-textures` (2026-12-01) and `indexnow-cms` (2026-12-10: the only sender of CMS saves
  to IndexNow). Off means no backups and no monitoring — measured 2026-09-10,
  after the switch had been off since the public re-creation. Re-count with
  `grep -l 'vars.DEPLOY_ENABLED' .github/workflows/*.yml` — and discount `required-checks.yml`,
  `security-scans.yml` and `refresh-skills.yml`, which name it only in a comment saying they are not
  gated by it (counted on 2026-12-10 by stripping comment lines first: thirteen files name it outside
  a comment).
- **🔴 On a public repo every Actions log is public, and `wrangler d1 export` prints a one-hour
  download link to the whole database.** 2026-09-11, the first nightly-backup run here: its log
  carried a presigned R2 URL to the unencrypted dump (password hashes, API keys, customer
  inquiries), readable by anyone who opened the run. The deploy's pre-migration backup was cancelled
  before it could print a second. `scripts/backup-d1.mjs` now captures wrangler's output and prints
  it through `redactPresignedUrls`, and `apps/cms/src/backupD1Redaction.test.ts` runs it against a
  fake runner that prints a real-shaped link. Before any step runs a CLI against production, ask
  what it prints.
- **🟡 A pull request opened with `GITHUB_TOKEN` waits for a person to start its checks.** GitHub's
  docs ("Triggering a workflow", read 2026-10-03): its `pull_request` runs start in an
  **approval-required** state. `refresh-skills.yml` opens its weekly PR this way, and its body tells
  the owner to read the diff, then press **Approve workflows to run** in the merge box (or
  `gh api -X POST repos/hateem2121/RUN-APPAREL-W.D/actions/runs/<id>/approve`); a run the robot
  dispatches itself does not count (measured on #123, 2026-10-03). If a robot PR is still blocked
  once its checks pass, approve the PR. Opening the PR at all needs *Allow GitHub Actions to create
  and approve pull requests* (on since 2026-10-03, owner decision). Full text in the log.
