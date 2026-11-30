import { describe, expect, it } from 'vitest'
import { collectPublishProblems, toGateColourways } from './collections/publishGating'
import { buildViewerResponse } from './endpoints/projectViewer'

/**
 * "WHICH COLOURS MAY BE SHOWN" IS DECIDED TWICE, AND THE TWO MUST AGREE (audit CMS-03, 30 Nov 2026).
 *
 * The publish gate (`collections/publishGating.ts`) decides whether the owner may SAVE a garment as
 * published; the projection (`endpoints/projectViewer.ts`, with `lib/colourwayAccess.ts`) decides
 * which of its colours the public API SERVES; the viewer then needs a chosen colour with a slug,
 * inside the list it was given (`apps/viewer/src/App.tsx`, `response.selectedColourway.slug`).
 * On 21 Aug 2026 the gate stopped requiring a poster and the projection did not
 * (`if (!poster) continue`), so a garment the CMS let stay published answered 404 live (PR #40).
 * Each side had its own tests and both were green; no test asked them the same question.
 *
 * This one does, over generated products: whenever the gate finds nothing to refuse, the API must
 * serve at least one colour, and the colour it picks must be one the viewer can address. The
 * products come from a small seeded generator rather than a property-testing package, so the run is
 * the same every time and adds no dependency; a failure prints the seed and the product.
 */

/** mulberry32: a tiny, well-known seeded generator; the same seed gives the same products. */
function generator(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(choices: readonly T[]): T => choices[Math.floor(next() * choices.length)] as T
  return { next, pick }
}

// As Payload hands them over at depth 1: a populated upload always carries its `id`, which is what
// the gate reads as "set" (`isSet` in publishGating.ts).
let uploadId = 0
const media = (url: string) => ({
  id: ++uploadId,
  url,
  alt: 'a',
  width: 1200,
  height: 1500,
  mimeType: 'image/webp',
})
const model = (url: string) => ({ ...media(url), mimeType: 'model/gltf-binary', filesize: 1_000 })

const TITLE = 'Velocity Tee'

/**
 * Every field either side reads, each drawn from values the CMS can really hold. Each product gets
 * a level of care (60-100 %): a field is right with that chance and wrong otherwise, so many
 * products are wholly publishable and the rest reach each of the gate's refusals. A uniform draw
 * made a publishable product so rare that 4,000 draws held none, and the property passed on nothing.
 */
function generateProduct(random: ReturnType<typeof generator>) {
  const { pick, next } = random
  const care = 0.6 + 0.4 * next()
  const either = <T>(good: T, bad: readonly T[]): T => (next() < care ? good : pick(bad))
  const count = either(1 + Math.floor(next() * 4), [0, 1, 5])
  const rows = Array.from({ length: count }, (_, index) => ({
    // `active` is unset on every row saved before the field existed: both sides read that as on.
    active: either(pick([true, undefined]), [false]),
    slug: either(`colour-${index}`, ['', '   ', undefined, null]),
    displayName: either('Navy', ['', undefined]),
    variantId: either(`N001-C${index}`, ['']),
    // The poster is free either way: the 21 Aug fault was exactly a rule that required one.
    posterPreview: pick([media(`/media/p${index}.webp`), null, undefined]),
    renderImage: pick([media(`/media/r${index}.webp`), null]),
    altText: either(`${TITLE} in navy`, ['', 'Some other garment']),
    glbAsset: either(model(`/media/c${index}.glb`), [null]),
    hexSwatch: pick(['#123456', null]),
  }))
  const product = {
    productCode: 'N001',
    slug: 'n001',
    productName: TITLE,
    category: 'Sportswear',
    status: 'published',
    variantMode: pick(['single-glb-variants', 'separate-glb-per-colour']),
    glbAsset: either(model('/media/whole.glb'), [null]),
    posterFallback: pick([media('/media/fallback.webp'), null]),
    variantsVerified: either(true, [false]),
    modelComingSoon: pick([true, false, undefined]),
    artworkVerdict: either(pick(['ok', null]), ['damaged']),
    artworkOverrideReason: pick(['', 'Checked by hand']),
    customisationSteps: [],
  }
  return { product, rows }
}

/** What the gate says, given exactly what the owner saved. */
function gateProblems({ product, rows }: ReturnType<typeof generateProduct>): string[] {
  return collectPublishProblems(
    {
      id: 1,
      status: product.status,
      variantMode: product.variantMode,
      glbAsset: product.glbAsset,
      variantsVerified: product.variantsVerified,
      artworkVerdict: product.artworkVerdict,
      artworkOverrideReason: product.artworkOverrideReason,
      modelComingSoon: product.modelComingSoon,
    },
    toGateColourways(rows, product.productName),
  )
}

/** What the API serves for the garment's own address (no colour named). */
function served({ product, rows }: ReturnType<typeof generateProduct>) {
  return buildViewerResponse(product, rows, {}, 'https://cms.example', null, {
    richTextToHtml: () => '',
  })
}

const SEED = 20261130
const PRODUCTS = 4000

describe('the publish gate and the public API agree on which colours can be shown (CMS-03)', () => {
  it(`every product the gate lets publish is served with a colour the viewer can open (${PRODUCTS} generated, seed ${SEED})`, () => {
    const random = generator(SEED)
    let publishable = 0
    for (let n = 0; n < PRODUCTS; n++) {
      const garment = generateProduct(random)
      if (gateProblems(garment).length > 0) continue
      publishable++
      const body = served(garment)
      const where = `product #${n} of seed ${SEED}: ${JSON.stringify(garment.rows)}`
      expect(body, `the gate publishes it and the API answers 404 — ${where}`).not.toBeNull()
      expect(body?.colourways.length, where).toBeGreaterThan(0)
      const chosen = body?.selectedColourway
      expect(
        chosen?.slug.trim(),
        `the viewer cannot address the chosen colour — ${where}`,
      ).not.toBe('')
      expect(body?.colourways.map((colour) => colour.slug)).toContain(chosen?.slug)
    }
    // Not a vacuous pass: enough generated garments were publishable to have said something.
    expect(
      publishable,
      'too few generated products passed the gate to test anything',
    ).toBeGreaterThan(100)
  })

  it('and the generator reaches the gate’s refusals too, so it is not only drawing easy cases', () => {
    const random = generator(SEED)
    const refusals = new Set<string>()
    for (let n = 0; n < PRODUCTS; n++) {
      for (const problem of gateProblems(generateProduct(random)))
        refusals.add(problem.slice(0, 40))
    }
    // No colours / all switched off, no name, no web address, alt text, model, verification…
    expect(refusals.size).toBeGreaterThanOrEqual(6)
  })
})
