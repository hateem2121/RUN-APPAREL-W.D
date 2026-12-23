#!/usr/bin/env node
/**
 * Write a garment's page text — its description and its feature list — from
 * scripts/catalogue-products.json, the file the whole catalogue was imported from.
 *
 * WHY (2026-12-10). The four garments launched that day carried their printed-catalogue text,
 * and three of the four described a different garment from the one the pictures show:
 * Upward Momentum Jersey "a clean V-neck" (it has a round ribbed neck), Matrix-Puff Jacket "an
 * insulated storm hood with toggles" (it has a collar), Athletic V-Neck Jersey a "hexagon
 * sublimated texture" (its print is brush strokes). The owner approved corrected text on the
 * launch sheet. `import-catalogue-products.mjs` cannot carry it: it skips every product that
 * already exists. So the corrected text goes into catalogue-products.json — the dataset stays
 * the record — and this script writes those two fields for the slugs named, and nothing else.
 *
 * WHAT IT REFUSES:
 *   - a PUBLISHED product, unless `--published` is given. Its text is on a live page, and the
 *     Russian line beside each description (apps/cms/src/lib/productDescriptions.ru.ts) is matched
 *     to the English word for word, so changing a live description is its own deliberate step. Even
 *     then the Russian line must translate exactly the words sent, and every feature must have its
 *     note in both languages. Made for R-CVN and R-WSA on 2026-12-23.
 *   - a slug that is not in the dataset, or more than once in it.
 * It never sends `slug`, `productCode` or anything else (`slug` is printed on QR tags).
 * `performanceFeatures` is an array: a PATCH replaces it, which is what is meant here, and the
 * read-back compares every feature in order.
 *
 * Usage (dry run unless --apply; the live CMS only with --production, like every script):
 *   node scripts/apply-product-text.mjs r-tt r-umj --production
 *   node scripts/apply-product-text.mjs r-tt r-umj --production --apply
 *   node scripts/apply-product-text.mjs r-cvn r-wsa --published --production --apply
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCmsClient, defaultCmsBase, resolveCmsKey } from './cms-client.mjs'
import { productTextPlan, productTextReadBackProblems } from './live-garment-writes-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const PUBLISHED = args.includes('--published')
const slugs = args.filter((a) => !a.startsWith('--'))
if (slugs.length === 0) {
  console.error(
    'usage: apply-product-text.mjs <slug> [<slug> …] [--published] [--production] [--apply]',
  )
  process.exit(2)
}

const dataset = JSON.parse(readFileSync(join(here, 'catalogue-products.json'), 'utf8')).products
const { PRODUCT_DESCRIPTIONS_RU } = await import('../apps/cms/src/lib/productDescriptions.ru.ts')
const { specNote } = await import('../packages/shared/src/specNotes.ts')
const { FEATURE_NOTES_RU } = await import('../packages/shared/src/specNotes.ru.ts')
const { noteKey } = await import('../packages/shared/src/specs.ts')
// The Russian table itself: `specNoteRu` falls back to the English note, so it can never say no.
const hasNote = (feature) =>
  Boolean(specNote('performance', feature) && FEATURE_NOTES_RU[noteKey(feature)])
const base = defaultCmsBase()
const key = resolveCmsKey({ keychain: true, base })
if (!key) throw new Error('CMS_API_KEY is required (or the Keychain entry, for the live CMS)')
const client = createCmsClient({ base, key, apply: APPLY })

let failed = 0
for (const slug of slugs) {
  const found = await client.productBySlug(slug)
  if (!found.ok) {
    console.error(`✗ ${slug}: could not read it from the CMS (${found.status})`)
    failed++
    continue
  }
  const product = found.doc
  const plan = productTextPlan(dataset, slug, product, {
    published: PUBLISHED,
    translated: PRODUCT_DESCRIPTIONS_RU[slug]?.en,
    hasNote,
  })
  if ('refuse' in plan) {
    console.error(`✗ ${slug}: refusing — ${plan.refuse}`)
    failed++
    continue
  }
  console.log(`\n${slug} (${product.productName}, #${product.id}, ${product.status})`)
  console.log(`  description: ${plan.sameText ? 'already as approved' : 'CHANGES'}`)
  if (!plan.sameText)
    console.log(`    was: ${product.shortDescription}\n    now: ${plan.body?.shortDescription}`)
  console.log(`  features:    ${plan.sameFeatures ? 'already as approved' : 'CHANGES'}`)
  if (!plan.sameFeatures)
    console.log(
      `    was: ${plan.was.join(' | ')}\n    now: ${plan.body?.performanceFeatures.map((f) => f.feature).join(' | ')}`,
    )
  if (!plan.body || !APPLY) continue
  const sent = plan.body
  const res = await client.patchDoc('products', product.id, sent, {
    verify: (stored) => productTextReadBackProblems(sent, product, stored),
  })
  if (res.ok) console.log('  ✅ written and read back')
  else {
    console.error(`  ✗ ${res.stage}: ${res.error ?? res.detail ?? res.status}`)
    failed++
  }
}
console.log(
  APPLY
    ? `\n${failed ? `✗ ${failed} failed` : '✅ done'}`
    : '\nDry run: nothing written. Add --apply to write.',
)
process.exit(failed ? 1 : 0)
