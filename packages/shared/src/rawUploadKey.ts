/**
 * Where a raw CLO export's bytes sit in the ingest bucket (`run-apparel-viewer-ingest`).
 *
 * WHY THIS EXISTS. Payload's storage plugin (`@payloadcms/plugin-cloud-storage` 3.94.x) stores
 * every browser upload under a per-upload folder that it records on the document as
 * `_objectKey`, so the object is at `<prefix>/<_objectKey>/<filename>`, each part optional. The
 * CMS's "did the bytes arrive?" check and the shrink robot both built `<prefix>/<filename>`, so on
 * 1 Dec 2026 a real 35 MB export was refused as "did not finish uploading" while its bytes sat at
 * `15f7c01c-1cd1-49a1-83b0-e1444e8d28a4/X-MILO PRO SKIN-SUIT.glb`, the key the upload itself
 * reported. Uploads made before that version, and `scripts/ingest-local-glb.mjs` (which writes
 * straight to R2), carry no `_objectKey` and keep `<prefix>/<filename>`.
 *
 * The rule is the plugin's own `getStorageFilePath` for a stored document, measured on 3.94.1:
 * empty parts are skipped and slashes at either end of a part are dropped.
 * `apps/cms/src/collections/rawUploadKey.test.ts` asks the installed plugin the same questions and
 * fails if its answer ever differs, so an upgrade that moves the files breaks a test, not uploads.
 */
export function rawUploadKey({
  filename,
  prefix,
  objectKey,
}: {
  filename: string
  prefix?: string | null
  objectKey?: string | null
}): string {
  const folder = [prefix, objectKey]
    .map((part) => trimSlashes(part ?? ''))
    .filter((part) => part !== '')
    .join('/')
  return folder ? `${folder}/${filename}` : filename
}

/**
 * Drops the slashes at either end of one part, walking in once from each end. Not a regex: the
 * first version used `/^\/+|\/+$/g`, which CodeQL flagged on PR #562 (js/polynomial-redos). It took
 * 1,042 ms on 50,000 slashes between two letters (owner's Mac, 1 Dec 2026), because `\/+$` rescans
 * the run from every slash in it. The parts come from the upload's own document.
 */
function trimSlashes(part: string): string {
  let start = 0
  let end = part.length
  while (start < end && part[start] === '/') start++
  while (end > start && part[end - 1] === '/') end--
  return part.slice(start, end)
}

/**
 * The key a shrink job reads: the CMS's own answer when the message carries one (`rawKey`, sent
 * since 1 Dec 2026), else `<prefix>/<filename>`, which is where every upload queued before then is.
 */
export function rawKeyOfJob(job: {
  filename: string
  prefix: string | null
  rawKey?: string | null
}): string {
  return typeof job.rawKey === 'string' && job.rawKey !== ''
    ? job.rawKey
    : rawUploadKey({ filename: job.filename, prefix: job.prefix })
}
