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
import { readFileSync } from 'node:fs'
import {
  createCmsClient,
  defaultCmsBase,
  explainPayloadError,
  resolveCmsKey,
} from './cms-client.mjs'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const file = args.find((arg) => !arg.startsWith('--'))
if (!file) {
  console.error('Usage: node scripts/publish-case-study.mjs <study.json> [--apply]')
  process.exit(2)
}
const {
  study,
  picture: pictureName,
  pictureFile,
  pictureAlt,
} = JSON.parse(readFileSync(file, 'utf8'))
const SITE = 'https://wear-run.com'
/** The CMS's own minimum (`requireShareImageSize`). */
const SHARE_MIN = { width: 1200, height: 630 }

const KEY = resolveCmsKey({ keychain: true })
if (!KEY) {
  console.error(
    'No CMS key: set CMS_API_KEY or store it in the Keychain (run-apparel-cms-api-key).',
  )
  process.exit(2)
}
const client = createCmsClient({ base: defaultCmsBase(), key: KEY, apply: APPLY })
const q = (field, value) =>
  `where%5B${field}%5D%5Bequals%5D=${encodeURIComponent(value)}&depth=0&limit=2`
const idOf = (value) => (value && typeof value === 'object' ? value.id : value)

function fail(message) {
  console.error(`✗ ${message}`)
  process.exit(1)
}

// ---- 1. The address is free ----
const existing = await client.get(`/api/case-studies?${q('slug', study.slug)}&draft=true`)
if (!existing.ok) fail(`could not read case studies: ${existing.status}`)
if (existing.json.docs.length > 0) fail(`a case study at /case-studies/${study.slug} exists`)
console.log(`✓ /case-studies/${study.slug} is free`)

// ---- 2. The share picture ----
const media = await client.get(`/api/media?${q('filename', pictureName)}`)
if (!media.ok) fail(`could not read the media library: ${media.status}`)
if (media.json.docs.length > 1) fail(`two media items are named "${pictureName}"`)
let picture = media.json.docs[0]
if (!picture) {
  const bytes = readFileSync(pictureFile)
  const uploaded = await client.uploadMedia({
    filename: pictureName,
    bytes,
    type: pictureName.endsWith('.jpg') ? 'image/jpeg' : 'image/webp',
    fields: { alt: pictureAlt },
    verifyDoc: (stored) => [
      ...(stored?.alt === pictureAlt ? [] : [`alt: stored "${stored?.alt}"`]),
      ...(stored?.filename === pictureName ? [] : [`filename: stored "${stored?.filename}"`]),
      ...(stored?.width >= SHARE_MIN.width && stored?.height >= SHARE_MIN.height
        ? []
        : [`size: stored ${stored?.width} × ${stored?.height}`]),
    ],
    expectServed: { byteLength: bytes.length },
  })
  console.log(`${APPLY ? '' : '[dry run] '}picture upload → ${uploaded.stage}`)
  if (!uploaded.ok) fail(`picture: ${uploaded.error || explainPayloadError(uploaded.json)}`)
  picture = uploaded.dryRun
    ? { id: '(new picture)', width: SHARE_MIN.width, height: SHARE_MIN.height }
    : uploaded.stored
}
if (!(picture.width >= SHARE_MIN.width && picture.height >= SHARE_MIN.height)) {
  fail(`${pictureName} is ${picture.width} × ${picture.height}, under the share minimum`)
}
console.log(`✓ picture ${pictureName} (id ${picture.id}, ${picture.width} × ${picture.height})`)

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
const page = await client.fetchServed(`${SITE}/case-studies/${study.slug}`)
const html = new TextDecoder().decode(page.bytes).replace(/&#x27;|&#39;/g, "'")
const shown = html.includes(study.title) && html.includes(study.clientQuote.slice(0, 40))
console.log(
  `live page ${SITE}/case-studies/${study.slug} → ${page.status}${shown ? ', title and quote shown' : ''}`,
)
if (!page.ok || !shown) fail('the live page does not show the case study yet')
console.log('✓ live')
