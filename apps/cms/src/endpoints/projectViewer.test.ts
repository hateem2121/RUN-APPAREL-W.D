import {
  DEFAULT_SITE_SETTINGS,
  FEATURE_NOTES,
  FIT_NOTES,
  specNote,
  weightNote,
} from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { PRODUCT_CUSTOMISATION_RU } from '../lib/productCustomisation.ru'
import { PRODUCT_DESCRIPTIONS_RU } from '../lib/productDescriptions.ru'
import {
  absolutize,
  buildViewerResponse,
  screenCopyName,
  toMediaAsset,
  toScreenCopy,
  UnreadMediaError,
} from './projectViewer'

const deps = { richTextToHtml: () => '<p>intro</p>' }
const origin = 'https://cms.example'
const media = (url: string) => ({
  url,
  alt: 'a',
  width: 1200,
  height: 1500,
  mimeType: 'image/webp',
})

// A model as Payload stores it: every live one carries the size it recorded on upload
// (`filesize`, checked against production 2026-10-04 — polish F12).
const model = (url: string, filesize: number) => ({
  ...media(url),
  mimeType: 'model/gltf-binary',
  filesize,
})

const product = (o: Record<string, unknown> = {}) => ({
  productCode: 'N001',
  slug: 'n001',
  productName: 'Velocity Tee',
  category: 'Sportswear',
  variantMode: 'single-glb-variants',
  glbAsset: model('/media/n001.glb', 3_839_756),
  posterFallback: media('/media/fallback.webp'),
  fabricComposition: 'Poly',
  gsm: '160',
  performanceFeatures: [{ feature: 'Stretch' }],
  garmentFit: 'Regular',
  customisationIntro: { root: {} },
  customisationSteps: [{ number: 1, title: 'A', body: 'b' }],
  retiredMessage: 'retired notice',
  // Internal fields that must NEVER cross the public boundary:
  note: 'INTERNAL NOTE',
  sourceReference: 'zprj://secret-source',
  status: 'published',
  ...o,
})

const colourway = (o: Record<string, unknown> = {}) => ({
  variantId: 'N001-NAVY',
  displayName: 'Navy',
  slug: 'navy',
  sequence: 1,
  posterPreview: media('/media/navy.webp'),
  glbAsset: model('/media/navy.glb', 1_886_524),
  isDefault: true,
  altText: 'navy',
  hexSwatch: '#123456',
  note: 'internal colourway note',
  ...o,
})

describe('absolutize', () => {
  it('prefixes relative urls with the origin', () => {
    expect(absolutize('/media/x.webp', origin)).toBe('https://cms.example/media/x.webp')
  })
  it('leaves absolute urls unchanged', () => {
    expect(absolutize('https://cdn.example/x', origin)).toBe('https://cdn.example/x')
  })
  it('returns null for empty input', () => {
    expect(absolutize(null, origin)).toBeNull()
    expect(toMediaAsset(null, origin)).toBeNull()
  })
  // The garment pages are on wear-run.com since 2026-09-28, and the media host answers
  // `same-site`: a .help poster on a .com page is blocked (lib/siteMedia.ts).
  it('names production media by its wear-run.com address, model and poster alike', () => {
    expect(toMediaAsset({ url: 'https://media.wear-run.help/rxps.glb' }, origin)?.url).toBe(
      'https://media.wear-run.com/rxps.glb',
    )
    expect(absolutize('https://media.wear-run.help/rxps-wine-poster.webp', origin)).toBe(
      'https://media.wear-run.com/rxps-wine-poster.webp',
    )
  })
})

describe('the customisation copy comes from the product, and only the product', () => {
  /**
   * ⚠️ THIS SUITE ASSERTED THE OPPOSITE UNTIL 2026-09-05, and the behaviour it
   * guarded was a loaded gun.
   *
   * "How we build your product" was ONE text for the whole catalogue from
   * 2026-08-17 (owner decision), read from the `build-process` global on every
   * public request. It won over a product's own copy as soon as it was SAVED —
   * the discriminator was `id`, "has anyone ever opened this screen", not "does
   * it contain anything". So one save replaced the customisation copy on all
   * eleven live garments at once, and saving it EMPTY served zero steps
   * everywhere, because `Array.isArray([])` is true.
   *
   * On 2026-09-04 the owner asked for the reverse — "for each garment you can
   * draft its unique version that is personalised according to that garment" —
   * and eleven bespoke step sets were written and published. The global then had
   * exactly one effect available to it: destroying that work in a single click,
   * from a screen labelled invitingly in the sidebar. A note in a CLAUDE.md
   * telling people not to open it is not a control, which is why this is a code
   * change rather than a warning.
   *
   * The projection no longer takes the global at all. These tests exist to keep
   * it that way: the first one fails the moment anything reintroduces an
   * override.
   */
  const own = [{ number: 4, title: 'OWN STEP', body: 'own body' }]

  it('is the product’s own, with no global able to reach it', () => {
    const body = buildViewerResponse(
      product({ customisationSteps: own }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(body.product.customisationSteps).toEqual(own)
  })

  it('an empty step list on the product is a real answer', () => {
    // Deleting a product's steps must actually remove the accordion from ITS
    // page — the section is hidden when the array is empty.
    const body = buildViewerResponse(
      product({ customisationSteps: [] }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(body.product.customisationSteps).toEqual([])
  })

  it('the intro is the product’s own richText', () => {
    // A capturing stub rather than the shared one at the top of this file, which
    // returns a constant and so cannot tell WHICH value reached it. What is being
    // proved here is the argument, not the output.
    const seen: unknown[] = []
    const capture = {
      richTextToHtml: (v: unknown) => {
        seen.push(v)
        return '<p>x</p>'
      },
    }
    buildViewerResponse(
      product({ customisationIntro: { root: { OWN: true } } }),
      [colourway()],
      {},
      origin,
      'navy',
      capture,
    )
    expect(seen).toContainEqual({ root: { OWN: true } })
  })

  /**
   * ⚠️ THE ARITY IS THE GUARD, and it is deliberate rather than incidental.
   * `buildViewerResponse` used to take the global as a seventh argument. Removing
   * the parameter means any attempt to pass one is a TYPE ERROR rather than a
   * silently ignored argument — so a future change cannot half-reintroduce the
   * override and have it look wired up.
   */
  it('takes no global argument at all', () => {
    expect(buildViewerResponse.length).toBe(6)
  })
})

describe('the product’s short description', () => {
  it('is projected when set, and is an empty string when not', () => {
    const withText = buildViewerResponse(
      product({ shortDescription: 'A race-fit skinsuit.' }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(withText.product.shortDescription).toBe('A race-fit skinsuit.')

    // Every existing product has none — it must project as '' rather than
    // undefined, so the viewer's `||` fallback is the only branch that decides.
    const without = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    expect(without.product.shortDescription).toBe('')
  })

  // The Russian (owner, 2026-11-21) travels only while the English is the one it translates.
  it('carries the approved Russian beside the English, and nothing once the English changes', () => {
    const { en, ru } = PRODUCT_DESCRIPTIONS_RU.rxps as { en: string; ru: string }
    const build = (shortDescription: string) =>
      buildViewerResponse(
        product({ slug: 'rxps', shortDescription }),
        [colourway()],
        {},
        origin,
        'navy',
        deps,
      )!
    expect(build(en).product.shortDescriptionRu).toBe(ru)
    // NEGATIVE CONTROL: one edited word in the CMS, and the old Russian must not be sent.
    expect(build(en.replace('women’s', 'men’s')).product.shortDescriptionRu).toBe('')
    expect(build('').product.shortDescriptionRu).toBe('')
  })
})

/*
 * The garment type (2026-09-30) is what the page title tells a search engine the garment
 * IS. It must arrive as a trimmed string, and as '' for the 40 garments saved before the
 * field existed, because the title function reads '' as "no type yet, keep the old title".
 */
describe('the product’s garment type', () => {
  it('is projected trimmed when set, and is an empty string when not', () => {
    const withType = buildViewerResponse(
      product({ garmentType: "  Women's Tennis Dress " }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(withType.product.garmentType).toBe("Women's Tennis Dress")
    const without = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    expect(without.product.garmentType).toBe('')
    const nulled = buildViewerResponse(
      product({ garmentType: null }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(nulled.product.garmentType).toBe('')
  })
})

describe('the HD render’s screen-sized copy (polish D9 / F16)', () => {
  const render = { ...media('/media/r-gtd-ash-render.webp'), filename: 'r-gtd-ash-render.webp' }
  const copy = {
    ...media('/media/r-gtd-ash-render-screen.webp'),
    filename: 'r-gtd-ash-render-screen.webp',
    width: 881,
    height: 1400,
  }
  const colourOf = (o: Record<string, unknown>) =>
    buildViewerResponse(product(), [colourway(o)], {}, origin, 'navy', deps)!.colourways[0]!

  it('is named after the render it was made from', () => {
    expect(screenCopyName('r-gtd-ash-render.webp')).toBe('r-gtd-ash-render-screen.webp')
    expect(screenCopyName('a.b.png')).toBe('a.b-screen.webp')
  })

  it('is sent while its name matches the colour’s render', () => {
    const colour = colourOf({ renderImage: render, renderScreen: copy })
    expect(colour.renderScreen).toEqual({
      url: `${origin}/media/r-gtd-ash-render-screen.webp`,
      alt: 'a',
      width: 881,
      height: 1400,
      mimeType: 'image/webp',
    })
    expect(colour.render?.url).toBe(`${origin}/media/r-gtd-ash-render.webp`)
  })

  it('is NOT sent once the render is replaced, so the window never shows the old picture', () => {
    const replaced = { ...render, filename: 'r-gtd-ash-render-v2.webp' }
    expect(colourOf({ renderImage: replaced, renderScreen: copy }).renderScreen).toBeNull()
    expect(toScreenCopy(replaced, copy, origin)).toBeNull()
  })

  it('is null with no copy, or with no render to match', () => {
    expect(colourOf({ renderImage: render }).renderScreen).toBeNull()
    expect(colourOf({ renderScreen: copy }).renderScreen).toBeNull()
  })

  it('a bare id is a copy that was not read, not "no copy" (issue #1085)', () => {
    expect(() => toScreenCopy(render, 42, origin)).toThrow(UnreadMediaError)
  })
})

describe('the product’s fact groups (polish D10)', () => {
  it('groups the four fields with the glossary’s notes, null where it has none', () => {
    const body = buildViewerResponse(
      product({
        fabricComposition: '85% Recycled Polyester / 15% Spandex',
        gsm: '180–220 GSM',
        garmentFit: 'Athletic fit',
        performanceFeatures: [
          { feature: 'Odor-resistant moisture wicking' },
          { feature: 'Glow piping' },
        ],
      }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(body.product.specs).toEqual([
      {
        key: 'fabric',
        heading: 'Fabric',
        items: [
          { text: '85% Recycled Polyester', note: specNote('fabric', '85% Recycled Polyester') },
          { text: '15% Spandex', note: specNote('fabric', '15% Spandex') },
        ],
      },
      {
        key: 'weight',
        heading: 'Weight',
        items: [{ text: '180–220 GSM', note: weightNote('180–220 GSM') }],
      },
      {
        key: 'fit',
        heading: 'Fit',
        items: [{ text: 'Athletic fit', note: FIT_NOTES['athletic fit'] }],
      },
      {
        key: 'performance',
        heading: 'Performance',
        items: [
          {
            text: 'Odor-resistant moisture wicking',
            note: FEATURE_NOTES['odor-resistant moisture wicking'],
          },
          { text: 'Glow piping', note: null },
        ],
      },
    ])
    // Every note above is a real line, so the test cannot pass on nulls.
    expect(
      body.product.specs!.flatMap((group) => group.items).filter((item) => item.note).length,
    ).toBe(5)
  })

  it('carries the same words as the plain fields, so the two can never disagree', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    const words = body.product.specs!.map((group) => group.items.map((item) => item.text))
    expect(words).toEqual([['Poly'], ['160'], ['Regular'], ['Stretch']])
  })
})

describe('buildViewerResponse', () => {
  it('exposes only whitelisted product keys — no internal fields leak', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)
    expect(body).not.toBeNull()
    expect(Object.keys(body!.product).sort()).toEqual(
      [
        'productCode',
        'slug',
        'productName',
        'category',
        'variantMode',
        'glbUrl',
        // The model's size (polish F12): a number about a public file, for the percentage.
        'glbBytes',
        // "3D coming soon" (2026-10-08): a public yes/no the garment page words its note by.
        'modelComingSoon',
        'posterFallback',
        'fabricComposition',
        'gsm',
        'performanceFeatures',
        'garmentFit',
        // The same four fields grouped, with the glossary's public notes (polish D10).
        'specs',
        'customisationIntroHtml',
        'customisationIntroHtmlRu',
        'customisationSteps',
        'customisationStepsRu',
        'camera',
        'retiredMessage',
        'shortDescription',
        // The approved Russian of the line above, or '' (owner, 2026-11-21).
        'shortDescriptionRu',
        'garmentType',
      ].sort(),
    )
    const serialized = JSON.stringify(body)
    expect(serialized).not.toContain('INTERNAL NOTE')
    expect(serialized).not.toContain('secret-source')
    expect(serialized).not.toContain('sourceReference')
  })

  /*
   * The catalogue link is retired in place (owner, 2026-10-24): kept in the database, hidden in
   * the admin, and no longer published. No page read it after the "Catalogue" button went on
   * 2026-09-04, and its default address, https://wear-run.help/catalogue, answers 410. What would
   * have to break: a value saved on a product or in the site settings reaching the public answer.
   */
  it('publishes no catalogue link, even one saved on the product and in the site settings', () => {
    const body = buildViewerResponse(
      product({ catalogueUrl: 'https://saved-on-product.example/catalogue' }),
      [colourway()],
      { catalogueUrl: 'https://saved-in-settings.example/catalogue' },
      origin,
      'navy',
      deps,
    )!
    expect(body.product).not.toHaveProperty('catalogueUrl')
    expect(body.siteSettings).not.toHaveProperty('catalogueUrl')
    const serialized = JSON.stringify(body)
    expect(serialized).not.toContain('saved-on-product.example')
    expect(serialized).not.toContain('saved-in-settings.example')
  })

  it('exposes only whitelisted colourway keys', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    expect(Object.keys(body.colourways[0]!).sort()).toEqual(
      [
        'variantId',
        'displayName',
        'slug',
        'sequence',
        'poster',
        // The HD studio render (2026-09-27): a public product picture, like the poster.
        'render',
        // Its screen-sized copy for the 3D window (polish D9 / F16), public in the same way.
        'renderScreen',
        'glbUrl',
        'glbBytes',
        'isDefault',
        'altText',
        'hexSwatch',
      ].sort(),
    )
  })

  it('never renders the literal text "null"/"undefined" for a blank name', () => {
    // displayName stopped being `required` in the CMS on 2026-08-11, so a
    // swatch-only imported row (buildImportedRow) can reach here without one. The
    // publish gate refuses to publish it and the empty-slug guard drops it before a
    // real request ever sees it, but this is the projection's own defence —
    // matching altText's existing `?? ''` a few lines below it.
    //
    // SPLIT from a combined name+slug test on 2026-08-21: a blank SLUG is no longer
    // rendered as '', it is dropped outright (next test), so the two halves now
    // assert opposite things and cannot share a case.
    const body = buildViewerResponse(
      product(),
      [colourway({ displayName: null })],
      {},
      origin,
      null,
      deps,
    )!
    expect(body.colourways[0]!.displayName).toBe('')
  })

  it('drops a colourway with no slug — it can be neither linked nor scanned', () => {
    // The addressability guard that REPLACED `if (!poster) continue`. A row with no
    // slug has no URL segment and nothing to print on a tag, so it must not reach
    // the rail; when it is the only row there is nothing to serve.
    expect(
      buildViewerResponse(product(), [colourway({ slug: undefined })], {}, origin, null, deps),
    ).toBeNull()
  })

  it('SERVES a colourway that has no poster', () => {
    /**
     * ⚠️ THIS TEST ASSERTED THE OPPOSITE UNTIL 2026-08-21, and the behaviour it
     * pinned took the live site down. It read "skips colourways without a poster
     * and returns null when none are usable" — so when the poster stopped being
     * required to publish and stopped being painted by the stage, detaching a
     * published garment's five posters dropped all five colourways here and the
     * endpoint 404'd it. Every gate was green; the test agreed with the bug because
     * the bug was the specification.
     *
     * A poster is no longer part of what makes a colourway usable. Being
     * ADDRESSABLE is, which the test above pins.
     */
    const body = buildViewerResponse(
      product(),
      [colourway({ posterPreview: null })],
      {},
      origin,
      'navy',
      deps,
    )
    expect(body, 'a poster-less colourway must still be served').not.toBeNull()
    expect(body!.colourways).toHaveLength(1)
    expect(body!.colourways[0]!.slug).toBe('navy')
    expect(body!.colourways[0]!.poster).toBeNull()
    // The rest of the payload is unaffected — this is the whole point.
    expect(body!.colourways[0]!.hexSwatch).toBe('#123456')
  })

  it('serves a colour’s HD studio render, with its size, and null where there is none', () => {
    // The "HD IMAGE" button (2026-09-27) appears only on a colour whose `render` is set;
    // width and height let the dialog reserve the picture's space so nothing jumps.
    const body = buildViewerResponse(
      product(),
      [
        colourway({ renderImage: media('/media/n001-navy-render.webp') }),
        colourway({ variantId: 'N001-WINE', slug: 'wine', displayName: 'Wine' }),
      ],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(body.colourways[0]!.render).toEqual({
      url: 'https://cms.example/media/n001-navy-render.webp',
      alt: 'a',
      width: 1200,
      height: 1500,
      mimeType: 'image/webp',
    })
    // NEGATIVE CONTROL: no render uploaded → null, never an empty object the viewer would
    // read as "has a render" and draw a button that opens nothing.
    expect(body.colourways[1]!.render).toBeNull()
  })

  it('single-glb: product.glbUrl set, colourway.glbUrl null', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    expect(body.product.glbUrl).toBe('https://cms.example/media/n001.glb')
    expect(body.colourways[0]!.glbUrl).toBeNull()
    // Its size travels with it, and only with it (polish F12).
    expect(body.product.glbBytes).toBe(3_839_756)
    expect(body.colourways[0]!.glbBytes).toBeNull()
  })

  it('a model with no recorded size, or a nonsense one, gives null: no percentage, no lie (F12)', () => {
    for (const glbAsset of [
      media('/media/n001.glb'),
      { ...model('/media/n001.glb', 0), filesize: '3839756' },
      model('/media/n001.glb', 0),
      model('/media/n001.glb', -1),
    ]) {
      const body = buildViewerResponse(
        product({ glbAsset }),
        [colourway()],
        {},
        origin,
        null,
        deps,
      )!
      expect(body.product.glbBytes, JSON.stringify(glbAsset)).toBeNull()
    }
  })

  it('"3D coming soon" is sent only while the box is ticked AND there is no model (2026-10-08)', () => {
    const soon = (o: Record<string, unknown>, rows = [colourway({ glbAsset: null })]) =>
      buildViewerResponse(product(o), rows, {}, origin, null, deps)!.product.modelComingSoon
    // Ticked, no model: the page is pictures only, on purpose.
    expect(soon({ modelComingSoon: true, glbAsset: null })).toBe(true)
    // NEGATIVE CONTROLS: a model attached before the box is unticked still shows; an
    // unticked or never-saved box is today's behaviour; only a real `true` counts.
    expect(soon({ modelComingSoon: true })).toBe(false)
    expect(soon({ modelComingSoon: false, glbAsset: null })).toBe(false)
    expect(soon({ glbAsset: null })).toBe(false)
    expect(soon({ modelComingSoon: 1, glbAsset: null })).toBe(false)
    // Separate-file mode: one colour with its own file means there IS a model.
    const separate = {
      variantMode: 'separate-glb-per-colour',
      modelComingSoon: true,
      glbAsset: null,
    }
    expect(soon(separate, [colourway({ glbAsset: null })])).toBe(true)
    expect(soon(separate, [colourway()])).toBe(false)
  })

  it('separate-glb: product.glbUrl null, colourway.glbUrl set', () => {
    const body = buildViewerResponse(
      product({ variantMode: 'separate-glb-per-colour' }),
      [colourway()],
      {},
      origin,
      'navy',
      deps,
    )!
    expect(body.product.glbUrl).toBeNull()
    expect(body.colourways[0]!.glbUrl).toBe('https://cms.example/media/navy.glb')
    expect(body.product.glbBytes).toBeNull()
    expect(body.colourways[0]!.glbBytes).toBe(1_886_524)
  })

  it('substitutes the default and flags fallback when the requested colourway is missing', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'sage', deps)!
    expect(body.requestedColourwayUnavailable).toBe(true)
    expect(body.fallbackMessage).toBe('retired notice')
    expect(body.selectedColourway.slug).toBe('navy')
  })

  it('no fallback when the requested colourway is present', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    expect(body.requestedColourwayUnavailable).toBe(false)
    expect(body.fallbackMessage).toBeNull()
  })

  // /n001 with no colour segment. The default is served, but this is NOT a
  // fallback: nothing was retired and the visitor asked for nothing, so raising
  // the retired notice here would tell them a colour had gone away when none had.
  it('serves the default without flagging fallback when no colour is requested', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, null, deps)!
    expect(body.selectedColourway.slug).toBe('navy')
    expect(body.requestedColourwayUnavailable).toBe(false)
    expect(body.fallbackMessage).toBeNull()
  })

  it('falls back to DEFAULT_SITE_SETTINGS when the global is empty', () => {
    const body = buildViewerResponse(product(), [colourway()], {}, origin, 'navy', deps)!
    expect(body.siteSettings).toEqual(DEFAULT_SITE_SETTINGS)
  })
})

/**
 * WHAT THE PROJECTION WORKS OUT OR FILLS IN, PINNED (29 Nov 2026). fallow 3.50.0's mutation run
 * changed this file in its 60 most telling ways, and 14 of the changes passed every test above:
 * the main colour could be turned around, the camera defaults dropped, the ball given garment
 * headings. Each test below fails on at least one of them (re-run from apps/cms:
 * `fallow mutation src/endpoints/projectViewer.ts`). The 14th cannot be caught: `toMediaAsset`'s
 * `typeof media !== 'object'` turned to `false` changes no result, because a value that is not an
 * object has no `url`, so it gives null either way.
 */
describe('what the projection works out or fills in', () => {
  it('numbers the colours on show from 1 and makes the topmost one the main colour', () => {
    // Row order decides the main colour (root CLAUDE.md), and the main colour names the page's
    // title and the colour page the sitemap lists (packages/shared/src/pageTitle.ts). The stored
    // `sequence` and `isDefault` below are stale on purpose: the projection works both out.
    const rows = [
      colourway({ slug: 'sage', displayName: 'Sage', active: false, sequence: 1, isDefault: true }),
      colourway({ sequence: 4, isDefault: false }),
      colourway({ variantId: 'N001-WINE', slug: 'wine', displayName: 'Wine', isDefault: true }),
    ]
    const body = buildViewerResponse(product(), rows, {}, origin, null, deps)!
    expect(body.colourways.map((c) => [c.slug, c.sequence, c.isDefault])).toEqual([
      ['navy', 1, true],
      ['wine', 2, false],
    ])
    expect(body.selectedColourway).toMatchObject({ slug: 'navy', isDefault: true })
    // A scanned tag that names the second colour is served it, and it is not the main colour.
    const wine = buildViewerResponse(product(), rows, {}, origin, 'wine', deps)!
    expect(wine.selectedColourway).toMatchObject({ slug: 'wine', sequence: 2, isDefault: false })
  })

  it('gives a garment saved without camera views the defaults, and keeps views that were saved', () => {
    // Stage.tsx hands these straight to model-viewer. Without the defaults, a garment saved
    // before its views were set would be framed with the text "undefined" as its orbit.
    const unset = buildViewerResponse(product(), [colourway()], {}, origin, null, deps)!
    expect(unset.product.camera).toEqual({
      frontCameraOrbit: '0deg 82deg 105%',
      backCameraOrbit: '180deg 82deg 105%',
      sideCameraOrbit: '90deg 82deg 105%',
      cameraTarget: 'auto auto auto',
      defaultFieldOfView: '30deg',
    })
    const saved = {
      frontCameraOrbit: '15deg 80deg 110%',
      backCameraOrbit: '195deg 80deg 110%',
      sideCameraOrbit: '100deg 80deg 110%',
      cameraTarget: '0m 0.9m 0m',
      defaultFieldOfView: '28deg',
    }
    const own = buildViewerResponse(product(saved), [colourway()], {}, origin, null, deps)!
    expect(own.product.camera).toEqual(saved)
  })

  it('names the model layout the page loads: one file per colour, or one file for all', () => {
    // Stage.tsx picks which file to fetch from this. The wrong answer loads no model, or shows
    // every colour from a file that holds one.
    const layout = (variantMode: unknown) =>
      buildViewerResponse(product({ variantMode }), [colourway()], {}, origin, null, deps)!.product
        .variantMode
    expect(layout('separate-glb-per-colour')).toBe('separate-glb-per-colour')
    expect(layout('single-glb-variants')).toBe('single-glb-variants')
    // Unset is one file for all, the CMS field's default ("One file with all colours").
    expect(layout(undefined)).toBe('single-glb-variants')
  })

  it('carries each colour’s variant id, poster and model description, and empty text when blank', () => {
    const [saved, blank] = buildViewerResponse(
      product(),
      [
        colourway(),
        colourway({ slug: 'wine', variantId: null, posterPreview: null, altText: null }),
      ],
      {},
      origin,
      null,
      deps,
    )!.colourways
    expect(saved).toMatchObject({
      variantId: 'N001-NAVY',
      altText: 'navy',
      poster: {
        url: 'https://cms.example/media/navy.webp',
        alt: 'a',
        width: 1200,
        height: 1500,
        mimeType: 'image/webp',
      },
    })
    expect(blank).toMatchObject({ variantId: '', altText: '', poster: null })
  })

  it('sends the retired-colour notice with the product, and empty text when none was written', () => {
    // App.tsx shows it when a scanned colour is gone, before its own wording.
    const notice = (o: Record<string, unknown>) =>
      buildViewerResponse(product(o), [colourway()], {}, origin, null, deps)!.product.retiredMessage
    expect(notice({})).toBe('retired notice')
    expect(notice({ retiredMessage: null })).toBe('')
  })

  it('gives the match ball its own fact headings: the category reaches the fact groups', () => {
    const headings = (o: Record<string, unknown>) =>
      buildViewerResponse(product(o), [colourway()], {}, origin, null, deps)!.product.specs?.map(
        (group) => group.heading,
      )
    expect(headings({ category: 'Sports Accessories' })).toEqual([
      'Materials',
      'Weight',
      'Size',
      'According to FIFA Quality Pro',
    ])
    // NEGATIVE CONTROL: a garment keeps the garment headings.
    expect(headings({})).toEqual(['Fabric', 'Weight', 'Fit', 'Performance'])
  })

  it('projects customisationIntroHtmlRu and customisationStepsRu only when English matches verbatim', () => {
    const entry = PRODUCT_CUSTOMISATION_RU.rxps!
    const matchingSteps = entry.steps.map((s, idx) => ({
      number: idx + 1,
      title: s.titleEn,
      body: s.bodyEn,
    }))
    const matched = buildViewerResponse(
      product({ slug: 'rxps', customisationSteps: matchingSteps }),
      [colourway()],
      {},
      origin,
      'navy',
      { richTextToHtml: () => `<div class="payload-richtext"><p>${entry.intro.en}</p></div>` },
    )!
    expect(matched.product.customisationIntroHtmlRu).toContain(entry.intro.ru)
    expect(matched.product.customisationStepsRu).toEqual(
      entry.steps.map((s, idx) => ({
        number: idx + 1,
        title: s.titleRu,
        body: s.bodyRu,
      })),
    )

    const drifted = buildViewerResponse(
      product({
        slug: 'rxps',
        customisationSteps: matchingSteps.map((s, idx) =>
          idx === 0 ? { ...s, body: `${s.body} edited` } : s,
        ),
      }),
      [colourway()],
      {},
      origin,
      'navy',
      {
        richTextToHtml: () => `<div class="payload-richtext"><p>${entry.intro.en} edited</p></div>`,
      },
    )!
    expect(drifted.product.customisationIntroHtmlRu).toBeUndefined()
    expect(drifted.product.customisationStepsRu).toBeUndefined()
  })
})
