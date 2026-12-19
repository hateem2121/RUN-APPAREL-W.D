import {
  buildContextualWhatsAppUrl,
  buildViewerPath,
  DEFAULT_SITE_SETTINGS,
  GARMENT_PATH_PREFIX,
  RU_GARMENT_PATH_PREFIX,
  resizedCardImage,
} from '@run-apparel/shared'
import { FAQ_INDEX, faqTopicAt, faqTopicForGuide } from '../../lib/faqs'
import { GLOSSARY_INDEX } from '../../lib/glossary'
import { IntentLink as Link } from './IntentLink'
import { type CSSProperties, Fragment, type ReactNode } from 'react'
import { FACTORY_PHOTOS, factoryPhotoImage, wholePhoto } from '../../lib/factoryPhotos'
import { ruPhoto } from '../../lib/factoryPhotos.ru'
import { GARMENT_TYPE_RU } from '../../lib/garmentTypes.ru'
import { FAMILY_PAGES, familyOf } from '../../lib/familyPages'
import {
  GUIDES_INDEX,
  type Guide,
  type GuideBlock,
  type GuideGarments,
  type GuideLink,
  type GuideSource,
  type GuideTool,
  guideAt,
  guideLegalDate,
  legalBlocksShown,
  legalLine,
  READ_NEXT,
  READ_NEXT_PAGE,
} from '../../lib/guides'
import { CSV_FILE_NAME, CSV_PATH } from '../../lib/buyerQuestions'
import {
  buyerPageRu,
  FAQ_INDEX_PATH,
  faqTopicTitleRu,
  familyNameRu,
  GLOSSARY_TITLE_RU,
  guideAtRu,
  legalLineRu,
} from '../../lib/i18n/ruNames'
import { t } from '../../lib/i18n/ui'
import { formatPostDate } from '../../lib/journal'
import type { Locale } from '../../lib/locale'
import { FLOOR_HEADINGS, FloorCall } from './FloorCall'
import type { ProductCard } from '../../lib/projectPublic'
import { toolHeading, toolJumpLabel } from '../../lib/guideTools'
import { TEMPLATE_CATALOG, type TemplateId } from '../../lib/templateCatalog'
import { recommendedTemplateFor } from '../../lib/guideTopics'
import { TEMPLATE_FORM_ID, type TemplateNotice } from '../../lib/templateDownload'
import { TEMPLATE_NAMES_RU } from '../../lib/templateRequest.ru'
import {
  guideArticleJsonLd,
  guideBreadcrumbJsonLd,
  guideHowToJsonLd,
  guideTemplateJsonLd,
  guideToolJsonLd,
} from '../../lib/structuredData'
import { contactInquiryHref } from '../../lib/inquiryForm'
import { SiteClosing, type SiteClosingCategoryLink } from './ArticleParts'
import { Byline } from './Byline'
import { FactoryFigure, HALF_COLUMN_SIZES } from './FactoryFigure'
import { JsonLd } from './JsonLd'
import { LinkPreview, type LinkPreviewData } from './LinkPreview'
import { OnThisPage, type PageSection } from './OnThisPage'
import { BuyerQuestionsChart } from './BuyerQuestionsChart'
import { GuideLiveGarment, liveGarmentCard } from './GuideLiveGarment'
import { GuideToolBlock } from './GuideTools'
import { GuideDiagramBlock } from './GuideDiagrams'
import { OrderSteps } from './OrderSteps'
import { PhotoStage } from './PhotoStage'
import { TemplateDownload } from './TemplateDownload'
import { HeadlineFonts } from './HeadlineFonts'

/** A block's React key: its own first words, so a list of blocks keys without an index. */
export function blockKey(block: GuideBlock): string {
  if (block.kind === 'orderSteps') return 'order-steps'
  if (block.kind === 'table') return block.caption
  if (block.kind === 'list') return block.items[0] ?? 'list'
  // One legal line per section, so its date keys it within the section.
  if (block.kind === 'legal') return `legal-${block.checked}`
  if (block.kind === 'download') return `download-${block.template}`
  if (block.kind === 'tool') return `tool-${block.tool}`
  if (block.kind === 'chart') return `chart-${block.chart}`
  if (block.kind === 'diagram') return `diagram-${block.diagram}`
  return 'title' in block ? block.title : block.text
}

/** A small copy of a garment's picture, for a link's card (176px) or a list row (64px). */
function smallPoster(url: string, sizes: string) {
  const { src, srcSet } = resizedCardImage(url, sizes)
  return { src, srcSet }
}

/** A garment link's card: its name, its type and its own picture, as the catalogue holds them. */
export function garmentPreview(card: ProductCard, locale: Locale): LinkPreviewData {
  const type =
    locale === 'ru' && card.garmentType
      ? (GARMENT_TYPE_RU[card.garmentType] ?? card.garmentType)
      : card.garmentType
  return {
    title: card.productName,
    text: type || undefined,
    image: card.posterUrl ? smallPoster(card.posterUrl, '176px') : undefined,
  }
}

/** A guide or buyer-page link's card: its own title/heading and description; nothing for any other page. */
export function guidePreview(href: string, locale: Locale): LinkPreviewData | null {
  const path = href.split('#')[0] ?? href
  if (path.startsWith(`${GUIDES_INDEX.path}/`)) {
    try {
      const guide = locale === 'ru' ? guideAtRu(path) : guideAt(path)
      return { title: guide.title, text: guide.description }
    } catch {
      return null
    }
  }
  const buyerPage = (locale === 'ru' ? buyerPageRu : buyerPageAt)(path)
  return buyerPage ? { title: buyerPage.name, text: buyerPage.why } : null
}

/**
 * One link inside a guide's words (`GuideLink`). A garment (`/products/<slug>`) links to its default
 * colour's page, read from the live catalogue as the garment links at a guide's end are: the address
 * without a colour answers only the viewer's empty shell (measured live, 2026-11-06: no title of its
 * own, no canonical). It is a plain anchor, because the viewer Worker draws garment pages, not Next.
 * A garment the catalogue does not hold is drawn as plain words, never linked dead. Every other page
 * is a site page and gets the site's link (`IntentLink`).
 *
 * A link to a garment or to another guide also says where it goes, in a card beside it for a mouse
 * or the keyboard (`LinkPreview.tsx`, 2026-11-24); every other link is as it was.
 */
function GuideAnchor({
  link,
  cards,
  locale = 'en',
}: {
  link: GuideLink
  cards: readonly ProductCard[]
  locale?: Locale
}) {
  if (link.href.startsWith(`${GARMENT_PATH_PREFIX}/`)) {
    const slug = link.href.slice(GARMENT_PATH_PREFIX.length + 1)
    const card = cards.find((entry) => entry.slug === slug)
    if (!card) return link.phrase
    return (
      <LinkPreview
        preview={garmentPreview(card, locale)}
        link={
          <a
            className="prose__link"
            href={buildViewerPath(
              card.slug,
              card.defaultColourSlug,
              locale === 'ru' ? RU_GARMENT_PATH_PREFIX : GARMENT_PATH_PREFIX,
            )}
          >
            {link.phrase}
          </a>
        }
      />
    )
  }
  // A file to save (the buyer-questions CSV, C7) is a plain anchor with a file name, not a page.
  if (link.href === CSV_PATH) {
    return (
      <a className="prose__link" href={link.href} download={CSV_FILE_NAME}>
        {link.phrase}
      </a>
    )
  }
  const anchor = (
    <Link className="prose__link" href={link.href}>
      {link.phrase}
    </Link>
  )
  const preview = guidePreview(link.href, locale)
  return preview ? <LinkPreview preview={preview} link={anchor} /> : anchor
}

/**
 * A number and its unit stay on one line ("180 GSM", "40 °C"), so a line never ends on the number
 * with the unit alone on the next (guides audit, 2026-11-24). The space between them is drawn as a
 * no-break space; the guide's own words (`guides.ts`) are not changed, so no guide's fingerprint
 * or "last changed" date moves. Only these units, each counted in the English guides that day; the
 * Russian guides already write the no-break space themselves. Paragraphs and lists only: a table
 * cell is narrow, and a pair that cannot break there could widen the table.
 */
const UNIT_AFTER_NUMBER = /(\d) (GSM|g\/m²|mg\/kg|kg|g|mm|cm|m|°C|ppm|dtex)(?![\w/])/g
export const keepUnits = (text: string): string => text.replace(UNIT_AFTER_NUMBER, '$1\u00a0$2')

/**
 * Words with their links (`GuideLink`): each phrase becomes a link where it first appears, and the
 * words around it are drawn as they are. A phrase not found is drawn as plain words (`guides.test.ts`
 * fails it before it ships), and one inside an earlier link's words is left plain, so links never nest.
 */
export function LinkedWords({
  text,
  links,
  cards = [],
  locale = 'en',
}: {
  text: string
  links?: readonly GuideLink[]
  cards?: readonly ProductCard[]
  /** A Russian page links a garment to its Russian page (owner, 2026-11-16). */
  locale?: Locale
}) {
  if (!links?.length) return keepUnits(text)
  const spots = links
    .flatMap((link) => {
      const at = text.indexOf(link.phrase)
      return at < 0 ? [] : [{ at, end: at + link.phrase.length, link }]
    })
    .sort((a, b) => a.at - b.at)
  const parts: ReactNode[] = []
  let from = 0
  for (const spot of spots) {
    if (spot.at < from) continue
    parts.push(<Fragment key={`w${from}`}>{keepUnits(text.slice(from, spot.at))}</Fragment>)
    parts.push(<GuideAnchor key={`a${spot.at}`} link={spot.link} cards={cards} locale={locale} />)
    from = spot.end
  }
  parts.push(<Fragment key={`w${from}`}>{keepUnits(text.slice(from))}</Fragment>)
  return parts
}

/**
 * A heading with each hyphenated word kept whole (the buyer library, 2026-11-06): "What moisture-wicking
 * means" wrapped at its hyphen in the section type, which TY-12 (`e2e/composition.spec.ts`) refuses as a
 * split word. A no-wrap span changes no character, where a no-break hyphen could be missing from the
 * font. Words without a hyphen are drawn as they are.
 */
export function WholeWords({ text }: { text: string }) {
  if (!/\w-\w/.test(text)) return text
  return text.split(/(\s+)/).map((part, index) =>
    /\w-\w/.test(part) ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed heading, never reordered.
      <span className="whole-word" key={index}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

/**
 * ⚠️ A HEADLINE WITH A VERY LONG WORD SHRINKS TO FIT IT (the buyer library, 2026-11-06), the owner's
 * rule of 2026-09-11 for the home and contact headlines: a slightly smaller headline over a split
 * word. "manufacturing," (14 letters) drew 397px in a 350px column at 390px, and "moisture-wicking",
 * kept whole by `WholeWords`, 518px in a 428px half-row at 1024px (measured in Chromium that day).
 * The words keep the heading's size until the longest word would not fit its own column
 * (`100cqi`, the heading being the container), then shrink just enough. 0.9em a letter is 4% above
 * the widest long word measured (0.865em). Only headings with a word of `FIT_FROM_LETTERS` or more
 * carry it, so every other heading on the site is unchanged. TY-12 (e2e/composition.spec.ts) judges it.
 */
export const FIT_FROM_LETTERS = 11

/** The heading's longest word, as the line breaks see it (a hyphenated word is kept whole). */
export function longestWord(text: string): number {
  return Math.max(0, ...text.split(/\s+/).map((word) => word.length))
}

/**
 * ⚠️ A LETTER IS NOT A UNIT OF WIDTH (C1, 2026-11-06). "MEASUREMENTS" is 12 letters and 11.03em in the
 * section heading's face (0.919em a letter, past the 0.9 above): its two M's are 1.13em each where an
 * I is 0.37em, and TY-12 caught it splitting in three of the tech pack guide's headings. So the count
 * the CSS divides by is the word's real width: each character's advance, measured in Chromium on
 * 2026-11-06 (uppercase Archivo as the headings draw it, tracking included, in em), plus the same 4%,
 * in "0.9em letters". Never fewer than the word's letters, so no heading shrinks less than before.
 */
const ADVANCE_EM: Readonly<Record<string, number>> = {
  A: 0.914,
  B: 0.895,
  C: 0.91,
  D: 0.903,
  E: 0.833,
  F: 0.776,
  G: 0.98,
  H: 0.969,
  I: 0.372,
  J: 0.73,
  K: 0.943,
  L: 0.748,
  M: 1.13,
  N: 0.967,
  O: 0.977,
  P: 0.835,
  Q: 0.977,
  R: 0.908,
  S: 0.846,
  T: 0.836,
  U: 0.951,
  V: 0.895,
  W: 1.185,
  X: 0.92,
  Y: 0.914,
  Z: 0.84,
  '0': 0.773,
  '1': 0.702,
  '2': 0.771,
  '3': 0.775,
  '4': 0.775,
  '5': 0.775,
  '6': 0.777,
  '7': 0.713,
  '8': 0.788,
  '9': 0.777,
  '-': 0.396,
  '’': 0.302,
  "'": 0.292,
  ',': 0.353,
  '.': 0.353,
  ':': 0.347,
  ';': 0.354,
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: the question mark's measured advance, not one over root two
  '?': 0.707,
  '!': 0.361,
  '(': 0.372,
  ')': 0.372,
  '&': 1.008,
  '%': 1.123,
  '/': 0.298,
}

/** A word's width in em, as the headings draw it; a character not measured counts as the widest, W. */
export function wordEm(word: string): number {
  let width = 0
  for (const char of word.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()) {
    width += ADVANCE_EM[char] ?? 1.185
  }
  return width
}

/** The `--fit-letters` a heading's words need: their widest, in 0.9em letters with a 4% margin. */
export function fitLetters(text: string): number {
  return Math.max(
    0,
    ...text
      .split(/\s+/)
      .map((word) => Math.max(word.length, Math.ceil(((wordEm(word) * 1.04) / 0.9) * 100) / 100)),
  )
}

/**
 * " fit-heading" for a heading with a word long enough to need it (`FitWords`), else nothing. A suffix
 * inside the heading's own template literal, so `headlineLeading.test.ts` still reads its classes.
 */
function fitSuffix(text: string): string {
  return longestWord(text) >= FIT_FROM_LETTERS ? ' fit-heading' : ''
}

/** The heading's words inside the span that shrinks them, when it needs to (`fitSuffix`). */
function FitWords({ text, children }: { text: string; children: ReactNode }) {
  if (longestWord(text) < FIT_FROM_LETTERS) return children
  return (
    <span className="fit-words" style={{ '--fit-letters': fitLetters(text) } as CSSProperties}>
      {children}
    </span>
  )
}

/** A heading as an address: lower-case letters and digits, joined by hyphens. */
export function headingId(heading: string): string {
  return heading
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** The id of the Sources heading, on every guide that has one. */
export const SOURCES_ID = 'sources'

/**
 * ⚠️ ONE ID PER SECTION, THE SAME ON THE ENGLISH AND THE RUSSIAN PAGE (the guides audit, 2026-11-24:
 * the median guide is 17 phone screens long, 7 to 20 sections, and no heading had an id, so nothing
 * could link to a part). The id is the ENGLISH heading's words, read from `guides.ts` by the
 * guide's path, so a Russian page's address stays plain letters and a link to a part works in both
 * languages. A guide whose Russian sections do not line up one to one with the English ones gets
 * `part-1`, `part-2`…; two headings with the same words get a number on the second.
 */
export function sectionIds(guide: Guide): string[] {
  let english: Guide | undefined
  try {
    english = guideAt(guide.path)
  } catch {
    english = undefined
  }
  const aligned = english?.sections.length === guide.sections.length
  const seen = new Set<string>([SOURCES_ID])
  return guide.sections.map((_section, index) => {
    const base =
      (aligned ? headingId(english?.sections[index]?.heading ?? '') : '') || `part-${index + 1}`
    let id = base
    for (let n = 2; seen.has(id); n += 1) id = `${base}-${n}`
    seen.add(id)
    return id
  })
}

/** A list's links, each given only to the first item that holds its phrase. */
function linksByItem(items: readonly string[], links: readonly GuideLink[] = []) {
  const given = new Set<GuideLink>()
  return items.map((item) =>
    links.filter((link) => {
      if (given.has(link) || !item.includes(link.phrase)) return false
      given.add(link)
      return true
    }),
  )
}

/** The owner's legal line, in the page's language (`legalLine`, `legalLineRu`). */
function LegalLine({
  checked,
  locale,
  className,
}: {
  checked: string
  locale: Locale
  className: string
}) {
  return <p className={className}>{locale === 'ru' ? legalLineRu(checked) : legalLine(checked)}</p>
}

/**
 * One buyer guide (2026-09-30). Every word comes from `lib/guides.ts`, which the owner
 * approved; this file only lays it out, from pieces the site already has.
 *
 * ⚠️ ONE PRIMARY BUTTON, at the end, in the buyer pages' words (`e2e/copy.spec.ts`, CT-08).
 * A guide is read top to bottom, so the way in comes after the answer, not before it.
 *
 * The closing heading and sentence are the home page's own (its closing ask under №05,
 * `FactsBento.tsx`; №06 until 2026-10-16), so the guides add no claim the site does not
 * already make.
 */
export function Block({
  block,
  cards = [],
  notice = null,
  verifiedSubmission = false,
  locale = 'en',
  whatsappNumber,
}: {
  block: GuideBlock
  /** The live catalogue, so a link to a garment finds its default colour (`GuideAnchor`). */
  cards?: readonly ProductCard[]
  /** A refused template download's message, from the page's address (the download block only). */
  notice?: TemplateNotice | null
  /** True only when the server verified a scoped HMAC submission proof for `?sent=1`. */
  verifiedSubmission?: boolean
  /** The page's language (Russian section, 2026-11-15). */
  locale?: Locale
  /** Live WhatsApp number from CMS site settings, threaded into the template form. */
  whatsappNumber?: string
}) {
  // The home page's eight cards, not a copy (polish D4, the owner's answer Q41).
  if (block.kind === 'orderSteps') return <OrderSteps locale={locale} />
  if (block.kind === 'download')
    return (
      <TemplateDownload
        notice={notice}
        verifiedSubmission={verifiedSubmission}
        template={block.template}
        whatsappNumber={whatsappNumber}
      />
    )
  if (block.kind === 'tool') return <GuideToolBlock tool={block.tool} />
  if (block.kind === 'chart') return <BuyerQuestionsChart />
  // The stitch, seam and print diagrams (owner, 10 Dec 2026), in the page's language.
  if (block.kind === 'diagram') return <GuideDiagramBlock diagram={block.diagram} locale={locale} />
  if (block.kind === 'table') return <GuideTable block={block} cards={cards} locale={locale} />
  if (block.kind === 'text') {
    return (
      <p>
        <LinkedWords text={block.text} links={block.links} cards={cards} locale={locale} />
      </p>
    )
  }
  if (block.kind === 'legal') {
    return <LegalLine checked={block.checked} locale={locale} className="guide-legal" />
  }
  if (block.kind === 'label') return <p className="subhead">{block.text}</p>
  if (block.kind === 'point') {
    return (
      // `guide-point`: a run of these sits two across from 1280px (site.css, owner's "C", 28 Nov 2026).
      <div className="guide-point">
        <h3 className="product-card__name prose__heading">{block.title}</h3>
        <p>{block.text}</p>
      </div>
    )
  }
  const List = block.ordered ? 'ol' : 'ul'
  const itemLinks = linksByItem(block.items, block.links)
  return (
    <List className="prose__list">
      {block.items.map((item, index) => (
        <li key={item}>
          <LinkedWords text={item} links={itemLinks[index]} cards={cards} locale={locale} />
        </li>
      ))}
    </List>
  )
}

/**
 * A table of the guide's own words (polish X22): a caption, a header per column (`scope="col"`)
 * and each row's first cell as its header (`scope="row"`), the markup of W3C WAI's "Tables with
 * two headers" (read 2026-10-05), so a screen reader names the method with every cell.
 *
 * ⚠️ TWO COLUMNS OF SHORT WORDS, SO IT STAYS A TABLE ON A 320px PHONE. No `display` is changed on
 * any table part, which is what has stripped a table's meaning in browsers (Safari until 17, per
 * Adrian Roselli's "Tables, CSS Display Properties, and ARIA", updated 7 Oct 2023), and nothing
 * scrolls sideways. A wider table would need the stacked layout instead (web-guidance
 * "responsive-table", index of 4 September 2026).
 */
function GuideTable({
  block,
  cards = [],
  locale = 'en',
}: {
  block: Extract<GuideBlock, { kind: 'table' }>
  cards?: readonly ProductCard[]
  locale?: Locale
}) {
  const stack = isWideTable(block)
  const table = (
    <table
      className={stack ? 'guide-table guide-table--stack' : 'guide-table'}
      role={stack ? 'table' : undefined}
    >
      <caption className="product-card__name">{block.caption}</caption>
      <thead role={stack ? 'rowgroup' : undefined}>
        <tr role={stack ? 'row' : undefined}>
          {block.columns.map((column) => (
            // A short heading too: with its column as narrow as "600", «Класс» broke to «Клас / с».
            <th
              key={column}
              scope="col"
              role={stack ? 'columnheader' : undefined}
              className={isShortToken(column) ? 'guide-table__token' : undefined}
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role={stack ? 'rowgroup' : undefined}>
        {block.rows.map(([head, ...cells]) => (
          <tr key={head} role={stack ? 'row' : undefined}>
            <th
              scope="row"
              role={stack ? 'rowheader' : undefined}
              className={isShortToken(head) ? 'guide-table__token' : undefined}
            >
              {head}
            </th>
            {cells.map((cell, index) => (
              // In the stacked layout each cell names its column visually via `::before` while
              // explicit ARIA roles preserve programmatic header association.
              // Keyed by its column, which is unique in a row: two cells can hold the same words.
              <td
                key={block.columns[index + 1]}
                role={stack ? 'cell' : undefined}
                data-label={stack ? block.columns[index + 1] : undefined}
              >
                <LinkedWords text={cell} links={block.links} cards={cards} locale={locale} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
  // The stacked layout answers to the table's own width (a container query), not the screen's.
  return stack ? <div className="guide-table-wrap">{table}</div> : table
}

/**
 * A row heading that is one short token, such as a stitch class "600" (10 Dec 2026): under 420px a
 * table cell may break anywhere (site.css, for long standard numbers), and the stitch guide's class
 * column was squeezed until "600" read "60" over "0" on a 320px phone, English and Russian. Such a
 * heading is kept whole (`.guide-table__token`); a longer one still breaks where it must.
 */
export const SHORT_TOKEN_CHARACTERS = 6
export const isShortToken = (text: string | undefined) =>
  !!text && text.length <= SHORT_TOKEN_CHARACTERS && !/\s/.test(text)

/**
 * ⚠️ A WIDE TABLE IS STACKED (the buyer library, 2026-11-06; extended to all 3+ column tables
 * 2026-12-12): three or more columns cramped on phones and triggered mobile dead swipes on the
 * fabrics guide's 3-column GSM table (8 of 9 guide mobile dead swipes in 30-day PostHog telemetry).
 * In a narrow container each row becomes one block: its heading, then each cell under its column's
 * name, the header row hidden, as web-guidance's "responsive-table" lays it out (retrieved
 * 2026-11-06). Two-column tables stay tables at every width.
 */
export function isWideTable(block: Extract<GuideBlock, { kind: 'table' }>): boolean {
  return block.columns.length >= 3
}

/**
 * One of the owner's factory photos under a section's heading (polish X22), in the heading's half
 * of the `.spread` from 900px, which was empty beside the words. That half is `.about`'s half (the
 * same grid and gap, site.css), so the photo asks for `HALF_COLUMN_SIZES`; the files and their
 * widths are `factoryPhotos.ts`'s (`factoryPhotoImage`), as `OrderSteps.tsx` reads them.
 *
 * Always lazy since 2026-11-24 (`GuidePage` below says why): `FactoryFigure`'s default.
 */
function SectionPhoto({ slug, locale }: { slug: string; locale: Locale }) {
  const found = FACTORY_PHOTOS.find((entry) => entry.slug === slug)
  // `guides.test.ts` fails a slug with no photo; drawing nothing is the safe miss in production.
  if (!found) return null
  const photo = locale === 'ru' ? ruPhoto(found) : found
  // Every width the photo has (polish X16 added larger ones for sharp screens), as №01 asks.
  return <FactoryFigure photo={photo} {...factoryPhotoImage(photo)} sizes={HALF_COLUMN_SIZES} />
}

/** One group of links at the end of a page, under its own heading; `why` is drawn under a link. */
function LinkGroup({
  id,
  title,
  level,
  links,
}: {
  id: string
  title: string
  level: 'h2' | 'h3'
  links: readonly { href: string; name: string; why?: string }[]
}) {
  const Heading = level
  return (
    <div className="see-also__group">
      <Heading className="product-card__name" id={id}>
        {title}
      </Heading>
      <ul className="see-also__list">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href}>{link.name}</Link>
            {link.why ? <p className="see-also__why">{link.why}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The reference garments that show this guide's subject (`GuideGarments`, guides.ts; the owner's
 * picks, 2026-10-08): each garment's name linked to its default colour, and under it its type and
 * what its page names. Drawn as the end links are (`.see-also__list`, 44px rows). Plain anchors:
 * the viewer Worker draws garment pages, not Next (`LinkList` in ArticleParts.tsx says why). A
 * garment the catalogue no longer holds is left out; with none left, nothing is drawn.
 */
function GuideGarmentsSection({
  garments,
  cards,
  locale,
}: {
  garments: GuideGarments
  cards: readonly ProductCard[]
  locale: Locale
}) {
  const links = garments.picks.flatMap((pick) => {
    const card = cards.find((entry) => entry.slug === pick.slug)
    if (!card?.defaultColourSlug) return []
    return [
      {
        href: buildViewerPath(
          card.slug,
          card.defaultColourSlug,
          locale === 'ru' ? RU_GARMENT_PATH_PREFIX : GARMENT_PATH_PREFIX,
        ),
        name: card.productName,
        // The garment's own picture beside its name (owner, 2026-11-24: a link shows what is in it).
        image: card.posterUrl ? smallPoster(card.posterUrl, '64px') : null,
        // A Russian guide names the type in Russian (garmentTypes.ru.ts); the garment's name is a brand.
        detail: [
          locale === 'ru' && card.garmentType
            ? (GARMENT_TYPE_RU[card.garmentType] ?? card.garmentType)
            : card.garmentType,
          pick.shows,
        ]
          .filter(Boolean)
          .join(' · '),
      },
    ]
  })
  if (links.length === 0) return null
  return (
    <section className="site-section" data-site-reveal>
      <div className="site-container prose prose--guide spread">
        <h2 className="display display--section">{garments.heading}</h2>
        <div className="spread__body">
          <ul className="see-also__list">
            {links.map((link) => (
              <li key={link.href} className={link.image ? 'see-also__pictured' : undefined}>
                <a href={link.href}>
                  {link.image ? (
                    // Decorative: the link's words name the garment, right beside the picture.
                    // biome-ignore lint/performance/noImgElement: no `sharp` on Workers, so next/image cannot resize (ProductPoster.tsx measures why); Cloudflare resizes these copies, picked by srcSet.
                    <img
                      className="see-also__thumb"
                      src={link.image.src}
                      srcSet={link.image.srcSet}
                      sizes="64px"
                      width={64}
                      height={80}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null}
                  {link.name}
                </a>
                {link.detail ? <p className="see-also__why">{link.detail}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/**
 * The other guides and the buyer pages, in two groups, each under its own heading (polish X22).
 *
 * ⚠️ NOT ONE CLOUD OF CHIPS. The audit of 3 October 2026: "links to other guides and to product
 * families sit together in one cloud of 12 small 'filter' chips under the quote button". The chips
 * were `/products`' filter chips, so they also looked like filters. Now each group is a list of
 * plain links, drawn as "On this page" draws its links on the legal pages (44px rows), side by
 * side from 900px. The headings are words the site already uses for the same pages: "Buyer guides"
 * (the guides' own index) and "What we make" (the home page's №02, and the footer's group of the
 * same four pages). Every link that was a chip is still here.
 *
 * ⚠️ STILL A GROUP OF ITS OWN UNDER "More to read" (polish X2, 2026-10-04). Measured 0px between
 * "Get a free quote" and the first chip, on a phone and a computer, and the two rows read as one.
 * The visible title is also the navigation's name (`e2e/composition.spec.ts` reads it).
 *
 * `guides={false}` leaves the guides out: the index shows every guide as a card already, so the
 * same seven as links was the repetition VA-47 removed (2026-10-02). There the one group left is
 * the navigation itself, named by its own `h2` (the cards above it are `h2`s), with no "More to
 * read" over it: four buyer pages are not reading.
 */
/** How a source's date reads under it: "Read October 8, 2026", "Published August 11, 2026". */
const SOURCE_DATE = { read: 'Read', published: 'Published', updated: 'Updated' } as const

/** The same words in the page's language (Russian section, 2026-11-15); English is SOURCE_DATE's. */
function sourceDate(locale: Locale, kind: GuideSource['kind']): string {
  if (locale !== 'ru') return SOURCE_DATE[kind]
  return {
    read: t(locale, 'Read'),
    published: t(locale, 'Published'),
    updated: t(locale, 'Updated'),
  }[kind]
}

/**
 * The official pages a guide quotes (2026-10-08, the country comparison), each a plain link out
 * with its date under it, so a reader and an AI tool can check every claim. Drawn as the end links
 * are (`.see-also__list`, 44px rows).
 */
function GuideSources({ sources, locale }: { sources: readonly GuideSource[]; locale: Locale }) {
  return (
    <section className="site-section" data-site-reveal>
      <div className="site-container prose prose--guide spread">
        <h2 className="display display--section" id={SOURCES_ID}>
          {t(locale, 'Sources')}
        </h2>
        <div className="spread__body">
          <ol className="see-also__list guide-sources">
            {sources.map((source) => (
              <li key={source.url}>
                {/* WCAG 2.2, 3.1.2 Language of Parts: a cited work's English title on a Russian guide
                    is marked English, so a screen reader reads it in English (the language audit of
                    2026-11-15 found every one unmarked). A title with Cyrillic in it is Russian. */}
                <a
                  href={source.url}
                  rel="noopener"
                  lang={locale === 'ru' && !/[\u0400-\u04FF]/.test(source.name) ? 'en' : undefined}
                >
                  {source.name}
                </a>
                <p className="see-also__why">
                  {sourceDate(locale, source.kind)}{' '}
                  <time dateTime={source.date}>{formatPostDate(source.date, locale)}</time>
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

/**
 * A buyer page as a "Read next" link (`READ_NEXT_PAGE`): its own heading without the trailing
 * comma ("Custom soccer balls,") as the words, its own description as the reason (owner,
 * 2026-11-15: no new words).
 */
function buyerPageAt(path: string | undefined) {
  const page = path ? FAMILY_PAGES.find((entry) => entry.path === path) : undefined
  if (!page) return null
  return { href: page.path, name: page.heading.replace(/,\s*$/, ''), why: page.description }
}

export function GuideLinks({
  current,
  guides = true,
  locale = 'en',
}: {
  current: string
  guides?: boolean
  /** The page's language (Russian section, 2026-11-15): Russian names, English paths. */
  locale?: Locale
}) {
  const ru = locale === 'ru'
  const buyerPages = FAMILY_PAGES.map((page) => {
    if (page.productLine) {
      const entry = (ru ? buyerPageRu : buyerPageAt)(page.path)
      return { href: page.path, name: entry?.name ?? page.heading.replace(/,\s*$/, '') }
    }
    const family = familyOf(page)
    return { href: page.path, name: ru ? familyNameRu(family.name) : family.name }
  })
  if (!guides) {
    return (
      <nav className="see-also" aria-labelledby="what-we-make">
        <LinkGroup
          id="what-we-make"
          title={t(locale, 'What we make')}
          level="h2"
          links={buyerPages}
        />
      </nav>
    )
  }
  // The guide's FAQ topic and the glossary (PLAN.md Task 3.4, shown to the owner 2026-10-07).
  const topic = faqTopicForGuide(current)
  const answers = [
    ...(topic
      ? [{ href: topic, name: ru ? faqTopicTitleRu(topic) : faqTopicAt(topic).title }]
      : []),
    { href: ru ? FAQ_INDEX_PATH : FAQ_INDEX.path, name: t(locale, 'All questions') },
    { href: GLOSSARY_INDEX.path, name: ru ? GLOSSARY_TITLE_RU : GLOSSARY_INDEX.title },
  ]
  /*
   * 2–3 guides to read next, each with its own approved description as the reason (owner,
   * 2026-10-08), where every other guide used to be listed with none. `READ_NEXT` says which.
   */
  const lead = (ru ? buyerPageRu : buyerPageAt)(READ_NEXT_PAGE[current])
  const readNext = [
    ...(lead ? [lead] : []),
    ...(READ_NEXT[current] ?? []).map((path) => {
      const next = ru ? guideAtRu(path) : guideAt(path)
      return { href: next.path, name: next.title, why: next.description }
    }),
    { href: GUIDES_INDEX.path, name: t(locale, 'All guides') },
  ]
  return (
    <nav className="see-also" aria-labelledby="more-to-read">
      <p className="subhead" id="more-to-read">
        {t(locale, 'More to read')}
      </p>
      <div className="see-also__groups">
        <LinkGroup id="read-next" title={t(locale, 'Read next')} level="h3" links={readNext} />
        <LinkGroup
          id="more-families"
          title={t(locale, 'What we make')}
          level="h3"
          links={buyerPages}
        />
        <LinkGroup id="more-answers" title={t(locale, 'Answers')} level="h3" links={answers} />
      </div>
    </nav>
  )
}

/**
 * Minimum number of sections a buyer guide needs before rendering the mid-guide CTA band:
 * at 6 sections, `midGuideAfterIndex` places the band after section 3 (index 2), leaving at least
 * 3 sections before the bottom `SiteClosing` so the two primary buttons never share a viewport
 * slice (`e2e/copy.spec.ts`, CT-08).
 */
export const MID_GUIDE_MIN_SECTIONS = 6

/** 0-based section index after which the mid-guide CTA band renders, or -1 if omitted. */
export function midGuideAfterIndex(sectionCount: number): number {
  return sectionCount >= MID_GUIDE_MIN_SECTIONS ? Math.floor(sectionCount / 2) - 1 : -1
}

/**
 * Maps a buyer guide to its allowlisted `#inquiry-family-<slug>` anchor and matching category
 * landing page (derived from `READ_NEXT_PAGE` and `BUYER_PAGE_FAMILY_SLUGS`). Guides without a
 * commercial buyer page (such as `/guides/how-we-write-our-guides`) fall back to `/contact#inquiry`
 * with no category button.
 */
export function guideClosingContext(
  guidePath: string,
  locale: Locale = 'en',
): { inquiryHref: string; categoryLink: SiteClosingCategoryLink | null } {
  const buyerPath = READ_NEXT_PAGE[guidePath]
  const inquiryHref = contactInquiryHref(buyerPath)
  const page = (locale === 'ru' ? buyerPageRu : buyerPageAt)(buyerPath)
  const categoryLink = page ? { href: page.href, label: page.name } : null
  return { inquiryHref, categoryLink }
}

/**
 * Inline mid-guide conversion band rendered halfway through long buyer guides (6+ sections).
 * Reuses `SiteClosing` so English and Russian copy stay in one source of truth (`ArticleParts.tsx`)
 * and both `Start a conversation` and `Request a sample` (`subjectHref('Samples')`) appear mid-read.
 */
function GuideMidCta({
  locale,
  whatsappHref,
  inquiryHref,
  categoryLink,
}: {
  locale: Locale
  whatsappHref: string
  inquiryHref: string
  categoryLink: SiteClosingCategoryLink | null
}) {
  return (
    <section className="site-section guide-mid-cta" data-site-reveal>
      <div className="site-container">
        <div className="guide-mid-cta__panel">
          <SiteClosing
            locale={locale}
            requestSample
            inquiryHref={inquiryHref}
            categoryLink={categoryLink}
            whatsappHref={whatsappHref}
            whatsappPlace="mid-guide"
          />
        </div>
      </div>
    </section>
  )
}

/** The free template offered by a guide, if any (mirrors `guideTemplateJsonLd`). */
export function guideTemplateId(guide: Guide): TemplateId | null {
  const download = guide.sections
    .flatMap((section) => section.blocks)
    .find((block): block is { kind: 'download'; template: TemplateId } => block.kind === 'download')
  return download ? download.template : null
}

/**
 * Compact Paper & Ink cross-guide template callout rendered on the 26 buyer guides that do not
 * embed a template form directly (`guideTemplateId(guide) === null`). Links to the most relevant
 * workbook's `#template-download` form via `.btn--ghost` so each viewport keeps at most one
 * primary button (`e2e/copy.spec.ts`, CT-08).
 */
function GuideTemplateCallout({ templateId, locale }: { templateId: TemplateId; locale: Locale }) {
  const entry = TEMPLATE_CATALOG[templateId]
  const ru = locale === 'ru'
  const title = ru ? entry.titleRu : entry.title
  const summary = ru ? entry.summaryRu : entry.summary
  return (
    <section className="site-section guide-template-callout" data-site-reveal>
      <div className="site-container">
        <div className="guide-template-callout__panel">
          <div className="guide-template-callout__copy">
            <p className="label">{t(locale, '[ Free template ]')}</p>
            <p className="product-card__name guide-template-callout__title">{title}</p>
            <p className="product-card__desc guide-template-callout__summary">{summary}</p>
          </div>
          <div className="guide-template-callout__action">
            <Link className="btn btn--ghost" href={`${entry.page}#${TEMPLATE_FORM_ID}`}>
              {t(locale, 'Request the free template')}
              <span className="visually-hidden">: {title}</span>
              <span aria-hidden="true"> →</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

/** The interactive calculator or lookup tool offered by a guide, if any (mirrors `guideToolJsonLd`). */
export function guideToolId(guide: Guide): GuideTool | null {
  const toolBlock = guide.sections
    .flatMap((section) => section.blocks)
    .find((block): block is { kind: 'tool'; tool: GuideTool } => block.kind === 'tool')
  return toolBlock ? toolBlock.tool : null
}

/**
 * `cards` is the live catalogue, for the guides that link reference garments or turn one in 3D (the
 * 3D, printing and fabrics guides' routes read it); without it those are simply not drawn.
 */
export function GuidePage({
  guide,
  cards = [],
  notice = null,
  verifiedSubmission = false,
  locale = 'en',
  whatsappNumber,
}: {
  guide: Guide
  cards?: readonly ProductCard[]
  /** A refused template download's message (`templateNotice`), for the guide's template form. */
  notice?: TemplateNotice | null
  /** True only when the server verified a scoped HMAC submission proof for `?sent=1`. */
  verifiedSubmission?: boolean
  /**
   * The page's language (Russian section, 2026-11-15). A Russian page passes its Russian `guide`
   * (same `path`, the English one) and `ru`; the component's own words follow.
   */
  locale?: Locale
  /** Live WhatsApp number from CMS site settings, threaded into the template form. */
  whatsappNumber?: string
}) {
  // A headline with a very long word shrinks to fit it (`FitWords`); read before the markup so the
  // className stays one template literal (`headlineLeading.test.ts` reads it).
  const heroFit = fitSuffix(`${guide.heading} ${guide.headingAccent}`)
  const ids = sectionIds(guide)
  const legalDate = guideLegalDate(guide)
  const howToJsonLd = guideHowToJsonLd(guide, locale)
  const toolJsonLd = guideToolJsonLd(guide, locale)
  const templateJsonLd = guideTemplateJsonLd(guide, locale)
  const templateId = guideTemplateId(guide)
  const recommendedTemplateId = templateId ? null : recommendedTemplateFor(guide.path)
  const toolId = guideToolId(guide)
  const midAfter = midGuideAfterIndex(guide.sections.length)
  const { inquiryHref, categoryLink } = guideClosingContext(guide.path, locale)
  const whatsappHref = buildContextualWhatsAppUrl(
    whatsappNumber ?? DEFAULT_SITE_SETTINGS.whatsappNumber,
    locale,
    { kind: 'guide', title: guide.title },
  )
  // "On this page": every section (plus its embedded calculator anchor, where present), then the
  // sources where the guide has them.
  const parts: PageSection[] = [
    ...guide.sections.flatMap((section, index) => {
      const entry: PageSection = { id: ids[index] ?? '', title: section.heading }
      const toolBlock = section.blocks.find(
        (block): block is { kind: 'tool'; tool: GuideTool } => block.kind === 'tool',
      )
      return toolBlock
        ? [entry, { id: toolBlock.tool, title: toolHeading(toolBlock.tool, locale) }]
        : [entry]
    }),
    ...(guide.sources ? [{ id: SOURCES_ID, title: t(locale, 'Sources') }] : []),
  ]
  return (
    <>
      <JsonLd data={guideBreadcrumbJsonLd(guide, locale)} />
      {/* Who wrote it and when its words last changed, as Article data (findability audit,
          2026-10-08); the same facts as the byline under the lede, from `bylines.ts`. */}
      <JsonLd data={guideArticleJsonLd(guide, locale)} />
      {howToJsonLd ? <JsonLd data={howToJsonLd} /> : null}
      {toolJsonLd ? <JsonLd data={toolJsonLd} /> : null}
      {templateJsonLd ? <JsonLd data={templateJsonLd} /> : null}

      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          {/* The way back to every guide (the guides audit, 2026-11-24): the wide bar has no Guides
              link (its one row fits two, docs/DESIGN.md), so from a guide the list was reachable
              only at the very bottom. The label itself is the link; site.css gives it a 44px row. */}
          <p className="label label--guide">
            <Link className="label__way" href={GUIDES_INDEX.path}>
              {t(locale, '[ Buyer guide ]')}
            </Link>
          </p>
          {/* `hero-guide`: this headline never swaps fonts mid-visit (site.css, 2026-10-01).
              `display--long`: 36-46 characters, so a phone sets it with more air (base.css, VA-45). */}
          <HeadlineFonts locale={locale} />
          <h1 className={`display display--hero display--long hero-guide${heroFit}`}>
            <FitWords text={`${guide.heading} ${guide.headingAccent}`}>
              {guide.heading} <span className="serif-accent">{guide.headingAccent}</span>
            </FitWords>
          </h1>
          {/* The guide's one legal line, directly under its title (owner, 29 Nov 2026; `LEGAL_ADVICE`
              in guides.ts): a section checked on another day keeps its own line below. */}
          {legalDate ? (
            <LegalLine
              checked={legalDate}
              locale={locale}
              className="guide-legal guide-legal--title"
            />
          ) : null}
          {/* The lede and byline, with "On this page" in the half beside them from 900px, which was
              empty; under the byline on a phone (`.guide-intro`, site.css). */}
          <div className="guide-intro">
            <p className="site-lede site-lede--guide">{guide.lede}</p>
            <Byline path={guide.path} reviewed={guide.reviewed} locale={locale} />
            {templateId ? (
              <div className="guide-intro__action">
                <a className="btn btn--ghost" href={`#${TEMPLATE_FORM_ID}`}>
                  {locale === 'ru'
                    ? `Перейти к форме: ${TEMPLATE_NAMES_RU[templateId]}`
                    : `Jump to the free ${TEMPLATE_CATALOG[templateId].name}`}
                  <span aria-hidden="true"> ↓</span>
                </a>
              </div>
            ) : toolId ? (
              <div className="guide-intro__action">
                <a className="btn btn--ghost" href={`#${toolId}`}>
                  {toolJumpLabel(toolId, locale)}
                  <span aria-hidden="true"> ↓</span>
                </a>
              </div>
            ) : null}
            <OnThisPage sections={parts} locale={locale} className="guide-toc" />
          </div>
        </div>
      </section>

      {recommendedTemplateId ? (
        <GuideTemplateCallout templateId={recommendedTemplateId} locale={locale} />
      ) : null}

      {/* Each section's heading on the left and its words on the right from 900px (`.spread`,
          polish D1): the words keep their 50ch measure, and the heading fills the half beside them.
          A section with a photo puts it under its heading, in that half (polish X22); on a phone
          it comes between the heading and the words, as the markup has it. */}
      {guide.sections.map((section, index) => {
        const heading = (
          <h2 className={`display display--section${fitSuffix(section.heading)}`} id={ids[index]}>
            <FitWords text={section.heading}>
              <WholeWords text={section.heading} />
            </FitWords>
          </h2>
        )
        const garments =
          guide.garments?.after === section.heading ? (
            <GuideGarmentsSection garments={guide.garments} cards={cards} locale={locale} />
          ) : null
        const midCta =
          index === midAfter ? (
            <GuideMidCta
              locale={locale}
              whatsappHref={whatsappHref}
              inquiryHref={inquiryHref}
              categoryLink={categoryLink}
            />
          ) : null
        // The section's words, built once for whichever layout draws them below (the photo stage or
        // the spread): the two layouts each typed this map until 29 Nov 2026, when the copied-code
        // check found the pair.
        const blocks = legalBlocksShown(section.blocks, legalDate).map((block) => (
          <Block
            key={blockKey(block)}
            block={block}
            cards={cards}
            notice={notice}
            verifiedSubmission={verifiedSubmission}
            locale={locale}
            whatsappNumber={whatsappNumber}
          />
        ))
        // Under every "On our floor", the floor offered live (owner, 2026-12-10; `FloorCall.tsx`).
        const body = FLOOR_HEADINGS.has(section.heading) ? (
          <>
            {blocks}
            <FloorCall locale={locale} />
          </>
        ) : (
          blocks
        )
        /*
         * A section with a whole photo (the owner's rule of 2026-11-05: a new picture is never cut and
         * is the whole background of its screen): the photo fills the stage and the section's heading
         * and words sit on its ink panel, as the buyer pages draw their order block (`PhotoStage`).
         */
        if (section.stage) {
          return (
            <Fragment key={section.heading}>
              <PhotoStage
                photo={
                  locale === 'ru' ? ruPhoto(wholePhoto(section.stage)) : wholePhoto(section.stage)
                }
              >
                {heading}
                {body}
              </PhotoStage>
              {garments}
              {midCta}
            </Fragment>
          )
        }
        // The order steps are four full-screen cards (D42; the owner chose the guide's to match the
        // home page's, 2026-10-16): the heading in the column, the cards the screen's width under
        // it, as №04 draws them. `guides.test.ts` holds the steps alone in their section.
        if (section.blocks.length === 1 && section.blocks[0]?.kind === 'orderSteps') {
          return (
            <Fragment key={section.heading}>
              {/* The heading rises in, not the section: a stopped card moves with a moved
                  ancestor, so the whole section rising made the first stopped card drift (home
                  page audit, 2026-10-17; as №04's, OrderTimeline.tsx). */}
              <section className="site-section order-section">
                <div className="site-container prose prose--guide" data-site-reveal>
                  {heading}
                </div>
                <OrderSteps locale={locale} />
              </section>
              {garments}
              {midCta}
            </Fragment>
          )
        }
        return (
          <Fragment key={section.heading}>
            <section className="site-section" data-site-reveal>
              <div className="site-container prose prose--guide spread">
                {section.photo ? (
                  <div className="spread__head">
                    {heading}
                    {/* Lazy, every one (2026-11-24): with "On this page" in the hero the first spread
                        starts below the first screen, and an eager photo there took bandwidth from
                        the fonts (GuidePage.test.ts has the measurements). */}
                    <SectionPhoto slug={section.photo} locale={locale} />
                  </div>
                ) : section.live && liveGarmentCard(section.live, cards) ? (
                  // A garment turning in 3D, where a photo would sit (owner, 2026-12-10): its still
                  // is lazy as the photos are, and its 3D waits for the visitor's first movement.
                  <div className="spread__head">
                    {heading}
                    <GuideLiveGarment live={section.live} cards={cards} locale={locale} />
                  </div>
                ) : (
                  heading
                )}
                <div className="spread__body">{body}</div>
              </div>
            </section>
            {garments}
            {midCta}
          </Fragment>
        )
      })}

      {guide.sources ? <GuideSources sources={guide.sources} locale={locale} /> : null}

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <SiteClosing
            locale={locale}
            requestSample
            inquiryHref={inquiryHref}
            categoryLink={categoryLink}
            whatsappHref={whatsappHref}
          />
          <GuideLinks current={guide.path} locale={locale} />
        </div>
      </section>
    </>
  )
}
