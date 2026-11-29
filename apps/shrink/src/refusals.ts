/**
 * The verdicts the Worker used to make INLINE about a finished file (fix plan Rank 13,
 * audit Q-01): too big to publish, printed artwork decimated without its UVs, artwork
 * that came out see-through, a dropped colour map and unverified images. Each is a pure
 * function of the container's report, returning the sentence the owner reads or null.
 * Since 29 Nov 2026 their ORDER lives here too (`firstRefusal`), and index.ts throws its
 * answer once as a PermanentJobError, because the same input would produce the same
 * verdict on a retry.
 *
 * Extracted so they are covered: index.ts cannot load under plain vitest
 * (`@cloudflare/containers` imports `cloudflare:workers`), and its exclusion from the
 * coverage floor was justified by "every decision is delegated" — which these verdicts
 * made untrue. Same move as specGate.ts and queueDecisions.ts.
 */
import {
  GLB_HARD_MAX_BYTES,
  type ShrinkDetailLevel,
  formatMb,
  nextDetailAdvice,
} from '@run-apparel/shared'
import { type SpecVerdict, specRefusal } from './specGate'

/** The size verdict: the CMS enforces the same ceiling, but with a bare 400 and no advice. */
export function sizeRefusal(sizeBytes: number, detail: ShrinkDetailLevel): string | null {
  if (!(sizeBytes > GLB_HARD_MAX_BYTES)) return null
  return (
    `The shrunk model is ${formatMb(sizeBytes)}, over the ${formatMb(GLB_HARD_MAX_BYTES)} limit for ` +
    `published media, so it was not saved. ${nextDetailAdvice(detail)}`
  )
}

/**
 * Structural, not a guess: these primitives were decimated with texture coordinates
 * outside the error metric, so their UVs were free to smear. N001 shipped exactly that
 * on 2026-07-29 and a human noticed the wordmark had holes in it.
 */
export function artworkRefusal(artworkAtRisk: readonly string[] | undefined): string | null {
  if (!artworkAtRisk?.length) return null
  return (
    `The printed artwork on ${artworkAtRisk.join(', ')} was damaged while shrinking this file, so it was not saved. ` +
    'Re-upload it with the Detail setting on “Highest quality — bigger file”. ' +
    'If that still fails, the artwork on those parts needs its own UV map in CLO.'
  )
}

/** A hard-edged, opaque print left on BLEND, or a MASK whose cutoff drifted off 0.5. */
export function alphaRefusal(
  problems: readonly { material: string; problem: 'blend' | 'cutoff' }[] | undefined,
): string | null {
  if (!problems?.length) return null
  const blend = problems.filter((p) => p.problem === 'blend').map((p) => p.material)
  const cutoff = problems.filter((p) => p.problem === 'cutoff').map((p) => p.material)
  return (
    (blend.length > 0
      ? `The printed artwork on ${blend.join(', ')} came out see-through: a hard-edged, fully opaque print was left ` +
        'blended, which the pipeline’s own opaque step should have cut out. '
      : `The cut-out threshold on ${cutoff.join(', ')} is wrong, which thins or fattens the lettering. `) +
    'The file was not saved. This is a pipeline fault, not an export problem — re-exporting will not ' +
    'change it; report it. (Soft-edged or deliberately translucent prints no longer refuse a garment; ' +
    'they are listed in the report instead.)'
  )
}

/**
 * The dead-texture repair, judged (fix plan Rank 13, audit HG-06). The reader strips a
 * texture reference that points at no picture so six of 28 exports can be read at all;
 * measured, every one of those was a `metallicRoughnessTexture` on a material already at
 * metallic 0 — harmless. A missing COLOUR or emissive map is different: that picture IS
 * the garment, and a file that renders without it renders the wrong garment. Refuse
 * that, permanently — the same export gives the same hole on a retry.
 */
export const COLOUR_SLOTS = ['baseColorTexture', 'emissiveTexture'] as const

export function repairRefusal(
  repair: { referencesRemoved: number; slots: readonly string[] } | undefined,
): string | null {
  if (!repair?.referencesRemoved) return null
  const colour = repair.slots.filter((slot) => (COLOUR_SLOTS as readonly string[]).includes(slot))
  if (colour.length === 0) return null
  return (
    `A colour picture this export refers to is missing from the file (${colour.join(', ')}): the pipeline can ` +
    'hide a missing shading map, but a missing colour map is the garment’s own picture, so the file was not ' +
    'saved. Re-export from CLO with its textures included.'
  )
}

/** Missing verification is unverified, never a silent pass from an older container. */
export function textureRefusal(
  check: { version: number; ok: boolean; problems: readonly string[] } | undefined,
): string | null {
  if (check?.version !== 1)
    return 'The model images were not verified, so the file was not saved. Reprocess with the updated image checker.'
  if (!check.ok)
    return `The model images did not pass verification, so the file was not saved. ${check.problems.join(' ')}`
  return null
}

/** The parts of the container's report the gates read (`ShrinkReport` in index.ts). */
export interface GatedReport {
  sizeBytes: number
  simplify?: { artworkAtRisk?: readonly string[] }
  artworkAlphaProblems?: readonly { material: string; problem: 'blend' | 'cutoff' }[]
  spec?: SpecVerdict
  repair?: { referencesRemoved: number; slots: readonly string[] }
  textureCheck?: { version: number; ok: boolean; problems: readonly string[] }
}

/**
 * The first reason to refuse a finished file, or null to save it: every gate, in the order
 * index.ts has always run them. ONE CALL SITE, so index.ts drains the container's response
 * once for all of them (29 Nov 2026, AI-mistake audit): the image check, added on
 * 2026-10-29, threw without draining it, unlike the five gates before it, and nothing could
 * see that because index.ts is outside coverage. The gates' reasoning moved here with them,
 * word for word.
 */
export function firstRefusal(report: GatedReport, detail: ShrinkDetailLevel): string | null {
  // 2. Pre-flight the size HERE, against the same constant the CMS enforces.
  //    Without this the failure surfaces as a bare HTTP 400 from Payload with no
  //    hint of which knob to turn — and the check is free, because the container
  //    already measured the output.
  const tooBig = sizeRefusal(report.sizeBytes, detail)
  if (tooBig) return tooBig

  // 2b. Refuse to save a model whose printed artwork lost its protection.
  //
  //     For a B2B garment reference the artwork IS the product, so "the 3D
  //     loads" is not success — a file with a torn logo is worse than no file,
  //     because it publishes silently and looks fine to every automated check.
  //     N001 shipped exactly that on 2026-07-29 and nobody found out from the
  //     system; a human noticed the wordmark had holes in it.
  //
  //     Structural, not a guess: these primitives were decimated with texture
  //     coordinates outside the error metric, so their UVs were free to smear.
  //     Permanent rather than retryable — the same input gives the same result,
  //     so a retry would just burn several minutes of container time.
  const torn = artworkRefusal(report.simplify?.artworkAtRisk)
  if (torn) return torn

  // 2c. Refuse a model whose printed artwork ended up see-through.
  //
  //     <model-viewer> has no order-independent transparency, so a BLEND
  //     material renders half-visible and sorts badly against the garment behind
  //     it — that is the reported symptom almost word for word. The opaque step
  //     resolves hard cut-outs to MASK/0.5; until now nothing checked whether it
  //     had actually succeeded, only that it had run.
  const seeThrough = alphaRefusal(report.artworkAlphaProblems)
  if (seeThrough) return seeThrough

  // 2d. Refuse a model the official Khronos validator calls invalid.
  //
  //     The validator has run on every garment since the spec check was added; its
  //     answer was computed and dropped on the floor (container server.ts). Both live
  //     garments are invalid glTF as a result — 44 errors on the cycling suit, all
  //     `IMAGE_NON_ENABLED_MIME_TYPE` / `TEXTURE_INVALID_IMAGE_MIME_TYPE` from a WebP
  //     pass that wrote the mime type without declaring EXT_texture_webp.
  //
  //     Browsers sniff the bytes and render anyway, which is precisely why nothing
  //     noticed. Other software is not obliged to: a factory system, a marketplace or a
  //     customer's own 3D tool may simply refuse the file.
  //
  //     Structural, so Permanent rather than retryable: `spec.errors` is severity 0
  //     with no false-positive case — the same bar the artwork gates meet — and the
  //     same input would produce the same verdict on a retry.
  //
  //     ⚠️ FAILS OPEN on an old container, deliberately. `spec` is absent from images
  //     built before 2026-08-29, and `specRefusal` reads an absent verdict as "nothing
  //     to report" rather than refusing every job while images roll forward.
  const specProblem = specRefusal(report.spec)
  if (specProblem) return specProblem

  // 2e. Refuse a file the reader could only open by dropping a COLOUR map (fix plan
  //     Rank 13, audit HG-06). A stripped shading map is the measured, harmless case;
  //     a stripped base-colour or emissive map is the garment's own picture.
  const repairProblem = repairRefusal(report.repair)
  if (repairProblem) return repairProblem

  // 2f. The image check (2026-10-29): missing verification is unverified, never a silent
  //     pass from an older container (textureRefusal above).
  return textureRefusal(report.textureCheck)
}
