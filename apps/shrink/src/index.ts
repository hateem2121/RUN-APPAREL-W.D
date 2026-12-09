import { PermanentJobError } from './permanentJobError'
import {
  criticalDeadLetterFailure,
  criticalReportFailure,
  detailOf,
  failureWrite,
  outcomeFor,
} from './queueDecisions'
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers'
import { ShrinkContainerRuntime, sendToShrinkContainer } from './containerRuntime'
import { serveIngestObject } from './ingestGateway'
import {
  DEFAULT_SHRINK_DETAIL,
  type ShrinkJobMessage,
  rawKeyOfJob,
  shrinkFlagsFor,
} from '@run-apparel/shared'
import { describeModel } from './attach'
import { cmsFetch, isMediaReferenced } from './cms'
import { importColoursAndAttach, patchProduct, readProductState } from './productWrites'
import { DEAD_LETTER_QUEUE, deadLetterReport } from './deadLetter'
import { type ShrinkFailure, reportFailure } from './sentry'
import { decodeReportHeader, containerFailureError } from './containerFailure'
import { appendToError, retireOrphanedMedia } from './orphanGuard'
import { firstRefusal } from './refusals'

/**
 * Shrink service Worker.
 *
 * Flow: the CMS enqueues a job when a raw GLB is uploaded → this consumer drives
 * the ShrinkContainer (Node + the asset pipeline) to shrink it → the small,
 * validated GLB is POSTed back to the CMS as a guardrailed Media doc, and the
 * raw-upload record is updated to "ready". The owner then reviews and publishes.
 *
 * ⚠️ IT ALSO PHOTOGRAPHED EVERY COLOUR AUTOMATICALLY UNTIL 2026-08-17, by
 * driving a headless browser over the viewer's own `/render` route. Removed by
 * owner decision: Cloudflare Browser Rendering bills on session-seconds, the
 * owner would rather upload the colour photos by hand, and the whole apparatus
 * — a Puppeteer session, a public `/render` route, a `BROWSER` binding, a
 * `VIEWER_ORIGIN`, and `posters.ts`'s planning layer — existed only to serve it.
 *
 * Nothing downstream depended on the capture. The publish gate already refuses
 * any switched-on colour with no photo and already says "Add 'Photo of this
 * colour' on the Colours tab" (apps/cms/src/collections/publishGating.ts), so
 * that message is now the only path rather than the fallback path. Link
 * previews are unaffected: `apps/viewer/worker/preview.ts` reads whatever photo
 * the colourway carries, and `og:cards` reads the pipeline's local
 * `output/posters/` — neither ever touched Browser Rendering.
 *
 * The Container is stateless and holds no credential: the object key is passed
 * per request, and since 2026-12-01 the Container reads the object back through
 * this Worker's `R2_INGEST` binding (the `IngestGateway` entrypoint below), not with
 * an R2 key. CMS writes go through an internal service binding (no public internet,
 * so the cms.wear-run.help Bot Fight Mode challenge never applies).
 */

interface Env {
  SHRINK: DurableObjectNamespace<ShrinkContainer>
  CMS: Fetcher
  CMS_ORIGIN: string
  CMS_ROBOT_API_KEY: string
  /**
   * The ingest bucket, bound directly (fix plan Rank 12, audit CI-01). Since 2026-12-01
   * it is how the Container reads every raw export (`serveIngestObject`, behind the
   * `IngestGateway` entrypoint); before that it sat unused from 2026-09-24. Still
   * typed optional: a missing binding answers 503 to the Container, which fails the job
   * with that reason instead of crashing the Worker.
   */
  R2_INGEST?: R2Bucket
  /**
   * Optional. Absent means no alerting, which is the state everything ran in until
   * 2026-08-29 — so a missing secret must degrade to that rather than break a job.
   */
  SENTRY_DSN?: string
}

/** JSON the container returns in the `x-shrink-report` header (base64). */
interface ShrinkReport {
  textureCheck?: { version: number; ok: boolean; problems: string[] }
  ok: boolean
  suggestedFilename: string
  sizeBytes: number
  variants: string[]
  /** The same names in FILE order. Absent from containers built before this existed. */
  variantsInFileOrder?: string[]
  warnings: string[]
  translucentMaterialCount: number
  /** UV sets the materials sample. Absent from containers built before this existed. */
  texCoordsInUse?: number[]
  /**
   * One suggested colour per variant, read from the file. Absent from an older
   * container, which is why every consumer treats it as optional — the colour
   * dropdown must keep working on a product processed before this shipped.
   */
  variantColours?: {
    variantId: string
    hex: string
    name: string
    slug: string
    deltaE: number
    confidence: 'high' | 'low'
    sampledMaterial: string
    /** Since 2026-09-02: where the colour was read, and why a blank one is blank. */
    sampledFrom?: 'factor' | 'texture'
    note?: string
  }[]
  /**
   * Ink vs cloth (fix plan Rank 9, 2026-09-03): prints whose ink reads as the cloth
   * beneath them, for the owner to rule on. Absent from an older container.
   */
  ink?:
    | { prints: number; colourways: number; rows: number; flagged: number; lines: string[] }
    | { error: string }
  /**
   * The depth-bias records the container wrote for printed layers stacked on cloth
   * (fix plan Rank 7C, 2026-09-03). Absent from an older container.
   */
  overlays?:
    | {
        measured: number
        overlayReadings: number
        flagged: number
        review: number
        clones: number
        threadIgnored: number
        written: boolean
      }
    | { error: string }
  /**
   * What the decimation pass did. `fallback` primitives got no artwork
   * protection. Absent when no simplify ran, or from an older container.
   */
  simplify?: {
    attributeAware: number
    fallback: number
    skipped: number
    uvSetsWeighted?: number[]
    /**
     * Materials with printed artwork that were decimated WITHOUT their texture
     * coordinates in the error budget. Absent from a container built before this
     * existed — which is why the gate below treats absent as "nothing to report"
     * rather than failing closed: an old image must not start rejecting every job.
     */
    artworkAtRisk?: string[]
    /**
     * Print pieces left exactly as exported — never decimated since 2026-09-02 (fix
     * plan Rank 3). Absent from an older container.
     */
    artworkUntouched?: number
    artworkUntouchedMaterials?: string[]
  }
  /**
   * Artwork materials left translucent, or whose MASK threshold drifted.
   * Absent from a container built before this existed, which reads as
   * "nothing to report" rather than failing closed — an old image must not
   * start rejecting every job.
   */
  artworkAlphaProblems?: { material: string; problem: 'blend' | 'cutoff' }[]
  /**
   * Prints the pipeline deliberately left translucent (soft edges, or an opacity set
   * in CLO). Reported in `text`, NEVER refused — until 2026-09-02 these refused two of
   * the owner's five finished garments (audit F2-01). Absent from an older container.
   */
  artworkSoftOnBlend?: {
    material: string
    reason: 'graded' | 'sheer-factor' | 'undecodable'
    factor: number
    midFraction: number
  }[]
  /**
   * Khronos glTF-Validator's verdict on the SHRUNK output.
   *
   * Absent from a container built before 2026-08-29, which reads as "nothing to
   * report" rather than failing closed — the same choice the artwork gates make, and
   * for the same reason: an old image must not start refusing every job. The cost is
   * that an old container silently skips this gate, which is the correct trade while
   * images roll forward.
   *
   * `errors` is the count AFTER the noise filter in gltf-spec.ts. `issues` is at most
   * ten one-line summaries — the raw arrays are deliberately not sent.
   */
  /** Dead texture references the container's reader stripped to read the file (HG-06). */
  repair?: { deadTextures: string[]; referencesRemoved: number; slots: string[] }
  spec?: {
    validatorVersion: string
    errors: number
    warnings: number
    issues: string[]
  }
  /** How textures were classified and encoded. Absent from an older container. */
  textures?: { artwork: number; standard: number; skipped: number; artworkNames: string[] }
  /** Fix plan Rank 10: what the file costs a phone's GPU, and what was folded. Absent from an older container. */
  gpu?: {
    totalBytes: number
    artworkBytes: number
    fabricBytes: number
    shadingBytes: number
    overBudget: boolean
  }
  fold?: { folded: { name: string; width: number; height: number; gpuBytes: number }[] }
  /** How each translucent material was resolved. Absent from an older container. */
  solidify?: {
    opaqued: number
    masked: number
    keptBlend: number
    /** Absent from a container older than 2026-09-27. */
    threadSoft?: number
    doubleSided: number
  }
  text: string
  error?: string
}

/**
 * The container instance: a plain Durable Object driving `ctx.container` since 9 Dec 2026.
 *
 * ⚠️ IT EXTENDED `Container` FROM `@cloudflare/containers` UNTIL THEN, which Cloudflare
 * deprecated (maintained through 31 Dec 2026, no updates after). The NAME, the `SHRINK`
 * binding, the image and the `v1` migration in wrangler.jsonc are unchanged on purpose: the
 * guide says changing the base class needs no new Durable Object migration, and the same
 * class name keeps the same container definition and the same stored object. What the old
 * class did by itself (the port, the start, the readiness wait, the 3-minute sleep, the
 * ingest intercept) is now written out in containerRuntime.ts, which a test can load.
 */
export class ShrinkContainer extends DurableObject<Env> {
  private readonly runtime: ShrinkContainerRuntime

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const container = ctx.container
    if (!container) {
      // The old class threw the same way: a Durable Object with no `containers` entry in
      // wrangler.jsonc has nothing to drive, and every job would fail later and less clearly.
      throw new Error('ShrinkContainer has no container: check "containers" in wrangler.jsonc.')
    }
    this.runtime = new ShrinkContainerRuntime(
      container,
      () => ingestGatewayOf(ctx),
      // The old class's answer to a broken link to the container service (containerRuntime.ts,
      // CONNECTION_LOST): reset this object so the next attempt reconnects from scratch.
      (reason) => ctx.abort(reason),
    )
    // After a deploy the object restarts while its container may still be running.
    void ctx.blockConcurrencyWhile(() =>
      this.runtime.wake().catch((error: unknown) => {
        // Logged, not thrown: a throw here resets the object, and the next job's own start
        // registers the intercept and the timeout again anyway.
        console.error(`shrink container: could not re-arm a running container: ${detailOf(error)}`)
      }),
    )
  }

  override fetch(request: Request): Promise<Response> {
    return this.runtime.forward(request)
  }

  /**
   * Nothing is scheduled here any more. The old class kept an alarm set while its container
   * ran (it checked `sleepAfter` on it), so the first deploy of this version can find one
   * still pending; it fires into this handler and simply ends, and nothing sets another.
   */
  override alarm(): void {}
}

/**
 * The Container's only way to the raw export (container/ingest.ts says why there is no key).
 * `ShrinkContainerRuntime` registers this entrypoint for `INGEST_HOST` before every start
 * (`interceptOutboundHttp`); Cloudflare then runs this `fetch` for the Container's GET. It
 * replaced the old package's `ShrinkContainer.outboundByHost` table and its `ContainerProxy`
 * export on 9 Dec 2026. `ctx.exports` needs a compatibility date of 2025-11-17 or later
 * (Cloudflare's "Handle outbound traffic" page); wrangler.jsonc has 2026-10-23.
 */
export class IngestGateway extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    return serveIngestObject(request, this.env.R2_INGEST)
  }
}

/** `ctx.exports.IngestGateway`, typed: this package does not generate `Cloudflare.Exports`. */
function ingestGatewayOf(ctx: DurableObjectState): Fetcher {
  return (ctx.exports as unknown as { IngestGateway: Fetcher }).IngestGateway
}

/**
 * Fire-and-forget alert. Awaited rather than dangling, because a Worker may be
 * torn down the instant the queue handler returns and an un-awaited fetch would
 * simply not happen — but it cannot throw, so awaiting costs only latency.
 */
async function alert(env: Env, failure: ShrinkFailure): Promise<void> {
  await reportFailure(
    env.SENTRY_DSN,
    failure,
    crypto.randomUUID().replace(/-/g, ''),
    new Date().toISOString(),
  )
}

export default {
  async queue(batch: MessageBatch<ShrinkJobMessage>, env: Env): Promise<void> {
    // The dead-letter queue arrives here too. Jobs on it have already failed
    // three times, so re-running the container is the one thing not to do —
    // it would burn several minutes to reproduce the same error. Say so on the
    // record and stop. Before this, the queue had no consumer at all and a
    // dead-lettered job simply evaporated.
    if (batch.queue === DEAD_LETTER_QUEUE) {
      for (const message of batch.messages) {
        await patchRawUpload(env, message.body.rawUploadId, {
          status: 'failed',
          // No error argument: a dead-letter message re-delivers the original job
          // body, so the failure detail genuinely is not here. The report says so
          // and points at where it is, rather than inventing a cause.
          report: deadLetterReport(undefined),
        }).catch((error: unknown) => {
          console.error(criticalDeadLetterFailure(message.body.rawUploadId, detailOf(error)))
        })
        await alert(env, {
          outcome: 'dead-letter',
          message:
            'A garment failed three times and was given up on. The cause is not carried on a ' +
            'dead-letter message — open the raw upload record to see the last error.',
          rawUploadId: message.body.rawUploadId,
          filename: message.body.filename,
        })
        message.ack()
      }
      return
    }

    for (const message of batch.messages) {
      try {
        await processJob(message.body, env)
        message.ack()
      } catch (error) {
        const detail = detailOf(error)
        // Record the failure on the raw-upload record so the owner sees why.
        //
        // This write is the ENTIRE failure-reporting mechanism: if it does not
        // land, the upload sits on "processing" forever and the owner is told
        // nothing at all. It used to end in a bare `.catch(() => {})` — twelve
        // lines from the machinery written to stop exactly that — so the one
        // failure that matters most was the one guaranteed to be silent.
        //
        // It still must not throw (that would lose the original error and
        // re-run the container), but it must leave a trace. Worker logs are
        // retained and searchable via `wrangler tail`; that is where this goes.
        //
        // 'queued', not 'failed', while an automatic retry is still to come (health check
        // 2026-12-03): 'failed' showed the Retry box, and a tick started a duplicate job.
        // See queueDecisions.failureWrite.
        await patchRawUpload(
          env,
          message.body.rawUploadId,
          failureWrite(error, message.attempts),
        ).catch((reportError: unknown) => {
          console.error(
            criticalReportFailure(message.body.rawUploadId, detail, detailOf(reportError)),
          )
        })

        // Somebody is now TOLD, rather than having to open the record and look.
        // Awaited before ack/retry so the Worker is still alive to send it.
        await alert(env, {
          outcome: error instanceof PermanentJobError ? 'refused' : 'retrying',
          message: detail,
          rawUploadId: message.body.rawUploadId,
          filename: message.body.filename,
        })

        // The report already tells the owner what to change; a retry would only
        // reproduce it. See queueDecisions.outcomeFor.
        if (outcomeFor(error) === 'ack') message.ack()
        else message.retry()
      }
    }
  },
}

async function processJob(job: ShrinkJobMessage, env: Env): Promise<void> {
  await patchRawUpload(env, job.rawUploadId, { status: 'processing' })

  // What this upload already points at, read UP FRONT.
  //
  // Every run of this job used to create a brand-new Media doc and overwrite
  // `resultGlb`, stranding the previous doc and its object in the PUBLIC bucket
  // with nothing referencing it and nothing ever cleaning it up. The `-2` on
  // `cycling-all-colours-optimized-2.glb` is exactly that: the CMS's filename
  // dedup, quietly recording a second attempt.
  //
  // Read here rather than just before createMedia so this CMS round-trip does
  // not sit between receiving the container's streamed response and consuming
  // it — that connection carries the whole model and should not be held open
  // waiting on an unrelated request.
  const previousResultGlb = await readResultGlb(env, job.rawUploadId)

  // The target product's code, status, current model and colour-row count —
  // read up front for the same reason as above. Used to name the Media doc so the
  // library does not fill with identical-looking models, and NOTHING ELSE that
  // writes: steps 4b and 4c read the product again just before deciding (health
  // check 2026-12-03, the stale read — see productWrites.ts). This reading only lets
  // them tell the owner that the product changed while the container ran.
  const target = await readProductState(env, job.targetProductId)

  // The CMS sends the file's exact key (`rawKey`): since Payload 3.94 a browser upload sits in a
  // per-upload folder that `prefix/filename` misses (1 Dec 2026). Older messages fall back to it.
  const key = rawKeyOfJob(job)
  const detail = job.detail ?? DEFAULT_SHRINK_DETAIL

  // 1. Drive the container: it pulls the raw from ingest (through this Worker, GET only), runs
  //    the pipeline with the flags for this job's detail level, and returns the
  //    small GLB + a report. The flags are passed per job rather than baked into
  //    the image, so re-tuning a garment does not need a container rebuild.
  // ⚠️ A STABLE ID, NOT `job.rawUploadId`. It was per-job until 2026-08-30, and that
  // combination could dead-letter a garment that was never even attempted:
  // `apps/shrink/wrangler.jsonc` sets `max_instances: 1`, so while the first job's
  // instance is still alive — containers idle for about three minutes before
  // sleeping — a second job asking for a DIFFERENT instance id cannot get one. It
  // fails, retries twice against the same wall, and lands in the DLQ.
  //
  // Safe because the consumer sets `max_concurrency: 1`, so jobs are already
  // serialised; a shared instance is never asked to do two at once. The DLQ consumer
  // does not touch the container at all — it patches status and alerts. Reusing one
  // warm instance also removes a per-job cold start.
  //
  // The name, the request (no `s3` credentials since 2026-12-01) and the ten-minute
  // timeout live in `sendToShrinkContainer` (containerRuntime.ts) since 9 Dec 2026, where
  // containerLifecycle.test.ts and containerRuntime.test.ts can call them.
  const containerRes = await sendToShrinkContainer(env.SHRINK, {
    key,
    flags: shrinkFlagsFor(detail),
  })

  if (!containerRes.ok) {
    // Reads `x-shrink-report` first, then the body. The container's body is generic
    // since 2026-08-19 (CodeQL js/stack-trace-exposure); this branch used to read the
    // body ONLY, so genericising it without this change would have reduced every
    // container failure to "Container returned 500: " with nothing to say so.
    throw await containerFailureError(containerRes)
  }

  const report = decodeReport(containerRes.headers.get('x-shrink-report'))
  if (!report?.ok) {
    // Drain so the container connection is not left hanging.
    await containerRes.body?.cancel().catch(() => {})
    throw new Error(report?.error ?? 'Container did not report a successful shrink.')
  }

  // 2. The gates a finished file must pass, in order: its size, torn artwork, see-through
  //    artwork, the Khronos validator, a dropped colour map and the image check. Each one's
  //    reasoning sits beside it in refusals.ts (`firstRefusal`). ONE call, so the response
  //    is drained in one place: the image check, added on 2026-10-29, threw without
  //    draining it, unlike the five gates before it (found 29 Nov 2026, AI-mistake audit).
  //    refusals.test.ts reads this file and fails on a refusal thrown without the drain.
  const refusal = firstRefusal(report, detail)
  if (refusal) {
    await containerRes.body?.cancel().catch(() => {})
    throw new PermanentJobError(refusal)
  }

  // 3. Create the guardrailed Media doc from the SHRUNK output. The CMS media
  //    rules still run — safe filename + < 40 MB — so a bad output is rejected
  //    there too rather than published.
  const media = await createMedia(env, containerRes, report, {
    productCode: target?.productCode ?? null,
    detail,
  })
  const mediaId = media.id

  // Everything from here to the final write runs under the orphan guard (fix plan
  // Rank 12, audit Q-04): if the write that records `resultGlb` fails, the model this
  // run just saved would be stranded in the public bucket and the retry would create a
  // second one. The guard deletes it when nothing references it, keeps it when the
  // auto-attach already pointed the product at it, and appends what it did to the error.
  let fileColoursNote = ''
  let colourImportNote = ''
  let attachNote = ''
  try {
    // 4. Tell the product which colours are inside the file.
    //
    //    This is what removed the requirement to name colourways `N001-NAVY`
    //    inside CLO 3D — previously the merged GLB's variant names had to match
    //    the CMS character for character, and a mismatch only showed up as dead
    //    colour buttons on the live page after a ~350 MB re-upload. Now the file
    //    keeps whatever names CLO gave it, the CMS lists them back to the owner,
    //    and they point each of their colours at one. Nothing is renamed.
    //
    //    Best-effort on purpose: the shrink itself succeeded, and the owner can
    //    still attach the result by hand. Failing the job here would re-run several
    //    minutes of container time for a result that is already correct.
    //    Failure here must not fail the job — the shrink itself succeeded and the
    //    owner can still attach the result by hand — but it must not vanish either.
    //    It did on 2026-07-29: the CMS rejected this write and the bare
    //    `.catch(() => {})` swallowed it, so the colour dropdown stayed empty with
    //    nothing anywhere saying why. The reason goes in the report the owner reads.
    const fileColours = report.variantsInFileOrder ?? report.variants
    fileColoursNote = ''
    if (job.targetProductId != null && fileColours.length > 0) {
      try {
        // `fileColourDetails` is written ALONGSIDE `fileColours`, never instead of
        // it. The existing dropdown reads the plain string list, so a product
        // processed by an older container — or by this one, if the container is
        // rolled back — keeps working with no backfill and no migration ordering
        // problem. The details are pure enrichment: swatch and suggested name.
        await patchProduct(env, job.targetProductId, {
          fileColours,
          ...(report.variantColours?.length ? { fileColourDetails: report.variantColours } : {}),
        })
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        fileColoursNote =
          `\n\n⚠️ Could not write the colour list onto the product, so the ` +
          `"Which colour in your CLO file is this?" dropdown will be empty. ` +
          `The colours found are listed above — tell your developer this:\n${detail}`
      }
    }
    // 4b. Add the file's own colours to the product — but ONLY to a draft that
    //     has none yet.
    //
    //     The owner used to have to open the Colours tab and press "Add the
    //     ticked colours" by hand for every garment this robot finished — a
    //     button they had to know to look for. On 2026-08-03 N001's file held
    //     five colourways and the CMS had three rows; the other two were
    //     invisible to every buyer, and the only way to discover them was to
    //     open the GLB.
    //
    //     THE TWO CONDITIONS ARE THE WHOLE SAFETY ARGUMENT, not caution — the
    //     full reasoning lives on planColourImport itself (./colourImport.ts),
    //     which this only calls:
    //
    //     - `status !== 'published'`. `colourways` is in GATED_FIELDS, exactly
    //       like `glbAsset` below, so the same 2026-07-29 argument applies:
    //       never write to a published product.
    //     - no colour rows yet. Appending to a product the owner has already set
    //       up is a surprise, not a convenience — "Add the ticked colours" stays
    //       for that case and must keep working unchanged.
    //
    //     A SEPARATE PATCH from both the colour-list write above and the model
    //     attach below, for the same reason those two are already kept apart:
    //     bundled into either, a failure here would risk losing a write that
    //     matters more (fileColours fills the colour dropdown; the model attach
    //     is what makes the product showable at all). Reports rather than
    //     throws, like both its neighbours: the shrink succeeded, and the owner
    //     can always press the button by hand.
    //
    //     THE STALE READ (health check 2026-12-03): both decisions below used to rest on
    //     `target`, read BEFORE the container ran — up to ten minutes earlier. An owner
    //     who added colours, attached a model or published in that window had their
    //     rows replaced (a PATCH to an array replaces the whole array) or their model
    //     swapped. `importColoursAndAttach` re-reads the product immediately before each
    //     decision and keeps `target` only to say "it changed while this ran".
    //
    // 4c. Attach the model to the product itself — but ONLY to a draft that has
    //     none yet.
    //
    //     The owner used to do this by hand from a picker that listed every model
    //     the library had ever held, all created by this function and all carrying
    //     byte-identical `alt` text. On 2026-08-09 that was five GLBs differing
    //     only by a trailing number, four of them superseded and one of them a
    //     pre-2026-08-05 build with the old artwork damage — and picking the wrong
    //     one published cleanly, because the gate only tests that *something* is
    //     attached. The robot already knows exactly which document it just made and
    //     which product asked for it, so the safest thing it can do is say so.
    //
    //     THE TWO CONDITIONS ARE THE WHOLE SAFETY ARGUMENT, not caution (attach.ts):
    //     never write to a published product, and never swap a model the owner has
    //     already attached.
    //
    //     SEPARATE PATCHES from the colour-list write above and from each other,
    //     deliberately. Bundled into one call, any failure here would also lose
    //     `fileColours` — the write that fills the colour dropdown and the one
    //     thing that repairs a half-set-up product. Both report rather than throw:
    //     the shrink succeeded and the owner can always do either by hand.
    ;({ colourImportNote, attachNote } = await importColoursAndAttach(env, {
      productId: job.targetProductId,
      mediaId,
      variantColours: report.variantColours,
      firstRead: target,
    }))

    // 5. Mark the raw upload ready for the owner to review + publish.
    await patchRawUpload(env, job.rawUploadId, {
      status: 'ready',
      resultGlb: mediaId,
      report: report.text + fileColoursNote + colourImportNote + attachNote,
    })
  } catch (error) {
    const { note } = await retireOrphanedMedia(env, mediaId, job.rawUploadId)
    throw appendToError(error, note)
  }

  const supersededNote = await retireSupersededResult(
    env,
    previousResultGlb,
    mediaId,
    job.rawUploadId,
  )

  await patchRawUpload(env, job.rawUploadId, {
    report: `${report.text}${fileColoursNote}${colourImportNote}${attachNote}${supersededNote}`,
  }).catch(() => {
    // The model is saved and the status is 'ready'; these are notes, not state.
  })
}

/** The Media doc this raw upload currently points at, if any. */
async function readResultGlb(env: Env, id: number | string): Promise<number | string | null> {
  const res = await cmsFetch(env, `/api/raw-uploads/${id}?depth=0`, { method: 'GET' })
  if (!res.ok) return null
  const doc = (await res.json().catch(() => null)) as { resultGlb?: number | string | null } | null
  const value = doc?.resultGlb
  // depth=0 gives a bare id, but a stray populated object should not crash the job.
  if (value == null) return null
  if (typeof value === 'object') return (value as { id?: number | string }).id ?? null
  return value
}

/**
 * Delete the Media doc a re-run replaced, if nothing else uses it.
 *
 * Returns a note for the owner's report when the old file was left behind, and
 * an empty string when there was nothing to do or it was cleaned up silently —
 * a successful tidy-up is not news.
 */
async function retireSupersededResult(
  env: Env,
  previous: number | string | null,
  current: number | string,
  rawUploadId: number | string,
): Promise<string> {
  if (previous == null || String(previous) === String(current)) return ''

  if (await isMediaReferenced(env, previous, rawUploadId)) {
    return (
      `\n\nNote: this replaced an earlier processed model (#${previous}), which is still in use ` +
      'elsewhere, so it has been left alone. Point whatever uses it at the new file, then delete the ' +
      'old one from Media if you no longer want it.'
    )
  }

  const res = await cmsFetch(env, `/api/media/${previous}`, { method: 'DELETE' }).catch(() => null)
  if (!res?.ok) {
    return (
      `\n\nNote: this replaced an earlier processed model (#${previous}) that could not be deleted ` +
      'automatically. It is unused — remove it from Media when convenient.'
    )
  }
  return ''
}

/**
 * Build a `multipart/form-data` body that STREAMS the container's response
 * straight through, instead of materialising it.
 *
 * The obvious `new File([await res.arrayBuffer()], …)` + `FormData` costs two
 * full-size copies of the GLB on top of the original — 120–170 MB for a 40 MB
 * model — inside a Worker isolate capped at 128 MB. Cloudflare's own guidance is
 * explicit: use Streams to "avoid buffering large requests or responses in
 * memory". Here the bytes are only ever in flight.
 */
function streamMultipart(
  source: ReadableStream<Uint8Array>,
  fields: { alt: string; filename: string; contentType: string; artworkVerdict?: string },
): { body: ReadableStream<Uint8Array>; contentType: string } {
  const boundary = `----runapparel${crypto.randomUUID().replace(/-/g, '')}`
  const encoder = new TextEncoder()
  // Document fields MUST go in a single `_payload` part holding JSON. Payload
  // reads nothing else from a multipart body — `addDataAndFileToRequest` only
  // looks at `fields._payload` and JSON.parses it, so a part named "alt" is
  // silently dropped.
  //
  // This was sending `alt` as its own part. The first real 382 MB upload
  // (2026-07-29) transferred all 73 chunks, shrank correctly, and then died at
  // the last step with `ValidationError: Alt — This field is required`, because
  // `alt` never reached the document. Nothing before that had exercised this
  // path.
  const preamble = encoder.encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="_payload"\r\n\r\n${JSON.stringify({
      alt: fields.alt,
      ...(fields.artworkVerdict ? { artworkVerdict: fields.artworkVerdict } : {}),
    })}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fields.filename}"\r\n` +
      `Content-Type: ${fields.contentType}\r\n\r\n`,
  )
  const epilogue = encoder.encode(`\r\n--${boundary}--\r\n`)

  const reader = source.getReader()
  let phase: 'preamble' | 'body' | 'epilogue' = 'preamble'

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (phase === 'preamble') {
        controller.enqueue(preamble)
        phase = 'body'
        return
      }
      if (phase === 'body') {
        const { done, value } = await reader.read()
        if (!done) {
          controller.enqueue(value)
          return
        }
        phase = 'epilogue'
      }
      controller.enqueue(epilogue)
      controller.close()
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })

  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

/**
 * POST the shrunk GLB to the CMS Media collection; returns the new media doc's
 * id AND its public url. The url is read straight off THIS response rather than
 * fetched again, because Payload's upload plugin already computes and returns it
 * on create (apps/cms/src/payload.config.ts's r2Storage `generateFileURL`).
 *
 * The url's only consumer was the poster capture, removed 2026-08-17. It is kept
 * because it costs nothing — it is already in the response body — and because
 * `planModelAttach`'s report text is the obvious next thing to want it.
 */
async function createMedia(
  env: Env,
  containerRes: Response,
  report: ShrinkReport,
  label: { productCode: string | null; detail: string },
): Promise<{ id: number | string; url: string | null }> {
  if (!containerRes.body) throw new Error('Container returned no model data.')

  const { body, contentType } = streamMultipart(containerRes.body, {
    alt: describeModel({
      productCode: label.productCode,
      detail: label.detail,
      sizeBytes: report.sizeBytes,
      suggestedFilename: report.suggestedFilename,
      now: new Date(),
    }),
    filename: report.suggestedFilename,
    contentType: 'model/gltf-binary',
    // Reaching here means the artwork check ran and passed — a file that failed
    // it never gets this far (see the PermanentJobError above). Recording the
    // pass is what separates "checked, fine" from "nobody ever looked", which is
    // the state of every file uploaded before the check existed.
    artworkVerdict: 'ok',
  })

  // Deliberately no Content-Length: Payload accepts a streamed multipart body
  // (`addDataAndFileToRequest` falls through on `hasBodyStream`), and a
  // Content-Length that disagreed with the actual byte count by even one would
  // hang the request instead of failing cleanly.
  const res = await cmsFetch(env, '/api/media', {
    method: 'POST',
    headers: { 'content-type': contentType },
    body,
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    const message = `The CMS would not accept the shrunk model (${res.status}). The size was already checked, so this is most likely the filename. Detail: ${detail.slice(0, 400)}`
    // A 4xx is the CMS's guardrails saying no — identical on every retry. A 5xx
    // may well be transient, so let those run the normal retry path.
    throw res.status < 500 ? new PermanentJobError(message) : new Error(message)
  }
  const created = (await res.json()) as { doc?: { id?: number | string; url?: string | null } }
  const id = created?.doc?.id
  if (id == null) throw new Error('CMS media create returned no id.')
  return { id, url: created.doc?.url ?? null }
}

async function patchRawUpload(
  env: Env,
  id: number | string,
  data: Record<string, unknown>,
): Promise<void> {
  const res = await cmsFetch(env, `/api/raw-uploads/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Failed to update raw upload ${id} (${res.status}): ${body.slice(0, 300)}`)
  }
}

function decodeReport(header: string | null): ShrinkReport | null {
  if (!header) return null
  try {
    return JSON.parse(decodeReportHeader(header)) as ShrinkReport
  } catch {
    return null
  }
}
