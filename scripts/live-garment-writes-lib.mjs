/**
 * The pure checks behind the two writes the 2026-09-27 rollout makes to LIVE garments —
 * `scripts/swap-live-model.mjs` (point a product at a re-processed model) and
 * `scripts/attach-renders.mjs` (an HD render on each colour). Tested in
 * `apps/cms/src/liveGarmentWrites.test.ts` without a network or a key.
 *
 * Both write to a page buyers are looking at, and `colourways` is an inline array a PATCH
 * REPLACES whole (`.claude/rules/cms-scripted-writes.md`): a row sent without its `id`, or in
 * a new order, re-points printed QR tags. So each function returns what is wrong rather than
 * trying to repair it, and the scripts refuse on anything but an empty answer.
 */

/**
 * Why the swap must not happen, or an empty list when it may.
 *
 * The robot never swaps a live model by itself (apps/shrink/src/attach.ts); the owner
 * approved this one ("re-process all 16"), and these are the conditions under which the
 * swap cannot change what a buyer's colour tabs point at.
 *
 * @param {{
 *   product: { status?: unknown, glbAsset?: unknown, colourways?: Array<{ variantId?: unknown }> },
 *   mediaId: number,
 *   media: { filesize?: unknown, mimeType?: unknown },
 *   servedBytes: number,
 *   fileColours: string[],
 * }} input
 * @returns {string[]}
 */
export function swapProblems({ product, mediaId, media, servedBytes, fileColours }) {
  const problems = []
  if (product.status !== 'published')
    problems.push(`the product is ${product.status ?? 'unknown'}, not published`)
  if (String(product.glbAsset) === String(mediaId))
    problems.push(`Media #${mediaId} is already the live model`)
  if (media.mimeType !== 'model/gltf-binary')
    problems.push(`Media #${mediaId} is ${media.mimeType}, not a GLB`)
  if (servedBytes !== media.filesize)
    problems.push(
      `Media #${mediaId} served ${servedBytes} bytes to a plain GET, not its ${media.filesize}`,
    )
  // A different colour set flips variantsVerified and strands every colour tab.
  const live = (product.colourways ?? []).map((row) => String(row.variantId ?? ''))
  const missing = live.filter((id) => !fileColours.includes(id))
  const extra = fileColours.filter((id) => !live.includes(id))
  if (missing.length || extra.length)
    problems.push(
      'the new file’s colours differ from the live ones' +
        (missing.length ? ` — missing ${missing.join(', ')}` : '') +
        (extra.length ? ` — not live: ${extra.join(', ')}` : ''),
    )
  return problems
}

/**
 * The full colourways array with `renderImage` set from `{ <colour slug>: <media id> }`,
 * every other field and the ORDER untouched. A colour absent from the map keeps whatever it
 * had; a slug in the map that the product does not have is refused, because a typo would
 * otherwise attach nothing and report success.
 *
 * `screenBySlug` sets `renderScreen` the same way (2026-12-10, the 49 brightened renders): a
 * replaced render keeps its OLD screen copy linked, which the page then ignores because the
 * names no longer match (`toScreenCopy`, apps/cms/src/endpoints/projectViewer.ts), so the 3D
 * window downloads the full render until a new copy is attached. A screen copy for a colour
 * that gets no new render is refused: it would pair a new copy with the old picture.
 *
 * @param {Array<Record<string, unknown>>} rows
 * @param {Record<string, number>} bySlug
 * @param {Record<string, number>} [screenBySlug]
 * @returns {Array<Record<string, unknown>> | { error: string }}
 */
export function renderRows(rows, bySlug, screenBySlug = {}) {
  if (rows.some((row) => typeof row.id !== 'string' || row.id === ''))
    return { error: 'a colour row has no id — sending it would re-create the row, not update it' }
  const slugs = new Set(rows.map((row) => row.slug))
  const unknown = [...Object.keys(bySlug), ...Object.keys(screenBySlug)].filter(
    (slug) => !slugs.has(slug),
  )
  if (unknown.length)
    return { error: `no colour with the slug ${[...new Set(unknown)].join(', ')}` }
  const orphan = Object.keys(screenBySlug).filter((slug) => !Object.hasOwn(bySlug, slug))
  if (orphan.length) return { error: `a screen copy without a new render for ${orphan.join(', ')}` }
  return rows.map((row) => {
    const slug = String(row.slug)
    if (!Object.hasOwn(bySlug, slug)) return row
    return Object.hasOwn(screenBySlug, slug)
      ? { ...row, renderImage: bySlug[slug], renderScreen: screenBySlug[slug] }
      : { ...row, renderImage: bySlug[slug] }
  })
}

/**
 * The screen copy's file name for a render's STORED file name: the render's with `-screen`
 * added. Must equal `screenCopyName` in apps/cms/src/endpoints/projectViewer.ts, or the page
 * ignores the copy (a test compares the two). Built from the name Payload STORED, because a
 * render re-uploaded under a taken name is stored as `…-render-1.webp` (Payload 3.95,
 * `getSafeFileName`), and its copy must then be `…-render-1-screen.webp`.
 *
 * @param {string} renderFilename
 * @returns {string}
 */
export const screenCopyFor = (renderFilename) =>
  `${renderFilename.replace(/\.[^.]+$/, '')}-screen.webp`

/**
 * What is wrong with a renders folder for `attach-renders.mjs`, before anything is uploaded.
 * The folder alone decides what changes on a live garment, so a file the plan would skip must
 * stop the run instead: a misspelt colour would leave an approved render unattached while the
 * run reported success (review of 2026-12-10). Refused: a render or screen copy for a colour
 * the product lacks, a screen copy with no render beside it, and any other file.
 *
 * @param {string[]} files the folder's file names
 * @param {string} slug the product's slug
 * @param {string[]} colourSlugs the product's colour slugs
 * @returns {string[]}
 */
export function renderFolderProblems(files, slug, colourSlugs) {
  const problems = []
  const colours = new Set(colourSlugs)
  const renders = new Set()
  const copies = []
  for (const file of files) {
    if (file.startsWith('.')) continue // .DS_Store
    const match = file.startsWith(`${slug}-`)
      ? /^(.+)-render(-screen)?\.webp$/.exec(file.slice(slug.length + 1))
      : null
    if (!match) {
      problems.push(`${file}: not a <product>-<colour>-render[-screen].webp for ${slug}`)
      continue
    }
    const [, colour, screen] = match
    if (!colours.has(colour)) {
      problems.push(`${file}: ${slug} has no colour "${colour}"`)
      continue
    }
    if (screen) copies.push({ file, colour })
    else renders.add(colour)
  }
  for (const copy of copies)
    if (!renders.has(copy.colour)) problems.push(`${copy.file}: a screen copy with no render`)
  return problems
}

/**
 * The stop before the PATCH: Payload must have stored the screen copy under the name the page
 * pairs with the render's stored name, or the 3D window would never show it. `null` when right.
 *
 * @param {string} storedRender
 * @param {string} storedCopy
 * @returns {string | null}
 */
export function screenCopyProblem(storedRender, storedCopy) {
  const want = screenCopyFor(storedRender)
  return storedCopy === want ? null : `screen copy stored as ${storedCopy}, the page needs ${want}`
}

/**
 * The read-back check for an attach: same rows, same ids, same order; `renderImage` and
 * `renderScreen` what they should now be; and EVERY other field of every row exactly as read
 * before the PATCH, so a save hook that rewrote one cannot pass unseen (review of 2026-12-10).
 *
 * @param {Array<Record<string, unknown>>} before the rows read just before the PATCH (depth=0)
 * @param {Array<Record<string, unknown>>} after the rows read back (depth=0)
 * @param {Record<string, number>} bySlug
 * @param {Record<string, number>} [screenBySlug]
 * @returns {string[]}
 */
export function attachReadBackProblems(before, after, bySlug, screenBySlug = {}) {
  const order = (list) => list.map((r) => `${r.id}:${r.slug}`).join(',')
  if (order(after) !== order(before))
    return [`ORDER OR IDS CHANGED: ${order(before)} -> ${order(after)}`]
  const problems = []
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  for (const row of after) {
    const was = before.find((r) => r.id === row.id) ?? {}
    const slug = String(row.slug)
    const want = {
      renderImage: Object.hasOwn(bySlug, slug) ? bySlug[slug] : was.renderImage,
      renderScreen: Object.hasOwn(screenBySlug, slug) ? screenBySlug[slug] : was.renderScreen,
    }
    for (const key of new Set([...Object.keys(was), ...Object.keys(row)])) {
      const expected = Object.hasOwn(want, key) ? want[key] : was[key]
      if (!same(row[key], expected))
        problems.push(
          `${slug}: ${key} read back ${JSON.stringify(row[key])}, wanted ${JSON.stringify(expected)}`,
        )
    }
  }
  return problems
}

/**
 * The colour rows of a "3D coming soon" garment, built from its approved plan in
 * scripts/colourway-names.json (2026-12-10, Matrix-Puff Jacket and Athletic V-Neck Jersey).
 *
 * WHY A BUILDER. A garment with a 3D file gets its rows from the robot, which reads the colours
 * out of the file; a garment going live on its CLO renders has no file to read, so until this
 * day its rows were typed into the admin by hand (Structure Polo Set, 2026-10-08). Typed rows are
 * where a slug goes wrong, and a slug is permanent once a page is live.
 *
 * The rows come back IN PLAN ORDER, because the first switched-on row is the colour the page
 * opens on and the owner approved that order. Each row is switched on (the publish gate wants a
 * photo on every switched-on colour, so the photos go up next) and carries the CLO colour name
 * as `variantId`, so the future 3D file maps onto it (RUNBOOK, "Publishing a garment before its
 * 3D file"). No `id`: Payload gives each new row its own.
 *
 * @param {{ colours?: Array<{ variantId?: unknown, displayName?: unknown, slug?: unknown, hex?: unknown }> }} plan
 * @param {string} productName
 */
export function comingSoonRows(plan, productName) {
  const colours = Array.isArray(plan?.colours) ? plan.colours : []
  if (colours.length === 0) return { error: 'the plan names no colours' }
  const seenSlug = new Set()
  const seenVariant = new Set()
  const rows = []
  for (const c of colours) {
    const variantId = String(c?.variantId ?? '').trim()
    const displayName = String(c?.displayName ?? '').trim()
    const slug = String(c?.slug ?? '')
    const hex = String(c?.hex ?? '')
    if (!variantId) return { error: `a colour in the plan has no CLO colour name` }
    if (!displayName) return { error: `"${variantId}" has no name in the plan` }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
      return { error: `"${slug}" (${variantId}) is not a web-address word` }
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex))
      return { error: `"${hex}" (${variantId}) is not a #RRGGBB colour` }
    if (seenSlug.has(slug)) return { error: `the slug "${slug}" is used twice` }
    if (seenVariant.has(variantId)) return { error: `the plan names "${variantId}" twice` }
    seenSlug.add(slug)
    seenVariant.add(variantId)
    rows.push({
      variantId,
      displayName,
      slug,
      hexSwatch: hex.toUpperCase(),
      altText: `${productName} in ${displayName}`,
      active: true,
    })
  }
  return { rows }
}

/**
 * What `apply-product-text.mjs` will do to one product: refuse it, leave it, or send a body.
 * Pure, so its refusals can be made to fail in a test (spec review, 2026-12-10: a guard nobody
 * can make fail is the pattern scripts/live-products.mjs records).
 *
 * @param {Array<{ slug?: unknown, shortDescription?: unknown, performanceFeatures?: unknown }>} dataset
 * @param {string} slug
 * @param {{ status?: unknown, shortDescription?: unknown, performanceFeatures?: Array<{ feature?: unknown }> } | null} product
 * @param {{ published?: boolean, translated?: string, hasNote?: (feature: string) => boolean }} [live] `published`: a live page was asked for by
 *   name. `translated`: the English its Russian line translates (productDescriptions.ru.ts). They must
 *   be the same words: 23 rows of the dataset were older than their live pages on 23 Dec 2026, and
 *   each would have gone back live in English, its Russian gone with it. `hasNote`: whether the page
 *   can explain a feature in both languages; an older spelling ("colour") loses its note.
 */
export function productTextPlan(dataset, slug, product, live = {}) {
  const rows = dataset.filter((p) => p.slug === slug)
  if (rows.length !== 1) return { refuse: `${rows.length} rows in catalogue-products.json` }
  if (!product) return { refuse: 'not in the CMS' }
  const want = rows[0]
  const text = String(want.shortDescription ?? '')
  if (product.status === 'published') {
    if (!live.published) return { refuse: 'it is published' }
    if (live.translated !== text)
      return {
        refuse: 'its Russian line translates other English than this (productDescriptions.ru.ts)',
      }
    const bare = (want.performanceFeatures ?? []).filter((f) => !live.hasNote?.(String(f)))
    if (bare.length > 0)
      return { refuse: `no note in both languages for ${JSON.stringify(bare)} (specNotes.ts)` }
  }
  const features = Array.isArray(want.performanceFeatures)
    ? want.performanceFeatures.map(String)
    : []
  if (!text || features.length === 0)
    return { refuse: 'the dataset row has no description or features' }
  const was = (product.performanceFeatures ?? []).map((f) => f.feature)
  const sameText = product.shortDescription === text
  const sameFeatures = JSON.stringify(was) === JSON.stringify(features)
  return {
    sameText,
    sameFeatures,
    was,
    body:
      sameText && sameFeatures
        ? null
        : { shortDescription: text, performanceFeatures: features.map((feature) => ({ feature })) },
  }
}

/**
 * The read-back: the two fields as sent, and nothing that identifies the product moved.
 *
 * @param {{ shortDescription: string, performanceFeatures: Array<{ feature: string }> }} sent
 * @param {{ slug?: unknown, status?: unknown }} before
 * @param {{ slug?: unknown, status?: unknown, shortDescription?: unknown, performanceFeatures?: Array<{ feature?: unknown }> } | null | undefined} stored
 */
export function productTextReadBackProblems(sent, before, stored) {
  const problems = []
  if (stored?.shortDescription !== sent.shortDescription)
    problems.push('description not stored as sent')
  const got = (stored?.performanceFeatures ?? []).map((f) => f.feature)
  const want = sent.performanceFeatures.map((f) => f.feature)
  if (JSON.stringify(got) !== JSON.stringify(want))
    problems.push(`features stored as ${JSON.stringify(got)}`)
  if (stored?.slug !== before.slug) problems.push(`slug moved: ${before.slug} → ${stored?.slug}`)
  if (stored?.status !== before.status)
    problems.push(`status moved: ${before.status} → ${stored?.status}`)
  return problems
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
export function lexicalParagraph(text) {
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

/**
 * A NEW DESIGN under a live garment's name (Training Trouser, 24 Dec 2026): what
 * `replace-live-design.mjs` will save, or why it must not. The garment keeps its address and code;
 * its model, colours, pictures and facts all change, so `swapProblems` rightly refuses it.
 *
 * ⚠️ A colour address is printed on tags. So every live colour that goes must already lead to one
 * of the new ones: `forward` is the website's own redirect rule, given as a function of the slug.
 *
 * @param {{
 *   product: Record<string, any> | null,
 *   dataset: Array<Record<string, any>>,
 *   slug: string,
 *   namePlan: { colours?: Array<Record<string, unknown>> } | undefined,
 *   fileColours: string[],
 *   forward: (colourSlug: string) => string,
 *   translated?: string,
 *   hasNote?: (feature: string) => boolean,
 *   copy: { intro: { en: string }, steps: ReadonlyArray<{ titleEn: string, bodyEn: string }> } | undefined,
 * }} input `copy`: the "make it yours" text (productCustomisation.ru.ts, whose English a test holds
 *   equal to docs/CUSTOMISATION-COPY-2026-09-04.md).
 */
export function newDesignPlan(input) {
  const { product, dataset, slug, namePlan, fileColours, forward, translated, hasNote, copy } =
    input
  const text = productTextPlan(dataset, slug, product, { published: true, translated, hasNote })
  if ('refuse' in text) return { problems: [text.refuse] }
  const built = comingSoonRows(namePlan ?? {}, String(product?.productName ?? ''))
  if ('error' in built) return { problems: [built.error] }
  const { rows } = built
  const problems = []
  if (product?.status !== 'published') problems.push(`the product is ${product?.status}, not live`)
  if (rows.map((row) => row.variantId).join() !== fileColours.join())
    problems.push(`the file holds ${fileColours.join(', ')}, not the colours of the plan in order`)
  const slugs = new Set(rows.map((row) => row.slug))
  for (const { slug: old } of product?.colourways ?? [])
    if (!slugs.has(forward(String(old)))) problems.push(`the old link ${old} would lead nowhere`)
  const row = dataset.find((p) => p.slug === slug) ?? {}
  const facts = {
    fabricComposition: row.fabricComposition,
    // The CMS writes a range with an en dash; the dataset, copied from the printed book, a hyphen.
    gsm: String(row.gsm ?? '').replace(/(\d)-(\d)/g, '$1–$2'),
    garmentFit: row.garmentFit,
    shortDescription: row.shortDescription,
    performanceFeatures: (row.performanceFeatures ?? []).map((feature) => ({ feature })),
    customisationIntro: copy?.intro.en ? lexicalParagraph(copy.intro.en) : null,
    customisationSteps: (copy?.steps ?? []).map((step, i) => ({
      number: i + 1,
      title: step.titleEn,
      body: step.bodyEn,
    })),
  }
  for (const [key, value] of Object.entries(facts))
    if (!value || value.length === 0) problems.push(`there is no ${key} to save`)
  return problems.length ? { problems } : { problems, rows, facts }
}

/** Is everything in `sent` in `stored`? The CMS adds its own ids and empty fields to a row. */
const holds = (sent, stored) => {
  if (Array.isArray(sent))
    return (
      Array.isArray(stored) &&
      sent.length === stored.length &&
      sent.every((item, i) => holds(item, stored[i]))
    )
  if (sent && typeof sent === 'object')
    return Object.entries(sent).every(([key, value]) => holds(value, stored?.[key]))
  return sent === stored
}

/**
 * The read-back: every field as sent, in order, and every field that was NOT sent as it was.
 *
 * @param {Record<string, unknown>} before
 * @param {Record<string, unknown>} sent
 * @param {Record<string, unknown> | null | undefined} stored
 */
export function newDesignReadBackProblems(before, sent, stored) {
  if (!stored) return ['the product could not be read back']
  const problems = Object.keys(sent)
    .filter((key) => !holds(sent[key], stored[key]))
    .map((key) => `${key} not stored as sent`)
  for (const key of new Set([...Object.keys(before), ...Object.keys(stored)]))
    if (!(key in sent) && !['updatedAt', 'variantsVerified'].includes(key))
      if (JSON.stringify(before[key]) !== JSON.stringify(stored[key]))
        problems.push(`${key} changed, and was not sent`)
  if (stored.variantsVerified !== true) problems.push('the colours do not all match the new file')
  return problems
}
