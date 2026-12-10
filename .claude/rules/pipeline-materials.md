---
paths:
  - "tools/asset-pipeline/src/texture*.ts"
  - "tools/asset-pipeline/src/alpha-coverage.ts"
  - "tools/asset-pipeline/src/material-class.ts"
  - "tools/asset-pipeline/src/pbr-normalize.ts"
  - "tools/asset-pipeline/src/variant-colour.ts"
  - "tools/asset-pipeline/src/colour-name.ts"
  - "tools/asset-pipeline/src/artwork-geometry.ts"
  - "tools/asset-pipeline/src/ink-contrast.ts"
  - "tools/asset-pipeline/src/overlay-*.ts"
  - "tools/asset-pipeline/src/repair-dead-textures.ts"
  - "tools/asset-pipeline/src/optimize.ts"
  - "packages/shared/src/shrink.ts"
  - "apps/shrink/src/refusals.ts"
---

# The pipeline: materials, textures and printed artwork

Moved from `tools/asset-pipeline/CLAUDE.md` on 2026-09-26, word for word. **Read
`tools/asset-pipeline/CLAUDE.md` too**: before any preset, threshold or export change, the
rendered print is the only judge (its "Before you change the pipeline").

## Traps

- **`chromaSubsampling` does nothing for WebP** in glTF-Transform's
  `textureCompress` — it is a JPEG/AVIF option sharp ignores. Use `smartSubsample`
  via a direct sharp call.
- **`--keep-transparency` is not the fix for damaged artwork.** `<model-viewer>`
  has no order-independent transparency; restoring BLEND trades one "half
  visible" for depth-sorting artefacts. Use `MASK` with `alphaCutoff 0.5`.
- **🟡 A cutout is "little soft alpha in the ink" and "actually cut out somewhere" —
  never the first alone.** Since 2026-09-02 `solidifyMaterials` resolves BLEND→MASK on
  `CUTOUT_MAX_SOFT_INK` (0.31, soft pixels as a share of mid+opaque): the whole-texture
  `CUTOUT_MID_FRACTION` read ARISAN's brush print (4% soft overall, 36% of its ink) as a
  sticker and chopped every fade into steps (F1-01). The line is a table in textures.ts
  — hard cut-outs 0.3–12.6%, the halftone 26.3% (must stay MASK), the brush 36.3%. The
  second half, `CUTOUT_MIN_TRANSPARENT` (0.05), still stops a uniformly translucent
  inset (all soft, cut out nowhere) being MASKed into a hole. Keep both halves, and
  keep `character` 'binary' separate — it is also the gate's cut-out signal.
- **🟡 An explicit `baseColorFactor[3]` beats anything inferred from pixels.** glTF
  effective alpha is `factor.a * texel.a`, so a material declaring itself sheer at
  0.4 can never reach `alphaCutoff 0.5` — MASK renders it as *nothing at all*,
  silently, passing every gate. Test `factor < OPAQUE_FACTOR_THRESHOLD` first.
- **🟡 A CLO export names the material and leaves every texture anonymous.** Measured
  2026-08-21: **0 of 24 textures had a name or URI**, while materials were called
  `White Black Bold Minimalist Clothing Label_9946645`, `Material_Graphic`,
  `RUN LOGO`. **Any name-based artwork check that reads only the texture is silently
  inert on a real file** — it does not fail, it just never matches. This bit twice in
  one session: a first fix for the mirrored label below did nothing at all, and
  `variant-colour.ts`'s `isGarmentFabric` (texture-name only) let the halftone print
  win on surface area and named every colourway from its dark ink —
  Wine/Slate/Lilac became Brown/Sage/Denim, the same failure as 2026-08-03. Both now
  read the material name too. 🟡 `variant-colour.ts` keeps its own word list on
  purpose; do not merge it with `texture-artwork.ts`'s. And use a token-boundary
  pattern, not the texture regex — that one contains `text`/`type`, so `Textile_Cotton`
  and `Polyester_Textured` classify as artwork and would exempt real fabric from
  double-siding. Since 2026-09-02 it also sums area by name + factor (CLO: one material
  per panel — Geovent CW6, CG-05), drops overlays under alpha 0.5 and UV-span prints,
  and `readVariantColoursSampled` reads the fabric picture only when colourways carry
  different pictures; a shared one stays blank with a note.
- **🟡 `solidifyMaterials` forced every non-`MASK` material double-sided, and that put a
  mirrored care label on the outside of the garment.** The label is authored inside
  and single-sided, so backface culling correctly hid it; double-siding rendered its
  reverse face through the fabric with the text reversed. The `MASK` exemption existed
  because "a printed decal" should keep its front — this label is a printed decal that
  landed on `BLEND` and so missed it. Judge on what the texture is, not which
  alphaMode it reached. 🟡 **Found by the OWNER looking at the rendered garment**; no
  gate saw it, and it had been latent since long before. It only fires on a garment
  whose artwork carries enough soft edge to miss the cutout test — N001's live model
  has 0 BLEND materials and is unaffected, so do not assume a past model needs
  re-running without measuring it.
- **Normal/ORM maps ran at colour-map resolution and outweighed the artwork.** They
  were **9.63 MB against the artwork's 7.03 MB** of a 16.65 MB texture budget.
  `--data-max-texture` (half `--max-texture`) is invisible and saves 5.5 MB.
  **Quartering was tried and refused**: 1.67% of pixels moved by >8/255 and it
  visibly flattens the white fabric's weave, for one more megabyte.
  🟡 **`--normal-scale <n>` (2026-09-27) is a per-garment flag, never a default.** It
  halves a fine knit's bump strength where the weave flickers as the camera moves — Soccer
  blink 0.79 → 0.17% front, 2.49 → 0.82% side. The pipeline cannot measure blink, so a
  garment gets it only after a browser measurement above 0.5%, and is then re-run from
  raw with the flag (`scripts/process-local.mjs --flags`); the output is never edited.
- **🟡 An all-over print on `BLEND` is classified as sheer fabric and takes the 2048
  cap.** The Cycling-Bib halftone is 4952×7014 and got squashed to 1446×2048 (0.29×),
  turning round dots into blocky squares. **`--max-texture 4096` is the safe lever.**
  Do not instead widen `isArtworkTexture`: since 2026-09-02 it feeds the compression
  budget only, but its aspect-ratio rule is exactly what misread thread as a wordmark.
  🟢 **Since 2026-09-27 the robot passes `--cutout-max-texture 4096` itself** for a
  texture-family garment (`tools/asset-pipeline/src/strategy.ts`), so a cut-out print keeps
  up to 4096 px: the Bib's halftone 1446×2048 → 2892×4096, GPU 131 MB, inside the phone
  budget. Fabric keeps its cap.
  🟡 **And stitch thread stays soft (BLEND), never MASK, since the same day**
  (`textures.ts`, the `thread` option): a topstitch strip is a cut-out by its pixels, and
  MASK at 0.5 erased the thin lines on 12 of 15 garments (Bib 2.88% of its pixels,
  Geovent 2.54%, Uniform 2.51%). A thread name is `NOT_ARTWORK_NAME`, so the artwork gate
  still never judges it.
- **KTX2 came out smaller here (20.3 MB vs 22.2 MB) and must still be refused.**
  ETC1S turned the clean white bib panel **grey and blotchy**; the letters survived,
  the fabric did not — seen only by cropping the same region from both renders.
  Judge it on the fabric, not the size — the older "KTX2 is larger on disk" argument
  would have led the wrong way here.
- **🟡 A single-colour picture shared by several materials is split before each `prune()`
  (`splitSharedSolidTextures`, solid-texture-split.ts, 2026-12-10).** gltf-transform 4.5.1's
  prune folds such a picture into its materials by writing each product back into one shared
  factor, so every material after the first takes the colours of the ones before it. Upward
  Momentum Jersey: one near-white fabric picture behind 40 body materials, and five colourways
  rendered red, maroon, maroon, black and black against CLO's pink, orange, sand, olive and teal —
  the export itself was right, which drawing it unprocessed showed. 🟡 **Do not "fix" it with
  `keepSolidTextures: true`**, the first attempt: it moves the fold after `normalizePbr` and
  `solidifyMaterials`, which read the material, and a fabric with a solid metal/roughness picture
  then ships metallic (the spec review found it; a test now fails on it). 🟡 **Each prune is
  followed by `rejoinSolidTextureCopies()`**: prune declines a grey occlusion picture or a tilted
  normal map, and a declined copy would ship as its own image, decoded N times on the phone (the
  second review found it; a test pins it). Measured locally on 2026-12-10, not committed (the
  renders are the owner's garments): Training Trouser rendered 0.000% different from before the
  fix, and both new 3D garments came out byte-identical with and without the rejoin. A census of
  the 43 live garments' raw exports, counting **base-colour bindings only**, found the shared shape
  only on Armor-Tech's zip teeth, which are fully transparent.
  🟡 **Bisect by running the chain one transform at a time** and printing the value that is wrong
  after each — the culprit was a library step nobody would suspect.

## From the 2026-08-27 session

*Full record: [SESSION-2026-08-27.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-08-27.md). Here is only what tells you what to do.*

**Artwork is separated from fabric by UV span, not by name** (`artwork-geometry.ts`).
Measured over every textured primitive in 28 exports: fabric median **294.81**, topstitch
0.83, artwork **1.00**. Names cannot do it — real artwork materials are called
`ZZ00000ZZZZ0`, `ZZZ00000`, `76197`, `01`, `Untitled-1` and `ルン ろご。`, and 8 garments
match none of the nine English words.

🟡 **The Khronos validator does not catch a source-less texture.** `texture.source` is
optional per the spec, so it is valid glTF (ARISAN: 0 errors, 0 warnings) and
gltf-transform is merely stricter. Anyone adding the validator to name that failure will
find it silent.

**A WebP image without `EXT_texture_webp` declared is invalid glTF, and
`<model-viewer>` renders it anyway** — which is why every gate stayed green while every
processed garment was invalid (p001 44 errors, n001 42). Declared in
`texture-artwork.ts`, pinned by a negative-control test that strips it back out.

🟡 **`repair-dead-textures.ts` removes the references, never the entries.** Deleting
`textures[5]` renumbers every later index and a material pointing at 6 silently acquires
the picture from 7. It also pads the JSON chunk so the BIN chunk cannot move. Since
2026-09-03 the repair is reported, and the robot refuses a stripped baseColour or
emissive slot (`apps/shrink/src/refusals.ts`).

## 🟢 The print takes the cloth's colour — reported since 2026-09-03, never auto-fixed

🟡 glTF renders base-colour texture x factor; these artwork textures are near-white stencils,
so the factor is the ink — and CLO writes a colourway fabric colour into it on 13 of 16
garments, `n001` included. **It is in the raw export.** 🟡 Two fixes were tried and both
were wrong (whiten every cut-out; whiten a print matching a cloth colour, reverted in
`447d15f`): a white stencil x a dark factor is how a coloured print is authored, and
Minecut's slogan matched the grey skirt while sitting on the white band. Judge a print
against the cloth **it sits on** — `ink-contrast.ts` does, from the overlay scan's support
primitive (`pipeline ink <glb> --strip <dir>`; the robot report lists the flagged pairs).
The number is WCAG luminance: butter on sky-blue reads 1.32:1 yet is readable by hue, and
black cloth reads 2.30 by file against 1.22 rendered — **the strip judges, the number
hints**. 🟡 Read variants off the primitives; `root.getExtension(...)` returns nothing.
