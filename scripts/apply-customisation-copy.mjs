/**
 * Write the drafted customisation copy into the CMS.
 *
 * Ten of eleven live products shipped with `customisationSteps: []` and an empty
 * intro (measured 2026-09-04), so the section headed "FROM IDEA TO PRODUCTION."
 * rendered a heading, one fallback sentence, and nothing else. The copy that fixes
 * it is in docs/CUSTOMISATION-COPY-2026-09-04.md.
 *
 * ⚠️ EVERY WRITE IS READ BACK, because the first run of this script reported
 * "11 written, 0 failed" while writing ten of eleven intros to a field that does
 * not exist. See the `customisationIntro` comment at the patch site. A 200 from
 * Payload means "the request was accepted", not "your field was stored" — unknown
 * keys are dropped in silence. The read-back below is what makes the success line
 * mean something.
 *
 * ⚠️ THAT MARKDOWN FILE IS THE SINGLE SOURCE OF TRUTH, AND THIS SCRIPT PARSES IT.
 * The obvious alternative — a JSON payload beside a markdown doc showing the same
 * prose — gives two copies of eleven garments' worth of text that must stay in
 * step, and this repo has paid for that shape repeatedly (the theme-color meta vs
 * tokens.css, `--header-h` vs the rendered header, REFERENCE_PATHS vs the four
 * hardcoded paths below it). The owner reviews and edits prose in the markdown;
 * anything else would mean editing the reviewed copy in a second place afterwards.
 *
 * Fragile parsing is handled by being LOUD rather than clever: the expected shape
 * is asserted up front — see EXPECTED_PRODUCTS, each with an intro and exactly four
 * numbered steps — and any shortfall exits non-zero before a single request is
 * made. A parser that silently found nine products would write nine and report
 * success, which is the failure mode worth engineering against here.
 *
 * Usage:
 *   node scripts/apply-customisation-copy.mjs                 # dry run, lists what the doc holds
 *   node scripts/apply-customisation-copy.mjs --only rxps     # dry run, one product
 *   node scripts/apply-customisation-copy.mjs --only r-avn,r-tt --apply   # a write names its products
 *
 * Env:
 *   CMS_API_KEY   required for --apply. A Payload API key on a user with the
 *                 editor or admin role: `Authorization: users API-Key <key>`, the
 *                 same form scripts/import-catalogue-products.mjs already uses. Aimed at the live
 *                 CMS with none set, it is read from this Mac's Keychain (cms-client.mjs).
 *   CMS_API_BASE  the CMS origin (default http://localhost:4174, this machine; add --production
 *                 for the live CMS, https://cms.wear-run.help).
 *
 * Talks to the CMS through scripts/cms-client.mjs (2026-10-25), which reads every write back.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createCmsClient,
  defaultCmsBase,
  exitIfBaseUnsafe,
  explainPayloadError as explain,
  resolveCmsKey,
} from './cms-client.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DOC = path.join(HERE, '..', 'docs', 'CUSTOMISATION-COPY-2026-09-04.md')

const API_BASE = defaultCmsBase()
const API_KEY = resolveCmsKey({ keychain: true })

// The copy and the API key both travel in every request below. The address is
// operator-supplied, so an http:// value would put them on the wire in cleartext
// with nothing to say so — the same guard, and the same reasoning, as
// scripts/import-catalogue-products.mjs. (http:// to localhost is allowed: nothing leaves
// the machine.)
exitIfBaseUnsafe(API_BASE)

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const onlyAt = args.indexOf('--only')
const ONLY = onlyAt === -1 ? [] : (args[onlyAt + 1] ?? '').split(',').filter(Boolean)
// This doc is older than the live text of the garments already done (rxps, r-sps), so a write names
// its garments: without this, a forgotten name put the old English back on 41 of them, and their
// Russian, shown only while the English matches, went with it (review of 23 Dec 2026).
if (APPLY && ONLY.length === 0) {
  console.error(
    '--apply needs --only <slug>[,<slug>…]: this doc is not the live text of every garment.',
  )
  process.exit(2)
}
const client = createCmsClient({ base: API_BASE, key: API_KEY, apply: APPLY })

/**
 * 11 -> 16 on 2026-09-07, with the five garments published that day.
 *
 * ⚠️ THIS NUMBER IS THE ONLY THING THAT NOTICES A NEW PRODUCT HAS NO COPY. It is not
 * a formality: the five 2026-09-07 garments went live with `customisationIntro` null
 * and zero steps, so all five served the generic fallback paragraph — which is the
 * red finding from the 2026-09-04 product-page audit ("Ten of your eleven
 * product pages are missing your sales pitch") reintroduced for five of sixteen
 * pages. Nothing went red, because the fallback renders fine and this script was
 * never re-run. Raise it in the same change that publishes a garment.
 */
// 16 -> 40 on 2026-09-28: the 24 garments processed on the owner's Mac (sections 17-40).
// 40 -> 41 on 2026-10-08: Structure Polo Set (section 41), live as "3D coming soon".
// 41 -> 48 on 2026-12-23: seven garments that were live with no copy (sections 42-48).
// 48 -> 50 on 2026-12-23: Crystal Matrix Jacket and Kinetic Splatter Sports Bra (sections 49-50),
// in the change that publishes them.
const EXPECTED_PRODUCTS = 50
const EXPECTED_STEPS = 4

/** `| a | b | c |` -> ['a','b','c'], with escaped pipes preserved. */
function cells(row) {
  return row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'))
}

/**
 * Parse the per-garment sections.
 *
 * Shape expected, and asserted:
 *   ## <n>. <NAME> — `<slug>` (<CODE>)
 *   **Intro**
 *   > one or more blockquote lines
 *   | # | Title | Body |
 *   |---|---|---|
 *   | 1 | <TITLE> | <BODY> |   x4
 */
function parseCopy(markdown) {
  const products = []
  const sections = markdown.split(/\n(?=## )/)
  for (const section of sections) {
    const heading = /^## \d+\.\s+(.+?)\s+—\s+`([a-z0-9-]+)`\s+\(([A-Z0-9-]+)\)/.exec(section)
    if (!heading) continue
    const [, name, slug, code] = heading

    const introBlock = /\*\*Intro\*\*\s*\n\n((?:>.*\n?)+)/.exec(section)
    const intro = introBlock
      ? introBlock[1]
          .split('\n')
          .map((l) => l.replace(/^>\s?/, '').trim())
          .filter(Boolean)
          .join(' ')
      : ''

    const steps = []
    for (const line of section.split('\n')) {
      if (!/^\|\s*\d+\s*\|/.test(line)) continue
      const [number, title, body] = cells(line)
      steps.push({ number: Number(number), title, body })
    }
    products.push({ slug, code, name, intro, steps })
  }
  return products
}

/** The owner-confirmed `garmentFit` values, from the table at the end of the doc. */
function parseFits(markdown) {
  const fits = {}
  // Scan the WHOLE section to the next heading, not the first paragraph after it.
  // The first version stopped at the first blank line, which lands on the prose
  // between the heading and the table — so it parsed zero rows and said so, which
  // is the only reason this was caught before it silently shipped no fit values.
  const section = /## Garment fit values[\s\S]*?(?=\n## |$)/.exec(markdown)
  if (!section) return fits
  for (const line of section[0].split('\n')) {
    const m = /^\|\s*`([a-z0-9-]+)`[^|]*\|\s*\*\*(.+?)\*\*\s*\|/.exec(line)
    if (m) fits[m[1]] = m[2]
  }
  return fits
}

/**
 * One paragraph as a Lexical editor state — the shape `customisationIntro` stores.
 *
 * ⚠️ NOT ESCAPED, AND THAT IS THE FIX RATHER THAN AN OMISSION. The first version of
 * this script escaped the text and wrote pre-built HTML, reasoning that the field is
 * rendered with dangerouslySetInnerHTML. Both halves were wrong. `convertLexicalToHTML`
 * escapes every text node itself — MEASURED 2026-09-04 against the installed package:
 *
 *     "Teamwear & Uniforms"             -> <p>Teamwear &amp; Uniforms</p>
 *     "a <script>alert(1)</script> tag" -> <p>a &lt;script&gt;alert(1)&lt;/script&gt; tag</p>
 *
 * so escaping here would double-escape and put a literal "&amp;" on eleven live pages.
 * The escaping belongs at the layer that builds the markup, and that layer already has
 * it.
 */
function lexicalParagraph(text) {
  return {
    root: {
      type: 'root',
      format: '',
      indent: 0,
      version: 1,
      direction: 'ltr',
      children: [
        {
          type: 'paragraph',
          format: '',
          indent: 0,
          version: 1,
          direction: 'ltr',
          textFormat: 0,
          children: [
            {
              type: 'text',
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text,
              version: 1,
            },
          ],
        },
      ],
    },
  }
}

const markdown = readFileSync(DOC, 'utf8')
const parsed = parseCopy(markdown)
const fits = parseFits(markdown)

// ── Loud, up-front shape assertions ────────────────────────────────────────────
// A parser that quietly found the wrong number of products would write the wrong
// number and report success. Everything below this point can assume the shape.
const problems = []
if (parsed.length !== EXPECTED_PRODUCTS) {
  problems.push(`expected ${EXPECTED_PRODUCTS} products in the doc, parsed ${parsed.length}`)
}
for (const p of parsed) {
  if (!p.intro) problems.push(`${p.slug}: no intro paragraph parsed`)
  if (p.steps.length !== EXPECTED_STEPS) {
    problems.push(`${p.slug}: expected ${EXPECTED_STEPS} steps, parsed ${p.steps.length}`)
  }
  for (const s of p.steps) {
    if (!s.title || !s.body) problems.push(`${p.slug}: step ${s.number} has an empty cell`)
  }
}
// The fit table is one of two explicit owner instructions (2026-09-04), so a
// silent zero here would drop half of what was asked for. Assert the count.
const EXPECTED_FITS = 4
if (Object.keys(fits).length !== EXPECTED_FITS) {
  problems.push(
    `expected ${EXPECTED_FITS} owner-confirmed garmentFit values, parsed ` +
      `${Object.keys(fits).length} — check the "Garment fit values" table in the doc`,
  )
}
if (problems.length > 0) {
  console.error(`Refusing to continue — ${DOC} did not parse as expected:`)
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(2)
}

const unknown = ONLY.filter((slug) => !parsed.some((p) => p.slug === slug))
if (unknown.length > 0) {
  console.error(`--only: no ${unknown.join(', ')} among: ${parsed.map((p) => p.slug).join(', ')}`)
  process.exit(2)
}
const targets = ONLY.length > 0 ? parsed.filter((p) => ONLY.includes(p.slug)) : parsed

console.log(
  `Parsed ${parsed.length} products, ${parsed.length * EXPECTED_STEPS} steps, ` +
    `${Object.keys(fits).length} confirmed fit values from ${path.basename(DOC)}.`,
)
console.log(APPLY ? `APPLYING to ${API_BASE}\n` : `Dry run — nothing will be written.\n`)

if (APPLY && !API_KEY) {
  console.error('CMS_API_KEY is not set. Export it before using --apply.')
  process.exit(2)
}

let written = 0
let failed = 0
for (const p of targets) {
  const fit = fits[p.slug]
  console.log(`── ${p.slug}  (${p.code})  ${p.name}`)
  console.log(`   intro : ${p.intro.slice(0, 96)}…`)
  for (const s of p.steps) console.log(`   step ${s.number}: ${s.title}`)
  // "only if empty" rather than "currently empty": this line prints before the
  // product is fetched, so at this point nobody knows. It claimed the stronger
  // thing and was wrong on the second run, when every fit was already set.
  if (fit) console.log(`   fit   : ${fit}  (written only if the CMS value is empty)`)

  if (!APPLY) {
    console.log('')
    continue
  }

  const found = await client.productBySlug(p.slug)
  const doc = found.doc
  if (!found.ok || !doc) {
    console.error(`   ✗ could not find product "${p.slug}": ${explain(found.json)}\n`)
    failed++
    continue
  }

  // ⚠️ `customisationIntro`, NOT `customisationIntroHtml` — THE FIRST RUN WROTE THE
  // SECOND AND SILENTLY LOST ALL ELEVEN INTROS. `customisationIntroHtml` is a
  // PROJECTED field: publicViewer.ts computes it at read time by running
  // `convertLexicalToHTML` over this column. It exists only on the way out, so a
  // PATCH naming it is an unknown key — Payload answers 200, drops it, and the
  // script prints "✓ written". Measured on 2026-09-04, after a run this script
  // reported as 11/11 successful: 44 steps live, and ten of eleven intros empty.
  //
  // The tell was not in the response, which was clean; it was in reading the field
  // back. Verify a write by reading the value, never by trusting the status code.
  const patch = {
    customisationIntro: lexicalParagraph(p.intro),
    customisationSteps: p.steps.map((s) => ({ number: s.number, title: s.title, body: s.body })),
  }
  // Only fill a fit that is actually empty. Overwriting a value someone set in the
  // CMS from a file they did not know existed is the wrong default, and "fit" is a
  // specification a buyer may quote back.
  if (fit && !String(doc.garmentFit || '').trim()) patch.garmentFit = fit

  // The client reads the document back (`depth=0` returns the stored columns rather than the
  // projected view, so this checks what was actually persisted) and runs the comparison below.
  const res = await client.patchDoc('products', doc.id, patch, {
    verify: (stored) => {
      const storedIntro = stored?.customisationIntro?.root?.children?.[0]?.children?.[0]?.text ?? ''
      const storedSteps = Array.isArray(stored?.customisationSteps) ? stored.customisationSteps : []

      const mismatches = []
      if (storedIntro !== p.intro) {
        mismatches.push(
          storedIntro
            ? `intro differs (stored ${storedIntro.length} chars, expected ${p.intro.length})`
            : 'intro did not persist — the field is empty after the write',
        )
      }
      if (storedSteps.length !== p.steps.length) {
        mismatches.push(`expected ${p.steps.length} steps, ${storedSteps.length} stored`)
      }
      for (const [i, step] of p.steps.entries()) {
        const kept = storedSteps[i]
        if (kept && (kept.title !== step.title || kept.body !== step.body))
          mismatches.push(`step ${step.number} differs from the doc`)
      }
      if (patch.garmentFit && String(stored?.garmentFit || '').trim() !== patch.garmentFit) {
        mismatches.push(`fit did not persist (stored "${String(stored?.garmentFit || '')}")`)
      }
      return mismatches
    },
  })
  if (res.stage === 'write') {
    console.error(`   ✗ ${res.status}: ${res.detail}\n`)
    failed++
    continue
  }
  if (res.stage === 'read') {
    console.error(`   ✗ written but could not be read back: ${res.error}\n`)
    failed++
    continue
  }

  if (!res.ok) {
    console.error(`   ✗ written but NOT stored: ${res.mismatches.join('; ')}\n`)
    failed++
  } else {
    console.log(`   ✓ written and verified\n`)
    written++
  }
}

if (APPLY) {
  console.log(`${written} written, ${failed} failed.`)
  if (failed > 0) process.exit(1)
} else {
  console.log(`Dry run complete. Re-run with --apply and CMS_API_KEY set to write.`)
}
