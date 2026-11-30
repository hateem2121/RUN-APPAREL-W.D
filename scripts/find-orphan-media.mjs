#!/usr/bin/env node
/**
 * List Media documents nothing points at — and, only when explicitly asked,
 * delete them.
 *
 * USAGE
 *   CMS_API_KEY=... node scripts/find-orphan-media.mjs [--delete] [--yes]
 *                                                      [--url https://cms.wear-run.help]
 *
 * The address is `--url`, else CMS_API_BASE (CMS_URL, its old name, still works), else
 * `--production` for the live CMS, else the CMS on this machine (http://localhost:4174, since
 * 30 Nov 2026) — through scripts/cms-client.mjs, which reads every delete back (2026-10-25).
 *
 * WHY THIS EXISTS. Until this session, every re-run of a shrink job created a
 * brand-new Media document and overwrote the raw upload's `resultGlb`, leaving
 * the previous document and its object in the PUBLIC bucket with nothing
 * referencing it and nothing ever cleaning it up. That leak is fixed in
 * apps/shrink/src/index.ts, but the files it already produced are still there.
 *
 * DRY RUN BY DEFAULT. It prints what it would remove and exits. `--delete`
 * still asks for confirmation unless `--yes` is also given, because this is an
 * irreversible operation against production media and the whole point of the
 * bug it cleans up is that it was hard to see.
 *
 * The reference list is deliberately the same one the shrink Worker uses
 * (MEDIA_REFERENCE_PATHS and MEDIA_GLOBAL_REFERENCES in apps/shrink/src/cms.ts). If a Media
 * relationship is added to a collection or a global, it must be added in BOTH places, or this
 * will report a live asset as an orphan.
 */
import { createInterface } from 'node:readline/promises'
import { createCmsClient, resolveCmsKey } from './cms-client.mjs'

/**
 * The Product fields that can point at a Media document. `a.b` means "for every
 * row in the array field `a`, the field `b`".
 *
 * ⚠️ THIS LIST IS NOW LOAD-BEARING. Until 2026-08-08 it was declared here and
 * never read — the four paths were hardcoded again further down — so the
 * instruction in mediaReferences.test.ts ("add it to REFERENCE_PATHS in
 * scripts/find-orphan-media.mjs") pointed at a constant that changed nothing.
 * Someone following it would have added a fifth relationship, watched the guard
 * test go green, and left this script blind to it: with `--delete`, that means
 * deleting a file a published product is using. Found by the linter, which
 * flagged it as an unused variable.
 *
 * NOT here: `media.folder` (Payload's Folders feature, enabled 2026-08-11).
 * See the matching note on MEDIA_REFERENCE_PATHS in apps/shrink/src/cms.ts for
 * why — short version, it is a field ON media pointing OUT at a folder, not a
 * field on `products` pointing IN at media, so it is not this kind of path and
 * says nothing about whether a file is still in use.
 */
const REFERENCE_PATHS = [
  'glbAsset',
  'posterFallback',
  'colourways.posterPreview',
  'colourways.glbAsset',
  // The HD studio render behind the "HD IMAGE" button (2026-09-27).
  'colourways.renderImage',
  // Its screen-sized copy, shown inside the 3D window (polish D9 / F16, 2026-10-04).
  'colourways.renderScreen',
]

/**
 * The website's own content collections (2026-10-07): the Journal, case studies and authors
 * point at Media too — a post's hero and share pictures, a case study's photos, an author's
 * photo. Without these, `--delete` would remove a picture a published post is showing.
 * `apps/cms/src/collections/mediaReferences.test.ts` walks the three collections and fails when
 * a Media field is missing here.
 *
 * Not in MEDIA_REFERENCE_PATHS (apps/shrink/src/cms.ts), deliberately: that list answers "may
 * the robot retire the model it just made", and these collections never hold a model.
 */
const CONTENT_REFERENCES = {
  'journal-posts': ['heroImage', 'shareImage'],
  'case-studies': ['images', 'shareImage'],
  authors: ['photo'],
}

/**
 * GLOBALS that point at Media (2026-10-24): the site logo, the browser-tab icon an admin picks
 * under Settings. A global is one document, read at `/api/globals/<slug>`, not a collection.
 * This list and the guard test both skipped globals until the logo was found missing: with
 * `--delete`, the live tab icon would have been listed as an orphan and removed.
 * `apps/cms/src/collections/mediaReferences.test.ts` walks every registered global and fails when
 * a Media field is missing here or in `MEDIA_GLOBAL_REFERENCES` (apps/shrink/src/cms.ts).
 */
const GLOBAL_REFERENCES = {
  'site-settings': ['logo'],
}

/** Rich-text fields whose upload nodes point at Media: a picture placed inside a post's body. */
const CONTENT_RICH_TEXT = {
  'journal-posts': ['body'],
}

function parseArgs(argv) {
  // `url` stays unset unless `--url` is given: the shared client then takes the address from
  // CMS_API_BASE (CMS_URL, this script's old name, still works with a "renamed" note).
  const options = { delete: false, yes: false, url: undefined }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--delete') options.delete = true
    else if (argv[i] === '--yes') options.yes = true
    else if (argv[i] === '--url') options.url = argv[++i]
  }
  return options
}

function fail(message) {
  console.error(`\nERROR: ${message}\n`)
  process.exit(1)
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const apiKey = resolveCmsKey()
  if (!apiKey) {
    fail(
      'CMS_API_KEY is not set.\n' +
        '  Create an API key on an admin user in the CMS, then:\n' +
        '    export CMS_API_KEY=...',
    )
  }
  // A write (the delete below) only happens with --delete; the client refuses one otherwise.
  const client = createCmsClient({ base: options.url, key: apiKey, apply: options.delete })
  const base = client.base

  const request = async (path) => {
    const res = await client.get(path)
    if (!res.ok) fail(`${path} returned ${res.status}`)
    // A page that is not JSON (a challenge page) must stop the run: read as "nothing is
    // referenced", every file would be listed as an orphan, and --delete would remove them.
    if (!res.parsed) fail(`${path} did not return JSON`)
    return res.json
  }

  // 1. Every Media doc, paged.
  const media = []
  for (let page = 1; ; page++) {
    const json = await request(`/api/media?limit=100&depth=0&page=${page}`)
    media.push(...(json.docs ?? []))
    if (!json.hasNextPage) break
  }
  console.log(`${media.length} media document(s) in ${base}`)

  // 2. Every id referenced by a product or a raw upload. Collected up front, in
  //    two queries, rather than one query per media doc — a per-doc check on a
  //    few hundred files is slow enough that someone would be tempted to skip it.
  const referenced = new Set()
  const noteReference = (value) => {
    if (value == null) return
    referenced.add(String(typeof value === 'object' ? (value.id ?? '') : value))
  }

  // Driven by REFERENCE_PATHS rather than four hardcoded field names, so adding a
  // path to that list actually changes what this script considers referenced —
  // see the warning on the constant.
  const noteByPath = (doc, path) => {
    const [head, tail] = path.split('.')
    const value = doc?.[head]
    if (!tail) return noteReference(value)
    for (const row of Array.isArray(value) ? value : []) noteReference(row?.[tail])
  }

  for (let page = 1; ; page++) {
    const json = await request(`/api/products?limit=100&depth=0&page=${page}`)
    for (const product of json.docs ?? []) {
      for (const path of REFERENCE_PATHS) noteByPath(product, path)
    }
    if (!json.hasNextPage) break
  }

  for (let page = 1; ; page++) {
    const json = await request(`/api/raw-uploads?limit=100&depth=0&page=${page}`)
    for (const upload of json.docs ?? []) noteReference(upload.resultGlb)
    if (!json.hasNextPage) break
  }

  // An upload node anywhere inside a rich-text value: `{ type: 'upload', relationTo, value }`.
  const noteRichText = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'upload' && node.relationTo === 'media') noteReference(node.value)
    for (const child of Array.isArray(node.children) ? node.children : []) noteRichText(child)
  }

  // The website content collections, read TWICE: as published (the main rows) and with
  // `draft=true` (each document's newest version). A picture only the published post shows,
  // or only the draft being written uses, is in use either way.
  for (const [collection, paths] of Object.entries(CONTENT_REFERENCES)) {
    for (const draft of ['', '&draft=true']) {
      for (let page = 1; ; page++) {
        const json = await request(`/api/${collection}?limit=100&depth=0&page=${page}${draft}`)
        for (const doc of json.docs ?? []) {
          for (const path of paths) {
            const value = doc?.[path]
            for (const item of Array.isArray(value) ? value : [value]) noteReference(item)
          }
          for (const field of CONTENT_RICH_TEXT[collection] ?? []) noteRichText(doc?.[field]?.root)
        }
        if (!json.hasNextPage) break
      }
    }
  }

  // The globals: one document each, so one request each. A global that cannot be read stops
  // the run — a guess here could list the live logo as an orphan.
  for (const [slug, paths] of Object.entries(GLOBAL_REFERENCES)) {
    const doc = await request(`/api/globals/${slug}?depth=0`)
    for (const path of paths) noteReference(doc?.[path])
  }

  const orphans = media.filter((doc) => !referenced.has(String(doc.id)))
  console.log(`${referenced.size} referenced, ${orphans.length} unreferenced.\n`)

  if (orphans.length === 0) {
    console.log('Nothing to clean up.')
    return
  }

  let bytes = 0
  for (const doc of orphans) {
    bytes += doc.filesize ?? 0
    const size = doc.filesize ? `${(doc.filesize / 1024 / 1024).toFixed(1)} MB` : '?'
    console.log(
      `  #${String(doc.id).padStart(4)}  ${size.padStart(9)}  ${doc.filename ?? '(no filename)'}`,
    )
  }
  console.log(`\n  total: ${(bytes / 1024 / 1024).toFixed(1)} MB`)

  if (!options.delete) {
    console.log('\nDry run — nothing was deleted. Re-run with --delete to remove these.')
    console.log(
      'Check the list first: anything an editor uploaded by hand and has not attached yet',
    )
    console.log('will also appear here, and deleting it is not recoverable.')
    return
  }

  if (!options.yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const answer = await rl.question(`\nPermanently delete these ${orphans.length} file(s)? [y/N] `)
    rl.close()
    if (answer.trim().toLowerCase() !== 'y') {
      console.log('Cancelled — nothing was deleted.')
      return
    }
  }

  let deleted = 0
  for (const doc of orphans) {
    // The client deletes, then reads the document back: "deleted" is printed only when the
    // CMS no longer has it (a 200 that kept the file is a failure).
    const res = await client.deleteDoc('media', doc.id)
    if (res.ok) {
      deleted++
      console.log(`  deleted #${doc.id}`)
    } else {
      console.error(`  FAILED  #${doc.id} (${res.stage === 'write' ? res.status : res.error})`)
    }
  }
  console.log(`\nDeleted ${deleted}/${orphans.length}.`)
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error))
})
