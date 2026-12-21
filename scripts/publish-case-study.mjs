/**
 * Publish one owner-approved case study from a JSON file in `scripts/case-studies/`.
 *
 *   node scripts/publish-case-study.mjs scripts/case-studies/<slug>.json            # dry run
 *   node scripts/publish-case-study.mjs scripts/case-studies/<slug>.json --apply    # writes
 *
 * ⚠️ A FILE GOES IN `scripts/case-studies/` ONLY AFTER THE BUYER'S WRITTEN YES. The repository is
 * public, so committing the text publishes it; `/case-studies` promises each buyer reads the text
 * and agrees in writing first (owner, 2026-11-06). The two first ones were held out of the
 * repository until the owner confirmed both written replies (2026-11-28).
 *
 * In order, stopping at the first problem (the same shape as `publish-journal-post.mjs`):
 *   1. Refuses if a case study at this address already exists (a published address is locked).
 *   2. Finds the share picture in the media library by filename, or uploads it from
 *      `pictureFile` the first time and reads back its size, alt text and served bytes.
 *   3. Creates the case study PUBLISHED and compares every text field it sent, the permission
 *      box and the picture with what the CMS stored.
 *   4. Fetches the live page with a plain GET and checks the title and the quote are on it.
 *
 * It never deletes, and never edits a document it did not create.
 */
import { explainPayloadError } from './cms-client.mjs'
import {
  assertSlugAvailable,
  ensureSharePicture,
  fail,
  idOf,
  initPublishCli,
  SITE,
  verifyLivePage,
} from './publish-content-lib.mjs'

const {
  apply: APPLY,
  data: { study, picture: pictureName, pictureFile, pictureAlt },
  client,
} = initPublishCli({
  usage: 'node scripts/publish-case-study.mjs <study.json> [--apply]',
})

// ---- 1. The address is free ----
await assertSlugAvailable(client, {
  collection: 'case-studies',
  slug: study.slug,
  routePrefix: '/case-studies',
  label: 'case studies',
  itemLabel: 'a case study',
})

// ---- 2. The share picture ----
const picture = await ensureSharePicture(client, {
  filename: pictureName,
  filePath: pictureFile,
  alt: pictureAlt,
  apply: APPLY,
})

// ---- 3. The case study ----
const json = { ...study, shareImage: picture.id, _status: 'published' }
if (!APPLY) {
  console.log('[dry run] would publish:')
  console.log(JSON.stringify(json, null, 2))
  process.exit(0)
}
const verify = (stored) => {
  const problems = []
  for (const [field, value] of Object.entries(study)) {
    if (stored[field] !== value) problems.push(`${field}: stored ${JSON.stringify(stored[field])}`)
  }
  if (stored._status !== 'published') problems.push(`_status: stored ${stored._status}`)
  if (idOf(stored.shareImage) !== picture.id) problems.push('shareImage: not the picture sent')
  return problems
}
const made = await client.createDoc('case-studies', { json, verify })
console.log(`case study create → ${made.stage}`)
if (!made.ok) fail(`case study: ${made.error || explainPayloadError(made.json)}`)
console.log(`✓ stored and read back (id ${idOf(made.stored)})`)

// ---- 4. The live page ----
await verifyLivePage(client, {
  url: `${SITE}/case-studies/${study.slug}`,
  expectedTexts: [study.title, study.clientQuote.slice(0, 40)],
  shownLabel: 'title and quote shown',
  failureMessage: 'the live page does not show the case study yet',
})
