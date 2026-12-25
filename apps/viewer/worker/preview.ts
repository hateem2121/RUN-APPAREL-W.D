import {
  BALL_COLOURS_RU,
  ballDescription,
  ballDescriptionRu,
  ballFacts,
  ballTitleColourRu,
  ballTitleName,
  ballTitleNameRu,
  buildViewerPath,
  categoryPath,
  FAMILY_RU,
  GARMENT_PATH_PREFIX,
  garmentPageTitle,
  garmentTypeRuTitle,
  isBall,
  type Locale,
  PAGE_TITLE_BRAND,
  picturedColourRu,
  picturedName,
  picturedNameRu,
  PRODUCT_LINE_LABELS_RU,
  productFilmFor,
  productFilmWatchPath,
  productLinePage,
  RU_GARMENT_PATH_PREFIX,
  ruPath,
  seeAllInCategoryLabel,
  specGroupLabel,
  specGroupLabelRu,
  translateCustomisationIntroRu,
  translateCustomisationStepRu,
  translateFabricCompositionRu,
  translateFitRu,
  translateGsmRu,
  translatePerformanceFeatureRu,
  type ViewerApiSuccess,
  viewerDataRu,
} from '@run-apparel/shared'
import { SITE_ORIGIN } from '../src/lib/siteLinks'
import { translateColourNameRu as translateGarmentColourRu } from './colourNames.ru'
import type { OgCard } from './og-cards'
import { PREVIEW_RU } from './preview.ru'
import { richTextParagraphs } from './richText'

/**
 * A garment's colour for a search robot's Russian copy. A ball's already is Russian by then
 * (`viewerDataRu`, in `buildPreview`), so it passes through as a translated name.
 */
const translateColourNameRu = (name: string) =>
  Object.values(BALL_COLOURS_RU).includes(name.trim())
    ? { text: name.trim(), translated: true }
    : translateGarmentColourRu(name)

/**
 * What a shared link should say, for one garment in one colourway.
 *
 * PURE ON PURPOSE. index.ts is the Cloudflare half — a service-binding fetch and
 * an HTMLRewriter — and neither of those exists under vitest. Everything that
 * makes a *decision* lives here so it can be tested with plain objects, the same
 * split as scripts/csp.mjs (pure, tested) vs scripts/gen-headers.mjs (I/O only),
 * which was made for exactly this reason after the CSP builder caused two
 * incidents while being untestable.
 *
 * Every value here is derived from the CMS payload, so garment #2 needs no code
 * change to get its own preview — the one thing it needs is a set of preview
 * cards, and even without those it falls back to its own poster (see pickImage).
 */

/**
 * The meta tags index.ts overwrites, by their `property=`/`name=` key.
 *
 * Exported because HTMLRewriter treats a selector that matches NOTHING as a
 * no-op, not an error. Delete `<meta property="og:image">` from index.html and
 * the Worker keeps running, keeps returning 200, and silently stops setting the
 * image on every shared link. preview.test.ts asserts each of these still exists
 * in index.html, which turns that silent regression into a failed build.
 */
export const REWRITTEN_META = [
  'og:title',
  'og:description',
  'og:image',
  'og:image:type',
  'og:image:width',
  'og:image:height',
  'og:image:alt',
  'twitter:title',
  'twitter:description',
  'twitter:image',
] as const

interface PreviewImage {
  url: string
  /** MIME type, so `og:image:type` describes the bytes rather than index.html's guess. */
  type: string
  width: number | null
  height: number | null
  alt: string
}

export interface Preview {
  /** The link-preview title (`og:title`, `twitter:title`): the page title without the brand. */
  title: string
  /**
   * The page's own `<title>`, which a search result prints: name, garment type, colour,
   * brand. Built by the SHARED `garmentPageTitle`, the same call the app makes for
   * `document.title`, because Google reads the title after running the page and the two
   * must not disagree (packages/shared/src/pageTitle.ts, 2026-09-30).
   */
  pageTitle: string
  description: string
  /** Absolute; the selected colourway's own URL, used for og:url. */
  url: string
  /**
   * Absolute; the garment's default colourway URL in the same locale, used for
   * `<link rel="canonical">` and `BreadcrumbList` JSON-LD so non-default colourways
   * consolidate search authority onto one canonical URL per garment per locale.
   */
  canonicalUrl: string
  /**
   * The page's language (owner, 2026-11-16: `/ru/products/…` is the Russian copy): `<html lang>`
   * and `og:locale` follow it.
   */
  lang: Locale
  /**
   * The same garment in each language, for `<link rel="alternate" hreflang>`, on the website's
   * default colourway only (null on non-default colourways so no non-canonical URL enters the
   * hreflang graph, and null on the old viewer host, which only forwards). English is also the
   * `x-default`, as on every other pair on the site.
   */
  alternates: { readonly en: string; readonly ru: string } | null
  image: PreviewImage | null
  /**
   * schema.org BreadcrumbList, on the website's garment folder only (null on the old
   * viewer host, which only forwards). See buildBreadcrumbJsonLd.
   */
  breadcrumbJsonLd: string | null
  /**
   * schema.org WebPage linking the garment page to the site's `#organization` node, on the
   * website's garment folder only (null on the old viewer host). Never `Product` or `Offer`
   * (D38). See buildWebPageJsonLd.
   */
  webPageJsonLd: string | null
  /**
   * The garment's own words as plain HTML, appended inside `#root` on the robot-only copy
   * of the page. See buildCrawlerBody.
   */
  bodyHtml: string
}

/**
 * 160 characters, the most a search result shows. It was 200 until 2026-09-16,
 * when 15 of the 80 live pages measured 161-176 and lost their last words in
 * every result (audit FI-01). Cutting at a word boundary means the visible text
 * always ends in a whole word rather than mid-"polyeste".
 */
export const MAX_DESCRIPTION = 160

function truncate(text: string, limit = MAX_DESCRIPTION): string {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.·]+$/, '')}…`
}

/** The page's own `<title>`, the line a search result shows (`garmentPageTitle`). */
function buildPageTitle(payload: ViewerApiSuccess, lang: Locale = 'en'): string {
  const type = payload.product.garmentType
  const name = payload.product.productName
  const ball = isBall(type)
  const colour = payload.selectedColourway.displayName
  return garmentPageTitle({
    productName: payload.product.productName,
    productCode: payload.product.productCode,
    // A Russian page names the type in Russian, as the app's `document.title` does (App.tsx):
    // the short title form where there is one (`GARMENT_TYPE_RU_TITLE`, owner, 29 Nov 2026).
    garmentType: lang === 'ru' ? (garmentTypeRuTitle(type ?? '') ?? type) : type,
    colour: ball && lang === 'ru' ? ballTitleColourRu(colour) : colour,
    ballName: ball ? (lang === 'ru' ? ballTitleNameRu(name) : ballTitleName(name)) : null,
    brand: PAGE_TITLE_BRAND,
    isDefaultColour: payload.selectedColourway.isDefault,
  })
}

/**
 * "X-MILO PRO SKIN-SUIT — Women's Cycling Skinsuit, Claret Red": the page's own title
 * without the brand (2026-10-25, owner's plan).
 *
 * Until that day the card led with the product code ("R-XPS X-MILO PRO SKIN-SUIT — Claret
 * Red") while the page, Google and the browser tab said what the garment IS. Meta asks for
 * the title "without any branding such as your site name" (Sharing for Webmasters, read
 * 2026-10-25), and the site name is already printed beside every card. The code a buyer
 * quotes moved to the front of the description, so it is still on the card. A garment with
 * no garment type keeps the code-led title, as its page title does (pageTitle.ts).
 *
 * ⚠️ CUT FROM THE PAGE TITLE, NOT BUILT BESIDE IT (2026-11-15). Built separately with no brand, the
 * card kept a colour the main colour's page title had dropped (pageTitle.ts), and the post-deploy
 * gate `scripts/smoke-viewer-preview.mjs` holds the card to "the page title without the brand".
 */
function buildTitle(pageTitle: string): string {
  const suffix = ` | ${PAGE_TITLE_BRAND}`
  return pageTitle.endsWith(suffix) ? pageTitle.slice(0, -suffix.length) : pageTitle
}

/**
 * Specs first, then what the link actually does.
 *
 * Built from whatever the CMS has rather than a fixed sentence, because the
 * generic line ("Interactive 3D garment reference for B2B partners…") was
 * identical on every link and told a lead nothing they could not see from the
 * title. A garment with none of these fields filled in still gets the tail, so
 * this can never return an empty description.
 */
/**
 * ⚠️ THE COLOURWAY IS IN HERE SINCE 2026-09-05, AND ITS ABSENCE WAS AN SEO DEFECT.
 *
 * Measured across all 55 live pages: 55 unique `<title>` tags and only **11 unique
 * descriptions** — every one of a garment's five colourway pages carried a
 * byte-identical description, while each page declares itself canonical. So Google
 * saw five near-duplicate indexable pages per garment, splitting whatever ranking
 * strength the garment has five ways.
 *
 * The colour was already in the title and in `og:image:alt`; it was the description
 * — the line a person actually reads under a search result — that never named it.
 *
 * Done here rather than in the CMS on purpose: this fixes all 55 at once, cannot
 * drift, and does not ask anyone to write 55 descriptions by hand. The colour comes
 * from `selectedColourway`, which is the page that will actually load — a QR tag
 * pointing at a retired colour resolves to the default one, and describing the
 * requested colour would name something the visitor never sees.
 */
function buildDescription(payload: ViewerApiSuccess, lang: Locale = 'en'): string {
  const p = payload.product
  const ru = lang === 'ru'
  const rawColour = payload.selectedColourway.displayName.trim()
  const colour = ru ? translateColourNameRu(rawColour).text : rawColour
  // A ball's line is a whole sentence of its own (owner, 24 Dec 2026), never cut in the middle.
  const ball = colour && !p.modelComingSoon ? ballFacts(p) : null
  if (ball)
    return (ru ? ballDescriptionRu : ballDescription)(ball, colour, payload.colourways.length)
  const fit = ru ? translateFitRu(p.garmentFit).text : p.garmentFit.trim()
  const composition = ru
    ? translateFabricCompositionRu(p.fabricComposition).text
    : p.fabricComposition.trim()
  const gsm = ru ? translateGsmRu(p.gsm).text : p.gsm.trim()
  const fabric = [composition, gsm].filter(Boolean).join(', ')
  // No category since 2026-09-16 (owner decision, FI-01). It cost 22 characters on the
  // longest pages, and the page's structured data still carries it.
  const specs = [fit, fabric].filter(Boolean).join(' · ')
  const count = payload.colourways.length
  // "3D coming soon" (2026-10-08): a page with no model must not promise one in a link preview.
  const tail = p.modelComingSoon
    ? count > 1
      ? ru
        ? PREVIEW_RU.colourwaysComingSoon(count)
        : `See all ${count} colorways. 3D view coming soon.`
      : ru
        ? PREVIEW_RU.comingSoon
        : '3D view coming soon.'
    : count > 1
      ? ru
        ? PREVIEW_RU.allColourwaysIn3d(count)
        : `See all ${count} colorways in 3D.`
      : ru
        ? PREVIEW_RU.rotateIn3d
        : 'Rotate and zoom this reference in 3D.'
  // "Shown in Wine." rather than prefixing the specs: the specs are what a trade
  // buyer scans for, and pushing them behind the colour buries the useful half.
  const shown = colour ? (ru ? PREVIEW_RU.shownIn(colour) : `Shown in ${colour}.`) : ''
  // The product code leads (2026-10-25): it left the card's title, and it is what is printed
  // on the tag and quoted back in an email. Unless the title already carries it, which is
  // the case for a garment with no garment type yet.
  const code = p.garmentType.trim() ? p.productCode.trim() : ''
  const lead = [code, specs].filter(Boolean).join(' · ')
  const after = [shown, tail].filter(Boolean).join(' ')
  if (ru) {
    // On Russian pages, lead with the Russian sentences (`Расцветка: <colour>.` + 3D tail) and
    // place untranslated CMS specs cleanly after them so snippets open in Russian and long specs
    // truncate before ever dropping `Расцветка: <colour>.`.
    if (!lead) return truncate(after)
    const wholeRu = after ? `${after} ${lead}.` : `${lead}.`
    if (wholeRu.length <= MAX_DESCRIPTION) return wholeRu
    const room = MAX_DESCRIPTION - after.length - 1
    if (!after || room < 24) return truncate(after || `${lead}.`)
    return `${after} ${truncate(`${lead}.`, room)}`
  }
  const whole = [lead ? `${lead}.` : '', after].filter(Boolean).join(' ')
  if (whole.length <= MAX_DESCRIPTION) return whole
  // ⚠️ CUT THE SPECS, NEVER THE COLOUR (2026-11-07). Cutting the whole line at 160 characters
  // dropped "Shown in <colour>." from any garment whose specs fill the line: the Kaizen ball's
  // 0.6 mm PU cover / 3 mm EPDM laminate / … spec did, so its five colour pages carried
  // byte-identical descriptions (uptime.yml's live-copy check, red since 2026-10-29) — the
  // exact defect the colour was added to fix (see above). The colour and the tail are short and
  // fixed; the specs give way. A room too small for any spec falls back to the old whole-line cut.
  const room = MAX_DESCRIPTION - after.length - 1
  if (!lead || room < 24) return truncate(whole)
  return `${truncate(`${lead}.`, room)} ${after}`
}

/**
 * Preview card, else the colourway's own poster, else nothing.
 *
 * THE ORDER IS THE WHOLE POINT and it is a coverage ladder, not a preference:
 *
 *   1. A JPEG card shipped in public/og/ — renders on every platform, including
 *      LinkedIn and iMessage, which do not take WebP.
 *   2. The CMS poster, whatever format it is — the RIGHT garment in the RIGHT
 *      colour on the platforms that accept it, which beats a correct-looking
 *      card of a different garment. This is what a new garment gets before
 *      anyone runs `pnpm og:cards`.
 *   3. null — index.ts then REMOVES the image tags rather than leaving
 *      index.html's N001-wine default in place. A missing picture is a worse
 *      card; the wrong garment's picture is a lie, and a lie in front of a lead
 *      is the failure this whole feature exists to avoid.
 *
 * Dimensions come from the manifest (read back out of the real JPEG) or from the
 * CMS (read off the real upload). Neither is a constant in this file, because a
 * declared size drifting from the actual image is precisely the silent failure
 * og.test.ts was written for.
 */
function pickImage(
  payload: ViewerApiSuccess,
  origin: string,
  cards: Record<string, OgCard>,
  lang: Locale,
): PreviewImage | null {
  const selected = payload.selectedColourway
  const type = payload.product.garmentType
  const name = payload.product.productName
  // A Russian page describes its picture in Russian (29 Nov 2026). It used to say
  // "<name> in <colour>", or the CMS's own description, in English on every page; the CMS types
  // its picture descriptions in English, so they serve the English page only.
  const colour = selected.displayName.trim()
  const ruColour = translateColourNameRu(colour).text
  const russianAlt = ruColour
    ? PREVIEW_RU.imageAlt(picturedNameRu(name, type), picturedColourRu(ruColour, type))
    : name
  const englishAlt =
    selected.altText.trim() ||
    `${picturedName(name, type)} in ${selected.displayName}`.trim() ||
    name
  const ru = lang === 'ru'
  const alt = ru ? russianAlt : englishAlt

  // '/' rather than '-' as the separator: a slug can contain hyphens but never a
  // slash, so 'n001-pro/navy' and 'n001/pro-navy' cannot collide on one key.
  const key = `${payload.product.slug}/${selected.slug}`
  const card = cards[key]
  if (card) {
    return {
      // `?v=` is the card's own hash (og-cards.ts): Facebook, WhatsApp and X keep a picture
      // under its address, so a card whose bytes change must change address too. The tall
      // 1200x1500 cards they stored before 2026-10-25 would otherwise outlive the new ones.
      url: `${origin}/og/${key}.jpg?v=${card.hash}`,
      type: 'image/jpeg',
      width: card.width,
      height: card.height,
      alt,
    }
  }

  const poster = selected.poster
  if (poster?.url) {
    return {
      url: poster.url,
      type: poster.mimeType ?? 'image/webp',
      width: poster.width,
      height: poster.height,
      alt: (!ru && poster.alt.trim()) || alt,
    }
  }

  return null
}

export interface PreviewOptions {
  /** The origin the visitor used, so a preview URL is never hard-coded to one host. */
  origin: string
  cards: Record<string, OgCard>
  /**
   * `/products` when the visitor is on the website's garment folder (wear-run.com,
   * 2026-09-28), `''` on the old viewer host — the canonical URL names the page that loaded.
   */
  prefix?: '' | typeof GARMENT_PATH_PREFIX | typeof RU_GARMENT_PATH_PREFIX
}

export function buildPreview(data: ViewerApiSuccess, options: PreviewOptions): Preview {
  const { origin, cards, prefix = '' } = options
  const lang: Locale = prefix === RU_GARMENT_PATH_PREFIX ? 'ru' : 'en'
  const payload = lang === 'ru' ? viewerDataRu(data) : data
  // selectedColourway, NOT the slug the visitor asked for. A QR tag pointing at
  // a retired colour resolves to the default one, and the preview has to
  // describe the page that will actually load — otherwise og:url advertises a
  // colourway that 404s at the API and the card names a colour the visitor will
  // never see. Canonical and breadcrumbs resolve to the garment's default
  // colourway so non-default variants consolidate search authority onto one URL
  // per garment per locale.
  const defaultColourway =
    payload.colourways.find((c) => c.isDefault) ??
    payload.colourways[0] ??
    payload.selectedColourway
  const url = `${origin}${buildViewerPath(payload.product.slug, payload.selectedColourway.slug, prefix)}`
  const canonicalUrl = `${origin}${buildViewerPath(payload.product.slug, defaultColourway.slug, prefix)}`
  const isDefault = url === canonicalUrl
  const image = pickImage(payload, origin, cards, lang)
  const pageTitle = buildPageTitle(payload, lang)
  const description = buildDescription(payload, lang)
  const onSite = prefix !== ''
  const path = (folder: typeof GARMENT_PATH_PREFIX | typeof RU_GARMENT_PATH_PREFIX) =>
    `${origin}${buildViewerPath(payload.product.slug, defaultColourway.slug, folder)}`
  return {
    title: buildTitle(pageTitle),
    pageTitle,
    description,
    url,
    canonicalUrl,
    lang,
    alternates:
      onSite && isDefault
        ? { en: path(GARMENT_PATH_PREFIX), ru: path(RU_GARMENT_PATH_PREFIX) }
        : null,
    image,
    breadcrumbJsonLd: onSite
      ? buildBreadcrumbJsonLd(payload, { origin, url: canonicalUrl, lang })
      : null,
    webPageJsonLd: onSite
      ? buildWebPageJsonLd({ url: canonicalUrl, name: pageTitle, description, lang })
      : null,
    bodyHtml: buildCrawlerBody(payload, { origin, prefix, image, lang }),
  }
}

/** Escape CMS text for HTML, in text and in a double-quoted attribute alike. */
function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * The garment's own words, as plain HTML a robot can read without running JavaScript.
 *
 * WHY THIS EXISTS. Measured live 2026-09-30, fetching /products/rxps/wine as Googlebot: the
 * head was complete and the body held no heading, no picture and no sentence, because this
 * is a single-page app and every visible word is drawn by JavaScript. Google renders
 * JavaScript, but later and not always; Bing renders little; the AI answer engines that
 * robots.txt invites render none. The title and description say what the page IS; this is
 * what it SAYS.
 *
 * ⚠️ ONLY WHAT THE LOADED PAGE SHOWS. Text served to a robot and not to a visitor is
 * cloaking, which search engines penalise. Every line here is printed by the page itself:
 * the family and code label, the name (the page's one `<h1>`), the colour, the owner's
 * description, the specification lines, the colour list and, since 2026-10-26, the
 * customization section's intro and steps (see below). Nothing is reworded for search, and a
 * field the CMS leaves empty is left out rather than filled.
 *
 * ⚠️ IT GOES INSIDE `#root`, AFTER THE STATIC PRELOADER. `createRoot().render()` replaces
 * that element's content the moment the app starts, so a robot that DOES run JavaScript
 * (Googlebot's renderer) ends with the app's own single `<h1>`, not two. Anywhere outside
 * `#root` it would stay on the rendered page as a second, unstyled copy.
 *
 * ⚠️ ROBOT-ONLY, like everything else in this file, and for the same measured reason: it
 * needs the CMS payload, and waiting for that would slow every QR scan about 20x
 * (index.ts has the numbers).
 *
 * All strings are CMS-authored, so all are escaped; `preview.test.ts` plants a
 * `</div><script>` in the description and asserts it arrives inert.
 */
function buildCrawlerBody(
  payload: ViewerApiSuccess,
  context: {
    origin: string
    prefix: '' | typeof GARMENT_PATH_PREFIX | typeof RU_GARMENT_PATH_PREFIX
    image: PreviewImage | null
    lang?: Locale
  },
): string {
  const p = payload.product
  const selected = payload.selectedColourway
  const { origin, prefix, image } = context
  const onSite = prefix !== ''
  // The Russian copy's own words, the app's (apps/viewer/src/lib/words.ts); the garment's
  // facts come from the shared Russian tables, where they hold one (`specs.ru.ts`).
  const ru = context.lang === 'ru'
  const site = (enPath: string) => `${origin}${ru ? ruPath(enPath) : enPath}`
  const familyName = (category: string) => (ru ? (FAMILY_RU[category] ?? category) : category)
  const parts: string[] = []

  const label = [familyName(p.category.trim()), p.productCode.trim()].filter(Boolean).join(' / ')
  if (label) parts.push(`<p>${esc(label)}</p>`)
  parts.push(`<h1>${esc(p.productName.trim())}</h1>`)
  const colour = selected.displayName.trim()
  if (colour) {
    if (ru) {
      const ruColour = translateColourNameRu(colour)
      const colourHtml = ruColour.translated
        ? esc(ruColour.text)
        : `<span lang="en">${esc(ruColour.text)}</span>`
      parts.push(`<p>${PREVIEW_RU.shownIn(colourHtml)}</p>`)
    } else {
      parts.push(`<p>Shown in ${esc(colour)}.</p>`)
    }
  }

  if (image) {
    const size =
      image.width && image.height ? ` width="${image.width}" height="${image.height}"` : ''
    parts.push(`<img src="${esc(image.url)}" alt="${esc(image.alt)}"${size} />`)
  }

  // The description is the one CMS text with an approved Russian (owner, 2026-11-21); the CMS
  // sends it only while it matches the English word for word. Mark English fallbacks with
  // `lang="en"` on Russian pages (WCAG 2.2 SC 3.1.2, matching ProofShowcase.tsx).
  const hasRuDescription = Boolean(ru && p.shortDescriptionRu?.trim())
  const description = (hasRuDescription ? p.shortDescriptionRu! : p.shortDescription).trim()
  if (description) {
    const descLang = ru && !hasRuDescription ? ' lang="en"' : ''
    parts.push(`<p${descLang}>${esc(description)}</p>`)
  }

  // #884: on /ru the specs are translated where a translation is known; anything left in
  // English keeps `lang="en"` so a screen reader and a crawler read it as English.
  const rows: string[] = []
  // A ball's own headings, as its page shows them; a garment keeps the search copy's.
  const accessory = p.category.trim() === 'Sports Accessories' ? p.category.trim() : null
  const addSpecRow = (name: string, value: string, translated = true) => {
    if (!value) return
    const attr = ru && !translated ? ' lang="en"' : ''
    rows.push(`<dt>${name}</dt><dd${attr}>${esc(value)}</dd>`)
  }
  if (ru) {
    const comp = translateFabricCompositionRu(p.fabricComposition)
    addSpecRow(
      accessory ? specGroupLabelRu('fabric', accessory) : PREVIEW_RU.fabricComposition,
      comp.text,
      comp.translated,
    )
    const weight = translateGsmRu(p.gsm)
    addSpecRow(
      accessory ? specGroupLabelRu('weight', accessory) : PREVIEW_RU.weight,
      weight.text,
      weight.translated,
    )
    const fit = translateFitRu(p.garmentFit)
    addSpecRow(
      accessory ? specGroupLabelRu('fit', accessory) : PREVIEW_RU.fit,
      fit.text,
      fit.translated,
    )
    const features = p.performanceFeatures
      .map((feature) => feature.trim())
      .filter(Boolean)
      .map((feature) => translatePerformanceFeatureRu(feature))
    const heading = accessory ? specGroupLabelRu('performance', accessory) : PREVIEW_RU.performance
    if (features.length > 0) {
      if (features.every((feature) => !feature.translated)) {
        rows.push(
          `<dt>${heading}</dt><dd lang="en">${esc(features.map((feature) => feature.text).join(', '))}</dd>`,
        )
      } else {
        const rendered = features
          .map((feature) =>
            feature.translated ? esc(feature.text) : `<span lang="en">${esc(feature.text)}</span>`,
          )
          .join(', ')
        rows.push(`<dt>${heading}</dt><dd>${rendered}</dd>`)
      }
    }
  } else {
    addSpecRow(
      accessory ? specGroupLabel('fabric', accessory) : 'Fabric composition',
      p.fabricComposition.trim(),
    )
    addSpecRow('Weight', p.gsm.trim())
    addSpecRow(accessory ? specGroupLabel('fit', accessory) : 'Fit', p.garmentFit.trim())
    addSpecRow(
      accessory ? specGroupLabel('performance', accessory) : 'Performance features',
      p.performanceFeatures.join(', ').trim(),
    )
  }
  if (rows.length > 0) parts.push(`<dl>${rows.join('')}</dl>`)

  // Plain-text colourway names (no <a href> links) so crawlers consolidate onto
  // the garment's default canonical URL instead of discovering sibling variants (#871).
  // On /ru each name is translated where known (#884); an untranslated one keeps `lang="en"`.
  const colours = payload.colourways
    .filter((c) => c.slug && c.displayName.trim())
    .map((c) => {
      if (ru) {
        const ruColour = translateColourNameRu(c.displayName)
        const attr = ruColour.translated ? '' : ' lang="en"'
        return `<li${attr}>${esc(ruColour.text)}</li>`
      }
      return `<li>${esc(c.displayName.trim())}</li>`
    })
  if (colours.length > 1) {
    parts.push(`<h2>${ru ? PREVIEW_RU.colourways : 'Colorways'}</h2><ul>${colours.join('')}</ul>`)
  }

  // The product's 360° film watch page on the website, matching ProductFilm.tsx: only on the
  // website and only when the film's colourway is still offered by this product.
  const film = onSite ? productFilmFor(p.slug) : undefined
  const filmColour = film ? payload.colourways.find((c) => c.slug === film.colourSlug) : undefined
  if (film && filmColour) {
    parts.push(
      `<p><a href="${esc(site(productFilmWatchPath(p.slug)))}">${esc(ru ? PREVIEW_RU.filmWatchLink : 'Watch it on its own page')}</a></p>`,
    )
  }

  // The garment's own customization section (CustomisationSection.tsx), owner 2026-10-26 (site
  // check). Live on R-XPS the phrase "custom cycling skinsuit manufacturer" was only inside the
  // #viewer-payload JSON: this copy printed the description and the facts and left out the intro
  // and four steps a visitor reads below them. Both come from the fields the page prints
  // (customisationIntroHtml, customisationSteps), so it is the page's own text and not cloaking
  // (Google, "Dynamic rendering as a workaround", updated 2025-12-10, read 2026-10-26: similar
  // content is not cloaking, substantially different content is). The intro is HTML from the CMS, so it is read for its words (richText.ts) and
  // escaped like every other line. When the owner has written neither, nothing is printed: the
  // page's stock sentence is the same on every garment and is no more than filler here.
  const introRu = ru ? richTextParagraphs(p.customisationIntroHtmlRu ?? '') : []
  const intro = introRu.length > 0 ? introRu : richTextParagraphs(p.customisationIntroHtml ?? '')
  const projectedRuSteps = ru
    ? (p.customisationStepsRu ?? [])
        .map((step) => ({ number: step.number, title: step.title.trim(), body: step.body.trim() }))
        .filter((step) => step.title || step.body)
    : []
  const steps =
    projectedRuSteps.length > 0
      ? projectedRuSteps
      : (p.customisationSteps ?? [])
          .map((step) => ({
            number: step.number,
            title: step.title.trim(),
            body: step.body.trim(),
          }))
          .filter((step) => step.title || step.body)
  if (intro.length > 0 || steps.length > 0) {
    parts.push(`<h2>${ru ? PREVIEW_RU.fromIdea : 'From idea to production.'}</h2>`)
    for (const paragraph of intro) {
      if (ru && introRu.length === 0) {
        const mapped = translateCustomisationIntroRu(paragraph)
        const attr = mapped.translated ? '' : ' lang="en"'
        parts.push(`<p${attr}>${esc(mapped.text)}</p>`)
      } else {
        parts.push(`<p>${esc(paragraph)}</p>`)
      }
    }
    if (steps.length > 0) {
      const items = steps.map((step) => {
        const value = Number.isInteger(step.number) ? ` value="${step.number}"` : ''
        if (ru && projectedRuSteps.length === 0) {
          const mapped = translateCustomisationStepRu(step)
          const titleAttr = mapped.title.translated ? '' : ' lang="en"'
          const bodyAttr = mapped.body.translated ? '' : ' lang="en"'
          const title = mapped.title.text ? `<h3${titleAttr}>${esc(mapped.title.text)}</h3>` : ''
          const body = mapped.body.text ? `<p${bodyAttr}>${esc(mapped.body.text)}</p>` : ''
          return `<li${value}>${title}${body}</li>`
        }
        const title = step.title ? `<h3>${esc(step.title)}</h3>` : ''
        const body = step.body ? `<p>${esc(step.body)}</p>` : ''
        return `<li${value}>${title}${body}</li>`
      })
      parts.push(`<ol>${items.join('')}</ol>`)
    }
  }

  // "More from this category" (polish S6), in the page's own words (RelatedGarments.tsx): each
  // garment the CMS sent, linked to its page, then the category's gallery. These links are how a
  // robot that does not run JavaScript walks from a garment to its neighbours. On the website
  // only, with the other links to its pages below.
  const category = p.category.trim()
  const related = (payload.related ?? []).filter(
    (garment) => garment.slug && garment.colourSlug && garment.productName.trim(),
  )
  // A ball also links the soccer-ball page beside "See all", and keeps the section when it is the
  // category's only garment (owner, 2026-11-15; `PRODUCT_LINE_PAGES` says why).
  const line = productLinePage(category, p.garmentType ?? '')
  if (onSite && category && (related.length > 0 || line)) {
    const cards = related.map(
      (garment) =>
        `<li><a href="${esc(`${origin}${buildViewerPath(garment.slug, garment.colourSlug, ru ? RU_GARMENT_PATH_PREFIX : GARMENT_PATH_PREFIX)}`)}">${esc(garment.productName.trim())}</a></li>`,
    )
    const list = cards.length > 0 ? `<ul>${cards.join('')}</ul>` : ''
    const seeAll = ru ? PREVIEW_RU.seeAllIn(familyName(category)) : seeAllInCategoryLabel(category)
    const all = `<a href="${esc(site(categoryPath(category)))}">${esc(seeAll)}</a>`
    const lineLabel = line && ru ? (PRODUCT_LINE_LABELS_RU[line.path] ?? line.label) : line?.label
    const own = line ? ` · <a href="${esc(site(line.path))}">${esc(lineLabel ?? '')}</a>` : ''
    const heading = ru ? PREVIEW_RU.moreIn(familyName(category)) : `More ${category} in 3D.`
    parts.push(`<h2>${esc(heading)}</h2>${list}<p>${all}${own}</p>`)
  }

  // The website's own pages, only where they exist: the old viewer host just forwards.
  if (onSite) {
    const links = [
      `<a href="${esc(site(GARMENT_PATH_PREFIX))}">${ru ? PREVIEW_RU.allProducts : 'All products'}</a>`,
    ]
    if (category) {
      links.push(`<a href="${esc(site(categoryPath(category)))}">${esc(familyName(category))}</a>`)
    }
    const company = payload.siteSettings.companyName.trim() || 'RUN APPAREL'
    links.push(
      `<a href="${esc(site('/contact'))}">${ru ? PREVIEW_RU.contact(esc(company)) : `Contact ${esc(company)}`}</a>`,
    )
    parts.push(`<p>${links.join(' · ')}</p>`)
  }

  return `<article>${parts.join('')}</article>`
}

/**
 * Home › Products › <category> › <garment>, for search results (domain move, 2026-09-28).
 *
 * The owner kept the category OUT of the address — it is an editable dropdown, and the
 * address is printed on QR tags — so this is where it lives for a search engine, pointing at
 * the category's own page on the website since polish S5 (2026-10-04; it was the /products
 * family filter), the same step the trail on the page shows (`GarmentTrail.tsx`). A garment
 * with no category gets no invented step. The last item is the canonical URL, the page that
 * loaded.
 */
function buildBreadcrumbJsonLd(
  payload: ViewerApiSuccess,
  context: { origin: string; url: string; lang?: Locale },
): string {
  const category = payload.product.category.trim()
  // The Russian copy's trail walks the Russian pages, as its on-page trail does (GarmentTrail.tsx).
  const ru = context.lang === 'ru'
  const site = (enPath: string) => `${context.origin}${ru ? ruPath(enPath) : enPath}`
  const steps: Array<[string, string]> = [
    [ru ? PREVIEW_RU.home : 'Home', ru ? site('/') : `${context.origin}/`],
    [ru ? PREVIEW_RU.products : 'Products', site(GARMENT_PATH_PREFIX)],
  ]
  if (category) {
    steps.push([ru ? (FAMILY_RU[category] ?? category) : category, site(categoryPath(category))])
  }
  steps.push([payload.product.productName, context.url])
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: steps.map(([name, item], index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item,
    })),
  }
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/**
 * Garment page as a `WebPage` tied back to the site's `#organization` node (`publisher` and
 * `about`), on the website's garment folder only. Consolidates `@id` and `url` onto the garment's
 * canonical URL and never emits `Product` or `Offer` schema (D38).
 */
function buildWebPageJsonLd(context: {
  url: string
  name: string
  description: string
  lang: Locale
}): string {
  const organization = { '@id': `${SITE_ORIGIN}/#organization` }
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${context.url}#page`,
    url: context.url,
    name: context.name,
    description: context.description,
    inLanguage: context.lang,
    publisher: organization,
    about: organization,
  }
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/*
 * ⚠️ NO PRODUCT LABEL, ON PURPOSE (D38, owner 2026-10-11). Until then `buildProductJsonLd` described
 * each garment as a schema.org ProductGroup, and its colour as a Product with an `Offer` that said
 * made-to-order and gave no price (D10). Google uses Product markup only to show a price or a
 * rating, and needs one of them. Product snippets want a review, a rating or an offer with a price.
 * Merchant listings are "Only pages where a shopper can purchase a product", with a price above
 * zero. `MadeToOrder` is on neither list of availability values (both docs read 2026-10-11). So the
 * label could never earn a rich result, and Search Console reported 2 errors and 7 warnings on every
 * garment (rxps/wine, crawled 2026-09-30). A crawler still gets the breadcrumbs above, the page's
 * own words (buildCrawlerBody), its title, its description and its picture. Never a price,
 * whatever is added here next (D10).
 */
