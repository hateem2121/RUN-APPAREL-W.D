/**
 * Publish one owner-approved Journal post from a JSON file in `scripts/journal-posts/`.
 *
 *   node scripts/publish-journal-post.mjs scripts/journal-posts/<slug>.json            # dry run
 *   node scripts/publish-journal-post.mjs scripts/journal-posts/<slug>.json --apply    # writes
 *
 * WHY A SCRIPT AND NOT THE ADMIN (owner, 2026-11-28: "you publish it"). The text is approved word
 * for word in the JSON file, so the script sends exactly that and reads every field back through
 * `cms-client.mjs`; a 200 that stored nothing is a failure here, not a success (the 2026-09-04
 * incident, `.claude/rules/cms-scripted-writes.md`).
 *
 * What it does, in order, and it stops at the first problem:
 *   1. Finds the author by name (public read). If there is none it creates one, with
 *      `consentRecorded` ticked: run it only for a person who gave written consent (G19). The
 *      first author, M. Hateem Jamshaid, gave his own on 2026-11-28.
 *   2. Refuses if a post with this address already exists (a published address is locked).
 *   3. Finds the picture in the media library by its filename; the first time, uploads it from
 *      `pictureFile` with `pictureAlt` and reads back its size, alt text and served bytes. Either
 *      way it must be at least the share-picture minimum, so the CMS's own hook cannot refuse
 *      the post half-way.
 *   4. Creates the post PUBLISHED, then compares the stored title, description, cluster, author,
 *      pictures, Read more links and the body's plain text with what was sent.
 *   5. Fetches the live page with a plain GET and checks the title is on it.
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
import { lexical, plainText } from './journal-post-lexical.mjs'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const file = args.find((arg) => !arg.startsWith('--'))
if (!file) {
  console.error('Usage: node scripts/publish-journal-post.mjs <post.json> [--apply]')
  process.exit(2)
}
const { author: authorIn, post } = JSON.parse(readFileSync(file, 'utf8'))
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

function fail(message) {
  console.error(`✗ ${message}`)
  process.exit(1)
}

const idOf = (value) => (value && typeof value === 'object' ? value.id : value)

// ---- 1. The author ----
const authors = await client.get(`/api/authors?${q('name', authorIn.name)}`)
if (!authors.ok) fail(`could not read authors: ${authors.status}`)
let authorId = authors.json.docs[0]?.id
if (authors.json.docs.length > 1) fail(`two authors are named "${authorIn.name}"`)
if (authorId) {
  console.log(`✓ author "${authorIn.name}" exists (id ${authorId})`)
} else {
  const made = await client.createDoc('authors', {
    json: { ...authorIn, consentRecorded: true },
  })
  console.log(`${APPLY ? '' : '[dry run] '}author create → ${made.stage}`)
  if (!made.ok) fail(`author: ${made.error || explainPayloadError(made.json)}`)
  authorId = made.dryRun ? '(new author)' : idOf(made.stored)
}

// ---- 2. The address is free (checked before any upload, so a taken address uploads nothing) ----
const existing = await client.get(`/api/journal-posts?${q('slug', post.slug)}&draft=true`)
if (!existing.ok) fail(`could not read journal posts: ${existing.status}`)
if (existing.json.docs.length > 0) fail(`a post at /journal/${post.slug} already exists`)
console.log(`✓ /journal/${post.slug} is free`)

// ---- 3. The picture: found by its filename, or uploaded from `pictureFile` the first time ----
const media = await client.get(`/api/media?${q('filename', post.picture)}`)
if (!media.ok) fail(`could not read the media library: ${media.status}`)
if (media.json.docs.length > 1) fail(`two media items are named "${post.picture}"`)
let picture = media.json.docs[0]
if (!picture) {
  if (!post.pictureFile || !post.pictureAlt) {
    fail(`no media item "${post.picture}", and no pictureFile + pictureAlt to upload it from`)
  }
  const bytes = readFileSync(post.pictureFile)
  const uploaded = await client.uploadMedia({
    filename: post.picture,
    bytes,
    type: 'image/webp',
    fields: { alt: post.pictureAlt },
    // The size too: the post's share-picture hook reads it, and 0 × 0 would refuse the post.
    verifyDoc: (stored) => [
      ...(stored?.alt === post.pictureAlt ? [] : [`alt: stored "${stored?.alt}"`]),
      ...(stored?.filename === post.picture ? [] : [`filename: stored "${stored?.filename}"`]),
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
  fail(`${post.picture} is ${picture.width} × ${picture.height}, under the share minimum`)
}
console.log(`✓ picture ${post.picture} (id ${picture.id}, ${picture.width} × ${picture.height})`)

// ---- 4. The post ----
const body = lexical(post.body)
const json = {
  title: post.title,
  slug: post.slug,
  description: post.description,
  cluster: post.cluster,
  author: authorId,
  publishedAt: new Date().toISOString(),
  heroImage: picture.id,
  shareImage: picture.id,
  body,
  relatedPages: post.relatedPages,
  aiAssisted: post.aiAssisted,
  ...(post.aiAssisted ? { checkedBy: authorId } : {}),
  _status: 'published',
}
if (!APPLY) {
  console.log('[dry run] would publish:')
  console.log(JSON.stringify({ ...json, body: plainText(body) }, null, 2))
  process.exit(0)
}
const verify = (stored) => {
  const problems = []
  for (const field of ['title', 'slug', 'description', 'cluster', 'aiAssisted', '_status']) {
    if (stored[field] !== json[field])
      problems.push(`${field}: stored ${JSON.stringify(stored[field])}`)
  }
  for (const field of [
    'author',
    'heroImage',
    'shareImage',
    ...(json.checkedBy ? ['checkedBy'] : []),
  ]) {
    if (idOf(stored[field]) !== json[field])
      problems.push(`${field}: stored ${idOf(stored[field])}`)
  }
  if (JSON.stringify(stored.relatedPages) !== JSON.stringify(json.relatedPages)) {
    problems.push(`relatedPages: stored ${JSON.stringify(stored.relatedPages)}`)
  }
  if (plainText(stored.body) !== plainText(body)) problems.push('body: the stored words differ')
  return problems
}
const made = await client.createDoc('journal-posts', { json, verify })
console.log(`post create → ${made.stage}`)
if (!made.ok) fail(`post: ${made.error || explainPayloadError(made.json)}`)
console.log(`✓ stored and read back (id ${idOf(made.stored)})`)

// ---- 5. The live page ----
const page = await client.fetchServed(`${SITE}/journal/${post.slug}`)
const html = new TextDecoder().decode(page.bytes)
const shown = html.includes(post.title)
console.log(
  `live page ${SITE}/journal/${post.slug} → ${page.status}${shown ? ', title shown' : ''}`,
)
if (!page.ok || !shown) fail('the live page does not show the post yet')
console.log('✓ live')
