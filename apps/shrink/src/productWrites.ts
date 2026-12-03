/**
 * The robot's two guarded writes onto a product — the colour import and the model
 * attach — each decided on a reading of the product taken IMMEDIATELY before it.
 *
 * ⚠️ THE STALE READ (health check 2026-12-03). Until then `processJob` read the product
 * once, BEFORE the container ran, and made both decisions from that reading after it
 * finished. The container may run for up to ten minutes (`CONTAINER_TIMEOUT_MS` in
 * index.ts). If the owner added colours, attached a model or published the product in
 * that window, the robot still believed "draft, no colours, no model" and wrote
 * `colourways` — a PATCH to an array field replaces the WHOLE array, so the owner's rows
 * (and their QR-tag slugs, and the row order that picks the default colour) were gone —
 * or swapped the owner's model for its own. The refusals in `colourImport.ts` and
 * `attach.ts` were correct; they were being asked about a product that no longer existed.
 *
 * Now each decision re-reads the product first. The up-front reading in index.ts is kept
 * only for naming the Media doc and for telling the owner, when a write is skipped, that
 * the product changed while the file was being processed.
 *
 * What is left: the gap between this GET and its PATCH is one CMS round trip, not ten
 * minutes. Payload's REST API offers no conditional write (no If-Match), so it cannot be
 * closed entirely from here.
 *
 * Separate from index.ts for the reason cms.ts gives: index.ts imports
 * `@cloudflare/containers`, which cannot load under plain vitest, and the rules that stop
 * a robot overwriting a garment the owner set up must be testable.
 */
import { type FileColour, toFileColours } from '@run-apparel/shared'
import { type ProductState as AttachState, planModelAttach } from './attach'
import { type CmsEnv, cmsFetch } from './cms'
import { planColourImport } from './colourImport'

/** Everything the robot needs to know about the target product. */
export type ProductReading = AttachState & {
  colourwayCount: number
  colourways: Record<string, unknown>[]
  category: string | null
}

/**
 * Read the target product's code, status, whether it already has a model, its colour rows
 * and its category.
 *
 * Returns null on ANY failure, and every caller treats null as "do nothing special": the
 * Media doc falls back to its filename-based description, and a FRESH reading that comes
 * back null skips the colour import or the auto-attach it was taken for. (A null first
 * reading no longer skips them: the fresh reading decides, since 2026-12-03.) Failing closed is the right direction — not acting
 * leaves the owner where they were, while acting on a guess could change a live garment.
 */
export async function readProductState(
  env: CmsEnv,
  id: number | string | null | undefined,
): Promise<ProductReading | null> {
  if (id == null) return null
  const res = await cmsFetch(env, `/api/products/${id}?depth=0`, { method: 'GET' }).catch(
    () => null,
  )
  if (!res?.ok) return null
  const doc = (await res.json().catch(() => null)) as {
    productCode?: unknown
    status?: unknown
    glbAsset?: unknown
    colourways?: unknown
    category?: unknown
  } | null
  if (!doc) return null
  // depth has no bearing on an array field's own rows, only on relationships nested
  // inside them, so this is accurate at depth=0.
  const colourways = Array.isArray(doc.colourways)
    ? (doc.colourways as Record<string, unknown>[])
    : []
  return {
    productCode: typeof doc.productCode === 'string' ? doc.productCode : null,
    status: typeof doc.status === 'string' ? doc.status : null,
    // depth=0 gives a bare id, but a stray populated object must not read as empty.
    hasGlbAsset: doc.glbAsset != null && doc.glbAsset !== '',
    colourwayCount: colourways.length,
    colourways,
    // The colour import names a new garment's colours in this category's style (polish N2).
    category: typeof doc.category === 'string' ? doc.category : null,
  }
}

export async function patchProduct(
  env: CmsEnv,
  id: number | string,
  data: Record<string, unknown>,
): Promise<void> {
  const res = await cmsFetch(env, `/api/products/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Failed to update product ${id} (${res.status}): ${body.slice(0, 300)}`)
  }
}

/** Added to a refusal when the product looked different when the job started. */
export const CHANGED_WHILE_PROCESSING =
  ' (The product changed while this file was being processed, so the robot checked it again ' +
  'just before writing and left your changes alone.)'

/**
 * Step 4b and 4c of processJob: import the file's colours onto a draft with none, then
 * attach the model to a draft with none — each on a fresh reading. Never throws: the
 * shrink succeeded and the owner can always do either by hand, so a failure becomes a
 * note in the report.
 */
export async function importColoursAndAttach(
  env: CmsEnv,
  args: {
    productId: number | string | null | undefined
    mediaId: number | string
    variantColours: unknown
    /** The reading taken before the container ran. Used only to explain a refusal. */
    firstRead: ProductReading | null
  },
): Promise<{ colourImportNote: string; attachNote: string }> {
  const { productId, mediaId, firstRead } = args
  // No product on the upload: nothing to import into or attach to, and nothing to report.
  // The field is required, so this is reachable only on a row created before it was —
  // the same silence both planners already give a null target.
  if (productId == null) return { colourImportNote: '', attachNote: '' }
  const fileColours: FileColour[] = toFileColours(args.variantColours)

  // 4b. The colours. Re-read only when there is something to import: with no file
  // colours the plan is silence whatever the product looks like.
  let colourImportNote = ''
  if (fileColours.length > 0) {
    const fresh = await readProductState(env, productId)
    const colourPlan = planColourImport(fresh, fileColours)
    if (colourPlan.rows === null) {
      // Refused on the fresh reading. Say why, and say that it changed if the reading
      // taken before the container ran would have allowed it. No such sentence when the
      // fresh read failed: that refusal is silent (see planColourImport) and stays so.
      const allowedBefore = planColourImport(firstRead, fileColours).rows !== null
      colourImportNote = colourPlan.note + (fresh && allowedBefore ? CHANGED_WHILE_PROCESSING : '')
    } else {
      try {
        await patchProduct(env, productId, { colourways: colourPlan.rows })
        colourImportNote = colourPlan.note ?? ''
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        colourImportNote =
          '\n\n⚠️ Could not add the file’s colours to the product automatically. They are listed above ' +
          '— open the Colours tab and press “Add the ticked colours” by hand. ' +
          `Tell your developer this:\n${reason}`
      }
    }
  }

  // 4c. The model. Read AGAIN rather than reuse the reading above: the colour PATCH and
  // its round trip sit in between, and the decision must rest on the newest state.
  const fresh = await readProductState(env, productId)
  const plan = planModelAttach(productId, fresh)
  let attachNote: string
  if (!plan.attach) {
    const allowedBefore = planModelAttach(productId, firstRead).attach
    attachNote = plan.note + (fresh && allowedBefore ? CHANGED_WHILE_PROCESSING : '')
  } else {
    try {
      await patchProduct(env, productId, { glbAsset: mediaId })
      attachNote =
        '\n\nAttached to the product as its finished 3D file. ' +
        'Nothing is public until you set Status to Published.'
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      attachNote =
        '\n\n⚠️ Could not attach the model to the product automatically. It is saved and ' +
        'unharmed — open the product’s “3D file” tab and pick it by hand. ' +
        `Tell your developer this:\n${reason}`
    }
  }

  return { colourImportNote, attachNote }
}
