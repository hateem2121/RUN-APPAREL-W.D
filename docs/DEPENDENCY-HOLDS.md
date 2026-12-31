# Dependency holds — the full history

**In plain words:** The few outside packages we keep on an older version on purpose, and why.

Moved out of the root `CLAUDE.md` on 2026-08-29, when that file needed room under the
39,000-character gate. **The live rule stayed in `CLAUDE.md` → Traps.** What is here is
the evidence: every re-measurement, the bisect, and why the hold is as wide as it is.

Read this before changing the hold, and re-run the two steps at the bottom rather than
trusting the dates.

---

## HELD 2026-11-24 — `motion` stays at 14.12.0: 14.14.0 puts the viewer's scripts over their budget

**What happened.** Dependabot's PR #466 moved six packages at once, `motion` 14.12.0 → 14.14.0
among them, and its `verify` job failed the bundle weight gate
(`scripts/check-bundle-budget.mjs`, run 45231763629): script 496.7 KB against a budget of
496.1 KB, over by 619 bytes.

**Which package — measured 2026-11-24** by building the viewer four ways on this Mac, with the
other four updates in place each time:

| `motion` | `@sentry/browser` | script, gzip |
|---|---|---|
| 14.14.0 | 11.13.0 | 494.7 KB |
| 14.12.0 | 11.13.0 | 493.7 KB |
| 14.14.0 | 11.12.0 | 494.7 KB |
| 14.12.0 | 11.12.0 | 493.7 KB |

So the Sentry update weighs nothing and `motion` is the whole difference: its chunk goes from
45,723 to 46,821 bytes gzipped (+1,098; 138,214 to 141,047 raw). This Mac reads the same files
about 2 KB lighter than CI does (494.7 KB here against CI's 496.7 KB), so the gate passes locally
with the new `motion` and fails in CI: judge it on CI's figure.

**The decision (owner, 24 Nov 2026):** find the package that breaks the budget and hold only that
one. On 18 Nov 2026 the same package's 14.9.0 → 14.11.1 (+1,518 bytes) was taken by raising the
budget instead; this time the budget stays where it is.

**The hold.** `apps/viewer/package.json` keeps `motion` at 14.12.0, and `.github/dependabot.yml`
ignores 14.13.0 and 14.14.0 only, so the next release opens its own pull request.

**What releases it.** A `motion` release whose chunk fits: build the viewer with it and run
`node scripts/check-bundle-budget.mjs --report`, then compare the pull request's own CI figure
with the budget, since CI reads heavier. Or an owner's yes to raise the script budget again.
Not measured: what in 14.13.0 or 14.14.0 added the bytes, and whether 14.13.0 alone would fit.

---

## RELEASED 2026-12-15 — `@playwright/test` (held at 1.64.1 from 2026-11-18: Playwright's Firefox 159 crashed two viewer tests)

**Released by #793 (1.65.2).** The browser was not fixed; the two tests stopped asking it for what
crashed it. `apps/viewer/e2e/a11y.spec.ts` reloads between the role check and the axe scan, and
`apps/viewer/e2e/related.spec.ts` finds the cards by class after checking the landmark's name; both
say why beside the line. 1.66.0 followed on 2026-12-22, with the image tag and digest. The rest of
this section is the history of the hold.

**What happened.** Dependabot's PR #416 moved `@playwright/test` 1.64.1 → 1.65.0. That also moves
the browsers it drives: Firefox 157.0 (revision 1555) → 159.0 (revision 1572), Chromium 156 → 158.
The full local gates on the combined update ended with 2,217 tests passed and 3 failed:

- `perfBudgets.spec.ts:250`, total blocking time 380 ms against a 300 ms ceiling. A load artefact:
  run alone it passes, at 84 ms.
- `a11y.spec.ts:198` ("the notice-only fallback is usable with a screen reader") and
  `related.spec.ts:72` ("More from this category"), both on the `viewer-firefox` project:
  `Page crashed`, inside `frame.evaluate` and `locator.evaluateAll`. Firefox's own log for one of
  them says a child process "exited on signal 11" (a segmentation fault).

**Where the fault is — measured 2026-11-18.** The same two tests, one at a time (`--workers=1`):

| Playwright / its Firefox | Page under test | Result |
|---|---|---|
| 1.65.0 / 159, this Mac (macOS 27.0.1) | this branch | both crash |
| 1.65.0 / 159, CI's own image (Linux arm64) | this branch | both crash |
| 1.65.0 / 159, CI's own image | `main`'s build (old motion, Sentry and vite) | both crash |
| 1.64.1 / 157, the old image | `main`'s build | both pass |

So it is the browser, not the other packages in the update. 1.65.1 (13 Nov) carries the same
Firefox revision, 1572 (read from `browsers.json` at tag v1.65.1), so it is no fix. (A web search
said 1.65.1 did not exist; npm's `dist-tags` and GitHub's release page show it does.) Not covered:
the Linux runs were arm64 under Docker on this Mac, and GitHub's runners are amd64. The crash itself
was not diagnosed (what in those two pages Firefox 159 trips on) and not reported upstream.

**Tried again 2026-12-09: 1.65.2 (1 Dec) still fails, so the hold stays.** PR #617 moved every
pin to 1.65.2 as a CI-only trial (CI run 48265399170, on GitHub's own runners). The same two viewer
tests failed on `viewer-firefox` (job 148172333726: 2 failed, 554 passed), and the trial also
failed three `/privacy` whole-page pictures on the site's Chromium at 390, 768 and 1440 px
(`e2e/visual.spec.ts:63`, job 148172333629) and the Russian guide list's font test on the site's
Firefox (`e2e/guideParts.spec.ts:394`, job 148172333669: 1 failed, 667 passed). The owner closed
#617 the same day. `.github/dependabot.yml` still ignores only 1.65.0 and 1.65.1, so Dependabot may
propose 1.65.2 on its own; expect the same result.

**What changed.** The three `package.json` files that declare it, both lockfiles, and the Playwright
container image in `ci.yml` (two jobs) and `perf-watch.yml` are back at 1.64.1 with the digest
`47b510dd…`. (Microsoft has since republished the 1.64.1 tag, but the digest still serves the
original image; that is the case the digest pin is for.) `.github/dependabot.yml` ignores 1.65.0 and
1.65.1, so the next version opens its own pull request to be tested.

**Release when** a Playwright version's Firefox passes both tests. Bump the three `package.json`
files, the lockfiles and the image pins, then run the two tests in CI's image: serve the viewer's
e2e site on the Mac (`node apps/viewer/e2e/prepare.mjs && node apps/viewer/e2e/serve.mjs`, port
4173); start the image with `docker run --rm --init --ipc=host -v <repo>:/repo:ro`; inside it relay
port 4173 to `host.docker.internal:4173` with a few lines of node; then run
`node /repo/apps/viewer/node_modules/@playwright/test/cli.js test e2e/a11y.spec.ts:198 e2e/related.spec.ts:72 --project=viewer-firefox --output /tmp/pw-results`.
Both pass → delete this section and the ignore.

---

## RELEASED 2026-11-18 — `@opennextjs/cloudflare` 1.20.17, with `assets.html_handling: "none"` (owner's yes)

**What happened.** Dependabot's group PR #418 bumped `@opennextjs/cloudflare` 1.20.15 → 1.20.16.
`opennextjs-cloudflare build` (the CMS Worker build, the same step the deploy runs) then stopped
in two seconds with: *"When `run_worker_first` is enabled, the `assets` section of the wrangler
configuration must be: `html_handling: "none"`, `not_found_handling: "none"` (or `"404-page"`)"*.
The release note (changeset 1477) says why: public files are now served only at their exact path
when `run_worker_first` is on, "like Next.js", and any other value "would allow bypassing the
middleware". 1.20.17 (published 2026-11-12, with `@opennextjs/aws` 4.1.16) keeps the check and adds
hardening of internal-header and route handling.

**Why CI did not show it.** #418's `verify` job stopped at its two failing tests, before it reached
the Worker build. The local gates (`node .claude/skills/gates/run-gates.mjs`) showed it at
`cms-worker-build`. A dependency PR that is red at an earlier step can hide a later one.

**Held for part of that day, then released.** The package was first pinned at 1.20.15 and the owner
asked. An automated review called that a downgrade of a patched release. No advisory affects 1.20.15
(GitHub's database lists three for this package, patched at 1.3.0, 1.17.1 and 1.20.2; `audit-ci`
passed), but 1.20.16 and 1.20.17 carry hardening that 1.20.15 lacks. The owner chose the upgrade.

**What changed.** `apps/cms/wrangler.jsonc` → `assets` gained `html_handling: "none"` and
`not_found_handling: "none"` (the default, written down so it cannot drift). Cloudflare's "HTML
handling" page for Workers static assets (read 2026-11-18): with `none`, a request for `/file` is no
longer answered by `/file.html`; only an exact path matches. This site has 0 `.html` files under
`apps/cms/public` and in OpenNext's built assets folder (measured 2026-11-18), so there is nothing
for that rewrite to act on.

**Measured, not argued.** 229 paths were asked of the live site (1.20.15, `auto-trailing-slash`) and
of a local preview of the new build: 210 static files, the two film files with a `Range` header (both
206), and 17 pages and redirects. All 229 were identical in status, content type, redirect target and
the SHA-256 of every file body. A copy of the comparison with two planted differences reported both and
exited 1, so it can notice. The build exits 0 and the Worker is 40,799 KiB (62% of Cloudflare's 64 MiB
limit; `node scripts/check-cms-worker-size.mjs`).

**If an `.html` file is ever added to `apps/cms/public`:** it is served at its exact name only
(`/about.html`, not `/about`).

---

## `glob` 14 overridden to 15 under two build tools (2026-12-31)

[GHSA-ph72-6qx5-m2gq](https://github.com/advisories/GHSA-ph72-6qx5-m2gq) (medium) and
[GHSA-w4g8-mp59-hhc3](https://github.com/advisories/GHSA-w4g8-mp59-hhc3) (low) cover every `glob`
below 15.0.14, and there is no 14.x fix. `@opennextjs/cloudflare` 1.21.2 and
`@sentry/bundler-plugins` 11.30.0, the newest of each that day, still declare `^14.0.6`. Both use
`glob` only while building, on our own files.

- **Checked:** `glob`'s change log for 15 (it removes the stream functions, which neither parent
  calls, and needs Node 20 or 22+). Run on 15.0.20 with test files: Sentry's file list for deleting
  maps, its upload filter with our settings, and OpenNext's cache file list.
- **The limit:** Sentry's `sourcemaps.ignore` option throws `isDirectory is not a function` on
  15. We do not set it, and `apps/cms/src/dependencyPolicy.test.ts` fails if we do.
- **Remove the override** when both parents declare a `glob` of 15.0.14 or later.

## `graphql-scalars` under Payload: exact security override (2026-10-29)

The release gate for PR #294 began failing on
[GHSA-x8rm-f576-gq67](https://github.com/advisories/GHSA-x8rm-f576-gq67), reviewed and
updated 2026-10-28. Its machine-readable range is `<=2.0.0`, first patched `2.0.1`,
but its description says the exponential PhoneNumber pattern was introduced in
`1.24.1`; earlier releases use a linear pattern. The installed `1.22.2` source does
use that earlier pattern, and rejects 100,001 characters (digits followed by `x`)
immediately. This is a disagreement in the advisory data, not evidence that our
installed version contains the reported bad expression.

The two reported paths are the CMS's `@payloadcms/next` and
`@payloadcms/richtext-lexical`, through `@payloadcms/graphql`. The CMS disables
GraphQL in `apps/cms/src/payload.config.ts`; moreover Payload 3.92.0 imports only
`DateTimeResolver` and `EmailAddressResolver` from this package, never PhoneNumber.
Those facts explain exposure, but the gate still needs an explicit resolution.

**Resolution:** `pnpm-workspace.yaml` overrides only
`@payloadcms/graphql>graphql-scalars` to exactly `2.0.1`. No advisory exemption or
gate relaxation. Compatibility was checked before crossing the major version:

- The [2.0.0 release](https://github.com/graphql-hive/graphql-scalars/releases/tag/v2.0.0)
  names dropping GraphQL versions below 16 and Node 20 as its breaking changes.
  This repository runs Node 26 in CI and GraphQL 17.0.2; 2.0.1's declared GraphQL
  peer range explicitly includes 17. The registry still declares Node `>=10`,
  so the stricter release note was used when checking Node compatibility.
- Published EmailAddress code is byte-identical to 1.22.2; DateTime differs only
  in the name of an unused catch variable. Its helper differences retain the
  same behavior on GraphQL 17. All 140 comparisons of serialization, variable
  parsing and literal parsing matched, including invalid dates/emails and types.
- After installation, Payload's actual field and filter builders constructed
  date/email fields successfully. A GraphQL 17 schema built from those fields
  accepted valid literals and variables and rejected invalid inputs. Both old
  and fixed PhoneNumber implementations rejected the long failing input in
  under 2 ms in the local comparison.

**Supply chain:** the [npm registry](https://registry.npmjs.org/graphql-scalars/2.0.1)
reports publication at `2026-10-15T08:28:56.695Z`, so the existing 24-hour cooldown
needed no exception. Publisher: `theguild-bot`; no install scripts; the same sole
runtime dependency, `tslib: ^2.5.0`. The downloaded tarball's SHA-512 matches its
registry integrity, and both registry signatures verified against npm's public
signing key. No npm provenance attestation is advertised; the attestations endpoint
returns 404, so no OIDC/provenance claim is made. The
[2.0.1 release](https://github.com/graphql-hive/graphql-scalars/releases/tag/v2.0.1)
links the regex fix and a GitHub-verified release commit.

**Measured result:** frozen install passed, the unchanged audit gate passed, and
all 16 existing dependency-policy, advisory-reach and OSV-config tests passed.
The lockfile changes only this package, its parent edge and the matching override;
all other resolved versions and supply-chain settings are unchanged. Full build
and release checks remain required by `.claude/rules/dependencies.md`.

**Remove the override** when Payload itself requires `graphql-scalars >=2.0.1`;
recheck these imports and the gate whenever Payload is upgraded.

---

## RELEASED 2026-10-03 — `@cloudflare/workers-types` is one version everywhere again

The owner chose to fix the cause after Dependabot's pull request #126 proposed raising
`apps/shrink` to `5.20260926.1`. Measured that day, in a real worktree on that branch:

| step | result |
| --- | --- |
| `apps/shrink` typecheck on `5.20260926.1`, before the change | exit 1, the same four errors, `validate.ts` lines 48-51 |
| `tsc --explainFiles` on `apps/shrink` | `validate.ts` was in the program only because `container/report.ts` (a value and a type import) and `src/containerReport.test.ts` (a type-only import) named it |
| after the change | exit 0, and `validate.ts` is no longer in the program |
| one `import type { GlbReport } from '…/validate'` planted back | the same four errors return |

**What changed.** The report's shape (`GlbReport`), `SIZE_WARNING_BYTES` and
`describeSoftArtwork` moved into `tools/asset-pipeline/src/glb-report.ts`, which imports
nothing from Node; `validate.ts` re-exports all three, so the pipeline's own imports did not
change, and the Worker's report imports them from the new file. The fix written below on
2026-08-29 named only the constant and the type: `describeSoftArtwork` was imported from the
same file since, and a type-only import pulls the whole file into the typecheck too.

**What keeps it released.** `apps/cms/src/dependencyPolicy.test.ts` follows every relative
import `apps/shrink` typechecks and fails, naming the fix, if `validate.ts` is reached again
(three planted breaks: a direct type import, an import through `glb-report.ts`, and
`apps/shrink` pinned back to the old version, which its shared-version rule refuses). The
`explain-failure` hook names the same fix when the `readUInt32LE` error appears.

---

## NARROWED 2026-08-29 — the hold now covers `apps/shrink` only

It had been applied to all three workspaces that declare it. Measured that day:

| workspace | version | typecheck |
| --- | --- | --- |
| `apps/cms` | **5.20260827.1** | passes |
| `apps/viewer` | **5.20260827.1** | passes |
| `apps/shrink` | 5.20260804.1 (held then) | passes — and fails on 5.20260827.1 |

**Re-measured 2026-09-26** with the procedure below, in a real worktree:

| workspace | version | typecheck |
| --- | --- | --- |
| `apps/cms` | **5.20260925.1** (raised that day) | passes |
| `apps/viewer` | **5.20260925.1** (raised that day) | passes |
| `apps/shrink` | 5.20260804.1 (held then) | passes — and fails on 5.20260925.1 with the same four errors in `readGlbGenerator` |

**Re-measured 2026-10-03** on Dependabot's `needs-hand-sync` pull request (#121), which
raised all three:

| workspace | version | typecheck |
| --- | --- | --- |
| `apps/cms` | **5.20260926.1** (raised that day) | passes |
| `apps/viewer` | **5.20260926.1** (raised that day) | passes |
| `apps/shrink` | 5.20260804.1 (held then) | passes — and failed on 5.20260926.1 in CI with the same four errors in `readGlbGenerator` |

Negative control run in both directions: bumping `apps/shrink` too produces exactly
four errors, all in `tools/asset-pipeline/src/validate.ts` lines 47-50, which is
`readGlbGenerator`. Restoring the hold clears them. So the break is real, and it is
confined to one function.

**Why only there.** `apps/shrink` sets `"types": ["@cloudflare/workers-types"]` with no
node types, and its tsconfig reaches `validate.ts` transitively because
`container/report.ts` imports `SIZE_WARNING_BYTES` from it as a **value**.
`tools/asset-pipeline` checks the same file under `"types": ["node"]` and passes.

**How to release it without waiting on Cloudflare** (done 2026-10-03, with one more
function than this names — see the top of this page). Move `SIZE_WARNING_BYTES` and the
`GlbReport` type into a module with no node imports. `report.ts` then imports types and
a constant only, `validate.ts` never enters the Worker's program, and
`readGlbGenerator` stops being typechecked under Worker types. Not done here because it
touches module boundaries the audit had not reviewed, and the narrowing already recovers
the value.

**The split is enforced.** `apps/cms/src/dependencyPolicy.test.ts` asserts the held
version in `apps/shrink` **and** asserts every other workspace is on `elsewhere` — so
the hold cannot quietly widen again, which is what it had done. The shared-version
divergence rule exempts a dep only when a HOLD explains it; an unexplained split still
fails. Both directions have controls.

---

## HISTORY — `@cloudflare/workers-types` was held at 5.20260804.1 (released 2026-10-03)

> **Not a live hold.** It was released on 2026-10-03; see "RELEASED 2026-10-03" at the top of
> this page. What follows is the evidence from the time the hold stood, kept as history, and
> its present tense ("is HELD") describes then, not now.

- **`@cloudflare/workers-types` was HELD at `5.20260804.1` — the break began at
  `5.20260808.1`.** Bisected 2026-08-12 across 0804/0808/0809/0810: 0804.1 passes,
  every release from 0808.1 on fails `apps/shrink` typecheck with
  `Property 'readUInt32LE' does not exist on type 'NonSharedBuffer'` ×3 plus one
  arity error, all in `tools/asset-pipeline/src/validate.ts`. Note **where it does
  not surface**: `tools/asset-pipeline` typechecks that same file and passes,
  because it sets `"types": ["node"]` while `apps/shrink/tsconfig.json` sets
  `"types": ["@cloudflare/workers-types"]` and no node types — so the Worker
  resolves `readFile`'s Buffer against workers-types' own definitions, and only the
  Worker sees the change. `@types/node` looks like the culprit and is not: it was
  reverted first, the failure persisted, and 26.2.0 was restored once
  workers-types was isolated. **Bisect; do not revert the plausible one.**
  ⚠️ **RE-MEASURED 2026-08-18: THE BREAK PERSISTS. The hold stands.** Tested
  `5.20260817.1` (the newest release the 24h cooldown allows; `5.20260818.1` was
  8h old and would have been refused SILENTLY): `apps/shrink` typecheck exits **1**
  with the documented signature exactly — `readUInt32LE does not exist on type
  'NonSharedBuffer'` ×3 plus one `Expected 0 arguments, but got 3`, all in
  `tools/asset-pipeline/src/validate.ts`. **The negative control passed first**:
  the same worktree at the held `5.20260804.1` exits **0**. That step is not
  optional — the 2026-08-17 audit's attempt at this used an isolated synthetic
  harness, could not reproduce the passing baseline, and correctly discarded its
  own result as untrustworthy. Use a real `git worktree`, so `apps/shrink`'s own
  `tsconfig.json` is what resolves the types. Next candidate: whatever is newest
  and older than 24h; re-run the same two steps and replace this measurement.
  `5.20260804.1` was not an arbitrary floor: it was also exactly the peer minimum
  `wrangler` asked for, so holding any lower — 0726.1 was the first guess — traded
  a typecheck failure for a permanent unmet-peer warning.
  ⚠️ **That convenient coincidence ENDED on 2026-08-12 and this paragraph used to
  say the two versions "happen to be the same one".** Measured: 4.120.1 and 4.121.0
  both ask `^5.20260804.1`; **4.122.0 asks `^5.20260811.1`**, which the hold cannot
  satisfy. The repo took 4.122.0 anyway, by owner decision, so it now carries that
  unmet-peer warning permanently and on purpose. It is **cosmetic** — verified with
  4.122.0 installed against 5.20260804.1: lint, typecheck 5/5, 621 tests, build and
  the container typecheck all exit 0. **Do not "fix" the warning by raising
  workers-types** — that trades a cosmetic warning for the real `readUInt32LE`
  break above, i.e. the same bad trade in the opposite direction.
  ✅ **wrangler 4.137.0 raised the peer to `^5.20260921.1`, 4.140.0 to `^5.20260923.1` and 4.141.0 (2026-10-03) to `^5.20260925.1`,
  which briefly put the same cosmetic warning on `apps/cms` and `apps/viewer`.** Both were
  raised to `5.20260925.1` on 2026-09-26, so the warning is back to `apps/shrink` alone —
  the real hold.

---

## How the hold was re-tested (history; the hold was released 2026-10-03)

1. **Negative control first.** In a real `git worktree` at the held version, run
   `npx --yes pnpm@12.15.0 --filter @run-apparel/shrink typecheck` and confirm it exits 0.
   A synthetic harness is not good enough — the 2026-08-17 audit built one, could not
   reproduce the passing baseline, and correctly discarded its own result.
2. Then bump to the newest release older than 24h and run the same command.
3. Replace the measurement above with what you got, and say which version you tested.

---

## Held because another package's own range forbids the newer one (2026-09-26)

Not faults of ours: in each case a package we depend on declares a version range, and the
newest release sits outside it. Installing past it would trade a stale package for a broken
one. Measured from the installed `package.json` files on 2026-09-26.

| held | at | newest | why | release it when |
| --- | --- | --- | --- | --- |
| ~~`graphql` (`apps/cms`)~~ RELEASED 2026-10-27 to 17.0.2 | — | — | `payload` 3.92.0 still declares `graphql: ^16.8.1`, but the CMS sets `graphQL: { disable: true }` (`apps/cms/src/payload.config.ts`), and pnpm does not refuse it as npm refuses `three` below. Measured that day: Payload loads with graphql 17.0.2 as the only graphql in the tree; 4,804 CMS tests, `pnpm build`, the OpenNext Worker build and the size gate passed. The website's browser tests (CI `e2e-shard`) are the last judge. | if a Payload release breaks on it, go back to 16.14.2 |
| `three` (`apps/viewer`, `tools/asset-pipeline`) | 0.183.2 | 0.186.1 | `@google/model-viewer` 4.4.0, its newest release (re-read 2026-10-24), declares `three: ^0.183.0` (re-read 2026-10-27; that day `npm install --package-lock-only` for `tools/asset-pipeline` REFUSED 0.186.1 with ERESOLVE, so the shrink image's `npm ci` could not build it) | a model-viewer release accepts a newer `three` |

To re-check either: `npm view payload peerDependencies.graphql` and
`npm view @google/model-viewer peerDependencies.three`, against the newest versions.

## `draco3dgltf` held at 1.5.7 (2026-10-23) — RELEASED to 1.5.9 on 2026-10-27

**Released.** 1.5.9 (published 2026-10-16) assigns the heap views onto the module again
(`c.HEAPF32=new Float32Array(l)` in its `draco_decoder_gltf_nodejs.js`; 1.5.7 wrote `a.HEAPF32=`,
1.5.8 neither). Measured 2026-10-27 with glTF-Transform still at 4.5.1, the check named below
run both ways: on 1.5.8 `src/pipeline.test.ts` failed 1 of 110 with the recorded
`TypeError: Cannot read properties of undefined (reading 'buffer')`; on 1.5.9 it passed
110 of 110. Run the whole file, not `-t`: a filtered run skips the setup that writes the
fixture GLB and fails with ENOENT for that reason alone. `.github/dependabot.yml` now
ignores only 1.5.8. The history below is kept as written.

**In plain words:** the newest Draco (the 3D compression library) changed how it hands its
memory to other code, and the library we read 3D files with has not caught up, so we stay on
the previous Draco.

Dependabot's `needs-hand-sync` pull request #226 moved it 1.5.7 → 1.5.8 (published
2026-10-15). On CI one pipeline test failed: `tools/asset-pipeline/src/pipeline.test.ts`,
"applies Draco compression when requested and stays parseable with variants intact",
with `TypeError: Cannot read properties of undefined (reading 'buffer')` thrown in
`decodeAttribute` of `@gltf-transform/extensions` 4.5.1 while reading the file back.

The cause, read from both packages' published files on 2026-10-23 (nothing executed):
1.5.7's `draco_decoder_gltf_nodejs.js` assigns `a.HEAP8`, `a.HEAPU16`, `a.HEAPU32` and
`a.HEAPF32` onto the module; 1.5.8's contains none of the four names. glTF-Transform's
decoder (`khr-draco-mesh-compression/decoder.ts`) reads `decoderModule.HEAPF32.buffer`,
`HEAPU16.buffer` and `HEAPU32.buffer` to copy each decoded attribute out. 4.5.1 is the
newest glTF-Transform (2026-09-28), and no upstream issue named this on 2026-10-23.

`.github/dependabot.yml` ignores `draco3dgltf >= 1.5.8`. Release it when a glTF-Transform
release reads Draco 1.5.8: bump both, then run `pnpm --filter @run-apparel/asset-pipeline
test` — that Draco test is the check, and it fails on the pair that does not fit.

## `next` held below 16.4 — RELEASED 2026-10-23 (held from 2026-10-14)

**Released for security.** Next.js 16.0–16.4.0 carry two critical remote-code-execution
advisories and a Server Actions denial of service (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr,
GHSA-p3m5-59mp-jv5r; nextjs.org/blog/nextjs-security-update-october-14-2026, read 2026-10-23),
fixed only in 16.4.1, with no 16.3 backport. They failed `audit` on PR #223. OpenNext 1.20.12
(2026-10-15) names "support for Next.js 16.4" and 1.20.13 requires `next >=16.4.1`, so the
release condition below was met. Taken: `next` 16.4.2 and `@opennextjs/cloudflare` 1.20.13,
wrangler 4.148.0 unchanged.

**The build still failed at first, for a reason of ours.** Next 16.4's minifier folds
`['wr', 'angler'].join('')` in `apps/cms/src/payload.config.ts` into a literal
`import("wrangler")`, which 16.3 left alone, and OpenNext's esbuild pass then bundled wrangler
and Miniflare (476 mentions, dry run `Could not resolve "sqlite"`): the same signature as the
table below, so the 2026-10-14 failure was very likely this too. The join now takes its
separator from `process.env.PAYLOAD_LOCAL_D1`, which no build can know. Measured after:

| next | OpenNext | wrangler | literal `import("wrangler")` | Miniflare code in the Worker | dry run |
| --- | --- | --- | --- | --- | --- |
| 16.4.2 | 1.20.13 | 4.148.0 | 0 | 0 (2 mentions: a library's error message) | 42,221 KiB |

`handler.mjs` is now a 49-byte stub that re-exports the real handler in a folder beside it, so its byte count
no longer compares with the rows below; the dry run is the figure to compare.

**Re-measured 2026-10-24** on `next` 16.4.3, `@opennextjs/cloudflare` 1.20.13 (still the newest; its
peer is `next >=15.5.28 <16 || >=16.4.1`), wrangler 4.152.0, Payload 3.92.0, with
`opennextjs-cloudflare build` and `scripts/check-cms-worker-size.mjs`: literal `import("wrangler")`
in `.open-next`: 0 files; Miniflare in the Worker: only the drizzle-kit error-message text
("If you are using Miniflare 2, please update…", 3 files); dry run **42,070 KiB** against 42,289 KiB
on the same machine one step earlier (`next` 16.4.2, Payload 3.91.0, wrangler 4.151.1).

### The hold as it stood (2026-10-14)

Not a declared range this time: `@opennextjs/cloudflare` declares `next: >=15.5.27 <16 || >=16.3.8`,
which admits 16.4. Its release notes name 16.3.8 as the newest required version (1.20.8,
2026-10-02) and no release up to 1.20.11 (2026-10-13) mentions 16.4. Measured on Dependabot's
PR #173 with `opennextjs-cloudflare build` and `scripts/check-cms-worker-size.mjs`:

| next | OpenNext | wrangler | handler.mjs | Miniflare in it | dry run |
| --- | --- | --- | --- | --- | --- |
| 16.3.8 (main) | 1.20.6 | 4.143.0 | 30,721,252 B | 0 | 43,290 KiB |
| 16.4.0 | 1.20.9 | 4.143.0 | 44,952,572 B | 186 mentions | fails: `Could not resolve "sqlite"`, `import()` with attributes |
| 16.4.0 | 1.20.9 | 4.148.0 | — | — | fails the same way |
| 16.3.8 | 1.20.9 | 4.143.0 | 30,717,499 B | 0 | 43,296 KiB |

OpenNext 1.20.11 + wrangler 4.148.0 could not be tried that day: it was younger than
`minimumReleaseAge` (1 day). Release the hold (the `next` ignore in `.github/dependabot.yml`)
when an OpenNext release names Next 16.4, and only after `opennextjs-cloudflare build` on it
shows no Miniflare in `handler.mjs` and a dry-run size within a few KiB of the row above.

---

## A package we patch: `@google/model-viewer` 4.4.0 (2026-10-02; cut to one line 2026-10-24)

Not a hold, but it changes what upgrading that package means, so it is written down here.
`pnpm-workspace.yaml` carries one `patchedDependencies` entry, and
`patches/@google__model-viewer@4.4.0.patch` is its file.

**Since 2026-10-24 the patch is ONE line, not nine.** model-viewer 4.4.0 (2026-10-09, its #5182,
"Removed leftover debug console logs") deleted eight of the nine calls itself. Read from the
installed 4.4.0 files that day: `lib/model-viewer-base.js`, `lib/features/ar.js` and
`lib/three-components/ARRenderer.js` have no `console.log`; `lib/three-components/Renderer.js` still
has one, `console.log('could not acquire 2d context')` in `copyPixels` (line 319), and that is the
statement the patch now turns into a comment. The rest of this section is how it stood on 4.3.1.

**What it did on 4.3.1.** The library called `console.log` nine times in its own source (four in
`lib/model-viewer-base.js`, three in `lib/features/ar.js`, one each in
`lib/three-components/Renderer.js` and `lib/three-components/ARRenderer.js`: "[$updateSource]
BAILING OUT EARLY!" and the like), and a garment page printed six of them on every visit (visual
audit VA-10). The patch turns those nine statements, and only those, into one-line comments. No
line moves, so the library's shipped source maps stay aligned. Its `console.warn` and
`console.error` calls, which are real problem reports, and everything of `three` are untouched.

**Why a patch and not a bundler rule.** Read 2026-10-02:

| way | verdict |
| --- | --- |
| Next.js `compiler.removeConsole` | documented for "application code (not `node_modules`)", with `exclude` as its only option (nextjs.org/docs/architecture/nextjs-compiler, v16.3.8, page updated 2025-05-19). No per-package form, and it would delete the site's own `console.log` calls too |
| a Turbopack `rules` loader | documented, and `condition.path` can aim at one package (nextjs.org/docs/app/api-reference/config/next-config-js/turbopack, v16.3.8, page updated 2026-08-25), but it is custom loader code that reaches the website only; the garment pages build with Vite |
| a Vite plugin | reaches the garment pages only |
| a pnpm patch (pnpm.io/cli/patch) | nine one-line changes; reaches every bundler, both apps and `tools/asset-pipeline` |

**Measured 2026-10-02.** The website's build (Next.js 16.3.6, Turbopack): each of the nine
messages stood once in the client files and once in the server files, 18 in all. With the patch: 0
of 18, while the library's own warning text is still in both, so the scan was reading the library.
The garment pages' build: the model-viewer chunk went from 1,024,019 to 1,023,362 bytes, "BAILING
OUT EARLY" from 1 to 0, `console.log` from 13 to 4 (the four left are not model-viewer's: three.js's
own `log()` helper and others), `console.warn` stayed 84 and `console.error` stayed 24.

**It cannot be lost quietly.** With the entry taken out of `pnpm-workspace.yaml`,
`pnpm install --frozen-lockfile` fails with `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`. Installing another
version of the package fails with `ERR_PNPM_UNUSED_PATCH`. Both were measured with pnpm 12.6.0.
`apps/cms/src/modelViewerQuiet.test.ts` reads the installed library for a `console.log`, the patch
for anything but the console.log lines it removes (one now), and, in CI's built-config step, the
website build for the message.

**The second change: shaders compile in the background (2026-12-03, health check).** A CPU profile
of the live garment (rxps/wine; real Chrome on the Mac's GPU, CPU slowed 4x, a phone screen) put
978 ms of main-thread self time in three.js's `WebGLUniforms` constructor on the first, cold load:
its `getProgramParameter(…, ACTIVE_UNIFORMS)` is the first question asked of a new shader program,
so the page waits for the driver to finish compiling. model-viewer 4.4.0 never calls three.js's own
`WebGLRenderer.compileAsync` (r183, which uses `KHR_parallel_shader_compile`), so the patch appends
`await threeRenderer.compileAsync(this, this.camera)` to the `this.setGroundedSkybox();` line at
the end of `ModelScene.setupScene()` in `lib/three-components/ModelScene.js`. Same line, so no line
moves. Measured the same day by serving the live page with a locally built chunk (byte-identical to
live apart from Sentry's stamp), seven alternating runs each with the shader cache warm: the
`WebGLUniforms` wait 68 → 14 ms, the longest task about 276 → 184 ms, the garment shown at a median
2.81 → 2.77 s, the print intact. The cold case could not be repeated on this Mac (the system keeps
compiled shaders). The extension exists in Chrome on a GPU and in WebKit, not under software
rendering (SwiftShader, the Lighthouse runner), where three.js resolves at once and nothing changes,
so the lab score is not expected to move. `apps/cms/src/modelViewerShaders.test.ts` guards it, and
that no hunk moves a line.

**The third change: a garment starts in short steps (2026-12-19, visual audit finding 8).** On a
phone-speed processor (Chrome, CPU slowed 4x) the live garment page stood still for 465-691 ms on a
first visit while the 3D started. A trace split it: model-viewer walks every vertex three times in one
task to measure the garment (`updateBoundingBox`, then twice in `updateFraming`), and three.js sends
every picture to the graphics card inside the first draw (rxps: 15 pictures, 144-226 ms; r-umj's
3864x4096 "17" print alone 106 ms). The patch extends seven lines of
`lib/three-components/ModelScene.js` in place: `setupScene()` measures with
`updateBoundingBoxInSteps()` and `updateFraming(true)`, which walk the same vertices and give way to
the page every ~8 ms (`scheduler.yield`, a `MessageChannel` where there is none, not at all in a hidden
tab); and after the `compileAsync` call each picture of the visible materials goes up in its own task
(`initTexture`). A later re-frame (`lib/features/controls.js`) keeps the single pass, so the garment
never leaves a drawn frame. Measured with the live rxps model, same machine and load: first visit
454-540 -> 112-248 ms blocked (wine), 391-563 -> 167-226 ms (lime); the print pixel-identical at four
close-ups against a control that differs by 3-30%. Lighthouse's simulated TBT may not show it: it
multiplies each short step by 4. Guarded by `apps/cms/src/modelViewerSteps.test.ts` and, in a browser,
`apps/viewer/e2e/start-in-steps-webgl.spec.ts`. The pictures go up before the line's `//` note: written
after it, the loop was a comment that every text check passed.

**When model-viewer is upgraded.** pnpm refuses until the entry is dealt with:

1. Change the version in `apps/cms`, `apps/viewer` and `tools/asset-pipeline`, delete the entry and
   the patch file, run `pnpm install`.
2. Run `apps/cms/src/modelViewerQuiet.test.ts`, `apps/cms/src/modelViewerShaders.test.ts` and
   `apps/cms/src/modelViewerSteps.test.ts`. If the new version no longer prints through
   `console.log`, calls `compileAsync` itself AND starts a garment in short steps, nothing is left
   to patch: delete the three tests and stop.
3. Otherwise: `pnpm patch @google/model-viewer@<new version>`, turn each `console.log(...)` line in
   the folder's `lib/` (not `lib/test/`) into a one-line comment, append the `compileAsync` call to
   the last line of `ModelScene.setupScene()` (on that line, so nothing moves), carry the seven
   start-up-in-steps lines over (`git show` this patch file for them), then
   `pnpm patch-commit '<the folder it printed>'`. Update the tests' lists if the text changed.

The pipeline's own npm lockfile, which only Docker reads, lists model-viewer as a development
dependency and is not patched.
