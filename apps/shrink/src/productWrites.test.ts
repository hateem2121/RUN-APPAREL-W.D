import { describe, expect, it, vi } from 'vitest'
import {
  CHANGED_WHILE_PROCESSING,
  importColoursAndAttach,
  patchProduct,
  readProductState,
} from './productWrites'

/**
 * The stale read (health check 2026-12-03). processJob read the product BEFORE the
 * container ran — up to ten minutes — and decided the colour import and the model attach
 * from that reading afterwards. These tests play the real sequence against a fake CMS:
 * the up-front read sees an empty draft, the owner then changes the product, and the
 * robot's writes must follow what the product is NOW. Each case asserts the PATCH bodies
 * the CMS actually received, because a PATCH to `colourways` replaces the whole array —
 * the owner's rows, their QR-tag slugs and their order — and that is the failure.
 */

type Doc = Record<string, unknown>

const OWNER_ROWS = [
  { id: 'r1', slug: 'wine', displayName: 'Wine', variantId: 'Colorway 1', active: true },
  { id: 'r2', slug: 'navy', displayName: 'Navy', variantId: 'Colorway 2', active: true },
]

const EMPTY_DRAFT: Doc = {
  productCode: 'RXPS',
  status: 'draft',
  glbAsset: null,
  colourways: [],
  category: 'teamwear',
}

const FILE_COLOURS = [
  {
    variantId: 'Colorway 5',
    hex: '#004D24',
    name: 'Forest Green',
    slug: 'forest-green',
    deltaE: 5.07,
    confidence: 'high',
  },
]

/**
 * A CMS whose product answers each GET with the next state in `states` (the last one
 * repeats), so a test can change the product between two reads exactly as an owner
 * editing in the admin would. PATCHes are recorded, never applied, so what the robot
 * SENT is what is asserted.
 */
function fakeCms(states: (Doc | 'error')[], opts: { patchStatus?: number } = {}) {
  let reads = 0
  const patches: Doc[] = []
  const env = {
    CMS: {
      fetch: vi.fn(async (req: Request) => {
        if (req.method === 'GET') {
          const state = states[Math.min(reads, states.length - 1)]
          reads += 1
          return state === 'error'
            ? new Response('down', { status: 503 })
            : new Response(JSON.stringify({ id: 7, ...state }), { status: 200 })
        }
        patches.push((await req.json()) as Doc)
        return new Response('{"errors":[{"message":"nope"}]}', {
          status: opts.patchStatus ?? 200,
        })
      }),
    },
    CMS_ORIGIN: 'https://cms.example',
    CMS_ROBOT_API_KEY: 'k',
  }
  return { env, patches, reads: () => reads }
}

/** The job as processJob runs it: one read before the container, the writes after. */
async function runJob(cms: ReturnType<typeof fakeCms>, variantColours: unknown = FILE_COLOURS) {
  const firstRead = await readProductState(cms.env, 7)
  return importColoursAndAttach(cms.env, {
    productId: 7,
    mediaId: 99,
    variantColours,
    firstRead,
  })
}

describe('importColoursAndAttach — decides on the product as it is NOW', () => {
  it('imports the colours and attaches the model to a draft nobody touched', async () => {
    const cms = fakeCms([EMPTY_DRAFT])
    const notes = await runJob(cms)
    expect(cms.patches).toHaveLength(2)
    expect(cms.patches[0]?.colourways).toEqual([
      expect.objectContaining({ slug: 'forest-green', variantId: 'Colorway 5', active: false }),
    ])
    expect(cms.patches[1]).toEqual({ glbAsset: 99 })
    expect(notes.colourImportNote).toMatch(/Added 1 colour/)
    expect(notes.attachNote).toMatch(/Attached to the product/)
    expect(`${notes.colourImportNote}${notes.attachNote}`).not.toContain(CHANGED_WHILE_PROCESSING)
    // One read up front, one before the colours, one before the model.
    expect(cms.reads()).toBe(3)
  })

  it('⚠️ leaves the owner’s colour rows alone when they added colours while the container ran', async () => {
    const cms = fakeCms([EMPTY_DRAFT, { ...EMPTY_DRAFT, colourways: OWNER_ROWS }])
    const notes = await runJob(cms)
    expect(cms.patches.some((p) => 'colourways' in p)).toBe(false)
    expect(notes.colourImportNote).toMatch(/already has colours set up/)
    expect(notes.colourImportNote).toContain(CHANGED_WHILE_PROCESSING)
    // The model attach is a separate decision, and on this product it is still safe.
    expect(cms.patches).toEqual([{ glbAsset: 99 }])
  })

  it('⚠️ writes nothing to a product the owner published while the container ran', async () => {
    const cms = fakeCms([EMPTY_DRAFT, { ...EMPTY_DRAFT, status: 'published' }])
    const notes = await runJob(cms)
    expect(cms.patches).toEqual([])
    expect(notes.colourImportNote).toMatch(/already live/)
    expect(notes.attachNote).toMatch(/already live/)
    expect(notes.colourImportNote).toContain(CHANGED_WHILE_PROCESSING)
    expect(notes.attachNote).toContain(CHANGED_WHILE_PROCESSING)
  })

  it('⚠️ does not swap the model the owner attached while the container ran', async () => {
    const cms = fakeCms([EMPTY_DRAFT, { ...EMPTY_DRAFT, glbAsset: 55 }])
    const notes = await runJob(cms)
    expect(cms.patches.some((p) => 'glbAsset' in p)).toBe(false)
    expect(notes.attachNote).toMatch(/already has a finished 3D file/)
    expect(notes.attachNote).toContain(CHANGED_WHILE_PROCESSING)
    // The colours still go onto the (still empty) draft.
    expect(cms.patches).toHaveLength(1)
    expect(cms.patches[0]).toHaveProperty('colourways')
  })

  it('reads again before the model: a product published between the two writes keeps its model', async () => {
    const cms = fakeCms([EMPTY_DRAFT, EMPTY_DRAFT, { ...EMPTY_DRAFT, status: 'published' }])
    const notes = await runJob(cms)
    expect(cms.patches).toHaveLength(1)
    expect(cms.patches[0]).toHaveProperty('colourways')
    expect(notes.attachNote).toMatch(/already live/)
  })

  it('says nothing about a change when the product was already set up before the job began', async () => {
    const setUp = { ...EMPTY_DRAFT, colourways: OWNER_ROWS, glbAsset: 55 }
    const cms = fakeCms([setUp])
    const notes = await runJob(cms)
    expect(cms.patches).toEqual([])
    expect(notes.colourImportNote).toMatch(/already has colours set up/)
    expect(notes.attachNote).toMatch(/already has a finished 3D file/)
    expect(`${notes.colourImportNote}${notes.attachNote}`).not.toContain(CHANGED_WHILE_PROCESSING)
  })

  it('fails closed when the fresh read fails: no writes, and no false "it changed"', async () => {
    const cms = fakeCms([EMPTY_DRAFT, 'error'])
    const notes = await runJob(cms)
    expect(cms.patches).toEqual([])
    // planColourImport is silent on an unreadable product; the attach note says it.
    expect(notes.colourImportNote).toBe('')
    expect(notes.attachNote).toMatch(/Could not check the product/)
    expect(notes.attachNote).not.toContain(CHANGED_WHILE_PROCESSING)
  })

  it('skips the colour read when the file carries no colours, and still attaches', async () => {
    const cms = fakeCms([EMPTY_DRAFT])
    // An older container sends no `variantColours`; null, because undefined would take
    // runJob's default.
    const notes = await runJob(cms, null)
    expect(cms.patches).toEqual([{ glbAsset: 99 }])
    expect(notes.colourImportNote).toBe('')
    expect(cms.reads()).toBe(2)
  })

  it('does nothing at all for an upload with no target product', async () => {
    const cms = fakeCms([EMPTY_DRAFT])
    const notes = await importColoursAndAttach(cms.env, {
      productId: null,
      mediaId: 99,
      variantColours: FILE_COLOURS,
      firstRead: null,
    })
    expect(notes).toEqual({ colourImportNote: '', attachNote: '' })
    expect(cms.env.CMS.fetch).not.toHaveBeenCalled()
  })

  it('reports a rejected write rather than throwing (the shrink itself succeeded)', async () => {
    const cms = fakeCms([EMPTY_DRAFT], { patchStatus: 500 })
    const notes = await runJob(cms)
    expect(notes.colourImportNote).toMatch(/Could not add the file’s colours/)
    expect(notes.colourImportNote).toMatch(/Failed to update product 7 \(500\)/)
    expect(notes.attachNote).toMatch(/Could not attach the model/)
  })

  it('reports a write whose transport throws a non-Error', async () => {
    const cms = fakeCms([EMPTY_DRAFT])
    cms.env.CMS.fetch.mockImplementation(async (req: Request) => {
      if (req.method === 'GET') return new Response(JSON.stringify(EMPTY_DRAFT), { status: 200 })
      throw 'reset'
    })
    const notes = await runJob(cms)
    expect(notes.colourImportNote).toMatch(/reset/)
    expect(notes.attachNote).toMatch(/reset/)
  })
})

describe('readProductState', () => {
  it('returns null without a product id, without calling the CMS', async () => {
    const cms = fakeCms([EMPTY_DRAFT])
    expect(await readProductState(cms.env, undefined)).toBeNull()
    expect(cms.env.CMS.fetch).not.toHaveBeenCalled()
  })

  it('returns null when the CMS cannot be reached or answers with no document', async () => {
    const throwing = fakeCms([EMPTY_DRAFT])
    throwing.env.CMS.fetch.mockRejectedValue(new Error('offline'))
    expect(await readProductState(throwing.env, 7)).toBeNull()

    const notJson = fakeCms([EMPTY_DRAFT])
    notJson.env.CMS.fetch.mockResolvedValue(new Response('<html>', { status: 200 }))
    expect(await readProductState(notJson.env, 7)).toBeNull()
  })

  it('reads odd shapes defensively: a populated model counts, junk fields read as empty', async () => {
    const cms = fakeCms([
      { productCode: 5, status: null, glbAsset: { id: 3 }, colourways: 'x', category: 1 },
    ])
    expect(await readProductState(cms.env, 7)).toEqual({
      productCode: null,
      status: null,
      hasGlbAsset: true,
      colourwayCount: 0,
      colourways: [],
      category: null,
    })
  })

  it('treats an empty-string model as no model', async () => {
    const cms = fakeCms([{ ...EMPTY_DRAFT, glbAsset: '' }])
    expect((await readProductState(cms.env, 7))?.hasGlbAsset).toBe(false)
  })
})

describe('patchProduct', () => {
  it('throws with the status and the body when the CMS refuses', async () => {
    const cms = fakeCms([EMPTY_DRAFT], { patchStatus: 400 })
    await expect(patchProduct(cms.env, 7, { glbAsset: 1 })).rejects.toThrow(/\(400\).*nope/)
  })

  it('still names the status when the refusal body cannot be read', async () => {
    const env = {
      CMS: {
        fetch: vi.fn(async () => {
          const res = new Response('x', { status: 422 })
          vi.spyOn(res, 'text').mockRejectedValue(new Error('stream gone'))
          return res
        }),
      },
      CMS_ORIGIN: 'https://cms.example',
      CMS_ROBOT_API_KEY: 'k',
    }
    await expect(patchProduct(env, 7, {})).rejects.toThrow(/\(422\): $/)
  })
})
