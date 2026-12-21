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
import { explainPayloadError } from './cms-client.mjs'
import { lexical, plainText } from './journal-post-lexical.mjs'
import {
  assertSlugAvailable,
  ensureSharePicture,
  fail,
  idOf,
  initPublishCli,
  q,
  SITE,
  verifyLivePage,
} from './publish-content-lib.mjs'

const {
  apply: APPLY,
  data: { author: authorIn, post },
  client,
} = initPublishCli({
  usage: 'node scripts/publish-journal-post.mjs <post.json> [--apply]',
})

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
await assertSlugAvailable(client, {
  collection: 'journal-posts',
  slug: post.slug,
  routePrefix: '/journal',
  label: 'journal posts',
  itemLabel: 'a post',
})

// ---- 3. The picture: found by its filename, or uploaded from `pictureFile` the first time ----
const picture = await ensureSharePicture(client, {
  filename: post.picture,
  filePath: post.pictureFile,
  alt: post.pictureAlt,
  apply: APPLY,
})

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
await verifyLivePage(client, {
  url: `${SITE}/journal/${post.slug}`,
  expectedTexts: [post.title],
  shownLabel: 'title shown',
  failureMessage: 'the live page does not show the post yet',
})
