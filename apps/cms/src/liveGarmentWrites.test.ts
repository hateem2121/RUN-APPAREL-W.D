import { describe, expect, it } from 'vitest'
import {
  attachReadBackProblems,
  comingSoonRows,
  newDesignPlan,
  newDesignReadBackProblems,
  productTextPlan,
  productTextReadBackProblems,
  renderFolderProblems,
  renderRows,
  screenCopyFor,
  screenCopyProblem,
  swapProblems,
} from '../../../scripts/live-garment-writes-lib.mjs'
import { screenCopyName, toScreenCopy } from './endpoints/projectViewer'

const ORIGIN = 'https://media.wear-run.com'
/** A stored media document as the page reads it: it needs a url to be served at all. */
const stored = (filename: string) => ({ filename, url: `${ORIGIN}/${filename}` })

/**
 * The two writes the 2026-09-27 rollout makes to garments that are ALREADY LIVE: pointing a
 * product at a re-processed model, and attaching an HD render to each colour. Both touch a
 * page buyers are looking at, and `colourways` is an inline array a PATCH replaces whole —
 * so each refusal here is tested against the input that would break a live page.
 */

const live = {
  status: 'published',
  glbAsset: 45,
  colourways: [
    {
      id: 'a',
      variantId: 'Default Colorway',
      slug: 'blush',
      displayName: 'Blush',
      posterPreview: 7,
    },
    { id: 'b', variantId: 'Colorway 1', slug: 'butter', displayName: 'Butter', posterPreview: 8 },
  ],
}

describe('swapProblems', () => {
  const ok = {
    product: live,
    mediaId: 200,
    media: { filesize: 4_229_000, mimeType: 'model/gltf-binary' },
    servedBytes: 4_229_000,
    fileColours: ['Default Colorway', 'Colorway 1'],
  }

  it('accepts a model whose colours are exactly the live ones', () => {
    expect(swapProblems(ok)).toEqual([])
  })

  it('refuses a product that is not live — a draft goes through publish-garment.mjs', () => {
    expect(swapProblems({ ...ok, product: { ...live, status: 'draft' } })).toEqual([
      expect.stringContaining('not published'),
    ])
  })

  it('refuses a model whose colour names differ from the live variantIds, either way', () => {
    // variantsVerified would flip and every colour tab would lose its mapping.
    expect(swapProblems({ ...ok, fileColours: ['Default Colorway'] })[0]).toContain('Colorway 1')
    expect(
      swapProblems({ ...ok, fileColours: ['Default Colorway', 'Colorway 1', 'Colorway 9'] })[0],
    ).toContain('Colorway 9')
  })

  it('refuses a model that is not served at its stored size, or is already the live one', () => {
    expect(swapProblems({ ...ok, servedBytes: 84 })[0]).toContain('84')
    expect(swapProblems({ ...ok, media: { ...ok.media, mimeType: 'image/webp' } })[0]).toContain(
      'image/webp',
    )
    expect(swapProblems({ ...ok, mediaId: 45 })[0]).toContain('already')
  })
})

describe('renderRows', () => {
  it('moves ONLY renderImage, keeps order and every other field byte-identical', () => {
    const rows = renderRows(live.colourways, { blush: 301, butter: 302 })
    if ('error' in rows) throw new Error(rows.error)
    expect(rows).toEqual([
      { ...live.colourways[0], renderImage: 301 },
      { ...live.colourways[1], renderImage: 302 },
    ])
  })

  it('leaves a colour with no render alone rather than guessing one', () => {
    const rows = renderRows(live.colourways, { butter: 302 })
    if ('error' in rows) throw new Error(rows.error)
    expect(rows[0]).toEqual(live.colourways[0])
    expect(rows[1]?.renderImage).toBe(302)
  })

  it('refuses a render named for a colour the product does not have', () => {
    // A typo would otherwise attach nothing and report success.
    expect(renderRows(live.colourways, { blush: 301, butterr: 302 })).toHaveProperty(
      'error',
      expect.stringContaining('butterr'),
    )
  })

  it('refuses rows that carry no id — sending them would re-create, not update', () => {
    const noId = live.colourways.map(({ id: _id, ...row }) => row)
    expect(renderRows(noId, { blush: 301 })).toHaveProperty('error')
  })

  // 2026-12-10: 49 brightened renders replace live ones. A replaced render keeps its OLD screen
  // copy linked, which the page then ignores, so the new copy must be attached in the same write.
  it('sets renderScreen beside renderImage for a colour that has a new screen copy', () => {
    const before = [
      { ...live.colourways[0], renderImage: 11, renderScreen: 12 },
      { ...live.colourways[1], renderImage: 13, renderScreen: 14 },
    ]
    const rows = renderRows(before, { blush: 301, butter: 302 }, { blush: 401 })
    if ('error' in rows) throw new Error(rows.error)
    expect(rows).toEqual([
      { ...before[0], renderImage: 301, renderScreen: 401 },
      // no new copy: the old one stays linked (the page ignores it by name) rather than guessed
      { ...before[1], renderImage: 302 },
    ])
  })

  it('refuses a screen copy for a colour that gets no new render, or does not exist', () => {
    // It would pair a new copy with the old picture: the 3D window and full screen would differ.
    expect(renderRows(live.colourways, { blush: 301 }, { butter: 402 })).toHaveProperty(
      'error',
      expect.stringContaining('butter'),
    )
    expect(renderRows(live.colourways, { blush: 301 }, { butterr: 402 })).toHaveProperty(
      'error',
      expect.stringContaining('butterr'),
    )
  })
})

describe('screenCopyFor', () => {
  it('names the copy exactly as the page expects, for a fresh and a re-uploaded render', () => {
    // Payload 3.95 stores a re-uploaded taken name as `…-render-1.webp` (getSafeFileName).
    for (const name of [
      'r-aj-indigo-render.webp',
      'r-aj-indigo-render-1.webp',
      'r-gtd-optic-white-render-12.webp',
    ]) {
      expect(screenCopyFor(name)).toBe(screenCopyName(name))
      expect(toScreenCopy(stored(name), stored(screenCopyFor(name)), ORIGIN)).not.toBeNull()
    }
  })

  it('negative control: a copy named from the WANTED name, not the stored one, is ignored by the page', () => {
    // The trap this guards: naming the copy from the file on disk (`…-render.webp`) after Payload
    // stored the render as `…-render-1.webp` would attach a copy the garment page never shows.
    const render = stored('r-aj-indigo-render-1.webp')
    const fromDisk = stored(screenCopyFor('r-aj-indigo-render.webp'))
    expect(toScreenCopy(render, fromDisk, ORIGIN)).toBeNull()
    // ...and the same copy named from the stored name IS shown: the control runs both ways.
    expect(toScreenCopy(render, stored(screenCopyFor(render.filename)), ORIGIN)).not.toBeNull()
  })
})

// The three checks attach-renders.mjs runs, made testable after the review of 2026-12-10.
describe('renderFolderProblems', () => {
  const colours = ['indigo', 'lime', 'bottle-green']
  it('accepts renders with or without a screen copy, and ignores .DS_Store', () => {
    expect(
      renderFolderProblems(
        [
          '.DS_Store',
          'r-aj-indigo-render.webp',
          'r-aj-indigo-render-screen.webp',
          'r-aj-lime-render.webp',
          'r-aj-bottle-green-render.webp',
        ],
        'r-aj',
        colours,
      ),
    ).toEqual([])
  })

  it('refuses a misspelt colour, which the plan would otherwise skip while reporting success', () => {
    expect(renderFolderProblems(['r-aj-limee-render.webp'], 'r-aj', colours)).toEqual([
      expect.stringContaining('no colour "limee"'),
    ])
  })

  it('refuses a screen copy with no render, another product, and any stray file', () => {
    const problems = renderFolderProblems(
      ['r-aj-lime-render-screen.webp', 'r-ajm-lime-render.webp', 'notes.txt'],
      'r-aj',
      colours,
    )
    expect(problems).toHaveLength(3)
    expect(problems[2]).toContain('screen copy with no render')
  })
})

describe('screenCopyProblem', () => {
  it('passes the pair the page shows and stops on any other stored name', () => {
    expect(
      screenCopyProblem('r-aj-lime-render-1.webp', 'r-aj-lime-render-1-screen.webp'),
    ).toBeNull()
    // Payload renamed the copy too (its name was taken): the page would never show it.
    expect(
      screenCopyProblem('r-aj-lime-render-1.webp', 'r-aj-lime-render-1-screen-1.webp'),
    ).toContain('r-aj-lime-render-1-screen.webp')
    // Named from the file on disk, not the stored render.
    expect(
      screenCopyProblem('r-aj-lime-render-1.webp', 'r-aj-lime-render-screen.webp'),
    ).not.toBeNull()
  })
})

describe('attachReadBackProblems', () => {
  const blush = {
    id: 'a',
    slug: 'blush',
    variantId: 'Colorway 1',
    hexSwatch: '#f7cdcd',
    renderImage: 11,
    renderScreen: 12,
  }
  const butter = {
    id: 'b',
    slug: 'butter',
    variantId: 'Colorway 2',
    hexSwatch: '#fdfdc8',
    renderImage: 13,
    renderScreen: 14,
  }
  const before = [blush, butter]
  const newBlush = { ...blush, renderImage: 301, renderScreen: 401 }
  const good = [newBlush, { ...butter }]

  it('passes a write that changed exactly the two render fields of the given colour', () => {
    expect(attachReadBackProblems(before, good, { blush: 301 }, { blush: 401 })).toEqual([])
  })

  it('catches a render that did not land, on the colour given or on one left alone', () => {
    expect(
      attachReadBackProblems(
        before,
        [{ ...newBlush, renderImage: 11 }, butter],
        { blush: 301 },
        { blush: 401 },
      ),
    ).toEqual([expect.stringContaining('blush: renderImage')])
    expect(
      attachReadBackProblems(
        before,
        [newBlush, { ...butter, renderScreen: null }],
        { blush: 301 },
        { blush: 401 },
      ),
    ).toEqual([expect.stringContaining('butter: renderScreen')])
  })

  it('catches any OTHER field a save rewrote, and a changed order', () => {
    expect(
      attachReadBackProblems(
        before,
        [{ ...newBlush, hexSwatch: '#000000' }, butter],
        { blush: 301 },
        { blush: 401 },
      ),
    ).toEqual([expect.stringContaining('blush: hexSwatch')])
    expect(
      attachReadBackProblems(before, [butter, newBlush], { blush: 301 }, { blush: 401 }),
    ).toEqual([expect.stringContaining('ORDER OR IDS CHANGED')])
  })
})

describe('comingSoonRows (a garment going live on its renders, 2026-12-10)', () => {
  const one = {
    variantId: 'Colorway 1',
    displayName: 'Terracotta',
    slug: 'terracotta',
    hex: '#aa6452',
  }
  const two = { variantId: 'Colorway 2', displayName: 'Burgundy', slug: 'burgundy', hex: '#6B323C' }
  const plan = { colours: [one, two] }

  it('builds one switched-on row per planned colour, in plan order, with no id', () => {
    expect(comingSoonRows(plan, 'MATRIX-PUFF JACKET')).toEqual({
      rows: [
        {
          variantId: 'Colorway 1',
          displayName: 'Terracotta',
          slug: 'terracotta',
          hexSwatch: '#AA6452',
          altText: 'MATRIX-PUFF JACKET in Terracotta',
          active: true,
        },
        {
          variantId: 'Colorway 2',
          displayName: 'Burgundy',
          slug: 'burgundy',
          hexSwatch: '#6B323C',
          altText: 'MATRIX-PUFF JACKET in Burgundy',
          active: true,
        },
      ],
    })
  })

  it.each([
    ['an empty plan', { colours: [] }, 'names no colours'],
    [
      'a slug that is not a web-address word',
      { colours: [{ ...one, slug: 'Ice Blue' }] },
      'not a web-address word',
    ],
    ['a colour with no name', { colours: [{ ...one, displayName: ' ' }] }, 'has no name'],
    [
      'a colour with no CLO colour name',
      { colours: [{ ...one, variantId: '' }] },
      'no CLO colour name',
    ],
    ['a hex that is not #RRGGBB', { colours: [{ ...one, hex: 'AA6452' }] }, 'not a #RRGGBB'],
    ['the same slug twice', { colours: [one, { ...two, slug: 'terracotta' }] }, 'used twice'],
    [
      'the same CLO colour twice',
      { colours: [one, { ...two, variantId: 'Colorway 1' }] },
      'names "Colorway 1" twice',
    ],
  ])('refuses %s', (_, bad, message) => {
    const out = comingSoonRows(bad, 'X')
    expect('error' in out && out.error).toContain(message)
  })

  it('accepts the two plans approved on 2026-12-10, five colours each, slugs as approved', async () => {
    const { readFileSync } = await import('node:fs')
    const names = JSON.parse(
      readFileSync(new URL('../../../scripts/colourway-names.json', import.meta.url), 'utf8'),
    )
    for (const [slug, expected] of [
      ['r-mpj', ['terracotta', 'burgundy', 'cream', 'olive', 'teal']],
      ['r-avn', ['black', 'ice-blue', 'white', 'navy', 'blush']],
    ] as const) {
      const out = comingSoonRows(names.products[slug], names.products[slug].productName)
      if ('error' in out) throw new Error(`${slug}: ${out.error}`)
      expect(
        out.rows.map((r) => r.slug),
        slug,
      ).toEqual(expected)
    }
  })
})

describe('productTextPlan and its read-back (apply-product-text.mjs, 2026-12-10)', () => {
  const row = {
    slug: 'r-x',
    shortDescription: 'A cropped puffer with a collar.',
    performanceFeatures: ['Collar', 'Zip'],
  }
  const draft = {
    slug: 'r-x',
    status: 'draft',
    shortDescription: 'A jacket with a storm hood.',
    performanceFeatures: [{ feature: 'Storm hood' }],
  }

  it('sends both fields for a draft whose text differs', () => {
    const plan = productTextPlan([row], 'r-x', draft)
    expect(plan).toMatchObject({
      sameText: false,
      sameFeatures: false,
      body: {
        shortDescription: 'A cropped puffer with a collar.',
        performanceFeatures: [{ feature: 'Collar' }, { feature: 'Zip' }],
      },
    })
  })

  it('sends nothing when the CMS already says exactly that', () => {
    const same = {
      ...draft,
      shortDescription: row.shortDescription,
      performanceFeatures: [{ feature: 'Collar' }, { feature: 'Zip' }],
    }
    expect(productTextPlan([row], 'r-x', same)).toMatchObject({ body: null })
  })

  it.each([
    ['a published product', [row], { ...draft, status: 'published' }, 'published'],
    ['a slug not in the dataset', [], draft, '0 rows'],
    ['a slug twice in the dataset', [row, row], draft, '2 rows'],
    ['a product missing from the CMS', [row], null, 'not in the CMS'],
    [
      'a dataset row with no features',
      [{ ...row, performanceFeatures: [] }],
      draft,
      'no description',
    ],
  ])('refuses %s', (_, dataset, product, message) => {
    const plan = productTextPlan(dataset, 'r-x', product)
    expect('refuse' in plan && plan.refuse).toContain(message)
  })

  it('a live page needs asking for, its own Russian, and a note for every feature', () => {
    const live = { ...draft, status: 'published' }
    const asked = (translated?: string, noted = ['Collar', 'Zip']) =>
      productTextPlan([row], 'r-x', live, {
        published: true,
        translated,
        hasNote: (feature) => noted.includes(feature),
      })
    expect(asked(row.shortDescription)).toMatchObject({
      body: { shortDescription: row.shortDescription },
    })
    for (const other of [undefined, live.shortDescription])
      expect(asked(other)).toEqual({ refuse: expect.stringContaining('Russian line') })
    // The same description with an older feature (R-IFS's "colour" in the file, 23 Dec 2026).
    expect(asked(row.shortDescription, ['Collar'])).toEqual({
      refuse: expect.stringContaining('["Zip"]'),
    })
    expect(
      productTextPlan([row], 'r-x', live, { translated: row.shortDescription }),
      'not asked for',
    ).toEqual({ refuse: 'it is published' })
  })

  it('reads back as sent, and names anything that moved', () => {
    const plan = productTextPlan([row], 'r-x', draft)
    if ('refuse' in plan || !plan.body) throw new Error('expected a body')
    const sent = plan.body
    const stored = { ...draft, ...sent }
    expect(productTextReadBackProblems(sent, draft, stored)).toEqual([])
    expect(
      productTextReadBackProblems(sent, draft, {
        ...stored,
        performanceFeatures: [{ feature: 'Zip' }, { feature: 'Collar' }],
      }),
    ).toEqual([expect.stringContaining('features stored as')])
    expect(productTextReadBackProblems(sent, draft, { ...stored, slug: 'r-y' })).toEqual([
      expect.stringContaining('slug moved'),
    ])
    expect(productTextReadBackProblems(sent, draft, { ...stored, status: 'published' })).toEqual([
      expect.stringContaining('status moved'),
    ])
    expect(productTextReadBackProblems(sent, draft, null)).toContain(
      'description not stored as sent',
    )
  })
})

/** A new design under a live garment's name: Training Trouser, 24 Dec 2026. */
describe('newDesignPlan and its read-back (replace-live-design.mjs)', () => {
  const old = {
    id: 11,
    slug: 'r-tt',
    productCode: 'R-TT',
    productName: 'TRAINING TROUSER',
    status: 'published',
    sortOrder: 13,
    glbAsset: 700,
    gsm: '170–260 GSM',
    shortDescription: 'The old one.',
    performanceFeatures: [{ id: 'f', feature: 'Ribbed ankle cuffs' }],
    colourways: [
      { id: 'a', variantId: 'Colorway A', slug: 'heather-grey' },
      { id: 'b', variantId: 'Colorway 1', slug: 'crimson' },
    ],
  }
  const input = {
    product: old as Record<string, unknown>,
    dataset: [
      {
        slug: 'r-tt',
        fabricComposition: '88% Nylon / 12% Spandex',
        gsm: '110-120 GSM',
        garmentFit: 'Athletic tapered fit',
        shortDescription: 'The new one.',
        performanceFeatures: ['Zip pockets'],
      },
    ],
    slug: 'r-tt',
    namePlan: {
      colours: [
        { variantId: 'Colorway 1', displayName: 'Varsity Navy', slug: 'navy', hex: '#28314D' },
        { variantId: 'Colorway 2', displayName: 'Derby Red', slug: 'burgundy', hex: '#66242F' },
      ],
    },
    fileColours: ['Colorway 1', 'Colorway 2'],
    forward: (slug: string) => ({ 'heather-grey': 'navy', crimson: 'burgundy' })[slug] ?? slug,
    translated: 'The new one.',
    hasNote: () => true,
    copy: { intro: { en: 'A new opening.' }, steps: [{ titleEn: 'START', bodyEn: 'A sketch.' }] },
  }

  it('plans the new rows in order, and the facts the way the CMS writes them', () => {
    const { problems, rows, facts } = newDesignPlan(input)
    expect(problems).toEqual([])
    expect(rows?.map((row) => [row.variantId, row.slug, row.active])).toEqual([
      ['Colorway 1', 'navy', true],
      ['Colorway 2', 'burgundy', true],
    ])
    expect(facts).toMatchObject({ gsm: '110–120 GSM', shortDescription: 'The new one.' })
    // In the same save, or the new 3D would stand above the old garment's steps.
    expect(facts).toMatchObject({
      customisationSteps: [{ number: 1, title: 'START', body: 'A sketch.' }],
    })
    expect(JSON.stringify(facts?.customisationIntro)).toContain('A new opening.')
  })

  it('refuses while one old colour address, printed on a tag, would lead nowhere', () => {
    const { problems, rows } = newDesignPlan({ ...input, forward: (slug) => slug })
    expect(problems).toEqual([
      'the old link heather-grey would lead nowhere',
      'the old link crimson would lead nowhere',
    ])
    expect(rows).toBeUndefined()
  })

  it.each([
    ['a file whose colours are in another order', { fileColours: ['Colorway 2', 'Colorway 1'] }],
    ['a draft', { product: { ...old, status: 'draft' } }],
    ['a product that is not there', { product: null }],
    ['a description its Russian does not translate', { translated: 'The old one.' }],
    ['a feature with no note', { hasNote: () => false }],
    ['no colour plan', { namePlan: undefined }],
    ['no "make it yours" text', { copy: undefined }],
    ['no weight', { dataset: [{ ...input.dataset[0]!, gsm: '' }] }],
  ])('refuses %s', (_name, change) => {
    const plan = newDesignPlan({ ...input, ...change })
    expect(plan.problems).not.toEqual([])
    expect(plan.rows).toBeUndefined()
  })

  it('reads back what was sent, and names a field that moved without being sent', () => {
    const { rows, facts } = newDesignPlan(input)
    const sent = { ...facts, glbAsset: 1100, colourways: rows }
    const stored = {
      ...old,
      ...facts,
      glbAsset: 1100,
      variantsVerified: true,
      performanceFeatures: [{ id: 'n', feature: 'Zip pockets' }],
      colourways: rows!.map((row, i) => ({ id: `n${i}`, renderImage: null, ...row })),
    }
    expect(newDesignReadBackProblems(old, sent, stored)).toEqual([])
    expect(
      newDesignReadBackProblems(old, sent, {
        ...stored,
        sortOrder: 0,
        glbAsset: 700,
        colourways: [...stored.colourways].reverse(),
      }),
    ).toEqual([
      'glbAsset not stored as sent',
      'colourways not stored as sent',
      'sortOrder changed, and was not sent',
    ])
    expect(newDesignReadBackProblems(old, sent, { ...stored, variantsVerified: false })).toEqual([
      'the colours do not all match the new file',
    ])
    expect(newDesignReadBackProblems(old, sent, null)).not.toEqual([])
  })
})
