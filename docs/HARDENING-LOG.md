# Production Hardening — Engineering Log & Retrospective

**In plain words:** The story of how the site was made safer and sturdier, and what we learned.

A record of the July 2026 hardening pass: what changed, what went wrong, and what
was learned. Written so a future maintainer (or a future session) can pick up with
full context. Operational how-tos live in [RUNBOOK.md](RUNBOOK.md) and
[CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md); this file is the *why* and the history.

## Outcome

All nine work items were implemented as reviewable commits, merged to `main`, and
the hardened stack **deployed successfully to production**. Kept green throughout:
**82 unit tests + 10 Playwright e2e** (was 9 — an axe accessibility test was
added), plus the new CI gates. The live site was never broken; the one failed
deploy (below) stopped safely by design and left the running site untouched.

## What shipped, by area

| # | Area | Problem it fixed | Status |
|---|---|---|---|
| 1 | **DB migrations** | Cold-start `prodMigrations` hung once in prod | Replaced with a **gated pre-deploy CI migrate** to remote D1 + tested rollback + history-canonicalisation procedure |
| 2 | **Public API domain** | API pinned to `*.workers.dev` (Bot Fight Mode workaround) | Staged the cutover to `cms.wear-run.help`; disabled preview URLs; ordered runbook written (needs zone work) |
| 3 | **Media delivery** | Media streamed through the worker | Wired `PUBLIC_MEDIA_BASE_URL` path for `media.wear-run.help` + Cache Rule (needs R2 domain) |
| 4 | **Viewer platform** | Pages only | Added Worker-with-Static-Assets config; CI target selectable via `VIEWER_DEPLOY_TARGET` (default Pages) |
| 5 | **Deploy safety** | No approval gate | Deploy runs in a `production` GitHub Environment (arm reviewers to activate); needs `verify` + `audit` |
| 6 | **Email** | No adapter — resets/notifications silently failed | Gated Resend adapter (`RESEND_API_KEY`), console fallback when unset |
| 7 | **Security** | No CSP; login/role gaps | Build-time CSP (validated against the real 3D load in e2e); login rate-limit + roles/rotation docs |
| 8 | **Supply-chain / CI** | No secret/dep/perf/a11y gates | gitleaks, `audit-ci` (high/critical), Lighthouse budget, axe; `sharp` deduped; `minimumReleaseAge` policy |
| 9 | **Observability** | Only Workers Logs + uptime | Opt-in Sentry client errors, tree-shaken out when no DSN (zero cost by default) |

Everything requiring dashboard/credentials (items 2, 3, the viewer cutover, email,
the reviewer gate, the rate-limit rule, Sentry) is **deferred to the owner** with
step-by-step runbooks — deliberately not flipped in-repo, because doing so before
the zone/R2 work is done would break live media/API.

## Blocks encountered & how they were resolved

- **`workerd` hangs in the build sandbox.** The local/remote migrate runner spins
  up `workerd` via wrangler's platform proxy, which hangs under this restricted
  container. Impact: the migrate path couldn't be exercised locally. Resolution:
  validated everything else (typecheck/build/82 tests/10 e2e) locally and relied
  on real CI to exercise the migrate — where it worked (see the incident below).
  Lesson: CI-only code paths need a real CI run to validate; sandbox green ≠ done.

- **gitleaks failed twice on the first PR.** (1) `gitleaks-action@v2` now
  *requires* `GITHUB_TOKEN` to scan `pull_request` events; (2) it also needs
  `pull-requests: read` permission to list the PR's commits (403 "Resource not
  accessible by integration"). Fixed by adding both. Neither was a real secret —
  the scan hadn't even run. Lesson: check an action's current PR-scan requirements
  when adding it.

- **`minimumReleaseAge: 4320` (3 days) blocked routine installs.** Every dependency
  re-resolve tripped on whatever transitive was freshest (`lightningcss`,
  `monaco-editor`, …) in this large, fast-moving graph — and a blocked re-resolve
  left the lockfile out of sync with `package.json`, which would fail CI's
  `--frozen-lockfile`. Resolution: lowered to **24h** (still covers the
  highest-risk same-day-compromise window) and excluded the trusted build
  toolchain (`lightningcss*`, `esbuild`). `--frozen-lockfile` is never affected.
  Lesson: supply-chain cooldowns must be sized to the project's dependency
  velocity, not a one-size-fits-all number.

- **Branch deletion blocked by the sandbox git proxy (HTTP 403).** The environment
  permits pushing to branches but forbids deleting refs, and no GitHub API branch-
  delete tool was available. Resolution: documented a one-time manual cleanup for
  the owner (branches page → trash icons).

## The production-deploy incident (biggest mistake + lesson)

**Symptom.** The first gated deploy after merge failed at the pre-deploy migrate:

```
Error: index payload_locked_documents_rels_order_idx already exists: SQLITE_ERROR
  at getPayload() → apps/cms/src/seed/migrate.ts
```

**Root cause (my mistake).** The `migrate:remote` script ran `payload run` **without
`NODE_ENV=production`**, so Payload performed its dev-mode **schema push** on
`getPayload()` init — trying to recreate schema that the already-migrated
production D1 already had.

**Why it was still safe.** The migrate step runs *before* the worker deploy, so its
failure **stopped the deploy** and the previously-running worker kept serving. The
gated design worked exactly as intended — a bad migrate blocks the release instead
of taking the site down.

**What it also proved (good news).** `getPlatformProxy` with a `remote: true` D1
binding **connected to production D1 on the CI runner with no hang**, `PAYLOAD_SECRET`
was present, and the Cloudflare token had D1 access. Only the dev push was wrong.

**Fix.** Run the remote migrate scripts with `NODE_ENV=production` so Payload skips
the dev push and only connects, then applies pending migrations explicitly
(migrations are the source of truth against the remote DB). On retry the migrate
was a clean no-op and the **deploy succeeded**.

**Lesson.** Any Payload CLI task that touches a production database must force
production mode, or it will try to push schema. This is now enforced in the
`migrate:remote` / `migrate:remote:down` scripts and documented in
`apps/cms/src/seed/migrate.ts`.

## Key decisions & rationale

- **Gated CI migrate, not cold-start.** Migrations apply in an explicit,
  observable, blocking CI step before traffic — a failure blocks the release
  rather than hanging live requests.
- **CSP generated at build time.** The API origin is baked in from
  `VITE_API_BASE_URL` and the inline-script hash is computed from the built HTML,
  so the policy can never drift from what ships and can't break the live site.
- **Infra cutovers deferred, not flipped.** API/media domain and viewer→Worker
  changes are staged behind repo variables/flags with runbooks, so merging never
  risks live traffic; the owner drives the coordinated cutover.
- **Dependabot in quiet mode.** For a solo maintainer, routine version-bump PRs
  create branch clutter that won't get actioned. Routine PRs are off
  (`open-pull-requests-limit: 0`); **security** PRs still open automatically, and
  `audit-ci` blocks high/critical advisories on every change.
- **pnpm 10.33 pin kept, policy tuned.** The pin is deliberate and documented; the
  `minimumReleaseAge` policy lives in-repo (24h) instead of a machine-global config.

## Known follow-ups

- **Accessibility — colour contrast.** axe flags the muted editorial palette
  (`.serif-accent`, `<dt>` labels, statement text). Gating is on *structural*
  a11y only; contrast is advisory. Adjusting token colours is a design decision
  left to the owner.
- **The owner's dashboard/credential extras** — see the runbooks referenced above.

## Verification snapshot

`pnpm typecheck` · `pnpm test` (82) · `pnpm build` · `pnpm --filter
@run-apparel/viewer test:e2e` (10) — all green. CI gates (verify, audit, gitleaks,
lighthouse) green on the PR. Production deploy: **succeeded** (migrate no-op,
worker + viewer deployed, `/api/health` gate passed).

## Addendum — owner-extras session (2026-07-22)

The deferred owner items were worked through with the owner driving
credentials/dashboard steps. Outcomes:

| Item | Outcome |
|---|---|
| Email (Resend) | ✅ Live. Domain verified (send-subdomain records; Hostinger inbound untouched), `RESEND_API_KEY` secret set, forgot-password tested end-to-end |
| Deploy approval gate | ⏭️ Skipped — GitHub requires **Pro** for environment reviewers on private personal repos; automated gates deemed sufficient |
| Admin-login rate limit | ✅ Live. Free plan = ONE rule (fixed values, read in the dashboard), and the slot held a zone-wide leaked-credential rule → **merged** into one rule (leaked-creds OR cms login POST). Live-tested: rejected logins, then 429 once over the limit |
| Admin verify/rotate | ✅ One account only, role Admin/Director, password rotated |
| Media cutover | ✅ `media.wear-run.help` live (30-day edge cache + bucket CORS). **Found & fixed a live outage**: deployed `PUBLIC_MEDIA_BASE_URL` had been mis-set to `RUN`, 404ing all media |
| API cutover | ❌ Attempted, **rolled back within the hour**: free Bot Fight Mode intermittently 403s datacenter traffic to `cms.wear-run.help` (caught by the CI health-check gate — the gate design worked). Needs Cloudflare Pro / Super Bot Fight Mode |
| Viewer → Worker | ✅ `run-apparel-viewer-site` serves `viewer.wear-run.help`; Pages project deleted; `_redirects` stripped in the worker deploy step (Workers rejects the Pages SPA rule, code 100324) |
| Sentry / colour contrast | ⏸️ Deferred by owner |

**Lessons this session:**

- *A handful of green tests from one vantage is not evidence.* Residential curl,
  a browser fetch, and one GitHub-runner check all passed against
  `cms.wear-run.help` — then the deploy gate caught an intermittent Bot Fight
  Mode 403 from the same runner pool. Probabilistic defenses need repeated
  sampling from the right vantage before a cutover.
- *Dashboard-set vars are silently overwritten by the next `wrangler deploy`* —
  and a stray dashboard edit (`PUBLIC_MEDIA_BASE_URL="RUN"`) broke live media
  unnoticed. Config belongs in `wrangler.jsonc`; treat the dashboard as
  read-mostly.
- *Platform validation errors differ between Pages and Workers*: the same
  `dist/` is not drop-in portable (`_redirects` vs `not_found_handling`).
- The gated deploy design (health check after deploy) caught the bad API
  cutover exactly as intended — the second time the gate has paid for itself.

## Addendum — 3D viewer render fix + compression pipeline (2026-07-23)

Three symptoms reported on `viewer.wear-run.help/n001/navy`: very slow load,
flat/grey fabric, and blacked-out logos. Investigation (against live production
data) traced all three to one root cause: the CMS `glbUrl` pointed at
`WOMEN JACK_Colorway A.glb` — a **raw 66 MB CLO export of the wrong garment**
(generator `CLO Standalone OnlineAuth`, 43.5 MB of it uncompressed PNG, no
`KHR_materials_variants`), served to a `<model-viewer>` that had **no
`environment-image`** so PBR materials rendered flat.

What shipped (both merged to `main`, deploying):

| PR | Area | Change |
|---|---|---|
| #10 | Viewer lighting | `environment-image` (a generated, round-trip-verified studio HDR in `apps/viewer/public/env/` + `apps/viewer/scripts/gen-env-hdr.mjs`), `tone-mapping="neutral"` (model-viewer v4 default), `exposure`, `shadow-softness` |
| #10 | Pipeline | Shared optimizer (`tools/asset-pipeline/src/optimize.ts`): **WebP** textures + 2048px cap (via `sharp`), **Meshopt/Draco** geometry, a single-file **`optimize`** command |
| #10 | Guardrails | `validate` flags raw-CLO/oversize/uncompressed textures (`--strict` = CI gate); CMS `mediaRules.ts` rejects unsafe filenames + GLBs > 40 MB |
| #11 | Pipeline | **KTX2 / Basis** (`--ktx2`, `KHR_texture_basisu`) via WASM `ktx2-encoder` — ETC1S colour + UASTC normals; `next` 16.2.10 → 16.2.11 (clears four fresh advisories) |

Gotchas learned:

- *gltf-transform overwrites `asset.generator` on read* with its own value — so
  raw-CLO detection must read the generator straight from the GLB JSON chunk
  (`readGlbGenerator`), not from the parsed Document.
- *`ktx2-encoder` needs a Node `imageDecoder`* (the browser build uses a canvas);
  `sharp` supplies it and doubles as the resize step. No native `toktx` in CI.
- *An `environment-image` alone does not fix the black logos* — model-viewer
  already ships a neutral light; the black comes from the export's
  `baseColorFactor [0,0,0]` decal materials. That half is a CLO re-export fix.

**Status — NOT yet user-visible.** All three symptoms remain in production until
the owner re-exports the **correct** garment through the pipeline and re-uploads;
the live asset is still the raw jacket. The code/guardrails are the enabling
infrastructure, not the content fix. Verification snapshot: `pnpm typecheck` ·
`pnpm test` (102) · `audit-ci` · e2e (10, incl. real WebGL under CSP) — all green.

## Addendum — opaque + simplify pipeline steps, and the CMS upload investigation (2026-07-23, session 2)

Working from real owner assets (a **cycling uniform**, 5 colourways exported from
CLO 2025.2.236). Two new pipeline capabilities shipped and one upload mystery was
fully diagnosed.

### 1. Opaque + double-sided step (fixes see-through fabric)

`<model-viewer>` (three.js) has **no order-independent transparency (OIT)**. CLO
frequently exports opaque fabric as `alphaMode: BLEND` (a stray fabric opacity
value, or an unused alpha channel in the base-colour texture), which then renders
**see-through** — the garment's back faces show through the front. Fix belongs in
the material, not the viewer.

- `solidifyMaterials()` in `tools/asset-pipeline/src/optimize.ts` decides **per
  material, from the texture's actual alpha channel** — not by blanket rule:

  | Base-colour alpha | Result |
  |---|---|
  | absent, or every pixel solid, and `baseColorFactor[3] ≈ 1` | **OPAQUE**, double-sided — the CLO stray-opacity case |
  | hard binary cutout | **MASK** `alphaCutoff 0.5`, **not** double-sided — a printed decal |
  | genuinely graded | left **BLEND** and reported — real sheer fabric |

  Updated 2026-07-31. It previously forced *every* BLEND material to OPAQUE and
  double-sided *everything*. Those are two different situations: flattening a
  decal fills its cutout back in with the base colour, which reads as artwork
  that is half there. MASK is order-independent and keeps the shape. MASK
  materials are no longer double-sided either — a decal has no inside to see, and
  drawing its back faces invites the z-fighting that speckles printed graphics.
  Nothing is ever forced single-sided.
- On by default in the CLI (`merge`, `optimize`); opt out with
  `--keep-transparency` / `--no-opaque` for genuinely sheer garments.
- ⚠️ `--keep-transparency` is **not** the fix for damaged artwork. `<model-viewer>`
  has no order-independent transparency, so restoring BLEND on a multi-part
  garment trades one "half visible" for depth-sorting artefacts. It is a
  diagnostic; the fix is MASK.
- Guardrail: `validate` now warns when any material is still `alphaMode BLEND`
  (`translucentMaterialCount`), so a see-through export is caught before upload.

### 2. Simplify (geometry decimation) step — the big size lever

**The key finding.** Texture compression alone barely dented the owner's files:
a 364 MB CLO export → ~66 MB (WebP) / ~75 MB (KTX2 — *larger*, mipmaps). Byte
breakdown of the real file exposed why:

| Component | Size |
|---|---|
| All 22 textures (WebP) | **1.0 MB** |
| Geometry | **153 MB raw** — 9.8 M triangles / 6.3 M vertices |

CLO's cloth-simulation mesh is ~50× denser than a web viewer needs. **Geometry,
not textures, is the dominant cost of a raw CLO export**, and splitting into
per-colour files does NOT help (the heavy mesh is shared, so it just repeats).

- New `--simplify <ratio>` flag (`optimize` + `merge`): `weld()` then
  `simplify()` (meshoptimizer `MeshoptSimplifier`) to the requested triangle
  fraction, before geometry compression. Off by default (lossy; opt-in).
- Result on the real file: `optimize --simplify 0.05 --meshopt` →
  **364 MB → 14 MB (−96 %)**, variants and colours intact, 0 translucent.
- Gotcha learned: **KTX2 can be larger than WebP on disk** for these assets
  (Basis + mipmaps); KTX2's win is GPU VRAM, not file size. WebP is the better
  default for the wire; `--simplify` is the real size lever for CLO.

### 3. Why CMS uploads were failing (diagnosed, not yet changed)

Owner reported that uploads to `cms.wear-run.help/admin` "just keep loading" and
never finish — a 350 MB file **and** a ~30 MB file both failed. Root causes, in
order of how often they bit:

1. **Filenames.** `checkMediaUpload` (`apps/cms/src/collections/mediaRules.ts`)
   rejects any filename with spaces/unsafe chars. Every owner file was named like
   `cycling uniform 2_Colorway 6.glb` / `cycling all colours-optimized (2).glb`
   (spaces + parentheses) → **rejected regardless of size** (this is why even the
   30 MB file failed). Proven by running `checkMediaUpload` against sample facts.
2. **Size — 40 MB hard cap.** `GLB_HARD_MAX_BYTES = 40 MB` blocks the big files
   by design.
3. **Transport — Cloudflare Worker body limit (~100 MB, free/pro).** Uploads
   stream **through** the Worker: `r2Storage` in `payload.config.ts` does **not**
   set `clientUploads`, so the browser→Worker→R2 path inherits the Worker's
   request-body and 128 MB memory limits. A 350 MB body can't even transfer.

**Fix delivered:** ran the owner's raw 364 MB combined file through the new
pipeline → `~/Downloads/cycling-uniform.glb` (14 MB, clean name, opaque, 5
colourways). That file clears all three gates and uploads.

**Open items (owner asked to defer — see the next-session prompt):** raising/
removing the 40 MB cap (needs `clientUploads: true` for direct browser→R2 so the
Worker limits stop applying), and an upload progress %/status in the admin.

### Housekeeping
- `.claude/launch.json` added — named dev servers `viewer` (Vite, 5173) and
  `cms` (Next, 3000).
- Verification snapshot (asset-pipeline package): `pnpm typecheck` clean ·
  `pnpm test` **36 passing** · real-file `optimize`/`validate` runs green.

---

## Addendum — audit of the raw-upload fixes; texture-aware decimation (2026-07-28)

Brief: independently verify the four upload defects fixed on 2026-07-27, trusting
nothing. All four held up, and were confirmed **live in production** rather than
only in source. The audit then found two more defects downstream that would have
made the first end-to-end run fail, plus one false claim in these very docs.
Full narrative: [archive/sessions/SESSION-2026-07-28.md](archive/sessions/SESSION-2026-07-28.md).

### 1. Decimation now weighs texture error, not mesh borders

The 2026-07-27 logo fix used meshoptimizer's `LockBorder`. It stopped the tearing,
but only as a side effect of freezing **every** topological border — necklines,
cuffs, hems, every UV-island edge. Measured on the real 373 MB export that took
850 k triangles to 6.0 M / **58.3 MB**, against a 40 MB publish ceiling. So the
"fix" made the pipeline incapable of ever completing: the shrink job would POST an
over-size file, be rejected by `checkMediaUpload`, retry twice and dead-letter.

`tools/asset-pipeline/src/simplify-textured.ts` uses `simplifyWithAttributes`
instead — the function meshoptimizer's own README documents for "texture
deformation (by using texture coordinates)", which is precisely this failure. UV
error goes into the error budget, so `LockBorder` becomes unnecessary and the mesh
interior is free to collapse. Anything the fast path cannot take (no UVs,
quantized attributes, non-triangle modes) falls back to the library's position-only
`simplifyPrimitive` with `lockBorder`, so the conservative behaviour is the floor.

**Decision: keep the fallback rather than replace outright.** The new path is
better on every measurement taken, but every one of those measurements is on a
synthetic surface. Leaving a floor costs a few lines and removes the possibility
of a garment shape we have not anticipated coming out worse than before.

Calibration table (synthetic 243 k-triangle draped surface, non-linear unwrap,
control = 1.3e-6): see [archive/sessions/SESSION-2026-07-28.md](archive/sessions/SESSION-2026-07-28.md) and
`tools/asset-pipeline/README.md`. Headline: at equal size the texture-aware path
has ~26 % lower p99 texture error, and it reaches comparable protection with
2.9–4.8× fewer triangles.

### 2. Tuning moved out of the container image

The pipeline source is baked into the container, so changing a decimation setting
used to cost a Docker build and a `wrangler deploy`. Settings are now chosen per
upload from a **Detail** field on the raw upload (Balanced / Highest quality /
Smallest file), passed through the queue message, and applied by the container.
Re-tuning a garment is a re-upload.

**Decision: three named levels, not a numeric field.** The owner is
non-technical, and the two underlying knobs (`--uv-weight`, `--simplify-error`)
interact in a way that is not guessable — the calibration above exists precisely
because it was not guessable by us either.

### 3. Error surfacing, finished properly

`fd0ecc6` converted `RawUploads.beforeChange` to `APIError`. It did not touch
`rawRules.ts` or `mediaRules.ts`, which still threw plain `Error` from
`beforeValidate` — so **every routine rejection an operator actually hits** still
rendered as "Something went wrong.". The one path that had been fixed was the rare
one. Now `APIError(msg, 400)` at all six sites, asserted in the unit tests.

**Rule going forward:** any user-facing failure thrown from a Payload hook must be
`APIError(message, status)`. `payload/dist/utilities/isErrorPublic.js` hides
anything without a non-500 status.

### 4. Smaller things that were one incident away from mattering

- **Shrink Worker memory.** `arrayBuffer()` → `new File([...])` → `FormData` cost
  two extra full-size copies inside a 128 MB isolate — 120–170 MB for a 40 MB
  model. Now a hand-built multipart envelope around the container's response
  stream; the bytes are only ever in flight.
- **Deterministic failures no longer retry.** A too-big output was worth three
  `standard-4` container runs to reach the same answer. Permanent failures `ack()`.
- **Filename desync.** The R2 key is built with `sanitizeFilename` (path + control
  chars) and the document filename with `sanitize-filename` (which also strips
  ``/ ? < > \ : * | "`` and trailing dots). A name containing one is stored under
  two keys, and the integrity guard then reports a good upload as failed. Rejected
  at `checkRawUpload` with a message that says to rename the file.
- **`allowRestrictedFileTypes` dropped.** Believed load-bearing; never was. With
  `mimeTypes` unset, `checkFileRestrictions` tests `name.endsWith(ext)` against an
  executable blocklist, and no restricted extension is a suffix of "…glb". Setting
  it only disabled that blocklist for the whole collection.
- **Patch guard.** `storageR2Patch.test.ts` asserts the *installed bytes* still
  carry the storage-r2 multipart fix. pnpm 10 raises `ERR_PNPM_UNUSED_PATCH` when
  the version key matches nothing (verified by deliberately breaking it), but that
  does not cover the patch being edited, removed, or applied to a file upstream
  changed.

### 5. CI could not deploy the container at all

`deploy-shrink.yml` had failed on every run since it was written. The image built
fine; the *registry push* was refused with `ApiError: Forbidden`,
`{ error: 'Authentication error' }` — which names neither the missing permission
nor the step. There is no Cloudflare permission template for containers and their
docs say only that authentication "is handled automatically". The requirement,
derived from wrangler's own OAuth scope list: Account **Containers:Edit** *and*
**Cloudchamber:Edit**. Fixed 2026-07-28; run `30368254285` was the first success.

The workflow now ends by printing `wrangler containers list` next to the run's own
timestamp, so a green run carries its own proof the **image** moved rather than
just the Worker script.

### 6. Docs were wrong in both directions

`RUNBOOK.md` claimed the auto-shrink pipeline was "not operational". It had been
deployed by hand and was healthy the whole time; the claim was inferred from CI
logs. Then this session created the mirror error — banners saying the CI deploy
was broken, left in place after fixing it. Both cost real time.

**Rule:** for any "is X deployed?" question, query the platform
(`wrangler containers list`, `wrangler deployments list`, a D1 `SELECT`), never
the CI history. And when a status claim stops being true, it is not documentation
debt — it is a defect.

### Verification snapshot

`pnpm typecheck` clean · `pnpm test` **159 passing** across 5 packages ·
`pnpm build` clean · patched storage-r2 confirmed present in the freshly-built
client chunk *and* in the one production serves · CI green · container `version 3`
(`sha256:26d43a29…`) `ready`, 0 errors.

> **Correction (2026-07-31).** This snapshot originally ended "· ingest bucket
> lifecycle `expire-raw-uploads` (14 days) live". That was not true and is not
> true now: re-verification on 2026-07-28 found only R2's default "abort
> incomplete multipart uploads" on `run-apparel-viewer-ingest`, which does not
> delete completed objects. `apps/cms/wrangler.jsonc` asserted the same thing and
> has been corrected too. Raw ~350 MB exports still accumulate and bill
> indefinitely — see [RAW-UPLOAD-PIPELINE.md](RAW-UPLOAD-PIPELINE.md) for the one
> command that fixes it. Recorded here rather than quietly edited, because this
> log's own rule is that a status claim which stops being true is a defect.

**Still outstanding, and not a code problem:** the pipeline has never been
exercised end to end (`raw_uploads` is empty), and N001 is published with
`glbUrl: null` — the live page renders its static fallback with no model. Both
need a CLO export whose colourways are named exactly `N001-NAVY`, `N001-BLACK`,
`N001-CRIMSON`. See [FIRST-GARMENT-UPLOAD.md](FIRST-GARMENT-UPLOAD.md).

---

## Addendum — artwork pipeline fixes + the 2026-07-29 backlog (2026-07-31)

The blocking issue was that printed artwork came out damaged on the first real
garment, three candidate causes had been written down, and **none had been
tested** — because there was no way to look at a logo without opening the live
site on a phone. Every preset change to that point had been made against
file-size numbers alone, which is how a setting that protects artwork *less*
shipped as "Smallest file".

### 1. Build the ability to see, before changing anything

Three CLI verbs — `pipeline textures` (texture inventory + PNG dump, no
processing), `pipeline render` (screenshots through `<model-viewer>` on flat
neutral lighting, including tight logo crops), `pipeline compare` (contact sheet:
A | B | amplified difference, with the unamplified numbers per row) — plus
`tools/asset-pipeline/scripts/bisect-artwork.mjs`.

**The bisect is subtractive, not one-variable-at-a-time.** Varying settings
answers "which knob helps", which had already been asked twice and produced a
worse preset. Removing one stage at a time from the real chain answers "which
stage does the damage". Every run starts from the raw file; the script now
refuses to bisect an already-processed GLB, because meshopt quantizes attributes
and the simplifier silently drops to its position-only fallback, so a second pass
blames the wrong stage. That trap cost two sessions.

### 2. Three causes, each traceable to a line

| | Cause | Fix |
|---|---|---|
| **H4** | Decimation interleaved only `TEXCOORD_0`, so artwork on a second UV set was decimated at **zero weight** while fabric UVs were protected at full weight | `listUvSets()` collects every `TEXCOORD_n` and prices them identically |
| **H5** | Lossy WebP is **4:2:0 chroma only**, which bleeds the hard saturated edges logos are made of | `texture-artwork.ts` replaces `textureCompress`; `smartSubsample` on for every texture, detected artwork at q95 / `alphaQuality 100` / 4096 cap |
| **H6/H3** | `solidifyMaterials` forced *every* BLEND material OPAQUE and double-sided *everything* | Decided per material from real alpha; cutouts become **MASK**, and MASK materials are no longer double-sided |

H4 also explains why `--uv-weight` tuning never helped: on those materials the
knob was not connected to anything.

**A measured correction that narrowed H4.** The first write-up claimed it hit any
material with `texCoord: 1`. Driving `prune()` directly showed otherwise — it
calls `shiftTexCoords`, so a *lone* second UV set is renumbered down to
`TEXCOORD_0` before decimation ever sees it, and is harmless. The hazard is a
material sampling **two or more** sets at once (fabric AO on UV0 plus a graphic
on UV1). The diagnostic keys on that, not on "any texCoord != 0", which would
have sent the next person chasing a phantom. Pinned by a test that drives
`prune()` both ways.

### 3. Fixtures that can fail — and immediately did

`seed:assets` now merges with `--meshopt`, and the placeholder tee carries a
printed graphic on a second UV set over a BLEND material with a hard cutout.

That change **found a live production bug within minutes**: the Meshopt decoder
builds its worker's source as a Blob and loads it through a `blob:` URL, Chromium
checks that against `connect-src`, and `connect-src` had no `blob:` entry. Every
production garment was raising a CSP violation on load. It was invisible because
the seeded placeholder was uncompressed — the *same* blind spot that let the
missing `meshoptDecoderLocation` reach production on 2026-07-29 with 177 tests
green.

**Rule:** a fixture that cannot exhibit the failure mode is not a fixture. If
production compresses, seed compressed. If production prints, seed a print.

### 4. The backlog

**The migration replay harness did not exist.** `archive/sessions/SESSION-2026-07-29.md` records
it as the fix for the data-loss incident; nothing was ever committed, so the
incident could recur exactly as before. It now replays every migration against
real SQLite with **foreign keys ON**, seeds every table generically, and fails if
any table that had rows ends up empty. One test reproduces the original loss and
asserts the harness catches it — a harness that cannot fail on the bug it was
written for is decoration.

It found two more latent bugs the same day:

- `add_events` and `add_raw_uploads` dropped a table while a live column still
  referenced it, guarded by `PRAGMA foreign_keys=OFF` — **a no-op on D1**, since
  SQLite ignores that pragma inside a transaction and D1 wraps statements in one.
  Fixed by ordering. `defer_foreign_keys` defers *checks*, not cascades, so the
  pragma alone would not have saved either.
- The initial migration's `down` dropped `users`/`media`/`products` before the
  `_rels` tables referencing them, failing with `no such table: main.users`.

**Shrink retries leaked Media docs.** Every re-run created a new doc and
overwrote `resultGlb`, stranding the previous one in the **public** bucket. The
`-2` in `cycling-all-colours-optimized-2.glb` is that leak, recorded in a
filename. Now retired *after* the replacement is attached, guarded by a reference
check that **fails safe** — any error, any unexpected shape, and the answer is
"still referenced". `scripts/find-orphan-media.mjs` cleans up what already
leaked, dry-run by default.

**Two silent-failure sinks closed.** The queue consumer's failure-reporting write
ended in a bare `.catch(() => {})` — twelve lines from the machinery written to
prevent exactly that, so the one failure that mattered most was guaranteed to be
silent. And `App.tsx` collapsed every load failure into one screen with nothing
recorded anywhere.

**Build and CI.** Decoders are asserted non-empty before the build proceeds — they
are generated and gitignored, so their absence was invisible in the repo *and* at
build time, which is indistinguishable from the bug the script exists to prevent.
Draco and KTX2 are now self-hosted alongside Meshopt, so **`gstatic.com` is gone
from the CSP entirely** (verified by encoding and rendering a GLB in each codec
through the self-hosted files). Two exit-code masks tightened. And the **shrink
container is now typechecked in CI** — it is not a workspace member, so
`pnpm -r typecheck` had been skipping the code that processes every real garment.

### Decisions worth keeping

- **`--keep-transparency` is a diagnostic, not a fix.** `<model-viewer>` has no
  order-independent transparency, so restoring BLEND on a multi-part garment
  trades one "half visible" for depth-sorting artefacts. Where alpha is
  implicated the answer is MASK.
- **The H6 quantization half was deliberately not touched.** `quantizePosition: 14`
  is a sensible default and loosening it costs size on every garment. If the
  bisect's `no-meshopt` run comes back clean, the targeted fix is a larger
  `quantizationVolume` or a bigger decal offset at export.
- **8 MB is probably not reachable for this garment.** 95 % of the file is
  geometry, so texture codecs and KTX2 cannot close it, and per-colourway
  splitting does not help because `KHR_materials_variants` shares geometry.
  Correct UV weighting is what buys headroom to decimate harder; if that is not
  enough, adjust the guideline rather than ship torn logos to meet a number.

### Verification snapshot

`pnpm typecheck` clean across 5 packages **plus the container** ·
`pnpm test` **252 passing** (from 187) · `pnpm build` clean · **10/10 e2e**
including the WebGL suite against a Meshopt-compressed model · CI green.
Manually exercised: all three CLI verbs, the bisect script end to end, Draco and
KTX2 renders through the self-hosted decoders, and the seeded fixture resolving
its decal to MASK.

**Still outstanding, and not a code problem:**

- **The artwork is not confirmed fixed.** Three mechanisms were real and no longer
  happen; nobody has re-processed the 382 MB raw file and looked at a logo. That
  needs the R2 credentials and the owner's eye — run the bisect.
- N001 is published as "Velocity Performance Tee" but the uploaded garment is a
  cycling suit. A content decision.
- Neither R2 bucket has a working lifecycle rule (see the correction above).

---

# 2026-08-03 — the audit that started outside the repo

Every previous entry in this log begins by reading code. This one began by
querying the running system: Cloudflare Workers/D1/R2, the public API, and the
live site in a real browser. **Almost nothing below was visible from the source.**

## The finding that matters most is a pair of timestamps

| | |
|---|---|
| Live GLB `cycling-all-colours-optimized-2.glb` built | 2026-07-29 14:34 UTC |
| The artwork fixes landed (commit `7bef9c4`) | 2026-07-31 16:37 UTC |

The artwork damage was photographed on the live site — the chest wordmark reading
`⬛HE EXTRA ⬛⬛⬛⬛E` where it should read `✳ THE EXTRA MILE` — which finally
answered the question `OPEN-ISSUE-ARTWORK.md` had carried for five days. But the
file serving it is two days older than the fix, so it answered a *different*
question than it appeared to. The fix remains untested. One **Retry** tick in the
CMS re-runs the fixed pipeline on the original raw file, which is still in the
ingest bucket, and settles it.

**The lesson generalises past this bug:** "we fixed it" and "the fix is running"
are different claims, and the repo could not distinguish them. The same shape as
2026-07-27, when a pipeline fix shipped to the CMS while the container ran a
three-day-old image. Both times the missing step was asking the platform what it
was actually running.

## Every published colour name was wrong

Read per-variant off the live model: Colorway 2 `#502626` maroon was labelled
"Navy", Colorway 3 `#E6AEAE` blush was "Black", Colorway 4 `#AEDCE6` powder blue
was "Crimson". Colorways 5 and 6 were never mapped at all, so two of the five
colours in the file were invisible to every buyer.

Nothing could have caught it. The names are free text; the mapping is a human
dropdown choice; and `variantsVerified` only checks that a chosen name *exists* in
the file, not that it is the right one. There was no fact anywhere in the system
that the two disagreed.

**So the fact was created.** `variant-colour.ts` reads each variant's dominant
fabric colour out of the file and `colour-name.ts` names it, and the CMS shows the
swatch beside the option. A maroon variant under a row called Navy is now visibly
wrong at the moment of choosing.

Three decisions worth keeping:

- **Area, not material count.** N001 splits 44 active materials per variant into
  18/14/6/4. Counting works there and breaks on a garment cut into many small
  panels of one colour, so the dominant fabric is chosen by summed triangle area.
- **CIEDE2000, not RGB distance.** RGB is perceptually non-uniform exactly in the
  dark saturated region sportswear occupies — two obviously different dark colours
  can sit closer than two shades of one hue.
- **The palette contains none of the observed hexes.** An earlier draft seeded it
  with the five measured values and every ΔE came out 0, which proves only that a
  lookup can find a value it was handed. With canonical values the five real
  colours land at ΔE 1.50–6.32 and still name correctly — that is a result.

## The artwork gate: block on facts, warn on statistics

Three checks now refuse to save a model, and one only warns. The split is the
whole design:

**Structural → blocking.** A primitive carrying artwork took the position-only
decimation path; an artwork material ended `BLEND`; an artwork `MASK` has a cutoff
other than 0.5. Each is a stated fact about the output with no false-positive
case.

**Statistical → advisory.** Bytes-per-pixel below 0.02. Measured on a 1024²
fixture: smooth content lands at 0.009–0.015 bpp at *every* quality, noise at
0.167–0.958. The metric cannot separate "legitimately flat label" from "destroyed
wordmark", and **a gate the owner learns to override is worse than no gate**.

The bpp check and its threshold had existed since the original investigation,
correct, and wired only into the manual `pipeline textures` command — never into
`inspectGlb`, which is what the container runs. The live damaged file trips it at
0.003 bpp. *The cheapest measurement of the reported damage was already written
and was connected to nothing.*

## Three traps, all now in CLAUDE.md

1. **`opaque` defaults differently** between `parseOptimizeArgs` (true) and
   `optimizeGlb` (false), so a hand-built options object skips the step that
   resolves a BLEND decal to a MASK cut-out. Found because an end-to-end test
   "failed" and was blaming the pipeline for something only the test had done.
2. **React sets `src` as a property on a custom element**, never an attribute —
   `getAttribute('src')` on `<model-viewer>` is always null.
3. **`webglcontextlost` never reaches a listener on the host**: not composed, so
   it does not cross the shadow boundary; and model-viewer 4.x renders into a
   *shared offscreen* canvas, so the one in the shadow root returns a `2d` context
   and `WEBGL_lose_context` on it does nothing. The real contract is
   model-viewer's own `error` event with `detail.type === 'webglcontextlost'`.

## Negative controls earned their keep twice

A test written for the context-loss handler passed with the handler disabled — it
was asserting a poster fallback the *old* code already did. Rewritten to assert
the distinct diagnostic, it fails without the change. A second test, written to
prove that fixing the `src` read made `VARIANT_NOTICE` reachable, **failed** — so
that claim was removed rather than shipped as a comment. `VARIANT_NOTICE` is still
unreachable for a reason not yet isolated, and `Stage.tsx` says exactly that.

**Both cost time and both were worth it.** A test that cannot fail is the failure
mode this repo has been burned by four times now; the only defence is to disable
the fix and watch.

## One plan item was wrong and was not implemented

The audit's own plan said to add `fileColours` to `GATED_FIELDS`. `Products.ts`
documents in detail why it is deliberately absent: gating it once blocked the
shrink robot's own write on a published-but-model-less product — it prevented
recovery from the very state it was complaining about. Implementing the plan would
have reintroduced a fixed production bug. Reporting was built instead
(`becameUnverifiedWhilePublished` → an Events row).

**A plan written from an audit is a hypothesis, not an instruction.** The code
comment was right and the plan was wrong, and the only reason that surfaced is
that the comment explained *why* rather than *what*.

## Also closed

`glb-shrink-dlq` had been configured since 2026-07-24 with **no consumer**, so a
job that failed three times evaporated. The Events table had collected real
failures for six weeks and **nothing had ever read it** — 8 × `model-load-error`,
13 × `variant-missing`, an uncaught React error. gitleaks lived in its own
workflow where `needs:` could not reach it, so a commit carrying a live key was
scanned, went red, and deployed anyway. The e2e suite ran Chromium twice and
called it a matrix, leaving iOS Safari — the browser a QR code actually opens —
completely unexercised.

## State

334 unit tests, 66 e2e across Chromium / WebKit / mobile Safari / Firefox /
SwiftShader. Five workspaces plus the non-workspace container typecheck; all
builds green.

---

# 2026-08-04 — the root cause, found by ticking Retry

Full detail in [archive/sessions/SESSION-2026-08-04.md](archive/sessions/SESSION-2026-08-04.md). Ten commits.

The session acted on the one recommendation the 2026-08-03 audit could not carry
out itself, and the **refusal** that came back was the finding.

## The wordmark was misread as sheer fabric

Ticking Retry produced no file. It produced a `PermanentJobError` — the gate added
the day before, blocking five artwork materials left on `alphaMode: BLEND`.
Chasing it found one mis-calibrated number.

Measured on the live `THE EXTRA MILE (Slogan)` texture, 1944×121: **66.38%**
transparent, **30.04%** opaque, **3.58%** mid. **96.42% at the extremes — a cutout
by any reading — and `BINARY_MID_FRACTION` (0.02) classified it `graded`**, i.e.
"leave it on BLEND". It missed by 1.6 points.

The cause is **high ink coverage**, not thin strokes: 30% of the strip is ink, so
there is a great deal of edge. A reviewer rendered real wordmark type at this size
across five faces and measured 1.2–2.3% mid — ordinary lettering was never at risk.

Both ways of getting this wrong had already shipped to a paying customer. Before
`7bef9c4` the branch forced `OPAQUE`, which ignores the alpha channel, so the 66%
transparent background painted its underlying RGB — **(240,240,240)**, a near-white
box across the chest, and that is the file live today. After `7bef9c4` the
`graded → BLEND` branch *added by the artwork fix to protect sheer fabric* caught
artwork as collateral. **The 2026-07-31 fix traded one bug for another**, invisible
because the live file predated it. The repo's opening pattern again: the fixtures
could not exhibit the failure.

The fix is **not** simply a wider band, and an adversarial review caught the first
attempt that was. `CUTOUT_MID_FRACTION` (0.05) governs only the BLEND→MASK
decision; `BINARY_MID_FRACTION` stays 0.02 because `character` also feeds a
*blocking* gate. `CUTOUT_MIN_TRANSPARENT` (0.05) exists because a uniformly
translucent inset measures 1.95–6.06% mid too, and MASKing it at 0.5 when its alpha
is ~0.35 **deletes** it — a hole, and MASK@0.5 is what the gate calls correct, so
nothing would catch it. `OPAQUE_FACTOR_THRESHOLD` (0.99) makes an explicit
`baseColorFactor[3]` beat anything inferred from pixels. Three tests, each verified
to fail when its own constant is reverted.

**Still open: the mechanism is measured, the render is not.** The corrected
pipeline has never produced a file, and only 1 of the 5 blocked materials has been
profiled.

## Also closed

`gitleaks` moved into `ci.yml` as a job the deploy `needs:`, which is what makes
the word "gate" true; `security.yml` was deleted (`.gitleaks.toml` kept citing it
until 2026-08-05). `deploy-shrink.yml` gained a `needs:` — the workflow shipping
the container that processes every real garment was the one nothing gated.

The container image was **not reproducible**: `npm install` with no lockfile and
`ktx2-encoder`/`meshoptimizer` floating on `^`. Non-reproducible squeezing looks
exactly like a random artwork bug. Now `npm ci` against a committed lock.

`glb-shrink-dlq` got its consumer; the Events table got its first reader in six
weeks (8 × `model-load-error`, 13 × `variant-missing`, an uncaught React error).
The e2e matrix gained WebKit, mobile Safari and Firefox, and `webgl.spec.ts` stopped
`test.skip()`-ing itself into a silent pass. Colour names are now read from the file
by area + CIEDE2000 rather than typed. Four high advisories fixed by override, not
allowlist — the allowlist is now empty.

## State

340 unit tests (re-measured 2026-08-05 across five workspaces: shared 28, pipeline
136, shrink 30, viewer 27, cms 119), 66 e2e. All green.

**Blocking item, unchanged and not a code change:** production serves
`cycling-all-colours-optimized-2.glb`, built 2026-07-29 14:34 UTC, predating every
fix. One Retry tick on raw upload #1 tests the fix and replaces it. See
[RUNBOOK.md](RUNBOOK.md) → "Re-processing a garment".

---

# 2026-08-05 — the artwork issue closes, and what it was hiding

Full detail in [archive/sessions/SESSION-2026-08-05.md](archive/sessions/SESSION-2026-08-05.md).

## Closed, and SEEN

The owner ticked Retry at 05:46:02 UTC; the pipeline succeeded in 87 seconds
(364.4 MB → 37.7 MB, `artworkVerdict: ok`). The output was then **rendered and
inspected** — the chest wordmark reads `THE EXTRA MILE` in full, the `RUN` mark is
intact. All 26 artwork materials resolved to `MASK`/0.5; whole-file census
`{ OPAQUE: 174, MASK: 26 }`, zero BLEND.

Only the Slogan ever needed the fix: the other four artwork textures measure
0.41–0.90% mid and were already `binary`. `CUTOUT_MID_FRACTION` is load-bearing
for exactly one texture, at a 28% margin. The bytes-per-pixel advisory fired three
times and **all three were false alarms** — vindicating the decision to warn
rather than block.

Locked with a **real** 13 KB fixture (the Slogan's actual alpha channel, extracted
from the raw export because `solidifyMaterials` runs before texture compression),
a five-artwork seeded fixture, and negative controls. Reverting
`CUTOUT_MID_FRACTION` now fails **5** tests including the full-chain e2e; it used
to fail 2. Suite 340 → **352**.

## ⚠ The finding that outlives the fix

A six-run sweep from the raw export rendered the wordmark **illegible** at
`--simplify-error 0.005` — and **every run passed all three blocking gates**. The
gates test `alphaMode`, which decimation does not change, and `artworkAtRisk`
cannot fire when `--uv-weight` puts the UVs inside the budget. Nothing in the
system measures whether the letters survived.

The repo's own pattern, one level up: in July the *fixture* could not exhibit the
failure; now the *gate* cannot.

Consequence: the `small` Detail level shipped visible damage while passing every
check, and was **deleted** rather than re-tuned. `--simplify` was also confirmed
not to be the aggression dial — the budget is.

`--simplify-error 0.001` gives 26.96 MB with a wordmark measurably identical to
the live 37.72 MB (mean │Δ│ 0.06/255). Verified, not applied — owner decision, and
now coupled to the `small` removal, which took away the escape hatch under the
40 MB cap.

## The placeholder data behind it

With the garment finally rendering, everything around it was setup leftovers:
the product was a "Tee" (it is a skinsuit), three colourways carried seeded
swatches while the file held five measured ones, and every poster was a hand-drawn
SVG **t-shirt**. All corrected; two previously invisible colourways are now live.

## Two live bugs found by verifying

The loading poster had been overflowing its stage by **926px** since launch — a
grid item's `min-height: auto` silently beating `max-height: 100%`, which read as
the image tiling. And Cloudflare's edge injects an inline beacon bootstrap that
its own CSP blocks on every page load; the fix is a dashboard toggle, still open.

## State

352 unit tests, 66 e2e. Five workspaces plus the container typecheck; viewer
builds. D1 backup and before/after payloads captured.

---

# 2026-08-06 — the gates learn to read

An agent-tooling audit that turned into closing the legibility gap. Full detail in
[SESSION-2026-08-06.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-08-06.md); this is the retrospective.

## The shape of the day

Four things that were written down as fact turned out to be false, and each had
been load-bearing:

| Belief | Reality |
|---|---|
| "CI's rasteriser will give different numbers from a dev Mac" | Identical to **three decimal places** across 4 runs / 2 OSes / 3 runner images. The eval has no golden image — it diffs two renders from the same browser in the same run, so the rasteriser cancels. This is why the `artwork` job had never been allowed to gate. |
| "The sweep remains the authority on a real garment" | `sweep-size-vs-artwork.mjs` **renders nothing**. Its own output reports `wouldShip: true` for run F, the run that renders the wordmark illegible. The authority was always a human opening a sheet the sweep did not produce. |
| "claude-mem is unused" | **Broken.** Zero observations across every project, because it shells out to a `claude` CLI that is not installed. 354 queued jobs retrying every 35 s. |
| "Cleaning the disabled plugins frees ~476 MB" | ~2 MB. 444 of the 446 MB was claude-mem. |

The pattern is the one this repo keeps paying for, one level up again: in July the
*fixture* could not exhibit the failure; on 2026-08-05 the *gate* could not; today
the *belief about the gate* was the thing that had never been checked.

## What shipped

- **`artwork` gates the deploy.** The only one of the five that looks at what a
  buyer sees; the others test `alphaMode`, dependencies, secrets and byte budgets,
  none of which move when decimation smears a logo.
- **`pnpm eval:artwork:real`** — the same method on the real 382 MB export,
  monthly, in its own workflow. Baseline is the full chain *minus decimation*, so
  the diff isolates the one stage no gate can see. Ceiling 4.2%, sitting between a
  shipped 2.990% and a known-illegible 5.770%.
- **The cached 404 became a control.** A bare browser-shaped GET on the post-deploy
  path only, with the body cancelled at the status line. Its regression test keeps
  the *blind spot* as an asserted fact, not just the fix.
- **A version pin** on `codebase-memory-mcp`, which `.mcp.json` could never provide.
- **`~/.claude` 476 MB → 30 MB**, and one vendored skill dropped for naming an MCP
  server this setup does not have.

## The near-miss worth remembering

The real-garment eval was first pointed at render.ts's `crop-chest` view, because
the name says chest. On N001 that frames the torso and hips **with the wordmark
clipped off the top edge**. Calibrated there, it would have measured how decimation
moves fabric, produced a believable number, and gone green forever.

It was caught by opening the PNG — the same act that has caught every artwork
problem in this log. The eval now refuses to run unless its camera target lands on
the largest artwork primitive, because a mis-aimed camera does not fail; it
answers.

## State

369 unit tests (was 366), 5/5 typecheck. The monthly real-garment workflow has
**never run** — its R2 read permission is the one thing this session could not
verify. Trigger it by hand once rather than waiting for the 1st.

---

# 2026-08-18 — all 24 findings of the 2026-08-17 whole-monorepo audit

Design and plan: kept privately since 2026-09-10, with the audit they answer.

## The gate that could not fail, and the two it hid

`node scripts/doc-citations.mjs` was a pure module with no entry point: **0 bytes of
output, exit 0, no document read**, while `CLAUDE.md` named it as the mechanism by
which every document is citation-checked. The audit ran it twice as its own
verification, declared itself clean, and `pnpm test` then failed that same document
with seven broken citations (M4).

Fixing it surfaced two more defects nobody had found:

- **`citedPaths` could not strip a line RANGE.** The expression had no branch for the
  hyphen, so `file.ts:53-80` kept the range as part of the filename and could never
  resolve. All seven of those failures were ranges.
- **`docs/` was walked ONE LEVEL DEEP.** The docs/reviews and docs/superpowers folders (deleted 2026-10-23) had
  never been read by anything. Widening it surfaced **eight** unresolvable citations
  across three documents at once. `git log --diff-filter=A` split them cleanly: three
  files really existed and were deleted by `a57b66d`; four **never existed** —
  filenames a plan proposed that the implementation did not use. That divergence
  between intent and what shipped was invisible to this repository until today.

The lesson generalises past this gate: **running a gate is not the same as checking
that the gate reads the thing you care about.** The audit made that mistake with the
bare command; this session made it one step removed, claiming a passing 406-test
suite had verified two documents the suite never opened.

## Corrections to the audit itself

- **H1 said the events table has no automated retention. It has had a monthly prune
  all along.** The gap was real but different: nothing MEASURED growth. Retention
  went 180 → 90 days and a 5,000-rows-per-24h alarm was built on the existing
  scheduled workflow — no new service, no new secret.
- **M3 omitted that `viewer-mobile-safari` already runs `devices['iPhone 13']`**, so
  the page handed to the skipped test was already a touch context. The fix was
  smaller than the finding implied, and its **measured outcome was that no defect
  exists** — the `(hover: hover)` guards are correct on WebKit.
- **N1 was already fixed** by `4bd23f2`, and fixed the better way: the stale "904
  tests" became "the full suite", a description that cannot rot.

## Two findings that shrank, one that grew

M6 and L8 were both scoped Low by one upstream fact — `shrinkFlagsFor` returns
hardcoded literals, so no operator text reaches the parser. Both were fixed anyway,
because the comment in the container described a control that did not exist, and a
future operator-editable flags field would have read it as confirmation.

M2 grew. It began as "six wrong strings" and became a publish-time gate, a
normalised comparison (RXPS vs R-XPS broke a post-deploy gate on 2026-08-17), and a
correction to `og:image:alt` in the viewer's static head that the audit never found.

## What was deliberately NOT done

- **No migration for the removed `cacheSeconds` field.** The nullable column stays,
  following the precedent recorded three lines above it for
  `analytics_cf_beacon_token`: a D1 table rebuild is not worth an unused column, and
  a `DROP` runs an implicit `DELETE` that cascades.
- **The `Cache-Control` VALUE is unchanged.** The plan had specified tightening it;
  that would have been an unrequested behaviour change to every repeat view. The
  finding was the inert knob, not the directives.
- **Poster filenames keep their `n001-` prefix** (N3). Invisible to customers,
  risky to rename live, zero benefit. Recorded in `docs/RUNBOOK.md` so it is not
  rediscovered as a finding.

## State

934 unit tests (was 899), lint clean across 271 files, typecheck 5/5, container
typecheck separate and green, `eval:artwork` unmoved at 1.650 / 3.070 / 9.370
against a 5.000 ceiling, bundle budget green with a new 90% warning naming `wasm` at
91%. Every new guard carries a negative control, and each was demonstrated failing
by hand rather than assumed from a green run.

---

# 2026-08-31 — audit remediation (2026-08-30 PM audit)

Continues the log after a **140-commit gap**. The root `CLAUDE.md` called this file
the "full history" while it stopped on 2026-08-18, which is finding L13-08 of the
2026-08-30 PM audit. Two things follow from that: entries resume here, and the
claim in `CLAUDE.md` was corrected rather than left to rot again.

## The cached-404 incident, in full

Demoted from `CLAUDE.md`, which had **three characters** of headroom against its own
39,000-character CI gate (finding L13-02). This is history; the rule that survives
in `CLAUDE.md` is the one-paragraph version.

`media.wear-run.help` is an R2 custom domain behind a 30-day edge Cache Rule, so a
request for an object that does not exist **yet** cached the miss for a month.

- **2026-08-06.** A model the shrink worker had just written returned `GET 404` — a
  28 KB Cloudflare error page — while `HEAD` returned **200 with the correct
  `content-length`**. The two landed on different cache entries. The cached 404 was
  **25 hours old**, from a probe made before the file existed. The object was intact
  in R2 the whole time (`wrangler r2 object get` returned all 28,271,780 bytes) and
  the same URL with `?v=1` served 200 immediately.
- **What was green while it was broken:** `artworkVerdict: ok`, the filesize, the
  `{OPAQUE, MASK}` census, and a `HEAD`. Swapping `glbAsset` on those signals would
  have put a 404 on the live page.
- **2026-08-13, the opposite direction.** Same URL, same minute: `GET` →
  `cf-cache-status: HIT`, `age: 49431` (~13.7 h against `max-age=14400`); `HEAD` →
  `DYNAMIC`. So the divergence is not specific to a cached 404 — `HEAD` does not
  share the `GET`'s cache entry at all. A session measuring cache behaviour with
  `curl -I` reads `DYNAMIC` and concludes the 27 MB model is uncached on every
  request. That is a plausible-looking performance finding and it is wrong.

**Closed 2026-08-31.** The media Cache Rule now carries
`status_code_ttl: [{400–499: 10s}, {500–599: 10s}]` beside its unchanged 30-day
default, so a cached miss lasts seconds. Proved on a fresh URL: `MISS` → `HIT age 0`
→ **`EXPIRED` 14 seconds later**, while the real 28 MB garment still returned
`206 / HIT` at `age 489670` and the pre-existing stuck 404 stayed at `age 1065989`
because it had been cached under the old rule. That last one is the cleanest control
available: same host, same rule, opposite behaviour, and the only difference is when
the entry was created.

The GET/HEAD divergence is **not** fixed by that and never will be — it is how the
edge keys entries. Read `cf-cache-status` off the GET's own headers.

## Also this session

- **Firewall.** The single custom rule skipped the WAF, Super Bot Fight Mode and
  seven legacy products for **every** address on `cms.wear-run.help`, admin login
  included. Narrowed to `/api/`. Not to `/api/public/` as the audit proposed:
  `apps/shrink` and the scripts call `/api/products`, `/api/raw-uploads`,
  `/api/media` and `/api/health` as non-browser clients, so that scoping would have
  put the garment pipeline behind bot protection.
- **workers.dev retired** on the CMS, closing a second hostname outside the zone
  that published `/admin` where no zone rule could reach it.
- **The restore guide restored zero files** and is rewritten and drilled.
- **A required check was flaky** — `viewer-mobile-safari` failed 2 of 3 CI runs on a
  media-query subscription that headless WebKit never notified. Fixed by listening
  to `resize` as well as `change`.

Full finding-by-finding status is kept in the private audit tracker.

## Rank 8 — a cached 404 no longer lasts a year, and the model's size is readable (2026-09-03)

Two Cloudflare rulesets on `media.wear-run.help`, both created by API with the master token
and both invisible from the repo except through `scripts/zone-security-probe.mjs`, which
now checks them daily from `uptime.yml`:

- **Cache Response Rule** `viewer-media-errors-no-store` (phase
  `http_response_cache_settings`, ruleset `c28759d48d684f53891165dd5afb81d9`):
  `http.host eq "media.wear-run.help" and http.response.code ge 400` → `set_cache_control`
  `no-store`. The 2026-08-31 fix capped the EDGE at 10 s for 4xx/5xx, but the Cache Rules'
  browser TTL override still stamped `max-age=31536000` on the 404 itself, so a browser
  that once asked for a file before it existed kept the miss for a year (audit DV-03).
  Cache Response Rules take precedence over Cache Rules. Measured on a fresh fake path:
  before `404 max-age=31536000 MISS→HIT`, after `404 no-store BYPASS`; the real bib
  object still `206 max-age=31536000 HIT`.
- **Response Header Transform** `viewer-media-timing-allow-origin` (phase
  `http_response_headers_transform`, ruleset `adb1a1371ff346a892cbe6a3f4e6bc2b`):
  `timing-allow-origin: https://viewer.wear-run.help` on every media response. Without it
  a cross-origin resource reports 0 bytes in Resource Timing, so the page's own analytics
  could never see the 20 MB model (audit LIVE-11). Proven on the live page: the bib's
  `.glb` entry now reads transferSize 23,539,775.

**Rollback:** `DELETE /zones/805d8ae5fa0dea40c960a2561f66d141/rulesets/<id>` for either
ruleset (write nothing inline — the auto-mode classifier refuses inline JSON bodies, so
`-d @file` for any PUT). Neither rule touches a 2xx on the media host or any other host,
and the probe's negative controls reproduce the exact pre-rule readings.

## Instruction-file history moved here, not deleted (2026-09-24)

The Opus 5.5 prompt audit took out every sentence in which an instruction file described
its OWN earlier wording ("this said X until DATE"). The model reading those files never saw
the earlier wording, so each sentence pointed it at a rule that no longer exists. PR #22's
rule is that history is never deleted, so the sentences are recorded here, verbatim, beside
the current statement that replaced them.

**Root `CLAUDE.md`**

- "`e2e` is in `deploy.needs` and was absent from this list until 2026-08-21" and "(**45s**,
  352 tests, four engines)" → "`e2e` gates the deploy"; "about 45s, four engines". The 352
  disagreed with the "355 passed, 6 skipped" two paragraphs later.
- "Until 2026-08-13 this paragraph claimed README's "Local development" list omits some of
  these. It does not, and had not for some time — caught by running the commands rather than
  re-reading the sentence" → removed; it carried no current rule.
- "`pnpm` may not be on `PATH` — MEASURED BOTH WAYS … Absent in earlier sessions; 2026-08-21 it
  WAS there (`/opt/homebrew/bin/pnpm`, exactly 10.33.0) … A THIRD STATE, 2026-08-27: the path
  EXISTS and does not run … `node@24` Cellar that Node 26.7.0 replaced … Since 2026-08-26 the
  PreToolUse guard rewrites a bare `pnpm` you type rather than refusing it" → one paragraph
  stating the three observed states, the child-process 127, and the guard's blind spot.
- "`node scripts/doc-citations.mjs` WORKS — this file claimed otherwise until 2026-08-19 and
  cost a session" → "is the fast local check".
- "Line RANGES resolve too, since 2026-08-18 — this said the opposite. The regex
  (`scripts/doc-citations.mjs:202`)" → "Line ranges resolve too: the `clean =` step". The
  line pin had rotted to line 248; the gate checks paths, never line numbers.
- "NOTHING AUTOMATED REFRESHES THAT PIN — this line claimed "Dependabot's `docker` ecosystem
  updates it" until 2026-08-20, and that was never true" → "NOTHING AUTOMATED REFRESHES THAT
  PIN."
- "(this said the opposite until 2026-09-03)", beside `eval:artwork` passing on macOS → removed.
  It also disagreed with the pipeline file, which dated the same correction 2026-08-29.
- "This said "Two more **live** in" until 2026-08-17 — without the word "traps",
  `claudeMd.test.ts`'s counter silently skipped it" → removed, and ENFORCED instead: the
  lesson had never been. The looser count needs the word "traps" too, so a sentence without
  it was invisible to both counts, which still agreed (measured: "Eleven more live in"
  passed). `claudeMd.test.ts` now also counts every "… more … live in" index sentence
  (`INDEX_SENTENCE`) and fails when one lacks "traps".
- "The live product is `rxps`, and this line said `n001` until 2026-08-15" → "it was `n001`
  until the rename on 2026-08-15".
- "`git user.email` is UNSET on this machine" and "all 372 commits here use the same address" →
  "An unset `git user.email` DEADLOCKS the merge … when this Mac had none". Both the global
  and the local value were set when this was re-read.
- Stale facts corrected in the same pass, not history: "only `deploy-shrink.yml` still does"
  (apt; it stopped on 2026-08-30), "because it probes `viewer.wear-run.help/n001/wine`"
  (`uptime.yml` probes `/rxps/wine`), and "live from the merge that deploys it" twice (live
  since 2026-09-16, PR #12).

**`tools/asset-pipeline/CLAUDE.md`**

- "CAUGHT LOCALLY SINCE 2026-08-13 — this paragraph said until then that "the only thing that
  executes this path is the Docker build triggered by a push to `main`", and that is no longer
  true" → "CAUGHT LOCALLY."
- "… `cycling-all-colours.glb` that everyone types from memory and that this very file
  documented until 2026-08-07" → the clause after "memory" removed.
- "Correction while building that: "the sweep remains the authority on a real garment" —
  stated here until 2026-08-06 — was wrong" → "The sweep is NOT the authority on a real
  garment."
- "This bullet said the exact opposite until the same day — "smaller AND faster … so this
  needed no viewer change" — which would have shipped an unloadable model" → removed, with
  "the fix attempt … is **unverified**": a cold load of the live site read `/draco/` on
  2026-09-24.
- "`pnpm eval:artwork` PASSES ON macOS — this said the opposite until 2026-08-29. The old
  wording: *"FAILS ON macOS AND PASSES IN CI. Local 15.290 / 16.070 / 18.760 against a 5.000%
  ceiling."*" and "that is what this note told you to do" → the 2026-08-29 numbers (kept
  exactly, now labelled fidelity / balanced / CONTROL beside the 5.000% ceiling, so the
  control reads as the negative control it is) and the two rules, reworded.
- "These twelve are the ones" → "These are the ones": the section holds twenty-four.

**`apps/viewer/CLAUDE.md`**

- "UNVERIFIED: it could not be reproduced locally …" and "draco never has" → verified live
  2026-09-24 (`customElements.get('model-viewer').dracoDecoderLocation` read `/draco/`).
- "THE SECOND HALF OF THIS PARAGRAPH WAS FALSE UNTIL 2026-08-20, AND IT IS THE REASON THE SUITE
  WAS TRUSTED. It said Playwright "sets `reducedMotion: 'reduce'` … so there is no transform to
  pollute it"" → "`reducedMotion: 'reduce'` IN `playwright.config.ts` NEVER REACHES THE PAGE".
- "Those three were written without their `apps/viewer/` prefix until 2026-08-12" → "Qualify
  package paths."

**`.github/CLAUDE.md`**

- "No `GITLEAKS_LICENSE` secret exists on the REPO — but one was created at the ORG level on
  2026-08-18, visible to all three repositories including the two PUBLIC ones, and no workflow
  in any of them references it. It is a leftover from the Action this trap replaced. Verified
  2026-08-30 by code search across all three repos: the only hit is this sentence." → removed:
  the org, and the secret with it, were deleted on 2026-09-02. The coverage reason stands.
- "IT IS NOT UNREADABLE — that claim was false and cost a session (L8-07)" and ""no test can
  read it" and "no test can read it FROM CI" are different claims, and the first one talked
  people out of running the command at all" → "one command prints it … run the command".
- "It was four checks until 2026-08-20, five until 2026-08-31, six until the org died on
  2026-09-02, five on the re-created repo, and six again since 2026-09-11" → "It holds six
  checks (read 2026-09-24)". The ruleset line above it said "five required checks"; it holds
  six.
- The hardening rules listed by the date each was added ("Since 2026-08-13 … Three more since
  2026-08-13 … all 12 had none … Two more on 2026-08-20, with the first container job … Five
  more since … One more on 2026-09-24") → one list of the sixteen rules.
- "`ci.yml` NO LONGER CONTAINS THIS STEP AT ALL … so the only apt path left in this repo is
  `.github/workflows/deploy-shrink.yml`. Everything below is that file's remaining risk" → "No
  workflow runs `playwright install-deps` any more" (deploy-shrink followed on 2026-08-30).

**`apps/cms/CLAUDE.md`**

- "Nothing below was reworded." → removed; the file has been edited since the split.
- "`tokens.test.ts` now scans JSX too … It previously read only `.css` … (Documented here
  because that file's own CLAUDE.md has 59 characters of headroom.)" → the rule, with its
  reason.
- "100 tests, Chromium + Firefox" → "Chromium, Firefox and WebKit (608 tests listed on
  2026-09-24)". "The whole printed catalogue is imported as of 2026-08-17 — the CMS holds 67
  products … 66 are drafts" → "was imported on 2026-08-17 … 66 of them then drafts".

**`.claude/skills/deploy-preflight/SKILL.md`**

- "THIS FILE SAID `n001` UNTIL 2026-08-17 AND THAT MADE THIS WHOLE STEP A NO-OP. Measured that
  day: `n001/wine` returns 404, 84 bytes …; `rxps/wine` returns the real 5-colourway payload at
  4,264 bytes … The rename happened on 2026-08-15 and the scripts and `uptime.yml` were fixed
  the same day; this file was missed." → "THE SLUG IS `rxps`, and a wrong one makes this whole
  step a no-op", with the reason.
- "This said `~4477 bytes` until then. The payload GREW because the per-garment sales copy
  landed (`customisationIntro`, `performanceFeatures`); nothing was lost." and "This line said
  `RXPS ... ~4264 bytes` until then. `productCode` went `RXPS` -> `R-XPS` on 2026-08-17 while the
  SLUG stayed `rxps`, so that rename has now rotted this file TWICE" → "Longer is fine; SHORTER,
  or a non-zero exit, is a stop", and "Re-measure this line whenever `slug` or `productCode`
  changes". The expected value, re-measured 2026-09-24, was unchanged: `R-XPS 5 colourways, 5265
  bytes`.
- "`pnpm` is not on PATH here … and a guard will refuse the bare one" (it has rewritten since
  2026-08-26) and "a miss recorded before the file existed is served for weeks" (errors on the
  media host are `no-store` since 2026-09-03) → corrected.

**`.claude/rules/viewer-headers.md`** kept only its pointer and its reason. The record of the
2026-09-05 check that proved path-scoped rules fire moved to `docs/CLAUDE-MD-MAINTENANCE.md`,
which until then still reported only the ambiguous 2026-08-20 negative.

## The 3D forensics fixes, an HD image button, and Mac processing (2026-09-27)

The 2026-09-27 forensics found rendering defects on the live garments that no gate had seen.
What changed, and what each was measured against:

| Fix | Before | After | Guarded by |
|---|---|---|---|
| Solid printed layers nudged by a fixed step (factor 0, units −64), cut-outs keep −8/−8 | Minecut's print drawn through the waistband 2.5 mm in front of it; Soccer collar pierced — 100% damage at the band | 0.0–0.1% | `apps/viewer/e2e/covered-print-webgl.spec.ts` (old record must fail, new must pass, one run) |
| Stitch thread stays soft (BLEND) | Thin stitch lines erased on 12 of 15 garments (Bib 2.88% of pixels) | Continuous stitching, soft like CLO's render | `tools/asset-pipeline/src/texture-artwork.test.ts` |
| Cut-out prints up to 4096 px on texture-family garments | Bib halftone squashed 4952×7014 → 1446×2048, dots blocky | 2892×4096, round dots, GPU 131 MB | `tools/asset-pipeline/src/strategy.test.ts` |
| `--normal-scale`, per garment, after a blink measurement | Soccer weave blink 0.79% front / 2.49% side | 0.17% / 0.82% | `tools/asset-pipeline/src/pipeline.test.ts` |

**Rejected, with the measurement:** alpha-to-coverage (worse on the Vest, Arisan, Capsule, the
men's jersey and Apex), and raising every texture limit. **Removed from the plan:** "fix the
Armor-Tech shine" — CLO wrote the leather at roughness 0.40, the pipeline already raises it to
0.50, so the rest is a CLO setting ([CLO-EXPORT-CHECKLIST.md](CLO-EXPORT-CHECKLIST.md) item 5).

**The HD IMAGE button.** A colour with a CLO studio render shows an HD IMAGE button beside the
camera buttons; nothing is downloaded until the visitor shows intent, and the dialog (base-ui,
lazy) opens full screen with pinch, double-tap and wheel zoom. The row had to become two pills:
with all four buttons in one it measured **318 px inside a 301 px plinth** at 320 px wide, and
335–388 px at large text sizes, pushing the page sideways — `apps/viewer/e2e/hd-image.spec.ts`
now measures the pills against the plinth, not the page edge. The dialog's styles load WITH the
lazy dialog (`apps/viewer/src/styles/hd-image.css`), after lighthouse's stylesheet budget failed
PR #77 with them on the page (37,505 B against 34,875); the page now carries only the button's
+308 B raw / +71 B gzip. Both budgets rose by exactly that measured growth (`lighthouserc.json`,
`scripts/check-bundle-budget.mjs`).

**Processing on the Mac.** Owner decision: garments are processed on the owner's Mac ($0), by
`scripts/process-local.mjs`, which runs the robot's own `shrinkFile`
(`apps/shrink/container/shrink-file.ts`) with the robot's flags and refusals, and refuses
pipeline output, a version drift from the container's lockfile, and a live garment whose raw
export does not match `raw/CANONICAL.json`.

**Reported, not fixed:** the viewer applies the print nudge on `load` but schedules no redraw,
so the very first frame is drawn un-nudged until anything moves.

## The garment page's first paint: the stylesheet moved into the page (2026-10-19)

On Chrome's "Slow 3G" (`apps/viewer/e2e/firstPaint.spec.ts`, RO-08) a garment page painted at a median
of 2,304 ms, with the render-blocking stylesheet 15 KB on the wire. It took 1,138 ms to arrive because
the browser asked for it in the same burst as the app script, its three preloaded chunks and the two
preloaded fonts (about 230 KB of brotli), and the line is shared between them. Measured on one build,
median of 5, cold cache:

| shell | first paint | page mounts |
|---|---|---|
| stylesheet linked, as before | 2,304 ms | 6,694 ms |
| the two font preloads removed | 1,892 ms | 5,827 ms, headline paints in the fallback face first |
| stylesheet inlined after `<meta charset>` | 884 ms | 6,691 ms, both fonts loaded when it does |

The owner chose the inlined stylesheet (nothing visible changes). `apps/viewer/scripts/inlineStylesheet.mjs`
does it at build time; the CSS file stays in `dist/`, so `scripts/check-bundle-budget.mjs` counts the same
bytes (stylesheet headroom is unchanged at 56 B: no dead CSS could be found to win more, see below). The cost:
a repeat visit re-reads the stylesheet inside the page (`index.html` is `max-age=0`) instead of from the
immutable `/assets/*` cache. The document went from 4.3 KB to 17.6 KB on the wire.

Looked for and not found: CSS the garment page never uses. Across 13 viewports, both colour schemes, touch and
mouse, hover, focus, the menu, error screens and print, 16 KB of the 60 KB sheet never matched, and nearly
all of it is states that were not triggered (the cookie card, the open menu, the custom cursor, error
screens). Four custom properties nothing in the viewer reads are used by the website, which shares the file.

Two tests that read the shell's stylesheet link (`related.spec.ts`, `vibecoded.spec.ts`) now read its `<style>`
too, and RO-08 checks the shell links no `/assets/` stylesheet, because its 2,400 ms ceiling would no longer
see the link come back.

## The pause when a garment's 3D first appears: measured, left alone (2026-11-12)

The loading-screens fix (plan `docs/superpowers/plans/2026-11-12-loading-screens-fix.md`, Task 10) asked
whether the page's longest freeze, the moment the downloaded garment is first drawn, was ours to fix.
A first Chrome trace said 1.35 s; that trace drew 3D in software. Re-measured on the live
`/products/rxps/wine` with the Mac's real graphics (ANGLE Metal), a phone screen and the processor slowed
4x, two runs, Long Animation Frame attribution:

| run | model ready by | longest frame | model-viewer's promise work | one frame callback |
|---|---|---|---|---|
| 1 | 2,473 ms | 409 ms | 106 ms | 288 ms |
| 2 | 2,262 ms | 408 ms | 108 ms | 280 ms |

The frame callback is attributed to Sentry's bundle (`prod-*.js`) only because Sentry's browser integration
wraps every `requestAnimationFrame` callback; the work inside is model-viewer drawing the 2.4-million-triangle
garment for the first time (geometry upload and shader compile). No time was attributed to the app's own
bundle (`index-*.js`). So there is nothing of ours to move: the real lever is the topstitch geometry (98.9%
of the triangles, `.claude/rules/viewer-model-viewer.md`), which is pipeline work outside this fix.

**Proved on 13 Nov 2026, with Sentry's file blocked.** Same setup: live `rxps/wine`, Metal graphics, a phone
screen, 4x CPU. Three runs each, alternating, with Sentry's lazily loaded bundle (`prod-*.js`) either loaded
or refused in the test browser:

| | longest frame | the frame callback |
|---|---|---|
| Sentry loaded | 418, 395, 395 ms | 292, 277, 278 ms (attributed to `prod-*.js`) |
| Sentry blocked | 415, 408, 387 ms | 275, 277, 274 ms (attributed to `model-viewer-*.js`) |

Sentry costs nothing here: its wrapper only changes whose name the browser writes on the frame.

## CI history moved out of `.github/CLAUDE.md`, not deleted (2026-11-27)

A prompt audit found two traps there that described steps no workflow runs any more (`apt` and
`playwright install-deps`). Each trap keeps a short rule in `.github/CLAUDE.md`; the full text it
replaced is recorded here, word for word.

**The `playwright install-deps` trap**

- **🟢 No workflow runs `playwright install-deps` any more — and while one did, it was
  bounded at 8 minutes and non-fatal on purpose: it is preparation, not a gate.**
  `ci.yml`'s `artwork` and `e2e` moved into the `mcr.microsoft.com/playwright` image (its
  tag must equal `@playwright/test`'s version; `workflowHardening.test.ts` enforces it)
  on 2026-08-20 and `deploy-shrink.yml` on 2026-08-30; the image ships the browsers and
  their system libraries. Below is the history that produced that decision.
  Measured normal cost 24 seconds. On 2026-08-18 a degraded Azure Ubuntu
  mirror — the log repeats `Ign: http://azure.archive.ubuntu.com/ubuntu noble
  InRelease` before falling back to the far slower `archive.ubuntu.com` — made it
  consume entire job budgets three times with nothing in the repo changed: `artwork`
  cancelled at 20m20s twice, then `verify` at 30m21s. **Raising a ceiling is the
  wrong fix**: `artwork` was raised 20→30, went green, and `verify` died at 30
  instead, because both jobs share one external dependency and lifting one ceiling
  only moves which job absorbs the outage. `e2e` and the artwork eval are the gates.
  A failed install emits a named `::warning::` so a browser that cannot **launch** is
  not debugged as a flaky test — that warning fired four minutes before the
  `browserType.launch` failure it predicted.

**The `timeout-minutes` and `apt-get` trap**

- **🟡 `timeout-minutes` kills the step's shell, not the `apt-get` that step started.**
  The child survives as an orphan, keeps installing, and keeps holding
  `/var/lib/dpkg/lock-frontend` — so the bound does not stop apt, it only stops
  waiting for apt, and the next step then runs against a half-unpacked system. On run
  32248711203 (`main`, b5621aa) `libevent-2.1-7t64` had been downloaded and not yet
  unpacked when e2e began: all 23 viewer-webkit tests died on
  `libevent-2.1.so.7: cannot open shared object file` while all 119 chromium/firefox
  tests passed. That reads as a WebKit regression and is not one.
  🟡 **Retrying is the wrong fix and was tried first** (run 32290202909): a second
  `install-deps` races the orphan, loses the lock immediately and exits 100 in five
  seconds — `dpkg frontend lock was locked by another process with pid 4625`. Five
  seconds reads like "nothing left to do" and is the opposite. Wait for the orphan; it
  is the thing doing the real work.
  🟡 **Waiting longer is also wrong** (run 32294473409): at a 10-minute wait apt still
  had not finished — 18+ minutes across both steps — and the `ldd` check then named
  thirty-three missing libraries, i.e. essentially the whole WebKit stack rather than
  one straggler. Waiting does not rescue a mirror that degraded; it only costs the job
  its headroom, taking `verify` to ~26 minutes against 30 and close to a `cancelled`
  conclusion, which reads as a failed gate and is not one. The wait loop's budget must
  stay strictly below the step's own `timeout-minutes` (18×10s = 3m inside a 4m step),
  or the step is killed before `dpkg --configure -a` and the final install can run —
  which is why 32294473409 ended on a lock error instead of finishing.
  ✅ **All of `ci.yml` stopped depending on apt on 2026-08-20** — `artwork` first, then
  `e2e` when it was split out of `verify`, both running in
  the `mcr.microsoft.com/playwright` image. Measured: `artwork` 142s against a
  107s baseline (+35s per run), and `e2e` 417s while `verify` fell 470s -> 159s by
  shedding it, so the run's long pole went 470s -> 417s — billed minutes up,
  wall-clock down. The image pull is 36-40s with a 60s tail (seven pulls).
  ✅ **And `deploy-shrink.yml` followed on 2026-08-30 — no workflow in this repo
  runs `apt` any more.** It was the last one, and it had kept both apt paths
  (`playwright install --with-deps` on a cache miss, `install-deps` on a hit) at a
  🟢 **20-minute** ceiling while ci.yml had already been raised to 30 *and* then moved
  to the container — so the file most exposed to the mirror outage was the one with
  the least headroom. It now uses the same `mcr.microsoft.com/playwright`
  image and installs no browser at all.
  🟢 **Keep this trap anyway.** Everything above is the reasoning, not the residue:
  it is why raising a ceiling is the wrong fix, why a retry races an orphan holding
  the dpkg lock, and why the wait loop's budget must stay strictly below the step's
  own `timeout-minutes`. The next person tempted to add an `apt-get` to a workflow
  needs all of it. **This is also the second half of the "two workflows duplicate the
  same gates" rule at the top of this file** — the container fix sat in ci.yml for ten
  days before anyone checked the other copy, exactly as gitleaks did for three months.

## More CI history moved out of `.github/CLAUDE.md`, not deleted (2026-12-03)

The owner approved shortening `.github/CLAUDE.md` on 2026-12-03 ("Shorten, keep every rule"):
it was 451 lines, more than twice the 200-line guide in Anthropic's memory docs. Each trap below
keeps its rule, its reason and its commands there, and says "Full text in the log"; the full text
it replaced is recorded here, word for word. The other seven traps were only re-wrapped.

### The gitleaks binary, not the Action

- **🟡 The `secrets` job runs the MIT gitleaks binary, not `gitleaks/gitleaks-action`.
  Do not "restore" the Action.** Two reasons, both measured 2026-08-18. Licence: the
  Action is **paid for organisations**, and the repo sat in the RUN-APPAREL org until
  2026-09-02 (`[RUN-APPAREL] is an organization. License key is required.`). Coverage,
  which still holds and matters more: run 32140573361 invoked it with `--log-opts=-1` and reported *"1
  commits scanned. scanned ~60 bytes ... no leaks found"* — sixty bytes, under a
  checkout that sets `fetch-depth: 0` precisely because "a secret is usually in an
  older commit". A green gate that scanned almost nothing, the same defect class as
  the citation command that exited 0 having checked nothing. There is no
  `--log-opts` now, so the full history is scanned every run against `.gitleaks.toml`.
  🟡 **The fix was applied to `ci.yml` only, and `deploy-shrink.yml` kept the
  action for three months.** Found 2026-08-25. That file has its own `secrets` job
  — correctly, since a scan in another workflow cannot appear in this deploy's
  `needs:` — and it still called the wrapper. Run 32506101672 (2026-08-21) reported
  **success** while logging `[RUN-APPAREL] is an organization. License key is
  required.` then `0 commits scanned.` and `no leaks found`. **Zero**, under the same
  `fetch-depth: 0` checkout — worse than the ci.yml case that prompted the original
  fix, which at least managed 1 commit and ~60 bytes. Unlicensed, the Action degrades
  to a commit range resolving to nothing rather than failing loudly, so the gate
  blocking the shrink deploy was inert and green. Both files now run the binary.
  **Generalises past gitleaks: this repo had two workflows that deliberately
  duplicated the same gates, so a fix to one was only half a fix.** 🟢 Resolved
  2026-09-29: the shrink deploy moved into ci.yml as the `deploy-shrink` job, which
  `needs:` ci.yml's own `verify`, `artwork`, `audit` and `secrets`, and
  `deploy-shrink.yml` was deleted. If a second copy of a gate ever appears again, the
  lesson holds: grep the other.

### The ruleset on `main`

- **🟡 `main` is guarded by ruleset `22763709` — read 2026-09-11: no deletion or
  force-push, a PR with 0 approvals, `code_scanning`, no bypass actors, and six
  required checks (listed below).** 🟡 **A PR no longer has to be up to date with `main`
  before it merges (owner, 2026-11-27).** The ruleset's strict status-check policy was on from
  2026-10-25, because two PRs that each pass alone can clash together (#252 made knip blocking
  while #256 added a script). It cost a second CI run whenever another PR landed first (#497 and
  #501 that day), and a merge queue, the tool for this, is for organization-owned repositories
  only (GitHub's page, read that day; this one is a user's). So a behind PR merges untested
  against the newest `main`: `main` then runs the browser tests itself, because
  `scripts/ci-already-tested.mjs` finds the files differ, and a clash shows there, before the
  deploy. To put it back, set the ruleset's `strict_required_status_checks_policy` to true
  again. 🟡 **Kept on purpose, re-decided by the owner on 2026-11-30 (audit INF-08):** with
  auto-merge on, two PRs can land minutes apart, each tested only against the `main` it
  started from. The owner accepted that because `main`'s own CI run gates the deploy, so a
  clash stops at `main` before it reaches a buyer, and because the record supports it: read on
  2026-11-30, `main` had 0 failed runs from 23 Nov 05:07 UTC to 30 Nov, none since the policy
  went off on 27 Nov, and 4 in its last 100 push runs (16–30 Nov: three `deploy`, one browser
  shard, all while the policy was still on). Do not switch the policy back on without asking
  him; re-read those numbers first (`gh run list --workflow=ci.yml --branch main --event push
  --limit 100 --json conclusion,createdAt`). On 2026-10-25 GitHub
  accepted a PATCH turning on secret-scanning validity checks and generic patterns, answered
  200 and stored `disabled` for both: not on this plan. The rules below carry its history. It first existed as org ruleset
  `21016174` (applied 2026-08-19, while the repo sat in the RUN-APPAREL org on GitHub
  Enterprise), alongside `production` restricted to protected branches and
  `sha_pinning_required: true`, which the repo already satisfied so it cost nothing.
  🟡 **A 40-hex SHA can still be the wrong object, and the hardening test cannot
  see it.** Found 2026-08-25 while pinning `aquasecurity/trivy-action`. For an
  annotated tag, `gh api /repos/O/R/git/ref/tags/vX` returns the **tag object's**
  SHA (`"type": "tag"`), not the commit's. Actions resolves `uses: repo@<sha>` only
  against a commit, so the tag-object SHA fails at runtime with the action simply
  not found. `apps/cms/src/workflowHardening.test.ts` passed the whole time: it
  asserts the 40-hex format and a version comment, both of which a tag object
  satisfies. It cannot assert more without a network call, and a unit test that
  reaches the network is a worse trade — so this is a doc rule, deliberately.
  🟢 **Since 2026-09-29 a CI step makes network calls of this kind:** `verify` runs
  zizmor with the job's token, whose online audits check pinned SHAs against each
  action's own repository (`impostor-commit`; `ref-version-mismatch` compares the
  `# vX.Y.Z` comment with the commit). Whether they name a tag-object SHA was not
  proven when it was added (the API was unreachable from that session), so keep
  dereferencing by hand. Reviewed zizmor exceptions live in `.github/zizmor.yml`.
  Dereference before pinning, and verify:
  ```bash
  gh api /repos/OWNER/REPO/commits/vX.Y.Z --jq .sha        # always the commit
  gh api /repos/OWNER/REPO/git/commits/<sha> --jq .sha      # 404 => not a commit
  ```
  🟢 All six pins in this repo were re-verified as commits on 2026-08-25.
  🟡 **Why exact commits matter, measured: on 2026-03-19 attackers force-pushed 76 of
  77 `aquasecurity/trivy-action` tags to credential-stealing commits (CVE-2026-33634).**
  Our pin `ed142fd…` is v0.36.0, released 2026-04-22 after the clean-up, signed and
  verified (checked 2026-10-01). 🟡 **Since 2026-11-04 the action does not install Trivy:** its
  installer downloads from `get.trivy.dev`, which stopped resolving on 3 Nov (NXDOMAIN; curl exit 6
  read as a failed audit), so `ci.yml` and `security-scans.yml` install it from the GitHub release
  with pinned SHA-256s and pass `skip-setup-trivy: 'true'`. Bump `TRIVY_VERSION` and both hashes in
  both files; `apps/cms/src/toolVersions.test.ts` fails if they differ. Never Trivy v0.69.4, the
  malicious release. 🟡 `security-scans.yml` (2026-10-01) publishes Scorecard, which
  forbids workflow/job-level `env` or `defaults`, containers, write permissions at the
  workflow level, and any action in its job beyond checkout, upload-artifact,
  upload-sarif, scorecard-action and harden-runner — break one and the publish fails.
  🟢 **History.** The org and its ruleset were deleted on 2026-09-02, leaving `main`
  unguarded while the repo was private on Free (the rulesets API answered 403 *"Upgrade
  to GitHub Pro"*). The repo went public on 2026-09-09 and was re-created clean on
  2026-09-10 as `hateem2121/RUN-APPAREL-W.D`, with audit material and supplier codes
  scrubbed from every commit. Rulesets are free on a public repository, and `22763709`
  was recreated there from this record the same day.
  🟡 **By owner decision (2026-09-03) the repo stays on Free.** Two consequences were
  recorded here for a private repo, and going public changed both.
  `actions/dependency-review-action` is gated `github.event.repository.private == false`,
  so it runs now. And the old storage rule (trim `r2-backup-*`, never `d1-backup-*`) is
  superseded: since 2026-09-10 both backup artifacts are age-encrypted before upload,
  because a public repository's artifacts are downloadable by any signed-in account —
  `apps/cms/src/publicRepoGuards.test.ts` fails on a plaintext one. The repository's own
  retention setting also caps every `retention-days` (measured 2026-09-10: an artifact
  asking for 90 days was given the repository's 30; the setting was put back to 90 the
  same day).
  🟡 **The required-checks list is a second copy of `deploy.needs`, and one command
  prints it** — it is repository config under the ordinary `repo` scope:
  ```bash
  gh api repos/hateem2121/RUN-APPAREL-W.D/rulesets \
    --jq '.[].id'   # then: gh api repos/hateem2121/RUN-APPAREL-W.D/rulesets/<id> \
    --jq '[.rules[]|select(.type=="required_status_checks").parameters.required_status_checks[].context]'
  ```
  Since the repo went public it is readable without any token (an anonymous `GET` of
  `rulesets/22763709` returned all six on 2026-09-24), and
  `.github/workflows/required-checks.yml` now compares it with `deploy.needs` on `main`,
  daily and after every `ci.yml` change (`scripts/check-required-checks.mjs`; it never
  gates a pull request, for the order reason below). It holds
  🟡 **six** checks (read 2026-09-24) — the Actions jobs `verify`, `e2e`, `audit`, `secrets`
  and `artwork`, all bound to integration 15368, plus **`Socket Security: Pull Request
  Alerts`** (integration 156372, added for L8-05 so a malicious-dependency finding can
  stop a merge). 🟡 **Socket had to be reinstalled on 2026-09-11** — it had been an org
  install and vanished with the org — and was required again only after it posted on
  PR head commits. Require *Pull Request Alerts*, never *Project Report*: a merge
  commit shows only one of the two, and reading that instead nearly produced a
  "correction" requiring a name Socket never posts. 🟡 **A red
  `github-advanced-security` check is not ours**: it was GitHub's *AI findings* preview
  (no workflow file; it posts as app 15368). It failed every PR with
  `CAPIError: 400 The requested model is not supported`, and was switched off on
  2026-09-11 under Settings → Advanced Security. It was never required. `e2e` was added when it was split
  out of `verify`, where it had been gating by living inside a job that gates. `needs:`
  stops the deploy; this list stops the merge. Split or rename a gating job and you
  must edit both, or a red gate silently stops blocking. The deploy-gating rule in
  `apps/cms/src/workflowHardening.test.ts` covers the `needs:` half only (and since
  2026-09-29 follows `needs:` through other jobs). 🟡 **Splitting a gate without editing
  either list is how `e2e` was sharded on 2026-09-29:** the tests run as the matrix job
  `e2e-shard`, and a small job keeping the id `e2e` merges their reports and fails unless
  `needs.e2e-shard.result == 'success'`. That last step is load-bearing — without it a
  failed shard makes `e2e` skipped, and a skipped required check counts as passed.
  🟡 Order matters here too, the same way it does for `production` below: add a check
  to this list only after a workflow exists on `main` that produces it, or every PR
  blocks forever waiting on a check that never runs.
  🟡 At one filled seat, any rule requiring an approving review would deadlock every
  merge — nobody can approve their own PR. Hence
  `required_approving_review_count: 0`, with the status checks as the gate and no
  bypass actors (read 2026-09-11), so a direct push to `main` is refused and everything
  goes through a PR.
  🟡 Order matters: setting `production` to protected-branches-only *before* `main`
  is protected blocks every deploy. Create the ruleset first.
  🟡 **Since 2026-11-07 (owner's yes) the `production` environment lets only `main` use its
  six secrets** — a custom deployment-branch policy naming `main`. It had no branch rule from
  the re-creation on 2026-09-10 until then: the org-era restriction above was never rebuilt, so
  a job on any branch (the weekly robot's, or one dispatched by hand) could read the Cloudflare
  keys by declaring the environment. Proved both ways: `r2-budget.yml` dispatched on `main` read
  R2 (run 42344834070), and on a throwaway branch was refused before any step ran (run
  42344944030, *"Branch … is not allowed to deploy to production due to environment
  protection rules"*). Every job that declares `production` runs on `main` (push or
  schedule), so a new one on another branch fails the same way — that is the rule working.
  Read it: `gh api repos/hateem2121/RUN-APPAREL-W.D/environments/production/deployment-branch-policies`.
  Undo: Settings → Environments → production → Deployment branches → No restriction.

### Editing a workflow: the hardening test

- **Editing a workflow? `apps/cms/src/workflowHardening.test.ts` gates it — eighteen
  rules, twelve with their own negative control.** Every workflow declares a top-level
  `permissions:` block that includes `contents`; every `uses:` names a full version tag the
  lockfile records (since 2026-11-07, below), or a 40-hex SHA with a `# vX.Y.Z` comment; every `actions/checkout` sets
  `persist-credentials: false`; no `run:` block interpolates `${{ github.event.* }}`,
  `${{ github.head_ref }}` or `${{ secrets.* }}` — carry it in `env:` and test
  `"$VAR"`; every `pnpm <script>` a workflow invokes exists; every job declares
  `timeout-minutes` (without it a hang runs to the 6-hour default — ci.yml records a
  step measured at 49s that ran 30+ minutes); no `pull_request_target`; every
  `runs-on` names a fixed image, never a `*-latest` label GitHub moves on its own
  schedule (`ubuntu-26.04` since 2026-09-29; actionlint 1.7.12 needed it listed in
  `.github/actionlint.yaml`, and `verify`'s first step fails by name if the image
  lacks a tool a workflow relies on); a Playwright
  `container: image:` tag equals the declared `@playwright/test` version and carries a
  `@sha256:` digest (since 2026-09-29); every job that can host it starts with the
  Harden-Runner network guard (it cannot run in a `container:` job), in watch mode
  everywhere — 🟡 **block mode on ci.yml's `deploy` was tried on 2026-10-25 and backed out the
  same day:** on a `westus2` runner the agent opens its firewall for one address per allowed
  host and drops the rest, so checkout failed in 26 s with `github.com:443` allowed (git
  dialled 20.29.134.23, the agent had recorded 140.82.116.4) and the job then hung until
  cancelled (step-security/harden-runner#708). 🟡 **#708 was closed on 2026-11-06** ("create a new
  issue if you still face this problem after using v2.22.4"), so since 2026-11-07 (owner) the
  `deploy` job runs in block mode with the 26-host allow-list (28 until 2026-12-01; every guard step on v2.23.0 since
  2026-11-30); the step's comment says how to back it out if a deploy fails on a blocked
  connection. 🟡 **Block mode has stopped a deploy once:** on 2026-11-23 a new pre-live check
  fetched Cloudflare's beacon host, which the list lacks, and #458 made the check ask our own pages
  only. Since 2026-11-13 (owner: "Low-risk two first")
  `r2-budget` and `diagnostics-digest` block too, each with exactly the hosts Harden-Runner recorded on two
  scheduled runs, and since 2026-11-30 (owner) `nightly-backup` does, with the seven hosts its 13
  reports from 13-29 Nov recorded. `deploy-shrink` stays in watch mode: on 2026-11-25 Docker served
  a layer from an Amazon S3 host that Docker's own allow-list page does not name, so its hosts are
  not stable yet. Every other job stays in watch mode; the
  tools `verify` downloads by version are watched by `tool-versions.yml` weekly,
  because Dependabot cannot see an `env:` pin — 🟡 and **since 2026-11-07 (owner) every workflow runs
  from GitHub's workflow lockfile**, `.github/workflows/actions.lock` (generally available since
  2026-10-28; GitHub calls it the strongest protection, superseding SHA pins; it also locks the
  actions our actions use, and each source repository's ids). `gh actions-lock` v0.4.1 wrote each
  `uses:` as a full tag (`actions/checkout@v7.0.1`) and the commit into the lock (CI's check has run
  v0.5.1 since 2026-11-29); Dependabot updates both in one PR. 🟡 Since 2026-11-08 `verify` also runs `gh actions-lock --verify` against GitHub and
  judges its JSON with `scripts/check-actions-lock.mjs`: a timeout once exited 0 having checked
  nothing, so GitHub not answering fails as "not checked", never as a pass. 🟢 Since 2026-11-08 `actions-changelog.yml` opens one issue a week
  when GitHub's Actions changelog has entries no earlier issue carries
  (`scripts/check-actions-changelog.mjs`); close it with what each entry means here. 🟡 The price, accepted: Scorecard's Pinned-Dependencies does not read the lockfile
  and measured 2 against 9 with SHA pins. The repository still requires SHA pinning, which GitHub
  counts as met for a workflow on the lockfile. Change an action and re-run `gh actions-lock`, or GitHub
  refuses the run outright (a mismatched commit: HTTP 422 at dispatch; a wrong repository id:
  "repository identity has changed" at Set up job — both measured); every job is
  in `deploy.needs` unless it is on the written non-gating allow-list; no key nests
  under a key that already has a value; every workflow `heartbeat.yml` watches exists
  and parses; `DEPLOY_MESSAGE` has no space; the vulnerability audit retries only on
  the network signature, within its job's timeout; and 🟡 a job that reads a secret in
  its `env:` or a step's `env:`/`with:` declares `environment: production` — every
  secret lives only there, so a job without it gets an empty string and still goes
  green. A failure names the file and line. 🟡 A `permissions:` block **replaces** the defaults rather than adding to
  them — omitting `contents: read` breaks `actions/checkout` with a **404** on
  what was then a private repo, which is how uptime.yml died silently for 23 hours. The
  injection rule was not theoretical: `uptime.yml` was pasting a dispatch input
  into shell in a job holding `GH_TOKEN`, found 2026-08-12.
  🟡 A `run:` step that goes through `pnpm --filter <pkg> exec …` executes with its cwd
  in that package, so a repo-relative path the shell just globbed does not exist there:
  nightly-backup's R2 copy failed every night from 2026-09-01 with `The file
  "backups/d1/….sql" does not exist` while the export, the replay and the artifact
  upload all passed. Anchor such paths on `$GITHUB_WORKSPACE`.

### A red `secrets` job

- **🟡 A red `secrets` job can mean gitleaks never downloaded.** Run 33264929752,
  2026-08-29: the release CDN answered **504**, `curl | tar` died on the truncated
  stream, and the PR showed `secrets: fail` on a branch with no secret in it. A failed
  fetch and a failed scan must never look the same — same class as the 403 note above.
  🟡 **It took out a whole nightly backup on 2026-11-08:** every github.com release download
  answered 504 for ~an hour, so `age` never installed and the D1 export behind it was skipped.
  The nightly backup now retries for 15 minutes and lets the in-account backup run without
  `age`; a final step still turns the run red.
  Both copies now `--retry 5 --retry-delay 3 --retry-all-errors` and download to a file
  before extracting: a retry resuming mid-stream would splice two responses into `tar`.
  🟡 **Read the count, not the colour.** A healthy run says `435 commits scanned.
  scanned ~6684770 bytes`; the two documented green-but-empty failures said "1 commits
  scanned ... ~60 bytes" and "0 commits scanned". 🟢 Since 2026-11-27 CI reads it too (#507):
  the job's last line fails the run when the count is under 90% of the non-merge commits git
  counts, or when there is no count at all.

### An unparseable workflow

- **🟡 An unparseable workflow is not a failed check — CI goes green.** Found 2026-08-30
  in PR #50. Scoping two secrets out of a job-level `env:` deleted the `env:` key and
  left `GH_TOKEN` orphaned under `timeout-minutes: 10`. A key cannot nest under a
  scalar, so GitHub could not parse the file and produced a run named after the **file
  path** with **no jobs** and `conclusion: failure` — which is not a pull-request check.
  All twelve checks passed. It was visible only in the Actions tab, on
  `diagnostics-digest.yml`, the one workflow that reads the Events table, which had
  already been silently dead once before for a comparable reason (a `permissions:`
  block missing `contents: read`).
  A parse guard in `apps/cms/src/workflowHardening.test.ts` now catches it: a key
  may not be indented deeper than a preceding key that already has a value. Biome does
  not lint YAML.
  🟡 After any workflow edit, look for a run named after the path:
  `gh run list --limit 5 --json name,conclusion`

### Scheduled runs are late

- **🟡 GitHub's scheduled runs are 19–90 minutes late — measured, n=11, every one.**
  2026-08-26 across `heartbeat.yml`'s last 11 `schedule` runs: 19, 33, 34, 36, 46, 50,
  53, 60, 84, 88 and 90 minutes after the `cron:`. Never on time, never early. So a
  `cron:` here is a queue position, not a deadline, and anything that treats it as one
  manufactures false alarms: the Sentry cron monitor was created with the default
  1-minute `checkin_margin` and logged `missed` on every cycle from that day forward
  while the workflow itself was healthy throughout — `00:44 missed` then `02:13 ok`,
  `06:44 missed` then ok. A watchdog that is wrong every cycle is worse than no
  watchdog: it is the state `uptime.yml` sat in for 23 hours in 8301e60, and it trains
  you to ignore the one alert that matters. Re-measure before assuming it improved:
  `gh run list --workflow=<file>.yml --json createdAt,event`
  🟡 **Re-measured 2026-08-30 and it is worse — and the delay is the wrong number.**
  Over 39 scheduled runs (08-19 → 08-30): worst single delay **331 min**, and **three
  runs were dropped entirely**. A margin sized on lateness assumes every run happens.
  The quantity that matters is the **gap between consecutive check-ins** — worst
  observed **818 min (13.6 h)** against a 6-hour cron, median 364.
  So `heartbeat.yml` tells Sentry to expect a check-in less often than the `cron:` (6
  hours), and `apps/cms/src/heartbeatMonitor.test.ts` asserts Sentry is never told to
  expect one sooner than the cron can deliver — it used to demand the two be identical,
  which is the wrong invariant. 🟡 **12 hours was not enough either: re-measured
  2026-12-03, the worst gap was 1,698 min (28.3 h)** and Sentry issue VIEWER-4 had 39
  false alarms. Since then (owner) Sentry expects one a day with a 12-hour margin, and the
  test fails if the window is not wider than that gap. Uptime itself is watched every 5
  minutes by UptimeRobot, so this only tells you the robots stopped. Re-measure the gap,
  not the delay: `gh run list --workflow=heartbeat.yml --limit 80 --json createdAt,event`

### Read check names off a PR head commit

- **🟡 Read a check's name off a PR head commit, never a merge commit.** A merge commit
  carries fewer check runs: `Socket Security: Project Report` appears on both, and
  `Socket Security: Pull Request Alerts` — the one worth requiring — only on the head.
  Reading the merge commit produced a confident "the audit has the wrong name"
  correction that would have blocked every PR forever on a check Socket never posts.
  Confirm across several PR HEADs before adding a name to the required-checks list.
  🟡 **Reading a red PR run (2026-09-03, PR #60 — three reds, none of them code).**
  `gh pr checks` reports a job cancelled by a second push as `fail`; read conclusions
  from `gh run view <id> --json jobs`. The runner is 2–3× slower than the Mac: a
  real-chain test over ~2 s here trips vitest's 5 s default there (pipeline.test.ts got
  its 60_000), and a bound measured after `load` on software WebGL (placeholder-webgl's
  800 ms) needs seconds. A fresh advisory can land between two runs of the same
  commit; the fix is the override floor + `pnpm install --no-frozen-lockfile`
  (audit-ci.jsonc records why), and CI's "Vulnerable advisories are:" list is the one
  to read — `pnpm audit`'s table ignores the allow-list.
  🟡 **CodeQL parses any file named `action.yml`, wherever it sits** — including under
  `docs/`, including a directory literally named `fake`. A committed fixture that
  contains the defect on purpose raises a real alert. Default setup has no
  path-exclusion config, so rename the fixture (`action.yml.fixture`) rather than
  dismissing an alert that will simply come back.
  🟡 **Default setup scans `actions` and `javascript-typescript` (and, since 2026-10-21, `python`) at the Extended suite
  since 2026-10-01 (owner)** — until then it scanned only the workflows; the first
  JS/TS run found 56 alerts on `main`. Measured on PR #111 with a planted command
  injection: the CodeQL check fails only on "New alerts in code changed by this pull
  request", so an old alert does not block a PR — unless the PR edits code inside that
  alert's data flow, which makes it count as new (#111's escape change re-raised two
  host-pattern alerts that were already open). Fix at the root rather than dismissing.
  The JS/TS analysis takes ~2 min and runs beside the ~13-minute CI run, so PRs wait no
  longer. Undo: `PATCH …/code-scanning/default-setup` with `languages:["actions"]`.
  🟡 `verify` also runs Knip, and since 2026-10-25 it blocks (`pnpm exec knip`, owner decision of
  24 Oct): an unused file, export or package fails the PR. Every ignore and every named entry in
  `knip.jsonc` says why — `sharp` is loaded from `tools/asset-pipeline` on purpose, not via Next.
  A new hand-run script fails it until listed there with who runs it.
  🟡 **`cache-mode` (GA 2026-09-10) is set on every workflow since 2026-10-01 except
  `security-scans.yml`:** `none` where no job touches the cache, `read` for android-chrome,
  lighthouse-live and voiceover, and in ci.yml `none` with `write` on only verify, e2e,
  audit and lighthouse (the jobs that save the pnpm store). actionlint v1.7.12 (the newest)
  predates the key, so `.github/actionlint.yaml` ignores exactly `unexpected key
  "cache-mode"` — a typo such as `cache-mod` still fails `verify` (checked). Scorecard's
  publish check rejects any actionlint warning in the file that publishes, so
  security-scans.yml must never get the key; Scorecard's other checks tolerate it. Note
  setup-node caches automatically only for npm, never for this pnpm repo, so only an
  explicit `cache: pnpm` uses a cache here. Drop the ignore once actionlint knows the key.

### CI's WebKit and a stale computed style

- **🟡 CI's WebKit reports a stale computed style, and no write beats it.** 2026-09-05,
  `.page`'s bottom reserve, read on one element in one pass:
  `attr "padding-bottom: 107px !important;"  prio "important"  pad "73px"` — an
  important inline declaration losing the cascade, always to the previous value. Seven
  mechanisms reported that same stale number: a custom property, a bare `var()`, an
  inline style, a forced `offsetHeight` reflow, `!important`, a rAF-deferred write out
  of the ResizeObserver, and a pure-CSS rem floor that cannot be stale for any reason of
  ours. The engine never recomputes after Playwright's `addStyleTag` changes
  `html { font-size }`; macOS WebKit, Chromium and Firefox all do, and a real visitor's
  text-size setting is a different path entirely. **Confirm a test's setup took effect
  before asserting on it** — six CI rounds went into fixing a page that was never
  broken. The specs now `test.skip()` with the measured numbers when the precondition
  demonstrably did not apply; asserting on a page whose setup never landed is measuring
  the harness.

### `gh run rerun --failed` cancelling itself

- **🟡 `gh run rerun --failed` can cancel itself on this workflow, and reports `cancelled`
  rather than an error.** Measured 2026-09-07. `ci.yml` cancels in progress on every
  branch except `main` (never there, since 2026-08-31), and a re-run of a job is placed in
  the same concurrency group as the run it belongs to — so on a pull request it queues,
  starts, collides with its own parent and is cancelled. Nothing else had pushed; the
  branch was quiet.
  The trap is what that looks like: the run's conclusion flips from `failure` to
  `cancelled`, so the evidence of the original failure is gone from `gh run list` and the
  obvious reading is "somebody pushed over it". **Then there is no way to re-run one job.**
  To decide whether a failing test is flaky or real, push an empty or trivial commit and
  read the fresh run — and confirm nothing is in flight first, because a push during a run
  cancels that one too (the trap the root `CLAUDE.md` records).
  🟡 **Not every time — re-measured 2026-09-18.** `gh run rerun 35311293630 --failed`, on a
  `pull_request` run with nothing else in flight, ran attempt 2 to `success` and cancelled
  nothing. So try it first, then read the run's `conclusion`. Push an empty commit only if
  it comes back `cancelled`.

### A pull request opened with `GITHUB_TOKEN`

- **🟡 A pull request opened with `GITHUB_TOKEN` waits for a person to start its checks.**
  GitHub's docs ("Triggering a workflow", read 2026-10-03): its `pull_request` event
  "creates workflow runs in an **approval-required** state", and a user with write access
  starts them with **Approve workflows to run** in the merge box; only `workflow_dispatch`
  and `repository_dispatch` runs start as usual. `refresh-skills.yml` opens its weekly PR
  this way, and its body tells the owner to read the diff, then press that button.
  ✅ **Measured on the first robot PR (#123, 2026-10-03), and it overturned the note that
  stood here:** the held `ci.yml` run sat at `action_required` with **0 jobs**, while the
  run the robot started itself (`gh workflow run ci.yml --ref <branch>`) went green on the
  same commit and did not count. GraphQL's `isRequired(pullRequestNumber:)` named the held
  run's checks as the required ones, so the PR stayed blocked with every check green until
  that run was approved (the button, or
  `gh api -X POST repos/hateem2121/RUN-APPAREL-W.D/actions/runs/<id>/approve`). The PR had
  also been given an approving review first, so whether the ruleset needed that too was not
  separated: if a robot PR is still blocked once its checks pass, approve the PR. The robot
  stopped dispatching `ci.yml` the same day and no longer holds `actions: write`. CodeQL's
  default setup and Socket's check started without the button. Opening the PR at all needed
  the repository setting *Allow GitHub Actions to create and approve pull requests*,
  switched on 2026-10-03 by owner decision (the ruleset still requires 0 approvals).

## Two Cloudflare bot settings were off, and two notes still blamed them (2026-12-09)

Re-tested on the owner's decision of the same day, after a setup audit found the dashboard
showing **Precursor off and Bot Fight Mode off on both `wear-run.com` and `wear-run.help`**
(AI Labyrinth off too). *When either was switched off is not known.* Nothing was changed in
Cloudflare; the notes below were updated to what was measured. The old text is kept here, not
deleted.

**What the notes said before.**

- `.claude/rules/viewer-headers.md`, first trap: "The inline-script CSP violation is Cloudflare
  Precursor, and it is not fixed" — Sentry VIEWER-8, archived not resolved; only
  `sec-fetch-mode: navigate` reproduces it, plain `curl` reports it fixed.
- `.github/CLAUDE.md`: "Anything CI fetches from a `wear-run.help` host can 403 from a runner" —
  free-plan Bot Fight Mode intermittently blocks datacenter traffic.

**Test 1 — the navigate-mode request, the way the note says (08:10–08:13 UTC).**
`curl` with `sec-fetch-mode: navigate`, `sec-fetch-dest: document`, `sec-fetch-site: none`,
`sec-fetch-user: ?1`, an `accept` for HTML and a Chrome user-agent, and a fresh `?x=<random>` on
every URL, redirects followed, each beside a control without the `sec-fetch` headers:

| URL | final page | `challenge-platform` | `precursor` | `__CF$cv$params` |
|---|---|---|---|---|
| `wear-run.com/products/rxps/wine` | 200, 94,532 bytes | 0 | 0 | 0 |
| `viewer.wear-run.help/rxps/wine` | 301 to the line above, same | 0 | 0 | 0 |
| `cms.wear-run.help/admin/login` | 200, 60,756 bytes | 0 | 0 | 0 |
| `wear-run.com/` (through `www.`) | 200, 236,039 bytes | 0 | 0 | 0 |

The control (no `sec-fetch`) matched the navigate request on every row, as it did on 2026-09-04
for the opposite reason: that day only the navigate request showed an injected script.
`wear-run.help/rxps/wine` answers 308 to `wear-run.com/rxps/wine`, which is a 404 page (34,149
bytes, no injection); that URL shape is not a garment page. On the garment page the three inline
scripts without a `src` each carry a `sha256` that the `content-security-policy` header lists
(3 of 3). The home page's CSP uses a per-request nonce, so a hash check does not apply to it.
A real Chrome load of the garment page (a navigation, `type` "navigate") found 0 scripts and 0
resource requests naming `challenge-platform` or `precursor`, and no console CSP message.

**Test 2 — Sentry, read through the Sentry connector.** `VIEWER-8` answers **404**. A `csp` search in
the `viewer` project over 90 days returns no issue. The org's `logger:csp` events over 90 days:
**1**, `VIEWER-S`, 2026-12-01, `connect-src` blocked from `viewer.wear-run.help/sw.js` by a
service worker on Chrome Mobile 158 — not an inline script, and proof that CSP reports reach
Sentry. The `viewer` project's oldest error event is 2026-11-20 and its oldest issue
2026-11-09 (`VIEWER-4`, the heartbeat monitor), so the 404 fits VIEWER-8's events having aged
out of retention and says nothing about September to mid-November. **No negative control:**
Precursor was not switched back on to prove the probe can see it.

**Test 3 — a runner against the `wear-run.help` hosts.** The log of every `Uptime` run from
2026-11-11 19:42 to 2026-12-08 18:47 UTC (53 runs: 45 success, 7 failure, 1 cancelled) holds
no 403 or 429 line outside the workflow's own echoed script text; the 7 failures were a
header assertion on the garment page's cache control (six runs, 15–17 Nov) and a missing
beacon tag (22 Nov), not a 403. A run started with `workflow_dispatch` (48259053305, 08:14–08:16
UTC, success): `cms.wear-run.help` health 200, viewer 200, 51 model checks "OK", a poster check
OK, no 403 or 429; the only "inconclusive" line was a DNS TXT lookup (`ENODATA`), unrelated.
Not read: uptime runs before 2026-11-11 (the scan was stopped at 53 of 100), and the other
scheduled probes' logs.

**What is now true.**

- Precursor's inline script is not injected on any host today, and nothing in this repository
  made that so. The rule keeps its re-test recipe in case the dashboard switch is flipped back.
- Bot Fight Mode was already **off since 2026-08-06** according to `docs/RUNBOOK.md` (read
  through the API that day). So the "403 from a runner" note kept blaming a setting that was off
  for four months of its life; the July rollback and the 5 August failed deploy were real, but
  later 403s have no recorded cause. The note now says "cause not established".
- Code written because of these behaviours was **left in place** in this change. The list is in
  the pull request.

## A release stopped by a garment's old kept copy (2026-12-24)

Issue #1085. The deploy of 58e6c865 stopped at 07:09:15 UTC at the pre-live payload smoke test:
`r-sps/sage` answered 200 with 5 colours, 5 posters and 10 facts, and no `glbUrl`. The first
suspicion was a `media` row that Payload had not filled in. The Workers' own logs say otherwise.

| UTC | What the logs and the kept copies show |
|---|---|
| 23 Dec 17:49:38 | The Portland data centre's store takes its copy of `r-sps/sage`. The garment is still "3D coming soon", so the copy rightly says `glbUrl: null, modelComingSoon: true` |
| 23 Dec 18:44:37 | The 3D file is attached in the CMS. The save marks every kept copy stale; it deletes none (`src/lib/contentVersion.ts`, since 2026-10-25) |
| 24 Dec 00:08 | `scripts/live-products.mjs` starts to require a model for `r-sps` (#1075) |
| 24 Dec 07:09:15 | The runner is the first to ask Portland for it since. The store answers in 5 ms with the old copy, and only then renews it. Nothing was drawn for that request |

**Why it was not a failed read.** Every drawing of `r-sps/sage` after 23 Dec 18:47:37 lost its race to
the shared R2 copy, so none of them reached a store, and that R2 copy names the model in all three
buckets. The database stall of 07:06:18 drew the garment too; that drawing was thrown away.
What Cloudflare documents is what happened: the first request for a stale copy "immediately
receives stale content" (Cache changelog, 2026-02-26, read 2026-12-24).

**Reproduced live the same day.** The Training Trouser's new design was saved at 07:56 UTC. At
08:00:22 its six addresses were asked from Pakistan (Singapore data centre), each once: four
answered `api-cache;desc="hit"` with the old colours and the old 3D file. Eight seconds later all
six answered with the new ones.

**What it means for a visitor.** The first person in a region to open a garment after a save gets the
garment as it was before the save, for up to `STALE_SECONDS` (a week). That is the 25 Oct trade,
and for a garment that has just got its 3D it means one more "3D coming soon" page per region and
colour. **What it means for a deploy:** a garment that has just got its 3D can stop the next release
once, from a region that has not been asked since; the failed request is what renews the copy.
Changed the same day (D65): such a save now deletes the garment's copies.

**The hole the suspicion found.** It was real, though it did not cause this. Payload leaves an
unfilled file as its bare id and raises nothing, and the projection read that as "no file": a 200,
fit to be kept for a day. Since this change `toMediaAsset` tells the two apart; the endpoint reads
the garment once more and then answers an error that nothing keeps. No live garment is affected:
the backup check of 07:06 UTC that day (`scripts/verify-backup.mjs`, `foreign_key_check`) found no
file link without its row.
