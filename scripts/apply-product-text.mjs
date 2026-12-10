#!/usr/bin/env node
/**
 * Write a DRAFT garment's page text — its description and its feature list — from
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
 *   - a PUBLISHED product. Its text is on a live page, and the Russian line beside each
 *     description (apps/cms/src/lib/productDescriptions.ru.ts) is matched to the English word
 *     for word, so changing a live description is its own deliberate step.
 *   - a slug that is not in the dataset, or more than once in it.
 * It never sends `slug`, `productCode` or anything else (`slug` is printed on QR tags).
 * `performanceFeatures` is an array: a PATCH replaces it, which is what is meant here, and the
 * read-back compares every feature in order.
 *
 * Usage (dry run unless --apply; the live CMS only with --production, like every script):
 *   node scripts/apply-product-text.mjs r-tt r-umj --production
 *   node scripts/apply-product-text.mjs r-tt r-umj --production --apply
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCmsClient, defaultCmsBase, resolveCmsKey } from './cms-client.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const slugs = args.filter((a) => !a.startsWith('--'))
if (slugs.length === 0) {
  console.error('usage: apply-product-text.mjs <slug> [<slug> …] [--production] [--apply]')
  process.exit(2)
}

const dataset = JSON.parse(readFileSync(join(here, 'catalogue-products.json'), 'utf8')).products
const base = defaultCmsBase()
const key = resolveCmsKey({ keychain: true, base })
if (!key) throw new Error('CMS_API_KEY is required (or the Keychain entry, for the live CMS)')
const client = createCmsClient({ base, key, apply: APPLY })

let failed = 0
for (const slug of slugs) {
  const rows = dataset.filter((p) => p.slug === slug)
  if (rows.length !== 1) {
    console.error(`✗ ${slug}: ${rows.length} rows in catalogue-products.json — refusing`)
    failed++
    continue
  }
  const want = rows[0]
  const found = await client.productBySlug(slug)
  if (!found.ok || !found.doc) {
    console.error(`✗ ${slug}: could not read it from the CMS (${found.status})`)
    failed++
    continue
  }
  const product = found.doc
  if (product.status === 'published') {
    console.error(`✗ ${slug}: ${product.productName} is published — refusing (see the header)`)
    failed++
    continue
  }
  const features = want.performanceFeatures.map((feature) => ({ feature }))
  const was = (product.performanceFeatures ?? []).map((f) => f.feature)
  const sameText = product.shortDescription === want.shortDescription
  const sameFeatures = JSON.stringify(was) === JSON.stringify(want.performanceFeatures)
  console.log(`\n${slug} (${product.productName}, #${product.id}, ${product.status})`)
  console.log(`  description: ${sameText ? 'already as approved' : 'CHANGES'}`)
  if (!sameText)
    console.log(`    was: ${product.shortDescription}\n    now: ${want.shortDescription}`)
  console.log(`  features:    ${sameFeatures ? 'already as approved' : 'CHANGES'}`)
  if (!sameFeatures)
    console.log(`    was: ${was.join(' | ')}\n    now: ${want.performanceFeatures.join(' | ')}`)
  if (sameText && sameFeatures) continue
  if (!APPLY) continue
  const res = await client.patchDoc(
    'products',
    product.id,
    { shortDescription: want.shortDescription, performanceFeatures: features },
    {
      verify: (stored) => {
        const problems = []
        if (stored?.shortDescription !== want.shortDescription)
          problems.push('description not stored as sent')
        const got = (stored?.performanceFeatures ?? []).map((f) => f.feature)
        if (JSON.stringify(got) !== JSON.stringify(want.performanceFeatures))
          problems.push(`features stored as ${JSON.stringify(got)}`)
        if (stored?.slug !== product.slug)
          problems.push(`slug moved: ${product.slug} → ${stored?.slug}`)
        if (stored?.status !== product.status)
          problems.push(`status moved: ${product.status} → ${stored?.status}`)
        return problems
      },
    },
  )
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
