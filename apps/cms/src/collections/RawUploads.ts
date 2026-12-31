import { getCloudflareContext } from '@opennextjs/cloudflare'
import {
  DEFAULT_SHRINK_DETAIL,
  SHRINK_DETAIL_LEVELS,
  type ShrinkDetailLevel,
  type ShrinkJobMessage,
  autoDetailFor,
  rawUploadKey,
} from '@run-apparel/shared'
import { APIError, type CollectionConfig } from 'payload'
import { isAdminFieldLevel, isAdminOrEditor, isAdminPerson } from '../access/roles'
import { checkRawUpload } from './rawRules'
import { EXPIRED_UPLOAD_REPORT, retryBoxVisible, retryDecision } from './rawUploadRetry'

/**
 * RawUploads — the PRIVATE ingest inbox for un-processed CLO exports.
 *
 * The owner uploads one big raw GLB here (spaces in the name and ~350 MB are
 * fine). Uploads stream directly to a private ingest R2 bucket in 5 MB chunks
 * (clientUploads, wired in payload.config.ts), so they never hit the ~100 MB
 * Worker body limit or the "endless spinner". A queue job then shrinks the file
 * in a Container and creates a small, guardrailed Media document from the
 * result — see docs/RAW-UPLOAD-PIPELINE.md.
 *
 * SAFETY: this collection is admin/editor-only (never public) and its bucket has
 * no public domain, so a raw file can never become buyer-facing. Only the
 * *shrunk* output re-enters the public Media collection, where the 40 MB
 * guardrail (mediaRules.ts) still applies.
 */

export const RawUploads: CollectionConfig = {
  slug: 'raw-uploads',
  // See Products.ts — pinned against Payload v4 flipping the default to ON.
  versions: false,
  admin: {
    group: 'Content',
    useAsTitle: 'filename',
    defaultColumns: ['filename', 'status', 'detail', 'targetProduct', 'resultGlb'],
    // Hidden from the sidebar for editors. It is NOT hidden from them as a
    // feature: the product's "3D file" tab embeds this collection through a
    // join field, so uploading happens on the product page and the editor never
    // has to know this is a separate thing. Admins keep the standalone list for
    // debugging a stuck job.
    //
    // ⚠️ `hidden: true` FOR EVERYONE WAS TRIED ON 2026-08-09 AND REVERTED, and the
    // reason is not obvious from the docs: **`admin.hidden` gates the admin
    // ROUTES, not just the nav entry.** Measured on payload 3.86.0 —
    // `/admin/collections/raw-uploads` rendered the "Nothing found" page under
    // `hidden: true` and the normal list under this function, same URL, same
    // admin user, nothing else changed. `docs/RUNBOOK.md` → "Re-processing a
    // garment" links straight to `/admin/collections/raw-uploads/<id>` and calls
    // it "the only way to start a re-run", so hiding it would have removed the
    // documented recovery path while looking like a tidy-up. (The REST API is
    // unaffected either way — `/api/raw-uploads` still returned 200 — so the
    // shrink robot was never at risk. Only the human route breaks.)
    //
    // The complaint that prompted it is real and is being fixed at its actual
    // cause instead: opened from the standalone list, Payload has no parent
    // document to infer from, so `targetProduct` genuinely must be answered by
    // hand; opened from the product, `getInitialDrawerData` (@payloadcms/ui)
    // pre-fills it. Only one of the two routes asks a question the system
    // already knows the answer to, and it is the route nobody should be on.
    hidden: ({ user }) => (user as { role?: string } | null | undefined)?.role !== 'admin',
    description:
      'Upload your raw CLO export here — big files and messy names are fine (give it a name ending in “.glb” so the records stay readable). It is shrunk automatically. When Status shows “ready”, open the linked product to review the colours and Publish. These files are private and never shown to customers.',
  },
  access: {
    // PRIVATE: never public. Editors run the flow; the shrink robot updates via
    // an API key; only a signed-in human admin may delete (never an API key).
    read: isAdminOrEditor,
    create: isAdminOrEditor,
    update: isAdminOrEditor,
    delete: isAdminPerson,
  },
  upload: {
    // ⚠️ DO NOT ADD `mimeTypes` HERE. Setting it breaks every upload over 50 MB —
    // i.e. exactly the raw CLO exports this inbox exists for. The chain (verified
    // against payload 3.86.0 / @payloadcms/storage-r2 3.86.0, then `latest`; installed is
    // 3.91.0 and this chain has not been re-read on it):
    //   1. storage-r2 `getFile.js` deliberately returns an EMPTY body when
    //      `fileSize > 50MB && clientUploadContext` ("or the Worker will run out
    //      of memory"), and this collection uses clientUploads.
    //   2. payload `addDataAndFileToRequest.js` builds `req.file.data` from that
    //      response → a 0-byte buffer.
    //   3. payload `checkFileRestrictions.js` runs ONLY when `mimeTypes` is set;
    //      `fileTypeFromBuffer(empty)` → undefined, so it falls back to
    //      `getFileTypeFallback()`, whose extensionMap has no `glb` entry → it
    //      guesses `text/plain`.
    //   4. `validateMimeType('text/plain', [...])` → false → the upload dies with
    //      "File type text/plain (from extension glb) is not allowed." — AFTER
    //      every chunk has already transferred.
    // An empty allow-list makes `validateMimeType` short-circuit to true and stops
    // the field-level `mimeTypeValidator` from being attached at all. It also drops
    // the `accept` attribute, which is what greyed out .glb in the macOS picker.
    // Upstream has related GLB mimetype bugs (payloadcms/payload#7408, #12620,
    // #8673, #12905) but not this >50 MB path; re-test before reinstating.
    // File-type safety is unaffected: checkRawUpload() below is the real gate.
    //
    // `allowRestrictedFileTypes` was ALSO set here and has been removed. It was
    // never load-bearing: with `mimeTypes` unset, checkFileRestrictions takes the
    // `else` branch and tests `file.name.toLowerCase().endsWith(ext)` against its
    // executable blocklist — and no restricted extension is a suffix of "…glb",
    // so a GLB always passed. Setting it only disabled that blocklist for the
    // whole collection, for no benefit.
    //
    // No imageSizes: sharp-based processing is unavailable on Workers, and raw
    // GLBs are not images. disableLocalStorage is set by the r2Storage plugin.
  },
  hooks: {
    beforeValidate: [
      ({ data, req }) => {
        // Only validate when a file is actually part of this write (an upload).
        // The robot's later status/report/resultGlb updates carry no filename, so
        // they must skip the GLB checks rather than be rejected as "not a GLB".
        if (data?.filename) {
          const { missingExtension } = checkRawUpload({
            filename: data.filename as string,
            mimeType: (data?.mimeType ?? '') as string,
            filesize: (data?.filesize ?? 0) as number,
          })
          if (missingExtension) {
            // Warn, never block. Payload drops the extension rather than
            // repairing it, and we must NOT repair it either: the R2 object was
            // already keyed from the original name at multipart-init time, so
            // renaming here would desync the beforeChange guard and the shrink
            // job. The pipeline renames its own output regardless.
            req.payload.logger.warn(
              `Raw upload "${data.filename}" has no file extension — macOS reported the type from the file's UTI, so Payload stored the name as-is. Harmless, but name the export "<something>.glb" to keep the records readable.`,
            )
          }
        }
        return data
      },
    ],
    beforeChange: [
      /**
       * Confirm the uploaded bytes actually reached the ingest bucket before we
       * commit a document that claims they did.
       *
       * Payload does NOT do this itself. With `clientUploads` the browser puts
       * the file in R2 first and the document is created afterwards from
       * client-supplied metadata; `addDataAndFileToRequest` fetches the object
       * back through the storage adapter's staticHandler, and a **404 there is
       * treated as success** — the response is truthy, so `req.file.data`
       * becomes an empty buffer and the create proceeds. The result is a record
       * with a correct-looking name and size pointing at nothing, no error
       * anywhere, and a shrink job that fails minutes later with an opaque
       * "Could not read raw object ... (404)".
       *
       * That is exactly what happened on 2026-07-27 with a 382 MB export. The
       * upload code itself is sound — the same file, same chunk loop and same
       * document create were reproduced end-to-end against a local CMS and
       * succeeded — so the realistic cause is an interrupted transfer. Fail it
       * here, loudly and in plain language, instead of letting it through.
       *
       * 🟡 ASK WHERE THE PLUGIN PUT IT, never `prefix/filename`. Since Payload 3.94
       * the storage plugin stores each browser upload under a per-upload folder it
       * records as `_objectKey` (Payload's create sets `data._objectKey` from the
       * upload before any hook runs). On 1 Dec 2026 this check still asked for
       * `prefix/filename` and refused a real 35 MB export whose bytes sat at
       * `15f7c01c-…/X-MILO PRO SKIN-SUIT.glb`: every browser upload since that
       * version was turned away as "did not finish uploading" (`rawUploadKey`).
       */
      async ({ data, operation, req }) => {
        if (operation !== 'create') return data
        const filename = data?.filename as string | undefined
        if (!filename) return data

        const cf = await getCloudflareContext({ async: true }).catch(() => null)
        const bucket = (cf?.env as { R2_INGEST?: R2Bucket } | undefined)?.R2_INGEST
        // No binding (local dev without remote bindings) — nothing to verify.
        if (!bucket) return data

        const key = rawUploadKey({
          filename,
          prefix: data?.prefix as string | null | undefined,
          objectKey: data?._objectKey as string | null | undefined,
        })
        const head = await bucket.head(key).catch(() => null)
        if (head) return data

        req.payload.logger.error(
          `Raw upload rejected: "${key}" is not in the ingest bucket after the client upload completed.`,
        )
        // MUST be an APIError with an explicit status. A plain `new Error()`
        // thrown from a hook is caught by Payload's generic handler and shown to
        // the operator as the useless "Something went wrong." — which is exactly
        // what happened on the first live test of this guard, costing a whole
        // diagnostic round-trip. APIError's message is surfaced verbatim.
        throw new APIError(
          'Your file did not finish uploading, so there is nothing to shrink. ' +
            'Nothing was saved. Please try again — keep this tab open and in the ' +
            'foreground until it finishes, and stay on the same network. ' +
            `(Technical detail for your developer: the object "${key}" is not in the ` +
            'ingest bucket after the client upload reported success.)',
          400,
        )
      },
    ],
    afterChange: [
      // On upload (create), enqueue a shrink job. Guarded so it no-ops cleanly
      // when the queue binding is absent (e.g. Phase 1 before the queue exists,
      // or local dev), and so the robot's own status updates don't re-enqueue.
      //
      // Also on retry: the raw file is already sitting in the ingest bucket, so
      // re-running the shrink does NOT need it uploaded again. Without this, the
      // only way to re-run a failed job was to re-send the whole file — 382 MB
      // and six minutes for the first real garment, every single attempt.
      async ({ doc, operation, previousDoc, req, context }) => {
        if (context?.skipShrinkEnqueue) return doc
        const decision = retryDecision({ operation, doc, previousDoc })
        if (decision === 'ignore') return doc
        if (!doc?.filename) return doc
        const isRetry = decision === 'retry' || decision === 'retry-while-running'

        // Q-07 (fix plan Rank 12): a box ticked while a run is queued or in progress
        // started a SECOND run of the same file. The box is hidden in that state
        // (`admin.condition` below), and this refuses it anyway — a hidden field is a
        // courtesy, not a guard. Un-tick it, change nothing else, queue nothing.
        if (decision === 'retry-while-running') {
          await req.payload
            .update({
              collection: 'raw-uploads',
              id: doc.id,
              data: { retry: false },
              context: { skipShrinkEnqueue: true },
              req,
            })
            .catch(() => {})
          req.payload.logger.info(
            `Retry ignored on raw upload ${doc.id}: it is already ${String(previousDoc?.status)}.`,
          )
          return { ...doc, retry: false }
        }

        try {
          const cf = await getCloudflareContext({ async: true }).catch(() => null)
          const bindings = cf?.env as
            | { SHRINK_QUEUE?: Queue<ShrinkJobMessage>; R2_INGEST?: R2Bucket }
            | undefined

          // Where the file really is, per-upload folder included, exactly as the
          // arrival check above finds it (`rawUploadKey`).
          const rawKey = rawUploadKey({
            filename: doc.filename as string,
            prefix: doc.prefix as string | null | undefined,
            objectKey: doc._objectKey as string | null | undefined,
          })

          // CI-01 (fix plan Rank 12): the ingest bucket expires objects after 14 days.
          // A retry on a row whose file is gone used to queue a job that could only
          // fail twice and dead-letter, while the row still said "Ready to review".
          // Ask the bucket first; when the file is gone, say so and queue nothing.
          if (isRetry && bindings?.R2_INGEST) {
            const head = await bindings.R2_INGEST.head(rawKey).catch(() => null)
            if (!head) {
              const written = {
                retry: false,
                status: 'failed',
                report: EXPIRED_UPLOAD_REPORT,
              } as const
              await req.payload.update({
                collection: 'raw-uploads',
                id: doc.id,
                data: written,
                context: { skipShrinkEnqueue: true },
                req,
              })
              req.payload.logger.warn(
                `Retry refused on raw upload ${doc.id}: "${rawKey}" has expired from the ingest bucket.`,
              )
              return { ...doc, ...written }
            }
          }

          const queue = bindings?.SHRINK_QUEUE
          if (!queue) {
            req.payload.logger.warn(
              `Raw upload ${doc.id} saved but SHRINK_QUEUE is not bound — no shrink job enqueued.`,
            )
            return doc
          }
          // `targetProduct` is an id at depth 0 but a populated doc when the
          // hook runs after a create with depth — normalise both.
          const target = doc.targetProduct as { id?: number | string } | number | string | null
          const targetProductId =
            target && typeof target === 'object' ? (target.id ?? null) : (target ?? null)

          await queue.send({
            rawUploadId: doc.id,
            filename: doc.filename as string,
            prefix: (doc.prefix as string | undefined) ?? null,
            // The robot reads exactly this; `prefix/filename` misses a browser upload's
            // per-upload folder (Payload 3.94, 1 Dec 2026).
            rawKey,
            /*
             * A small garment is processed at the HIGHEST quality automatically.
             *
             * Measured 2026-08-29: on a 16 MB export the aggressive setting removes 17%
             * of the triangles and saves 280 KB, because the quality budget stops the
             * decimation long before the size target does. So the lower setting buys
             * almost nothing on a small file and costs real geometry. A 45 MB export
             * still lands at a SEVENTH of the 40 MB ceiling on the higher setting.
             *
             * ⚠️ `autoDetailFor` only ever UPGRADES. It has to: this field carries
             * `defaultValue: DEFAULT_SHRINK_DETAIL`, so a stored 'balanced' cannot be
             * told apart from "the owner never touched it". Honouring an explicit
             * Balanced would mean refusing to help everyone who left the default.
             * An explicit 'fidelity', and every garment over the threshold, pass through
             * untouched — see packages/shared/src/shrink.ts for the measurements.
             */
            detail: autoDetailFor(
              doc.detail as ShrinkDetailLevel | undefined,
              doc.filesize as number | undefined,
            ),
            targetProductId,
          })
          req.payload.logger.info(
            `Queued raw upload ${doc.id} (${doc.filename}) for shrinking${isRetry ? ' — retry' : ''}.`,
          )

          // Un-tick the box and put the record back to "Queued" so the owner sees
          // it move. `skipShrinkEnqueue` stops this write re-entering the hook. What is returned is
          // what the admin form shows after the save: the old `doc` kept the tick and the old report
          // on the screen (31 Dec 2026).
          if (isRetry) {
            const written = { retry: false, status: 'queued', report: 'Trying again…' } as const
            await req.payload.update({
              collection: 'raw-uploads',
              id: doc.id,
              data: written,
              context: { skipShrinkEnqueue: true },
              req,
            })
            return { ...doc, ...written }
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          req.payload.logger.error(`Failed to enqueue raw upload ${doc?.id}: ${detail}`)

          // Say so ON THE RECORD, not only in a log nobody reads.
          //
          // This catch used to log and return. The upload had already been
          // created and the file was really in R2, so the owner saw a healthy
          // row sitting at "Queued" — forever, because no job existed to move
          // it. Indistinguishable from "the robot is busy", and the only
          // evidence was a Worker log line.
          //
          // Deliberately not rethrown: the document and its 350 MB upload are
          // valid and must survive. Marking it failed is what makes the state
          // visible and the Retry tick-box meaningful.
          //
          // The tick is taken off too: `retryDecision` acts only on a box that was empty before, so
          // one left on made every later Retry do nothing (31 Dec 2026).
          if (doc?.id != null) {
            const written = {
              retry: false,
              status: 'failed',
              report:
                'Your file uploaded correctly, but it could not be handed to the shrink robot, ' +
                'so nothing is processing it. Tick "Retry" to try again. If it keeps happening, ' +
                `tell your developer this:\n${detail}`,
            } as const
            await req.payload
              .update({
                collection: 'raw-uploads',
                id: doc.id,
                data: written,
                context: { skipShrinkEnqueue: true },
                req,
              })
              .catch((updateError: unknown) => {
                req.payload.logger.error(
                  `CRITICAL: raw upload ${doc.id} could not be enqueued AND could not be marked failed: ` +
                    `${updateError instanceof Error ? updateError.message : String(updateError)}`,
                )
              })
            return { ...doc, ...written }
          }
        }
        return doc
      },
    ],
  },
  fields: [
    {
      name: 'targetProduct',
      type: 'relationship',
      relationTo: 'products',
      // REQUIRED, and the old description ("Helps you find the result
      // afterwards") badly undersold it. `apps/shrink/src/index.ts` only writes
      // `fileColours` back when this is set, `deriveVariantsVerified` can never
      // be true without it (publishGating.ts:215, `deriveVariantsVerified`), and so a
      // `single-glb-variants` product whose upload had no target product CAN
      // NEVER BE PUBLISHED — with an error message that talks about the Colours
      // tab, nowhere near the actual cause. Optional here meant "quietly
      // unpublishable later".
      required: true,
      admin: {
        description:
          'Which product this garment is for. Required: the robot writes the colours it found inside your file onto this product, and without it the Colours tab stays empty and the product cannot be published.',
      },
    },
    {
      name: 'detail',
      type: 'select',
      defaultValue: DEFAULT_SHRINK_DETAIL,
      options: SHRINK_DETAIL_LEVELS.map(({ value, label }) => ({ value, label })),
      admin: {
        position: 'sidebar',
        // The old text said "if the printed graphics look soft or broken, re-upload
        // on Highest quality" for BOTH kinds of artwork damage, and for one of them
        // that is a dead end. Detail picks the --simplify budget in
        // packages/shared/src/shrink.ts, i.e. decimation. See-through and
        // white-box logos are decided in solidifyMaterials (optimize.ts), which
        // reads the texture's alpha and never looks at the simplify budget — so
        // every Detail level produces the identical alphaMode. On 2026-08-04 the
        // owner was sent round this loop while the actual cause was a
        // mis-calibrated CUTOUT_MID_FRACTION.
        description:
          'How much detail to keep. Start with Balanced — and note that a small file (under 50 MB from CLO) is put on Highest quality automatically, because on a file that size the extra quality costs only a few hundred kilobytes. You do not need to do anything for that to happen. Re-upload on “Highest quality” only if a printed graphic came back SMEARED or TORN — ragged edges, warped lettering. That is mesh damage, and Detail is the setting that fixes it. If a graphic is SEE-THROUGH, or sits in a pale box, Detail will NOT help: every level makes the same transparency decision. Report that instead. If it is rejected for being too big, the file needs re-exporting from CLO at a lower mesh density — there is no smaller setting here, because the one that existed shrank files by damaging the printed graphics.',
      },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'queued',
      // Only admins (including the shrink robot API key) may set or overwrite job state.
      // Editors keep read access so the product drawer still shows status and reports.
      access: {
        create: isAdminFieldLevel,
        update: isAdminFieldLevel,
      },
      options: [
        { label: 'Queued', value: 'queued' },
        { label: 'Processing', value: 'processing' },
        { label: 'Ready to review', value: 'ready' },
        { label: 'Failed', value: 'failed' },
      ],
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Set automatically. “Ready to review” means the shrunk GLB is waiting below.',
        // Polls while queued/processing instead of the owner refreshing the page
        // by hand — see RawUploadStatusCell.tsx. Verified against the installed
        // Payload 3.86.0 typings that `cellData`/`rowData` are the real prop
        // names (DefaultCellComponentProps, payload/dist/admin/elements/Cell.d.ts)
        // and that a join field's table (the product's "3D file" tab embeds this
        // collection that way) renders through the SAME buildColumnState/renderCell
        // pipeline as the standalone list — @payloadcms/ui's RelationshipTable
        // calls the identical `table-state` server function, so a custom Cell here
        // is honoured in both places, not just the standalone list.
        components: { Cell: '/collections/RawUploadStatusCell#RawUploadStatusCell' },
      },
    },
    {
      name: 'retry',
      type: 'checkbox',
      defaultValue: false,
      // The two failure reports say to tick “Retry” (this file and apps/shrink/src/deadLetter.ts).
      label: 'Retry',
      admin: {
        position: 'sidebar',
        // Only once the last run has finished, one way or the other (Q-07): ticked while
        // a run was queued or processing it started a duplicate. The hook refuses the
        // same case server-side — see rawUploadRetry.ts.
        condition: (data) => retryBoxVisible(data?.status),
        description:
          'Tick this and press Save to run the shrinking again. You do NOT need to upload the file a second time — it is still stored. Change the Detail setting first if you want a different result.',
      },
    },
    {
      name: 'resultGlb',
      type: 'upload',
      relationTo: 'media',
      // Guarded server-side: admin.readOnly is UI-only, and allowing editors to PATCH
      // resultGlb would let them point retireSupersededResult at another Media record.
      access: {
        create: isAdminFieldLevel,
        update: isAdminFieldLevel,
      },
      admin: {
        readOnly: true,
        description:
          'The shrunk, pipeline-processed GLB the robot produced. Attach this to the product.',
      },
    },
    {
      name: 'report',
      type: 'textarea',
      access: {
        create: isAdminFieldLevel,
        update: isAdminFieldLevel,
      },
      admin: {
        readOnly: true,
        description:
          'The pipeline report: final size, the colour variants found in the file, and any warnings. Read this before publishing.',
      },
    },
    // `variantMapping` was here until 2026-08-09 — a free-text "note to yourself,
    // e.g. Colorway 2 = N001-NAVY". It described the manual mapping that
    // SourceVariantSelect replaced: the CMS now lists the colours found inside
    // the file and the owner picks one from a dropdown with the real colour
    // shown next to it, so there is nothing left to write down. It was rendering
    // in the upload drawer as one more empty box to wonder about at the exact
    // moment the owner has the least context.
    //
    // ⚠️ THE COLUMN IS STILL THERE, ON PURPOSE — `variant_mapping text` (nullable)
    // in 20260724_100420_add_raw_uploads. Dropping it would mean a table rebuild,
    // which on D1 is the single most hazardous operation in this repo. Same
    // decision, and the same reasoning, as `presentation_mode` on Products.
  ],
}
