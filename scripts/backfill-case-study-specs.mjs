#!/usr/bin/env node
/**
 * Dry-run-by-default backfill helper for approved case study production spec fields:
 *   fabricWeight, stitchClass, decorationMethod, aqlLevel, leadTime
 *
 * Case studies represent real finished orders verified from private order records and signed off
 * in writing by the buyer and M. Hateem Jamshaid (apps/cms/src/lib/caseStudies.ts). This script
 * therefore NEVER ships hardcoded or guessed values; an operator supplies a local JSON file
 * containing only verified, owner-approved values.
 *
 * Uses `scripts/cms-client.mjs` for CMS addressing (`CMS_API_BASE` / `--production`), API key
 * handling (`CMS_API_KEY`), dry-run default, and read-back verification on every PATCH.
 *
 * Usage:
 *   node scripts/backfill-case-study-specs.mjs --input path/to/approved-specs.json
 *   CMS_API_KEY=... node scripts/backfill-case-study-specs.mjs --input path/to/approved-specs.json --production --apply
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createCmsClient, resolveCmsBase, resolveCmsKey } from './cms-client.mjs'

export const SPEC_FIELDS = [
  'fabricWeight',
  'stitchClass',
  'decorationMethod',
  'aqlLevel',
  'leadTime',
]

export function parseArgs(argv) {
  const opts = {
    input: '',
    apply: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--apply') {
      opts.apply = true
    } else if (arg === '--input' && argv[i + 1]) {
      opts.input = argv[++i]
    }
  }
  return opts
}

/**
 * Validate a spec map (`{ [slug]: { fabricWeight?, stitchClass?, decorationMethod?, aqlLevel?, leadTime? } }`).
 * Rejects unknown fields or non-string values so a typo cannot silently PATCH unintended columns.
 */
export function validateSpecUpdates(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Input JSON must be an object keyed by case study slug.')
  }
  const updates = []
  for (const [slug, fields] of Object.entries(raw)) {
    if (!slug.trim()) throw new Error('Case study slug cannot be empty.')
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
      throw new Error(`Entry for "${slug}" must be an object of spec fields.`)
    }
    const patch = {}
    for (const [key, value] of Object.entries(fields)) {
      if (!SPEC_FIELDS.includes(key)) {
        throw new Error(
          `Unknown field "${key}" for "${slug}". Allowed fields: ${SPEC_FIELDS.join(', ')}.`,
        )
      }
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`Field "${key}" for "${slug}" must be a non-empty string.`)
      }
      patch[key] = value.trim()
    }
    if (Object.keys(patch).length === 0) {
      throw new Error(`Entry for "${slug}" must include at least one spec field.`)
    }
    updates.push({ slug, patch })
  }
  if (updates.length === 0) {
    throw new Error('Input JSON contains no case study entries.')
  }
  return updates
}

export async function runBackfill({ updates, client }) {
  const results = []
  for (const { slug, patch } of updates) {
    const queryPath = `/api/case-studies?where[slug][equals]=${encodeURIComponent(slug)}&limit=1&depth=0`
    const body = await client.getJson(queryPath)
    const doc = body?.docs?.[0]
    if (!doc?.id) {
      throw new Error(`Case study "${slug}" not found in CMS.`)
    }

    const res = await client.patchDoc('case-studies', doc.id, patch)
    if (!res.ok) {
      throw new Error(`PATCH failed for "${slug}" (id ${doc.id}): ${res.error || res.detail}`)
    }
    results.push({ slug, id: doc.id, applied: !res.dryRun, patch })
  }
  return results
}

async function main() {
  const argv = process.argv.slice(2)
  const opts = parseArgs(argv)
  if (!opts.input) {
    console.error(
      'Usage: node scripts/backfill-case-study-specs.mjs --input <approved-specs.json> [--production] [--apply]',
    )
    process.exit(1)
  }
  const raw = JSON.parse(readFileSync(opts.input, 'utf8'))
  const updates = validateSpecUpdates(raw)
  const base = resolveCmsBase({ argv })
  const key = resolveCmsKey({ required: opts.apply })
  const client = createCmsClient({ base, key, apply: opts.apply })
  const results = await runBackfill({ updates, client })
  for (const r of results) {
    const mode = r.applied ? 'APPLIED' : 'DRY-RUN'
    console.log(`[${mode}] ${r.slug} (id=${r.id}): ${JSON.stringify(r.patch)}`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
