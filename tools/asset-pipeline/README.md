# RUN APPAREL — GLB Asset Pipeline

Merges CLO's per-colourway GLB exports into **one production GLB per product**, with every
colourway bound as a `KHR_materials_variants` entry named after its CMS `variantId`.

> **Why this exists:** CLO's native multi-colourway combined export is not reliable —
> it typically produces one GLB per colourway, and past combined exports have had
> material-linking bugs. **Never assume a raw CLO export is publish-ready.** Every
> product GLB must pass through this pipeline and its validator before upload.

## Commands

Run from the repo root (or inside `tools/asset-pipeline` with `pnpm start`):

```bash
# 1. Merge per-colourway exports into one production GLB.
#    Textures are re-encoded to WebP and capped at 2048px by default — the
#    dominant size win for CLO exports, which ship mostly uncompressed PNG.
pnpm run pipeline merge --out output/n001.glb \
  raw/n001-navy.glb=N001-NAVY \
  raw/n001-black.glb=N001-BLACK \
  raw/n001-crimson.glb=N001-CRIMSON

# 1b. Optimize a single GLB (e.g. a separate-glb-per-colour export). Same
#     compression policy as merge.
pnpm run pipeline optimize output/n001-navy.glb --out output/n001-navy.opt.glb --meshopt

# 2. Validate against the CMS colourway variantId list. --strict turns any
#    publish-readiness warning (raw CLO generator, oversize, uncompressed
#    textures) into a non-zero exit for CI gating.
pnpm run pipeline validate output/n001.glb --expect N001-NAVY,N001-BLACK,N001-CRIMSON --strict

# Generate placeholder seed assets (development only)
pnpm run pipeline placeholders --out output/placeholders
```

### Diagnostics — for looking at artwork instead of guessing at it

```bash
# Texture inventory: dump every texture to PNG with a manifest saying which
# materials and slots use it, WHICH UV SET it samples, and what its alpha
# channel really contains. Processes nothing, so it is the cheapest first step.
pnpm run pipeline textures raw/garment.glb --out output/textures-raw

# Screenshot a GLB through <model-viewer> from fixed angles, including tight
# crops where printed logos live. Flat neutral lighting, shadows off, so a diff
# shows the artwork rather than the lighting.
pnpm run pipeline render output/n001.glb --out output/renders/after

# Contact sheet: A | B | amplified difference, per view, with the real numbers.
pnpm run pipeline compare output/renders/before output/renders/after --out sheet.png
```

`render` needs a Chromium. Where Playwright's own download is absent (CI images,
dev containers) point `PLAYWRIGHT_CHROMIUM_PATH` at the preinstalled one — the
same variable `apps/viewer/playwright.config.ts` already reads.

**To find which pipeline stage damages printed artwork**, run all of it at once
against the raw file:

```bash
node scripts/bisect-artwork.mjs raw/garment.glb --out output/bisect --detail small
```

That runs the full production chain five times with one stage removed each time,
renders every result, and writes a contact sheet per run against the unprocessed
original. See `docs/OPEN-ISSUE-ARTWORK.md` for how to read the output.

### Hand-run tools

Nothing in CI or in `pnpm test` runs these. Each is run by hand from `tools/asset-pipeline`
against real exports, and each prints the table a number in the source was drawn from, so the
number can be re-checked when a new garment arrives instead of being trusted.

- `scripts/artwork-detail-census.mjs` — per print: bytes, ink share, bytes per ink pixel and the
  share of ink on a colour edge. The "artwork stored suspiciously small" line in
  `src/textures.ts:130` is drawn from it.
- `scripts/fabric-texture-census.mjs` — per colourway: the fabric picture's dominant colour, how
  busy it is, and whether one texture is bound to every colourway. The "plain fabric" stdev range
  in `src/variant-colour.ts:316` comes from it.
- `scripts/ink-softness-census.mjs` — per print: the share of part-transparent pixels over the ink
  and over the whole texture, next to the verdict the cut-out rule gives. The soft-versus-hard line
  in `src/textures.ts:300` is drawn from it.
- `scripts/bisect-artwork.mjs` — runs the production chain five times with one stage removed each
  time and renders every result, to find which stage damages a print (the command is above).
- `scripts/sweep-size-vs-artwork.mjs` — file size and the gates across `--simplify-error` values,
  from the raw export; it renders nothing (see the warning below).

### The two artwork evals — the only automated check on *legibility*

Everything else here (and the three blocking gates in `optimize`) tests structure:
`alphaMode`, `alphaCutoff`, whether the position-only fallback was taken. **None of
them changes when decimation smears a logo.** These two render the print and
measure how much of it moved.

```bash
pnpm eval:artwork        # synthetic fixture, ~2 min, no raw export — GATES EVERY DEPLOY
pnpm eval:artwork:real   # the real N001 export, ~2.5 min — MANUAL + LOCAL, needs raw/
```

Both take `--calibrate` (print the damage curve instead of asserting) and
`--keep <dir>` (keep the GLBs, renders and contact sheets).

Both assert a **negative control** as well as the shipped preset: `--uv-weight 0`
removes the mechanism that protects printed graphics, so it *must* register as
damage. If it stops doing so, the eval fails itself and says it has gone blind.
That is what stops either becoming a green test that cannot fail. **Never raise a
ceiling to make one green** — open the contact sheet it names.

Measured on the real garment, 2026-08-06, reproducible to three decimal places
across three runs:

| preset | changed | |
|---|---|---|
| `fidelity` | 0.980% | shipped, strictest |
| `balanced` | 2.990% | shipped |
| `--simplify-error 0.005` | 5.770% | sweep run F — renders the wordmark illegible |
| `--uv-weight 0` | 5.810% | negative control |
| **ceiling** | **4.200%** | |

⚠️ **`sweep-size-vs-artwork.mjs` renders nothing.** It measures size and the gates,
and it reported `wouldShip: true` for all six runs of the 2026-08-05 sweep including
run F above. It is the right tool for *where the size floor is*; it was never
evidence about letters.

⚠️ **`eval:artwork:real` refuses to run on the wrong file, the wrong camera, or a
camera aimed at the wrong place.** Three guards, all because a bad input here does
not crash — it produces a plausible number for the wrong thing:

| Guard | Catches |
|---|---|
| SHA-256 vs `raw/CANONICAL.json` | a re-export or different upload at the same path |
| aim: every view's `target` within tolerance of a print | a camera pointed at fabric |
| `cameraFingerprint` vs the calibration | a changed **zoom** — the aim guard cannot see this |

The zoom is *pinned*, not range-checked, because model-viewer clamps orbit radius
to its own framing of the bounding sphere (0.445m / 0.300m / 0.180m render
pixel-identically), so the distance in the orbit string is not the real camera
distance and any projected-size calculation from it would be fiction. `fieldOfView`
is the only working zoom control — and widening it keeps the camera aimed at exactly
the same point while the crop fills with fabric.

The default `crop-chest` view frames N001's torso and hips with the wordmark clipped
off the top edge — those angles were framed for a t-shirt.

Per-garment config (views, ceiling, tolerance) lives in `raw/CANONICAL.json`, not in
the script. There is no environment override for the ceiling; `EVAL_REAL_CEILING`
was removed on 2026-08-07. Tune with `--calibrate`, **look at the contact sheets**,
then edit the manifest next to the evidence.

`--all-variants` measures every colourway rather than the default one. Off by
default because it multiplies the render count; when it is off, the run prints
exactly which colourways it did **not** measure.

### Compression flags (`merge`, `optimize`)

| Flag | Default | Effect |
| --- | --- | --- |
| _(textures)_ | **WebP, 2048px** | Re-encode every texture to WebP (via `sharp`). |
| `--no-webp` | — | Keep original texture formats (skip re-encoding). |
| `--ktx2` | off | KTX2 / Basis Universal textures (see below). |
| `--max-texture <px>` | `2048` | Cap texture width/height, aspect preserved. |
| `--quality <n>` | `82` | WebP quality (1–100) / KTX2 ETC1S quality (1–255). |
| `--meshopt` | off | Meshopt geometry compression — fast decode on low-end mobile. |
| `--draco` | off | Draco geometry compression — smaller, slower to decode. |
| `--simplify <ratio>` | off | Decimate geometry to this fraction of triangles (0–1), e.g. `0.05` keeps ~5%. A **target**, not a promise — see below. |
| `--simplify-error <r>` | `0.0001` | Error ceiling as a fraction of mesh radius. Decimation stops early rather than exceed it. |
| `--uv-weight <n>` | `1` | How heavily texture distortion counts against that budget. **This is what keeps printed logos intact.** `0` disables texture-aware decimation. |
| `--normal-weight <n>` | `0.5` | Same idea for vertex normals — protects shading rather than artwork. |

> **`--simplify` is essential for raw CLO exports.** CLO's cloth simulation produces
> meshes with **millions** of triangles (a real export measured 9.8 M triangles /
> 6.3 M vertices) — 50×+ past what a web viewer needs. That geometry, not the
> textures, is what makes the file huge: texture compression alone took one 364 MB
> export only to ~66 MB, but `--simplify 0.05 --meshopt` brought it to **14 MB**.
> Splitting into per-colour files does **not** help — the heavy mesh is shared, so
> it just repeats in every file.

> ⚠️ **`--simplify` is a TARGET, not a promise — and this trips people up.**
> Decimation stops early as soon as it would exceed `--simplify-error`. Once that
> budget is the binding constraint, **lowering the ratio changes nothing at all.**
> (An earlier version of this README advised "lower it to 0.03 to hit the 8 MB
> guideline". That advice does not work once the budget binds.) To get a smaller
> file, raise `--simplify-error` or lower `--uv-weight`.

### How printed artwork is protected

> **Since 2026-08-03 the pipeline reports when protection did NOT apply, and the
> shrink worker refuses to save the file.** `optimizeGlb` returns
> `simplify.artworkAtRisk` — the materials carrying printed graphics whose
> primitives took the position-only fallback — and `inspectGlb` returns
> `artworkAlphaProblems` and `crushedArtwork`. Structural findings block; the
> bytes-per-pixel measurement warns. See "What the pipeline refuses" below.

Decimation used to tear printed logos apart, because glTF-Transform's `simplify()`
only ever sees vertex **positions** — it cannot know how far a UV has been dragged,
and smearing the UVs under a printed graphic tears the image.

The first fix was meshoptimizer's `LockBorder` flag. It works, but for the wrong
reason: glTF-Transform documents it for "adjacent 'chunks' of a large mesh (e.g.
terrain) [that] share a border", and it freezes **every** topological border —
every neckline, cuff, hem and UV-island edge. On a real 373 MB export that took the
result from 850 k triangles to 6.0 M / **58.3 MB**, over the CMS's 40 MB publish
ceiling, so nothing could be published at all.

`src/simplify-textured.ts` now uses meshoptimizer's `simplifyWithAttributes`
instead, which its own README documents for exactly this case: it "can improve
shading (by using vertex normals), **texture deformation (by using texture
coordinates)**". With UV error inside the error budget, `LockBorder` is
unnecessary and the mesh interior — where there is nothing to protect — is free to
collapse. Anything the fast path can't take (no UVs, quantized attributes,
non-triangle draw modes) falls back to the library's own position-only
`simplifyPrimitive` with `lockBorder`, so the conservative behaviour is still the
floor.

**Two knobs, trading directly against each other.** Measured on a synthetic
243,602-triangle draped surface with a non-linear unwrap (control, undecimated:
1.3e-6 texture error):

| setting | triangles | size (meshopt) | p99 texture error |
| --- | --- | --- | --- |
| `--uv-weight 0 --simplify-error 0.0001` (old, lockBorder) | 58,378 | 0.29 MB | 0.00013 |
| `--uv-weight 0 --simplify-error 0.001` (old, lockBorder) | 12,180 | 0.07 MB | 0.00073 |
| `--uv-weight 2 --simplify-error 0.0002` | 20,421 | 0.11 MB | 0.00036 |
| `--uv-weight 1 --simplify-error 0.0005` | 12,180 | 0.07 MB | 0.00054 |
| `--uv-weight 0.5 --simplify-error 0.002` | 4,872 | 0.04 MB | 0.00161 |

At equal size, texture-aware wins (0.00054 vs 0.00073 p99 at 12,180 triangles);
the larger effect is size, at 2.9–4.8× fewer triangles for comparable protection.

⚠️ **UV weighting only does anything where the unwrap is non-linear.** A linearly
mapped surface keeps its texture perfectly under decimation regardless of weight —
measured, every weight from 0 to 100 gave an identical result on a flat grid. Real
garment unwraps are non-linear; flat test planes are not, so don't calibrate on one.

For the automatic shrinker, don't set these by hand — pick the **Detail** level on
the raw upload (Balanced / Highest quality — "Smallest file" was removed 2026-08-05: it reached its size by damaging printed artwork and passed every gate while doing it). The mapping lives in
`packages/shared/src/shrink.ts`.

⚠️ **Check that the protection actually ran.** `optimize` and the shrink report
both print a decimation line:

```
decimation: 412 primitive(s) with UV error in the budget, 3 fallback, 0 skipped
```

Primitives counted as **fallback** were decimated position-only with borders
locked — `--uv-weight` did nothing for them. If `fallback` exceeds
`attributeAware`, artwork protection did not happen for most of the garment, and
no amount of tuning that flag will change the result. The usual causes are a
missing `TEXCOORD_0` or attributes that were already quantized by an earlier
meshopt pass (which is why you must never re-run the pipeline on its own output).

**Every UV set is weighted, not just `TEXCOORD_0`.** Decimation used to weight
the first set only, so a printed graphic on `TEXCOORD_1` — which is where CLO's
*Apply Graphic* puts it — was decimated with no protection while the fabric's UVs
were fully protected. The `UV sets:` line in `optimize`'s output lists what was
actually weighted; if a set the file uses is missing from it, artwork on that set
is unprotected.

Note that `prune()` renumbers a *lone* second UV set down to `TEXCOORD_0` before
decimation sees it, so the hazard is specifically materials sampling **two or
more** sets at once (fabric AO on UV0 plus a graphic on UV1). `validate` warns on
exactly those. See `docs/OPEN-ISSUE-ARTWORK.md` (H4).

### What the pipeline refuses

Three findings make `optimizeGlb`'s result unpublishable, and the shrink worker
throws `PermanentJobError` on each — the file is not saved and the owner gets a
plain-English reason naming the materials involved.

| Field | Finding | Cause it catches |
|---|---|---|
| `simplify.artworkAtRisk` | A primitive carrying printed artwork took the position-only fallback | **H4** — UVs outside the error budget, free to smear |
| `artworkAlphaProblems` (`blend`) | An artwork material ended `alphaMode: BLEND` | **H3** — `<model-viewer>` has no OIT, so it renders half-visible |
| `artworkAlphaProblems` (`cutoff`) | An artwork `MASK` has `alphaCutoff` ≠ 0.5 | **H3** — thins or fattens lettering |

All three are **structural**: a stated fact about the output file, with no
false-positive case. That is what makes them safe to block on.

Finished-file image checks also block automatic saving and new/replacement Media
uploads: every image must be embedded PNG, JPEG or WebP, at most 4096 pixels on
either edge, with a combined raster texture estimate at or below 256 MiB.
`packages/shared/src/modelTextureSafety.ts` defines this check. `validate --strict`
fails if it cannot verify acceptance; sources above the 40 MiB finished-file ceiling
are explicitly unverified. A texture decoding/resizing error now stops processing
instead of silently keeping the original texture. These checks bound image sizes;
they do not prove artwork legibility or memory use on a particular phone.

`crushedArtwork` (an artwork texture below `CRUSHED_BYTES_PER_PIXEL` = 0.02) is
reported as a **warning only**. Measured on a 1024² fixture:

```
content   q1      q50     q95
smooth  0.0092  0.0095  0.0152   <- every quality reads "crushed"
noise   0.1669  0.5290  0.9583   <- no quality does
```

A legitimately flat single-colour label is indistinguishable from a destroyed
wordmark by this metric, so blocking on it would reject good garments — and a gate
the owner learns to override is worse than no gate. `artworkResized` (artwork
resampled down to fit the cap) is likewise advisory.

If you add a check, put it on the right side of that line.

### Reading colour names out of a file

`readVariantColours(document)` returns one suggested colour per
`KHR_materials_variants` variant: the dominant fabric by **surface area**
(excluding trim and artwork by name), its `baseColorFactor` converted from linear
to sRGB, and a name matched by **CIEDE2000** against the palette in
`colour-name.ts`.

It exists because on 2026-08-03 the live site had a maroon garment labelled
"Navy", a blush one labelled "Black" and a powder blue one labelled "Crimson",
with two further colourways in the file that no CMS row pointed at. Measured
against those five real colours, using a palette that deliberately contains none
of their hex values:

```
#502626 -> Maroon        dE 6.32     #004D24 -> Forest Green  dE 5.07
#E6AEAE -> Blush         dE 2.29     #5B6666 -> Slate         dE 1.50
#AEDCE6 -> Powder Blue   dE 2.06
```

Two things it deliberately does not do: it never renames anything (the output
travels beside the verbatim variant id), and a match beyond ΔE 10 comes back
`confidence: 'low'` with no suggested name rather than a confident guess.

### Material flags (`merge`, `optimize`) — opaque + double-sided

| Flag | Default | Effect |
| --- | --- | --- |
| _(opaque step)_ | **on** | Force every fabric material solid: convert `alphaMode` **BLEND → OPAQUE** and set it **double-sided**. |
| `--keep-transparency` | — | Skip the opaque step. Alias: `--no-opaque`. |

CLO frequently exports opaque fabric as **`alphaMode: BLEND`** — from a stray fabric
opacity value or an unused alpha channel left in the base-colour texture. `<model-viewer>`
(three.js underneath) has **no order-independent transparency (OIT)**, so it draws that
fabric **see-through**: you see the garment's back faces through the front. The fix belongs
in the material, not the viewer — a garment that was never meant to be sheer should not be
translucent in the first place — so the pipeline converts BLEND → OPAQUE by default.

The step also sets every material **double-sided**, so single-layer (CLO "Thin") fabric
stays visible from the inside (necklines, cuffs, open plackets) instead of vanishing where a
back face would be culled.

**Deliberately left untouched:** `MASK` materials (hard alpha cutouts — a logo decal or a
genuine mesh hole). They are order-independent and intentional; forcing them opaque would
fill the cutouts back in.

Use `--keep-transparency` **only** for genuinely sheer garments (mesh, lace, tulle). The
`validate` command warns whenever a GLB still carries BLEND materials, so a see-through
export is caught before upload even if the step was skipped.

### KTX2 / Basis Universal (`--ktx2`)

`KHR_texture_basisu` — GPU-compressed textures for local experiments, currently
refused by the upload image gate, decoded natively by `<model-viewer>` v4.3+
(its Basis transcoder loads from `gstatic`, already allowed by the viewer CSP).
Encoding runs fully in-process via the WASM `ktx2-encoder` (no native `toktx`
binary in CI) with `sharp` decoding the source images. Two passes follow Basis
best practice automatically:

- **normal maps → UASTC** (preserves surface detail lossy ETC1S would smear), and
- **colour / data maps → ETC1S** (far higher compression where it is safe).

WebP remains the no-flag default: universal, needs no runtime decoder, and fast to
encode. Keep production output on WebP: the finished-file image gate cannot verify
KTX2 and refuses it. `--ktx2` remains available for local experiments; it needs a
supported acceptance check and artwork review before it can be used for uploads.
KTX2 encoding is slower — expect a few seconds per 2K texture.

## Workflow (must run before any product is published)

1. Export **one GLB per colourway** from CLO (same garment, same pose, same mesh).
2. `merge` them, naming each input's variant **exactly** as the colourway's `variantId`
   in Payload (e.g. `N001-NAVY`). Variant names and CMS IDs must match character-for-character —
   `<model-viewer>` selects variants by this name at runtime.
3. `validate --expect <all active variantIds>` — the check reads variant bindings at the
   **primitive level** (what `<model-viewer>` actually reports as `availableVariants`), so an
   unbound or misnamed variant can never pass.
4. Load the merged GLB in `<model-viewer>`'s scenegraph inspector and visually QA every variant.
5. Upload to Payload, tick **“Variants verified”** on the product, publish.

## When the merge fails or looks wrong

The merge refuses to run if the colourway exports don't share identical geometry
(primitive count / vertex count / index count per primitive). This is deliberate — a forced
merge would silently mis-map materials. In that case:

- Re-export all colourways from the **same** CLO project state, or
- Set the product's `variantMode` to **`separate-glb-per-colour`** in Payload and upload each
  colourway's own (still pipeline-validated) GLB. The viewer swaps `src` per colourway with the
  same poster-first experience. **This mode is always available — a failed merge never blocks
  publishing.**

## Geometry compression — Draco vs Meshopt

Both are **off by default** — evaluate case-by-case per the performance brief; textures
(WebP, on by default) are usually the far bigger win for CLO exports.

- **`--meshopt`** (`EXT_meshopt_compression`): a tiny, very fast decoder — the better
  default for the mobile-first QR-scan audience, and it compresses further under Brotli at
  the edge.
- **`--draco`** (`KHR_draco_mesh_compression`): smaller on the wire, but a heavier decoder
  and slower on low-end mobile.

Test on real hardware before enabling either for a product.

## Notes

- Output GLBs over 8 MB trigger a size warning (QR scans are mobile-first).
- All Khronos extensions are registered for reading, including Draco-compressed inputs.
- Placeholder assets are for the seed dataset only — replace with pipeline-processed CLO
  exports for real products.
