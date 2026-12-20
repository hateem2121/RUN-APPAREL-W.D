/**
 * Shared workflow helpers for publishing owner-approved content scripts
 * (`scripts/publish-case-study.mjs` and `scripts/publish-journal-post.mjs`).
 *
 * Keeps CLI bootstrap, slug availability checks, share-picture lookup/upload,
 * and live-page verification in one place so both scripts behave identically.
 */
import { readFileSync } from 'node:fs'
import {
  createCmsClient,
  defaultCmsBase,
  explainPayloadError,
  resolveCmsKey,
} from './cms-client.mjs'

export const SITE = 'https://wear-run.com'

/** The CMS's own minimum (`requireShareImageSize`). */
export const SHARE_MIN = Object.freeze({ width: 1200, height: 630 })

export const q = (field, value) =>
  `where%5B${field}%5D%5Bequals%5D=${encodeURIComponent(value)}&depth=0&limit=2`

export const idOf = (value) => (value && typeof value === 'object' ? value.id : value)

export function fail(message, { error = console.error, exit = process.exit } = {}) {
  error(`✗ ${message}`)
  exit(1)
}

function inferImageMimeType(filename) {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  return 'image/webp'
}

/**
 * Parse CLI arguments (`<file.json> [--apply]`), read the JSON payload, resolve the CMS key
 * through `scripts/cms-client.mjs`, and return the configured client.
 */
export function initPublishCli({
  usage,
  argv = process.argv.slice(2),
  readFile = readFileSync,
  resolveKey = () => resolveCmsKey({ keychain: true }),
  resolveBase = defaultCmsBase,
  createClient = createCmsClient,
  error = console.error,
  exit = process.exit,
}) {
  const apply = argv.includes('--apply')
  const file = argv.find((arg) => !arg.startsWith('--'))
  if (!file) {
    error(`Usage: ${usage}`)
    exit(2)
    return null
  }
  const data = JSON.parse(readFile(file, 'utf8'))
  const key = resolveKey()
  if (!key) {
    error('No CMS key: set CMS_API_KEY or store it in the Keychain (run-apparel-cms-api-key).')
    exit(2)
    return null
  }
  const client = createClient({ base: resolveBase(), key, apply })
  return { apply, file, data, client }
}

/**
 * Confirm that no document (draft or published) already uses `slug` in `collection`.
 */
export async function assertSlugAvailable(
  client,
  { collection, slug, routePrefix, label, itemLabel, log = console.log, onFail = fail },
) {
  const existing = await client.get(`/api/${collection}?${q('slug', slug)}&draft=true`)
  if (!existing.ok) {
    onFail(`could not read ${label}: ${existing.status}`)
    return
  }
  const route = `${routePrefix}/${slug}`
  if (existing.json.docs.length > 0) {
    onFail(`${itemLabel} at ${route} already exists`)
    return
  }
  log(`✓ ${route} is free`)
}

/**
 * Find an existing share picture in `/api/media` by `filename`, or upload it from `filePath`
 * with `alt` on first use. Verifies `SHARE_MIN` dimensions in all paths; on dry-run uploads,
 * returns synthetic `SHARE_MIN` dimensions without writing to disk or the network.
 */
export async function ensureSharePicture(
  client,
  {
    filename,
    filePath,
    alt,
    apply = Boolean(client.apply),
    readFile = readFileSync,
    log = console.log,
    onFail = fail,
  },
) {
  const media = await client.get(`/api/media?${q('filename', filename)}`)
  if (!media.ok) {
    onFail(`could not read the media library: ${media.status}`)
    return null
  }
  if (media.json.docs.length > 1) {
    onFail(`two media items are named "${filename}"`)
    return null
  }
  let picture = media.json.docs[0]
  if (!picture) {
    if (!filePath || !alt) {
      onFail(`no media item "${filename}", and no pictureFile + pictureAlt to upload it from`)
      return null
    }
    const bytes = readFile(filePath)
    const uploaded = await client.uploadMedia({
      filename,
      bytes,
      type: inferImageMimeType(filename),
      fields: { alt },
      // The size too: the CMS share-picture hook reads it, and 0 × 0 would refuse the publish.
      verifyDoc: (stored) => [
        ...(stored?.alt === alt ? [] : [`alt: stored "${stored?.alt}"`]),
        ...(stored?.filename === filename ? [] : [`filename: stored "${stored?.filename}"`]),
        ...(stored?.width >= SHARE_MIN.width && stored?.height >= SHARE_MIN.height
          ? []
          : [`size: stored ${stored?.width} × ${stored?.height}`]),
      ],
      expectServed: { byteLength: bytes.length },
    })
    log(`${apply ? '' : '[dry run] '}picture upload → ${uploaded.stage}`)
    if (!uploaded.ok) {
      onFail(`picture: ${uploaded.error || explainPayloadError(uploaded.json)}`)
      return null
    }
    picture = uploaded.dryRun
      ? { id: '(new picture)', width: SHARE_MIN.width, height: SHARE_MIN.height }
      : uploaded.stored
  }
  if (!(picture.width >= SHARE_MIN.width && picture.height >= SHARE_MIN.height)) {
    onFail(`${filename} is ${picture.width} × ${picture.height}, under the share minimum`)
    return null
  }
  log(`✓ picture ${filename} (id ${picture.id}, ${picture.width} × ${picture.height})`)
  return picture
}

/**
 * Fetch the live page with a plain GET, decode apostrophe HTML entities (`&#x27;` / `&#39;`),
 * and confirm every string in `expectedTexts` is present.
 */
export async function verifyLivePage(
  client,
  { url, expectedTexts, shownLabel, failureMessage, log = console.log, onFail = fail },
) {
  const page = await client.fetchServed(url)
  const html = new TextDecoder().decode(page.bytes).replace(/&#x27;|&#39;/g, "'")
  const shown = expectedTexts.every((text) => html.includes(text))
  log(`live page ${url} → ${page.status}${shown ? `, ${shownLabel}` : ''}`)
  if (!page.ok || !shown) {
    onFail(failureMessage)
    return
  }
  log('✓ live')
}
