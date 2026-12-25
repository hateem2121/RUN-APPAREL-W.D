#!/usr/bin/env node
/**
 * Put the soccer balls of 24 December 2026 into the CMS: their files, TORO and the four other
 * balls (owner's package of that day).
 *
 * WHY A SCRIPT. Five products, 55 files and 25 colours in two languages: typed by hand in the admin that is
 * some 250 fields on pages visitors are reading. Every word comes from a file the tests already hold to the
 * owner's text (`balls.approved.json`, `productDescriptions.ru.ts`, `productCustomisation.ru.ts`), so what
 * is saved is what was approved and what the Russian page translates.
 *
 * STEPS, each on its own so the live site never waits half-changed:
 *   files   upload the 3D files, posters and renders. New names, used by nothing yet: visitors see nothing.
 *   toro    create TORO and publish it. The release checks need it live before the program that lists it.
 *   balls   the four balls: 3D file, pictures, colour names, dots, texts. Visitors see it within a minute.
 *   (the question at the foot of every page moves with the release: 20261225_090000_footer_question_product)
 *   restore <file>   put the four balls back from the copy `balls` wrote.
 *
 * ⚠️ IT NEVER CHANGES A SLUG, A `variantId`, A ROW'S ID OR THE ROW ORDER: the first are printed on QR tags
 * and named inside the 3D file, the last decides the main colour. It stops if any would move.
 * A second run is safe: a file already there is used, and a product already as it should be is left alone.
 *
 * Usage (dry run unless --apply; the live CMS only with --production, like every script here):
 *   node scripts/update-balls.mjs files  --from "<package>/1 Files" --production --apply
 *   node scripts/update-balls.mjs toro   --production --apply
 *   node scripts/update-balls.mjs balls  --production --apply --save <copy.json>
 *   node scripts/update-balls.mjs restore <copy.json> --production --apply
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCmsClient, defaultCmsBase, resolveCmsKey } from './cms-client.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const step = args[0]
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const APPLY = args.includes('--apply')
const DAY = '2026-12-24'

const approved = JSON.parse(
  readFileSync(join(here, '../packages/shared/src/balls.approved.json'), 'utf8'),
)
const { PRODUCT_DESCRIPTIONS_RU } = await import('../apps/cms/src/lib/productDescriptions.ru.ts')
const { PRODUCT_CUSTOMISATION_RU } = await import('../apps/cms/src/lib/productCustomisation.ru.ts')

const foam = (cover, lining, pad, panels) =>
  [
    cover,
    lining,
    `Extra ${pad} foam pad behind each panel`,
    'Thread-wound butyl bladder',
    `${panels} panels`,
    'Trinity Technology construction',
  ].join(' / ')

/** `fileColours` is the order inside the new 3D file (`KHR_materials_variants`), not the page's. */
const BALLS = {
  kaizen: {
    folder: 'Kaizen',
    garmentType: 'Match Soccer Ball',
    fabricComposition: foam(
      '0.6 mm Vimini-textured PU cover',
      '3 mm EPDM foam laminate',
      '4 mm EPDM',
      16,
    ),
    fileColours: ['Orange', 'Pink', 'Aqua', 'Lavender', 'Blue-grey'],
  },
  maxfly: {
    folder: 'MaxFly',
    garmentType: 'Match and Training Soccer Ball',
    fabricComposition: foam('1.5 mm golf-textured PU cover', '2 mm foam lining', '3 mm', 20),
    fileColours: ['Blue / Orange', 'Green', 'Red', 'Blue / Grey', 'Purple'],
  },
  kura: {
    folder: 'KURA',
    garmentType: 'Match and Training Soccer Ball',
    fabricComposition: foam('1.2 mm Prisma-textured PU cover', '2.5 mm foam lining', '3 mm', 12),
    fileColours: ['Red / navy', 'Teal', 'Lime / olive', 'Pink / purple', 'Blue / yellow'],
  },
  orbx: {
    folder: 'ORBX',
    garmentType: 'Training Soccer Ball',
    fabricComposition: foam('1.3 mm textured PU cover', '2.5 mm foam lining', '3 mm', 32),
    fileColours: [
      'Green / magenta',
      'Purple / cyan',
      'Blue / yellow',
      'Orange / pink',
      'Violet / orange / green',
    ],
  },
  toro: {
    folder: 'TORO',
    garmentType: 'Match and Training Soccer Ball',
    fabricComposition: foam(
      '0.6 mm crocodile-textured PU cover',
      '3 mm EPDM foam laminate',
      '4 mm EPDM',
      12,
    ),
    fileColours: [
      'Red / Navy',
      'Salmon / Maroon',
      'Lilac / Purple',
      'Yellow / Blue',
      'Lime / Green',
    ],
  },
}
const FOUR = ['kaizen', 'maxfly', 'kura', 'orbx']

const base = defaultCmsBase()
const key = resolveCmsKey({ keychain: true, base })
if (!key) throw new Error('CMS_API_KEY is required (or the Keychain entry, for the live CMS)')
const client = createCmsClient({ base, key, apply: APPLY })

const stop = (message) => {
  console.error(`[balls] STOPPED: ${message}`)
  process.exit(1)
}
const must = (result, what) => {
  if (!result.ok) stop(`${what}: ${result.error}`)
  return result
}

/** Every file of one ball, with what its Media record says. */
const filesOf = (ball) => [
  {
    name: `${ball}-${DAY}-optimized.glb`,
    type: 'model/gltf-binary',
    alt: `${ball.toUpperCase()} soccer ball, 3D model in five colors`,
  },
  ...Object.entries(approved[ball]).flatMap(([slug, { altEn }]) => [
    { name: `${ball}-${DAY}-${slug}-poster.webp`, type: 'image/webp', alt: altEn },
    {
      name: `${ball}-${DAY}-${slug}-render.webp`,
      type: 'image/webp',
      alt: `Studio render: ${altEn}`,
    },
  ]),
]

const mediaNamed = async (name) => {
  const found = await client.getJson(
    `/api/media?where%5Bfilename%5D%5Bequals%5D=${encodeURIComponent(name)}&depth=0&limit=2`,
  )
  return found.docs[0] ?? null
}

async function files() {
  const from = option('--from')
  if (!from) stop('--from "<package>/1 Files" is needed')
  for (const [ball, { folder }] of Object.entries(BALLS)) {
    for (const file of filesOf(ball)) {
      const path = join(from, folder, file.name)
      if (!existsSync(path)) stop(`no file ${path}`)
      const bytes = readFileSync(path)
      const sha256 = createHash('sha256').update(bytes).digest('hex')
      const there = await mediaNamed(file.name)
      if (there) {
        if (there.filesize !== bytes.length || there.alt !== file.alt)
          stop(`${file.name} is there already with another size or text (media ${there.id})`)
        console.log(`  there   ${file.name}  media ${there.id}`)
        continue
      }
      const uploaded = must(
        await client.uploadMedia({
          filename: file.name,
          bytes,
          type: file.type,
          fields: {
            alt: file.alt,
            ...(file.type === 'model/gltf-binary'
              ? {
                  sourceReference: `Handed over finished in the owner's package of ${DAY}; not processed again. sha256 ${sha256}.`,
                }
              : {}),
          },
          verifyDoc: (stored) => [
            ...(stored?.alt === file.alt ? [] : [`alt stored as "${stored?.alt}"`]),
            // Payload renames a file whose name is taken; the page data must carry this name.
            ...(stored?.filename === file.name ? [] : [`stored as ${stored?.filename}`]),
          ],
          expectServed: { byteLength: bytes.length, sha256 },
        }),
        file.name,
      )
      console.log(
        `  ${APPLY ? 'stored' : 'would store'}  ${file.name}  ${bytes.length} bytes${uploaded.doc ? `  media ${uploaded.doc.id}` : ''}`,
      )
    }
  }
}

const lexical = (text) => ({
  root: {
    type: 'root',
    version: 1,
    format: '',
    indent: 0,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        version: 1,
        format: '',
        indent: 0,
        direction: 'ltr',
        children: [
          { type: 'text', version: 1, text, format: 0, mode: 'normal', style: '', detail: 0 },
        ],
      },
    ],
  },
})

/** The Media ids of a ball's files, or a stop: a product must never point at a file that is not there. */
async function mediaIds(ball) {
  const ids = {}
  for (const file of filesOf(ball)) {
    const doc = await mediaNamed(file.name)
    if (!doc) stop(`${file.name} is not in the media library: run "files" first`)
    ids[file.name] = doc.id
  }
  return ids
}

/** The words and files all five share; `rows` are the product's own colour rows, or new ones for TORO. */
function wanted(ball, rows, ids) {
  const { garmentType, fabricComposition, fileColours } = BALLS[ball]
  const { intro, steps } = PRODUCT_CUSTOMISATION_RU[ball]
  return {
    garmentType,
    shortDescription: PRODUCT_DESCRIPTIONS_RU[ball].en,
    fabricComposition,
    fileColours,
    glbAsset: ids[`${ball}-${DAY}-optimized.glb`],
    customisationIntro: lexical(intro.en),
    customisationSteps: steps.map((s, i) => ({ number: i + 1, title: s.titleEn, body: s.bodyEn })),
    colourways: rows.map((row) => {
      const text = approved[ball][row.slug]
      if (!text) stop(`${ball} has a colour "${row.slug}" the approved list does not know`)
      return {
        ...row,
        displayName: text.en,
        altText: text.altEn,
        hexSwatch: text.hex,
        posterPreview: ids[`${ball}-${DAY}-${row.slug}-poster.webp`],
        renderImage: ids[`${ball}-${DAY}-${row.slug}-render.webp`],
      }
    }),
  }
}

/** What must read back exactly; `customisationSteps` rows gain an id, so they are compared by words. */
const readBack = (sent) => (stored) => {
  const problems = []
  const same = (what, a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) problems.push(`${what} did not store`)
  }
  for (const field of [
    'garmentType',
    'shortDescription',
    'fabricComposition',
    'fileColours',
    'glbAsset',
  ])
    same(field, stored?.[field], sent[field])
  same(
    'customisationIntro',
    stored?.customisationIntro?.root?.children?.[0]?.children?.[0]?.text,
    sent.customisationIntro.root.children[0].children[0].text,
  )
  const step3 = ({ number, title, body }) => [number, title, body]
  same(
    'customisationSteps',
    stored?.customisationSteps?.map(step3),
    sent.customisationSteps.map(step3),
  )
  const row = (r) => [
    r.slug,
    r.variantId,
    r.displayName,
    r.altText,
    r.hexSwatch,
    r.posterPreview,
    r.renderImage,
    r.active,
  ]
  same('colourways', stored?.colourways?.map(row), sent.colourways.map(row))
  if (stored?.variantsVerified !== true)
    problems.push('the CMS does not find every colour in the 3D file')
  if (sent.status && stored?.status !== sent.status) problems.push(`status is ${stored?.status}`)
  return problems
}

async function balls() {
  const save = option('--save')
  if (APPLY && !save)
    stop('--save <copy.json> is needed: the way back is written before anything changes')
  const plans = []
  for (const ball of FOUR) {
    const { doc } = await client.productBySlug(ball)
    if (!doc) stop(`no product "${ball}"`)
    if (doc.colourways.map((r) => r.slug).join() !== Object.keys(approved[ball]).join())
      stop(`${ball}: the colour rows are not in the approved order`)
    const missing = doc.colourways.filter((r) => !BALLS[ball].fileColours.includes(r.variantId))
    if (missing.length)
      stop(`${ball}: ${missing.map((r) => r.variantId)} is not in the new 3D file`)
    plans.push({ ball, doc, sent: wanted(ball, doc.colourways, await mediaIds(ball)) })
  }
  if (save) {
    const copy = { base, products: Object.fromEntries(plans.map((p) => [p.ball, p.doc])) }
    try {
      // `wx` creates the file or fails: checking first would leave a moment in between.
      writeFileSync(save, JSON.stringify(copy, null, 1), { flag: 'wx' })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      stop(`${save} exists already: a copy is never overwritten`)
    }
    console.log(`  way back written: ${save}`)
  }
  for (const { ball, doc, sent } of plans) {
    if (readBack(sent)(doc).length === 0) {
      console.log(`  as it should be  ${ball}`)
      continue
    }
    must(await client.patchDoc('products', doc.id, sent, { verify: readBack(sent) }), ball)
    console.log(
      `  ${APPLY ? 'saved' : 'would save'}  ${ball}: 3D file ${doc.glbAsset} -> ${sent.glbAsset}, ${sent.colourways.map((r) => r.displayName).join(', ')}`,
    )
  }
}

async function toro() {
  const kaizen = (await client.productBySlug('kaizen')).doc
  const orbx = (await client.productBySlug('orbx')).doc
  if (!kaizen || !orbx) stop('the other balls are not there to take the shared facts from')
  let { doc } = await client.productBySlug('toro')
  if (doc && doc.productCode !== 'R-TRO') stop(`"toro" is another product (${doc.productCode})`)
  const variants = BALLS.toro.fileColours
  const rows = doc?.colourways?.length
    ? doc.colourways
    : Object.entries(approved.toro).map(([slug, { en }]) => ({ slug, variantId: en, active: true }))
  const missing = rows.filter((r) => !variants.includes(r.variantId))
  if (missing.length) stop(`${missing.map((r) => r.variantId)} is not in the 3D file`)
  const sent = {
    ...wanted('toro', rows, await mediaIds('toro')),
    productName: 'TORO',
    productCode: 'R-TRO',
    ...(doc ? {} : { slug: 'toro' }),
    category: kaizen.category,
    variantMode: kaizen.variantMode,
    modelComingSoon: false,
    sortOrder: orbx.sortOrder + 1,
    // The same on all five balls: weight, size and FIFA's six limits (owner, 24 Dec 2026).
    gsm: kaizen.gsm,
    garmentFit: kaizen.garmentFit,
    performanceFeatures: kaizen.performanceFeatures.map(({ feature }) => ({ feature })),
    frontCameraOrbit: kaizen.frontCameraOrbit,
    backCameraOrbit: kaizen.backCameraOrbit,
    sideCameraOrbit: kaizen.sideCameraOrbit,
    cameraTarget: kaizen.cameraTarget,
    defaultFieldOfView: kaizen.defaultFieldOfView,
  }
  if (!doc) {
    const made = must(
      await client.createDoc('products', {
        json: { ...sent, status: 'draft' },
        verify: readBack({ ...sent, status: 'draft' }),
      }),
      'create TORO',
    )
    doc = made.stored
    console.log(
      `  ${APPLY ? `created as a draft: product ${doc.id}` : 'would create TORO as a draft'}`,
    )
  }
  if (APPLY && doc.status !== 'published') {
    // The rows with the ids the CMS gave them: without one it would drop the row and its slug.
    const live = { ...sent, slug: undefined, colourways: doc.colourways, status: 'published' }
    must(
      await client.patchDoc(
        'products',
        doc.id,
        { status: 'published', colourways: doc.colourways },
        { verify: readBack(live) },
      ),
      'publish TORO',
    )
  }
  console.log(`  ${APPLY ? 'live' : 'would publish'}: /products/toro/red-navy`)
}

/** What a colour row must keep: its id, its address, its name inside the 3D file, and its place. */
const rowKeys = (doc) =>
  JSON.stringify([doc.id, doc.colourways.map((r) => [r.id, r.slug, r.variantId])])

async function restore() {
  const copy = JSON.parse(readFileSync(args[1], 'utf8'))
  if (copy.base !== base) stop(`${args[1]} was taken from ${copy.base}, not from ${base}`)
  // All four are compared before the first is written: a row added, moved or renamed since the copy
  // was taken would be undone without a word, because a PATCH replaces the whole list.
  for (const [ball, was] of Object.entries(copy.products)) {
    const { doc } = await client.productBySlug(ball)
    if (!doc || rowKeys(doc) !== rowKeys(was))
      stop(`${ball}: its colour rows changed since the copy was taken; nothing was put back`)
  }
  for (const [ball, was] of Object.entries(copy.products)) {
    const fields = [
      'garmentType',
      'shortDescription',
      'fabricComposition',
      'fileColours',
      'fileColourDetails',
      'glbAsset',
      'customisationIntro',
      'customisationSteps',
      'colourways',
    ]
    const sent = Object.fromEntries(fields.map((f) => [f, was[f]]))
    must(
      await client.patchDoc('products', was.id, sent, { verify: readBack(sent) }),
      `restore ${ball}`,
    )
    console.log(`  ${APPLY ? 'back' : 'would put back'}: ${ball}, 3D file ${was.glbAsset}`)
  }
}

const STEPS = { files, toro, balls, restore }
if (!STEPS[step]) {
  console.error('usage: update-balls.mjs files|toro|balls|restore … (see the header)')
  process.exit(2)
}
console.log(`[balls] ${step} on ${base}${APPLY ? '' : ' (dry run: nothing is written)'}`)
await STEPS[step]()
console.log('[balls] done')
