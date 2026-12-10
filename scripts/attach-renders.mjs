#!/usr/bin/env node
/**
 * Attach the CLO studio render to each colour — the picture behind the viewer's HD IMAGE
 * button (`renderImage`, apps/cms/src/fields/colourways.ts, 2026-09-27).
 *
 * WHY A SCRIPT, and what it must not do: `colourways` is an inline array and a PATCH
 * REPLACES it (`.claude/rules/cms-scripted-writes.md`), the first switched-on row is the
 * default colour, and each `slug` is printed on a QR tag. So only `renderImage` moves;
 * `renderRows` (scripts/live-garment-writes-lib.mjs) carries every other field and the order
 * through untouched and refuses a render named for a colour the product does not have.
 * Works on a draft or a live garment alike — the render is optional and not publish-gated.
 *
 * Files are `<dir>/<product slug>-<colour slug>-render.webp`; the filename becomes the R2
 * key, as the posters' do. Every upload is fetched back with a plain GET, and the product is
 * read back after the PATCH. A colour with no file keeps no render (the button stays hidden).
 *
 * SCREEN COPIES (2026-12-10). A `<dir>/<product slug>-<colour slug>-render-screen.webp` beside a
 * render is uploaded too and set as the colour's `renderScreen`, the smaller picture the 3D
 * window draws (docs/RUNBOOK.md, "screen-sized copies"). It is uploaded under the name made from
 * the render's STORED name (`screenCopyFor`): replacing a render re-uploads a name that is
 * taken, which Payload stores as `…-render-1.webp`, and the page uses a copy only when its name
 * is the render's with `-screen` added. If Payload stores the copy under any other name, the
 * script stops before the PATCH, so the live page never pairs a copy with the wrong render.
 *
 * Usage:
 *   node scripts/attach-renders.mjs <slug> --dir <renders dir> [--dry-run]
 */
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createCmsClient, defaultCmsBase, resolveCmsKey } from './cms-client.mjs'
import { renderRows, screenCopyFor } from './live-garment-writes-lib.mjs'

const args = process.argv.slice(2)
const slug = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--dir')
const dir = args.includes('--dir') ? args[args.indexOf('--dir') + 1] : undefined
const dryRun = args.includes('--dry-run')
if (!slug || !dir) {
  console.error('usage: attach-renders.mjs <slug> --dir <dir> [--dry-run]')
  process.exit(2)
}
// $CMS_API_KEY, else the macOS Keychain (service run-apparel-cms-api-key, account cms).
const KEY = resolveCmsKey({ keychain: true })
if (!KEY) throw new Error('no CMS key: set CMS_API_KEY or add it to the Keychain (see the header)')
// Writes are on unless --dry-run, as this script has always behaved; the dry run exits below
// before any write, and the client would refuse one anyway.
const client = createCmsClient({ base: defaultCmsBase(), key: KEY, apply: !dryRun })
const readProduct = async () => {
  const found = await client.productBySlug(slug)
  if (!found.ok) throw new Error(`GET product "${slug}" → ${found.status}`)
  return found.doc
}

const product = await readProduct()
if (!product) throw new Error(`no product with slug "${slug}"`)
const plan = product.colourways
  .map((row) => {
    const file = join(dir, `${slug}-${row.slug}-render.webp`)
    const screen = join(dir, `${slug}-${row.slug}-render-screen.webp`)
    return { row, file, screen: existsSync(screen) ? screen : null }
  })
  .filter((p) => existsSync(p.file))
console.log(
  `[renders] ${product.productName} (#${product.id}, ${product.status}): ${plan.length} of ${product.colourways.length} colours have a render`,
)
const kb = (file) => `${(readFileSync(file).length / 1024).toFixed(0)} KB`
for (const p of plan)
  console.log(
    `  ${String(p.row.slug).padEnd(12)} ${basename(p.file)}  ${kb(p.file)}${p.screen ? `  + screen copy ${kb(p.screen)}` : ''}`,
  )
// Validate the whole write BEFORE uploading anything: a half-done attach is worse than none.
const dryRows = renderRows(
  product.colourways,
  Object.fromEntries(plan.map((p) => [p.row.slug, 0])),
  Object.fromEntries(plan.filter((p) => p.screen).map((p) => [p.row.slug, 0])),
)
if ('error' in dryRows) throw new Error(dryRows.error)
if (dryRun || plan.length === 0) {
  console.log(`[renders] ${dryRun ? '--dry-run' : 'nothing to attach'}: nothing written.`)
  process.exit(0)
}

/** Upload one picture; the client fetches it back with a plain GET and compares its size. */
const upload = async (filename, bytes, alt) => {
  const uploaded = await client.uploadMedia({
    filename,
    bytes,
    type: 'image/webp',
    fields: { alt },
    expectServed: { byteLength: bytes.length },
  })
  if (!uploaded.ok) {
    throw new Error(
      uploaded.stage === 'verify' && uploaded.served
        ? `${uploaded.doc?.url} served ${uploaded.served.status} / ${uploaded.served.ok ? uploaded.served.byteLength : 0} bytes`
        : uploaded.error,
    )
  }
  return uploaded
}

const bySlug = {}
const screenBySlug = {}
for (const p of plan) {
  const alt = `Studio render: ${product.productName} in ${p.row.displayName}`
  // The client uploads, and fetches the file back with a plain GET, never HEAD (root
  // CLAUDE.md): the way the button will, and compares its size to the file on disk.
  const uploaded = await upload(basename(p.file), readFileSync(p.file), alt)
  const media = uploaded.doc
  bySlug[p.row.slug] = media.id
  console.log(
    `  uploaded ${p.row.slug} -> media ${media.id} as ${media.filename} (GET ${uploaded.served?.status})`,
  )
  if (!p.screen) continue
  const want = screenCopyFor(String(media.filename))
  const copy = await upload(want, readFileSync(p.screen), alt)
  if (copy.doc.filename !== want) {
    throw new Error(
      `${p.row.slug}: screen copy stored as ${copy.doc.filename}, the page needs ${want}; nothing attached`,
    )
  }
  screenBySlug[p.row.slug] = copy.doc.id
  console.log(`    screen copy -> media ${copy.doc.id} as ${copy.doc.filename}`)
}

const fresh = await readProduct()
const rows = renderRows(fresh.colourways, bySlug, screenBySlug)
if ('error' in rows) throw new Error(rows.error)
const order = (list) => list.map((r) => `${r.id}:${r.slug}`).join(',')
// The client sends the rows, reads the product back (`depth=0`) and runs this: the order and
// ids must be what was read, and every row's renderImage and renderScreen what they should now be.
const patched = await client.patchDoc(
  'products',
  fresh.id,
  { colourways: rows },
  {
    verify: (stored) => {
      const problems = []
      const back = stored?.colourways ?? []
      if (order(back) !== order(fresh.colourways)) {
        problems.push(`ORDER OR IDS CHANGED: ${order(fresh.colourways)} -> ${order(back)}`)
        return problems
      }
      for (const row of back) {
        const before = fresh.colourways.find((r) => r.id === row.id)
        const want = bySlug[row.slug] ?? before?.renderImage ?? null
        if (String(row.renderImage ?? null) !== String(want)) {
          problems.push(`${row.slug}: renderImage read back ${row.renderImage}, wanted ${want}`)
        }
        const wantScreen = screenBySlug[row.slug] ?? before?.renderScreen ?? null
        if (String(row.renderScreen ?? null) !== String(wantScreen)) {
          problems.push(
            `${row.slug}: renderScreen read back ${row.renderScreen}, wanted ${wantScreen}`,
          )
        }
      }
      return problems
    },
  },
)
if (!patched.ok) throw new Error(patched.error)
console.log(
  `[renders] ✅ ${Object.keys(bySlug).length} attached (${Object.keys(screenBySlug).length} with a screen copy); order and ids unchanged`,
)
