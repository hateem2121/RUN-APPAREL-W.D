/**
 * The exact size of each product film's files. TEST-ONLY: nothing in an app imports this, so none of it
 * ships to a visitor (productFilms.ts says why it was split out).
 *
 * The films of 24 December 2026, made by the owner's designer beside the new 3D files and handed over
 * finished: "use the files as they are", some of them larger than the old ones on purpose. Each is
 * 1080x1080, 60 fps, 10.000 s, no sound; AV1 Main level 4.0 and H.264 High level 4.2 (ffprobe,
 * 25 Dec 2026), as `PRODUCT_FILM_TYPES` declares.
 *
 * ⚠️ NO SSIM HERE ANY MORE. The films of 20 November were encoded on this Mac and measured against their
 * masters (0.97 or better; git history). The masters of these stayed with the designer, so their
 * likeness to a master is NOT measured. Do not copy the old numbers back.
 */
export const PRODUCT_FILM_BYTES: Readonly<
  Record<string, { av1: number; h264: number; still: number }>
> = {
  kaizen: { av1: 2_222_209, h264: 3_816_336, still: 141_908 },
  maxfly: { av1: 1_453_710, h264: 2_299_329, still: 80_344 },
  kura: { av1: 2_842_405, h264: 4_180_209, still: 127_594 },
  orbx: { av1: 2_672_513, h264: 3_550_293, still: 120_154 },
  toro: { av1: 3_145_905, h264: 4_371_478, still: 134_944 },
}
