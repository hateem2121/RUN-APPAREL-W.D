/**
 * Give a LIVE garment a new design in one save: its 3D file, colours, pictures, facts and text.
 *
 * WHY (2026-12-24). The owner replaced the Training Trouser with another garment under the same
 * name and code. `swap-live-model.mjs` refuses that, rightly: the new file has other colours. Done
 * with the existing scripts one by one, a visitor would meet the new 3D under the old colour names,
 * or colours with no picture. So the pictures go up first, where no page uses them, and then ONE
 * PATCH changes everything. The CMS checks all of it before it writes any of it.
 *
 * ⚠️ BUT THE DATABASE HAS NO TRANSACTION (D1; payload.config.ts sets none): a fault in the middle of
 * the writing could leave the new 3D without its colours, and the page would answer "not found". So a
 * save that fails or cannot be read back says so, and says how to put the garment back.
 *
 * WHERE EACH VALUE COMES FROM: colours, their order and addresses from scripts/colourway-names.json;
 * fabric, weight, fit, features and description from scripts/catalogue-products.json; the model and
 * the colours it holds from process-local.mjs (its Media id and its report). `newDesignPlan`
 * (live-garment-writes-lib.mjs) refuses it all while one old colour address would lead nowhere.
 * The "make it yours" opening and steps come from productCustomisation.ru.ts, in the same save.
 *
 * NOTHING IS DELETED: the old model and pictures stay in the CMS. The order to publish in, and the
 * order to undo in, are in docs/RUNBOOK.md, "Giving a live garment a new design": both matter.
 *
 * Usage (dry run unless --apply; the live CMS only with --production):
 *   cd tools/asset-pipeline && node --import tsx ../../scripts/replace-live-design.mjs <slug> \
 *     --media <id> --report <report.json> --posters <dir> --renders <dir> --save-before <file> \
 *     [--production] [--apply]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCmsClient, defaultCmsBase, resolveCmsKey } from './cms-client.mjs'
import {
  newDesignPlan,
  newDesignReadBackProblems,
  renderFolderProblems,
  screenCopyFor,
  screenCopyProblem,
  swapProblems,
} from './live-garment-writes-lib.mjs'

const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const APPLY = args.includes('--apply')
const [slug] = args
const mediaId = Number(option('--media'))
const [reportPath, posters, renders, saveBefore] = [
  '--report',
  '--posters',
  '--renders',
  '--save-before',
].map(option)
if (
  !slug ||
  slug.startsWith('--') ||
  !Number.isInteger(mediaId) ||
  !reportPath ||
  !posters ||
  !renders ||
  !saveBefore
) {
  console.error(
    'usage: replace-live-design.mjs <slug> --media <id> --report <json> --posters <dir> --renders <dir> --save-before <file> [--production] [--apply]',
  )
  process.exit(2)
}

const { currentColourSlug } = await import('../packages/shared/src/slugs.ts')
const { specNote } = await import('../packages/shared/src/specNotes.ts')
const { noteKey } = await import('../packages/shared/src/specs.ts')
const { FEATURE_NOTES_RU } = await import('../packages/shared/src/specNotes.ru.ts')
const { PRODUCT_DESCRIPTIONS_RU } = await import('../apps/cms/src/lib/productDescriptions.ru.ts')
const { PRODUCT_CUSTOMISATION_RU } = await import('../apps/cms/src/lib/productCustomisation.ru.ts')
const readJson = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))

const base = defaultCmsBase()
const key = resolveCmsKey({ keychain: true, base })
if (!key) throw new Error('CMS_API_KEY is required (or the Keychain entry, for the live CMS)')
const client = createCmsClient({ base, key, apply: APPLY })
const found = await client.productBySlug(slug)
if (!found.ok) throw new Error(`GET product "${slug}" → ${found.status}`)
const product = found.doc
const { report } = JSON.parse(readFileSync(reportPath, 'utf8'))
const fileColours = report.variantsInFileOrder ?? report.variants ?? []

const { problems, rows, facts } = newDesignPlan({
  product,
  dataset: readJson('catalogue-products.json').products,
  slug,
  namePlan: readJson('colourway-names.json').products[slug],
  fileColours,
  forward: (colour) => currentColourSlug(slug, colour),
  translated: PRODUCT_DESCRIPTIONS_RU[slug]?.en,
  copy: PRODUCT_CUSTOMISATION_RU[slug],
  hasNote: (feature) =>
    Boolean(specNote('performance', feature) && FEATURE_NOTES_RU[noteKey(feature)]),
})
if (rows) {
  const media = await client.getJson(`/api/media/${mediaId}?depth=0`)
  // A plain GET, never HEAD: on this domain they hit different edge cache entries.
  const served = await client.fetchServed(media.url)
  problems.push(
    ...swapProblems({
      product: { ...product, colourways: rows },
      mediaId,
      media,
      servedBytes: served.ok ? served.byteLength : 0,
      fileColours,
    }),
    ...renderFolderProblems(
      readdirSync(renders),
      slug,
      rows.map((row) => row.slug),
    ),
  )
  for (const row of rows)
    for (const file of [
      join(posters, `${slug}-${row.slug}-poster.webp`),
      join(renders, `${slug}-${row.slug}-render.webp`),
      join(renders, `${slug}-${row.slug}-render-screen.webp`),
    ])
      if (!existsSync(file)) problems.push(`no picture at ${file}`)
}
if (problems.length) {
  console.error(`[design] ${slug} REFUSED:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}

console.log(`[design] ${product.productName} (#${product.id}, ${product.status}) at ${base}`)
console.log(`  3D file: Media #${product.glbAsset} -> #${mediaId}`)
for (const { slug: old, displayName } of product.colourways)
  console.log(`  old link ${old} (${displayName}) -> ${currentColourSlug(slug, old)}`)
for (const row of rows)
  console.log(`  ${row.variantId} = ${row.displayName}, /${row.slug}, ${row.hexSwatch}`)
for (const [field, value] of Object.entries(facts))
  console.log(
    `  ${field}\n    was: ${JSON.stringify(product[field])}\n    now: ${JSON.stringify(value)}`,
  )
if (!APPLY) {
  console.log('Dry run: nothing written. Add --apply to write.')
  process.exit(0)
}
const oldModel = (await client.getJson(`/api/media/${product.glbAsset}?depth=0`)).filename
// `wx`: a second run must not write a half-changed garment over the good copy.
writeFileSync(saveBefore, `${JSON.stringify(product, null, 2)}\n`, { flag: 'wx' })

/** Upload one picture; the client fetches it back with a plain GET and compares its size. */
const upload = async (file, filename, alt) => {
  const bytes = readFileSync(file)
  const uploaded = await client.uploadMedia({
    filename,
    bytes,
    type: 'image/webp',
    fields: { alt },
    expectServed: { byteLength: bytes.length },
  })
  if (!uploaded.ok) throw new Error(`${filename}: ${uploaded.error ?? uploaded.stage}`)
  console.log(`  uploaded ${uploaded.doc.filename} -> Media #${uploaded.doc.id}`)
  return uploaded.doc
}
const colourways = []
for (const row of rows) {
  const name = `${slug}-${row.slug}`
  const render = `Studio render: ${row.altText}`
  const poster = await upload(
    join(posters, `${name}-poster.webp`),
    `${name}-poster.webp`,
    row.altText,
  )
  const full = await upload(join(renders, `${name}-render.webp`), `${name}-render.webp`, render)
  const screen = await upload(
    join(renders, `${name}-render-screen.webp`),
    screenCopyFor(full.filename),
    render,
  )
  // A copy stored under any other name would never be shown: stop before the page changes.
  const nameProblem = screenCopyProblem(full.filename, screen.filename)
  if (nameProblem) throw new Error(`${row.slug}: ${nameProblem}; the garment is unchanged`)
  colourways.push({
    ...row,
    posterPreview: poster.id,
    renderImage: full.id,
    renderScreen: screen.id,
  })
}

const sent = {
  ...facts,
  glbAsset: mediaId,
  fileColours,
  ...(report.variantColours?.length ? { fileColourDetails: report.variantColours } : {}),
  colourways,
}
const saved = await client
  .patchDoc('products', product.id, sent, {
    verify: (stored) => newDesignReadBackProblems(product, sent, stored),
  })
  .catch((error) => ({ ok: false, stage: 'write', error: String(error) }))
if (!saved.ok) {
  console.error(
    `[design] ✗ ${saved.stage}: ${saved.error}\n` +
      '  THE GARMENT MAY BE HALF CHANGED, even if the live page looks right: that shows a kept copy.\n' +
      '  Always do this: in the CMS open the garment, Versions, and restore the NEWEST PUBLISHED one that\n' +
      `  holds what it had before: 3D file Media #${product.glbAsset} (${oldModel}), colours ${product.colourways.map((row) => row.slug).join(', ')}.\n` +
      '  Then run this again, with a new --save-before file name.\n' +
      `  The garment as it was: ${saveBefore}`,
  )
  process.exit(1)
}
console.log(`[design] ✅ saved and read back. The garment as it was: ${saveBefore}`)
