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
 * The reference lists and rich-text walker come from `packages/shared/src/mediaReferences.ts`,
 * the single canonical registry shared with `apps/shrink/src/cms.ts` and
 * `apps/cms/src/collections/Media.ts`.
 */
import { createInterface } from 'node:readline/promises'
import {
  MEDIA_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES,
  MEDIA_REFERENCE_PATHS,
  collectRichTextMediaIds,
  extractMediaId,
} from '../packages/shared/src/mediaReferences.ts'
import { createCmsClient, resolveCmsKey } from './cms-client.mjs'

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

  // Driven by MEDIA_REFERENCE_PATHS rather than hardcoded field names, so adding a
  // path to packages/shared/src/mediaReferences.ts updates this script automatically.
  const noteByPath = (doc, path) => {
    const [head, tail] = path.split('.')
    const value = doc?.[head]
    if (!tail) {
      const id = extractMediaId(value)
      if (id !== null) referenced.add(id)
      return
    }
    for (const row of Array.isArray(value) ? value : []) {
      const id = extractMediaId(row?.[tail])
      if (id !== null) referenced.add(id)
    }
  }

  for (let page = 1; ; page++) {
    const json = await request(`/api/products?limit=100&depth=0&page=${page}`)
    for (const product of json.docs ?? []) {
      for (const path of MEDIA_REFERENCE_PATHS) noteByPath(product, path)
    }
    if (!json.hasNextPage) break
  }

  for (let page = 1; ; page++) {
    const json = await request(`/api/raw-uploads?limit=100&depth=0&page=${page}`)
    for (const upload of json.docs ?? []) {
      const id = extractMediaId(upload.resultGlb)
      if (id !== null) referenced.add(id)
    }
    if (!json.hasNextPage) break
  }

  // The website content collections, read TWICE: as published (the main rows) and with
  // `draft=true` (each document's newest version). A picture only the published post shows,
  // or only the draft being written uses, is in use either way.
  for (const [collection, paths] of Object.entries(MEDIA_CONTENT_REFERENCES)) {
    for (const draft of ['', '&draft=true']) {
      for (let page = 1; ; page++) {
        const json = await request(`/api/${collection}?limit=100&depth=0&page=${page}${draft}`)
        for (const doc of json.docs ?? []) {
          for (const path of paths) {
            const value = doc?.[path]
            for (const item of Array.isArray(value) ? value : [value]) {
              const id = extractMediaId(item)
              if (id !== null) referenced.add(id)
            }
          }
          for (const field of MEDIA_CONTENT_RICH_TEXT[collection] ?? []) {
            collectRichTextMediaIds(doc?.[field], referenced)
          }
        }
        if (!json.hasNextPage) break
      }
    }
  }

  // The globals: one document each, so one request each. A global that cannot be read stops
  // the run — a guess here could list the live logo as an orphan.
  for (const [slug, paths] of Object.entries(MEDIA_GLOBAL_REFERENCES)) {
    const doc = await request(`/api/globals/${slug}?depth=0`)
    for (const path of paths) {
      const id = extractMediaId(doc?.[path])
      if (id !== null) referenced.add(id)
    }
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
