import type { Locale } from './locale'

/**
 * When the words of each page WITHOUT a byline last changed: the home page, /products, the buyer
 * pages, the hubs, the FAQ, the glossary, contact and the legal pages (site check of 2026-10-26,
 * claude-seo S-07). The guides, policies, careers, about and factory pages keep theirs in
 * `bylines.ts`, which this copies.
 *
 * WHY. The sitemap gave these 22 pages no `lastmod`, so Google had no signal to fetch them again
 * after a change; it uses the field only when it is "consistently and verifiably accurate"
 * (Google's sitemap guide, updated 2026-07-08, read again 2026-10-26). A date nobody updates is
 * worse than none, so each one is held by a fingerprint of the words it dates.
 *
 * ⚠️ THE DATES ARE MEASURED, NEVER TYPED FROM MEMORY. `words` is the fingerprint `pageDates.test.ts`
 * computes of what the page shows; it fails when the words differ, so they cannot change while the
 * date stands still. When it fails, set `on` to the time of your change and `words` to the
 * fingerprint the failure prints. A page drawn in JSX is fingerprinted from its source with the
 * imports, comments and spaces taken out, so a change to its markup moves the date too: a date a
 * little early to move is the lesser fault, beside one that stays put while the words change.
 * Imports are left out since 27 Oct: where a page takes a component from is not its words.
 *
 * A page that also shows garments or posts (the home page, /products, a buyer page, the Journal,
 * the case studies) is dated by whichever is newer: its words or its newest item
 * (`searchVisibility.ts`). Each entry holds both English (`on`, `words`) and Russian (`ru`)
 * measured timestamps and fingerprints so Russian-only edits advance `/ru/*` dates independently.
 */
export type PageWordStamp = {
  /** ISO 8601 with the zone, like a byline's. */
  readonly on: string
  readonly words: string
}

export type PageDate = PageWordStamp & {
  readonly ru: PageWordStamp
}

const page = (on: string, words: string, ruOn: string, ruWords: string): PageDate => ({
  on,
  words,
  ru: { on: ruOn, words: ruWords },
})

/*
 * Each date is the time the commit that brought the page's present words landed on `main`, found
 * on 2026-10-26 by fingerprinting the page at every earlier `main` commit and keeping the oldest
 * that still matched. (A byline's date is its branch commit's time instead, a few hours earlier
 * for #192; this file follows `main`, where the live page changed.)
 */
/** The site check's words (2026-10-26): titles, em dashes, the factory and contact fixes. */
const SITE_CHECK = '2026-10-26T16:22:42+05:00'

/*
 * 27 Oct: the faster-taps work (#278) changed one line, the `Link` import, in 13 of the files
 * these fingerprints read, and the markup rule moved 17 of these dates to that day. Checked with
 * `git diff` against a7191f72 (the commit before it): no other line of those files changed.
 * Imports are now left out of the fingerprint, and each of the 17 is back on the date its words
 * last changed.
 */

/*
 * 29 Nov 2026 (AI-mistake audit): seven dates outlived their last page when the 28 Nov audit
 * moved those pages to HEROES, EMPTY_SPACE and ACCESS_POLISH — the legal framing of 4 Nov, the
 * buyer library, the price terms, the tech pack, the held guides, the SEO pass and the 83% solar
 * share. Their comments still said pages drew them. Biome had printed each as a warning on every
 * lint run, and warnings never fail CI, so `noUnusedVariables` is an error since then.
 */

/**
 * The guides index in five groups and the policies index's lists in one row (owner, 28 Nov 2026; audit).
 */
const EMPTY_SPACE = '2026-11-28T19:33:57+05:00'
/**
 * The access-and-polish fixes of the audit (28 Nov 2026): Community points to the benefits on
 * Careers instead of repeating them (owner's choice), and each "More" link on the FAQ hub carries its
 * question for a screen reader. The FAQ topic pages share the hub's component file, so they move too.
 */
const ACCESS_POLISH = '2026-11-28T21:31:40+05:00'
/**
 * WCAG 2.2 SC 3.1.2 (Language of Parts, Technique H58): shared language tagging helper applied to
 * English CMS specs, news links, case study facts, and fallback descriptions on Russian routes
 * (2026-12-13). Replaces CASE_LIVE_3D (2026-12-11T14:47:04+05:00) and FILM_WATCH
 * (2026-12-12T15:48:00+05:00), whose last uses moved here.
 */
const LANG_TAGGING = '2026-12-13T19:48:00-08:00'

/**
 * Contextual garment inquiry links on cards, active family headers, and 360° film watch pages
 * (2026-12-15): added active family inquiry links in `FamilyGroup.tsx`, primary contextual
 * sample CTA + `SiteClosing` band on all four `/videos/<ball>-360` routes (EN & RU). Measured
 * `Asia/Karachi` time from `date`.
 */
const CONTEXTUAL_INQUIRY_LINKS = '2026-12-15T18:46:02+05:00'

/**
 * Hub JSON-LD and video still metadata override (2026-12-14), merged with `LANG_TAGGING` and
 * `TOP_GUIDES_SNIPPETS` (2026-12-14T08:40:37+05:00): BreadcrumbList on /products, /contact and
 * /guides, CollectionPage + ItemList on /guides, and dedicated studio still metadata on all four
 * `/videos/<ball>-360` routes. Measured `Asia/Karachi` time from `date`. Replaced
 * `GUIDE_HEADLINES_AND_JSONLD` (2026-12-12T15:57:21+05:00) and `TOP_GUIDES_SNIPPETS`, whose last
 * use was `/guides`.
 */
const HUB_JSONLD_AND_VIDEO_STILLS = '2026-12-14T16:52:48+05:00'

/**
 * Non-activewear buyer pages Pakistan titles, headings, export/duty FAQs, and accessories FAQs
 * (2026-12-15): updated EN/RU titles, headings, shared shipping/import-duty FAQs, and accessories
 * FAQs across buyer pages (and `/journal` which references buyer pages). Measured `Asia/Karachi`
 * time from `date`. Replaced `BUYER_PAGE_LINKING_MERGED` (2026-12-14T18:05:44+05:00) and
 * `MINIMUM_GUIDE_TITLE` (2026-12-11T09:54:48+05:00).
 */
const NON_ACTIVEWEAR_SEO_FAQS = '2026-12-15T08:40:27+05:00'

/**
 * Tech pack Excel title/description and template preview tables reflected on /guides (EN & RU)
 * and /journal (EN) (2026-12-15). Measured `Asia/Karachi` time from `date`. Replaced the last use
 * of `MINIMUM_GUIDE_TITLE` (2026-12-11T09:54:48+05:00), kept here in history.
 */
const TEMPLATE_PREVIEWS = '2026-12-15T11:29:43+05:00'

/**
 * Buyer-page internal linking (2026-12-14): wired all 7 commercial buyer pages across /faq, all 5
 * /faq/* topics, /glossary, and FamilyLanding.tsx's "Other ranges" bar, plus Buyer Library guides
 * on the 5 family buyer pages. Measured `Asia/Karachi` time from `date`. Replaced the last uses of
 * `PARSER_FINGERPRINT` (2026-12-10T15:30:20+05:00), `MINIMUM_SITEWIDE`
 * (2026-12-12T10:21:11+05:00), `INQUIRY_CTAS_MERGED` (2026-12-13T01:12:17+05:00), and
 * `MOBILE_CONTACT_ROUTING` (2026-12-13T01:20:00+05:00).
 */
const BUYER_PAGE_LINKING = '2026-12-14T08:41:41+05:00'

/**
 * Buyer-page internal linking (#779) and ExternalContactLink hero WhatsApp CTA (#769,
 * `EXTERNAL_CONTACT_BUYER_MERGED`, 2026-12-14T22:16:41+05:00) merged with non-activewear buyer
 * pages Pakistan titles, headings, export/duty FAQs, and accessories FAQs
 * (`NON_ACTIVEWEAR_SEO_FAQS`, 2026-12-15T08:40:27+05:00). Measured `Asia/Karachi` time from `date`.
 */
const NON_ACTIVEWEAR_SEO_FAQS_MERGED = '2026-12-15T13:05:54+05:00'
/*
 * Russian section measured commit timestamps (backfilled from git history so every `/ru/*` page
 * carries the exact commit time its Russian copy last changed).
 */
/** Russian section launch (#398, commit 1ca9639e). */
const RU_LAUNCH = '2026-11-15T20:54:09+05:00'
/** 28 Nov look-and-feel audit fixes on Russian pages (#509, commit fb49fd61). */
const RU_AUDIT_POLISH = '2026-11-29T10:06:27+05:00'
/** Site-wide 250-piece minimum / 50-piece first-order test run in Russian copy (#673, commit 022894b4). */
const RU_MINIMUM_SITEWIDE = '2026-12-12T07:01:56+00:00'
/** Trimmed overlong Russian search descriptions (#697, commit 77536005). */
const RU_TRIM_DESCRIPTIONS = '2026-12-12T13:20:48+00:00'
/** Russian B2B search titles and descriptions across six .ru.ts modules (#727, commit 73be17b2). */
const RU_SEO_TITLES = '2026-12-12T17:55:30+00:00'
/** Russian buyer-page internal linking across buyer pages, FAQ topics, and glossary (#779, commit 98f093a9). */
const RU_BUYER_PAGE_LINKING = '2026-12-14T16:19:50+00:00'
export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 15 Dec 2026: merged FactsBento booking CTA ExternalContactLink migration (`works-ask`, new tab,
  // SR hint, #769) with mobile touch-accurate 3D zoom copy and interactive Works slab map pin &
  // certification popovers (#780, 2026-12-14T22:14:39+05:00 / RU 2026-12-14T23:05:18+05:00), home
  // meta description aligned with STANDARD_MINIMUM (#741), and WCAG 2.2 SC 3.1.2 language tagging
  // (#773). Measured Asia/Karachi time from `date`.
  '/': page(
    '2026-12-15T11:35:48+05:00',
    '6134f8b2f77f',
    '2026-12-14T23:05:18+05:00',
    '5664ea350ffc',
  ),
  // 15 Dec 2026: added active family inquiry links in `FamilyGroup.tsx` (`CONTEXTUAL_INQUIRY_LINKS`,
  // 2026-12-15T18:46:02+05:00), after hub JSON-LD BreadcrumbList (`HUB_JSONLD_AND_VIDEO_STILLS`,
  // #756, 2026-12-14T16:52:48+05:00), shared ExternalContactLink hero WhatsApp CTA
  // (`EXTERNAL_CONTACT_HERO`, `place="hero"`, #769, 2026-12-14T18:07:04+05:00), in-page inquiry
  // CTAs (`INQUIRY_CTAS` / `INQUIRY_CTAS_MERGED`, #732) and WCAG 2.2 SC 3.1.2 language tagging
  // (`LANG_TAGGING`, #773). Measured Asia/Karachi time from `date`. Non-copy `ProductsFilm`
  // removed from the /products fingerprint without moving either date.
  '/products': page(
    CONTEXTUAL_INQUIRY_LINKS,
    'd50da9641226',
    HUB_JSONLD_AND_VIDEO_STILLS,
    '4bd0d014940a',
  ),
  // 15 Dec 2026: merged ExternalContactLink hero WhatsApp CTA (`EXTERNAL_CONTACT_BUYER_MERGED`,
  // 2026-12-14T22:16:41+05:00, #769) with updated EN/RU titles, headings, shared shipping and
  // import-duty FAQs, and accessories FAQs across buyer pages (`NON_ACTIVEWEAR_SEO_FAQS`,
  // 2026-12-15T08:40:27+05:00). Before: `BUYER_PAGE_LINKING_MERGED` (2026-12-14T18:05:44+05:00,
  // #779), `BUYER_PAGE_LINKING` (2026-12-14T08:41:41+05:00), `RU_BUYER_PAGE_LINKING`
  // (2026-12-14T16:19:50+00:00), `INQUIRY_CTAS_MERGED` (2026-12-13T01:12:17+05:00),
  // `MOBILE_CONTACT_ROUTING` / `WHATSAPP_NEW_TAB` / `MINIMUM_SITEWIDE` / `PARSER_FINGERPRINT`.
  '/custom-teamwear-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    '7e02efc19c83',
    NON_ACTIVEWEAR_SEO_FAQS,
    'ccaabadb2e29',
  ),
  // 15 Dec 2026: merged ExternalContactLink hero WhatsApp CTA (`EXTERNAL_CONTACT_BUYER_MERGED`,
  // #769) with shared shipping and import-duty FAQs (`NON_ACTIVEWEAR_SEO_FAQS`). Before: merged
  // buyer-page internal linking (`BUYER_PAGE_LINKING_MERGED`, #779) with #759 EN/RU activewear
  // Pakistan sourcing headings and duty/shipping FAQs (2026-12-14T19:35:16+05:00; RU updated in
  // #759 commit c915a173, then #779 commit 98f093a9).
  '/custom-activewear-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    'd744d9d62cdb',
    NON_ACTIVEWEAR_SEO_FAQS,
    '690c583de620',
  ),
  '/custom-outerwear-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    '744bfbe70eb0',
    NON_ACTIVEWEAR_SEO_FAQS,
    '24450e39217e',
  ),
  '/private-label-casual-wear-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    'c4d3f5fc8c14',
    NON_ACTIVEWEAR_SEO_FAQS,
    '57544659f50e',
  ),
  '/custom-sports-accessories-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    '09c90b182418',
    NON_ACTIVEWEAR_SEO_FAQS,
    '6a03a01f7663',
  ),
  '/custom-soccer-ball-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    '488a5352bc9e',
    NON_ACTIVEWEAR_SEO_FAQS,
    '43184fe70279',
  ),
  '/custom-football-kit-manufacturer': page(
    NON_ACTIVEWEAR_SEO_FAQS_MERGED,
    'f59f9f7f1d67',
    NON_ACTIVEWEAR_SEO_FAQS,
    '9c59894d60af',
  ),
  // 2026-12-15: updated /guides/tech-pack-template title and description to name Excel on /guides
  // cards (EN & RU, TEMPLATE_PREVIEWS). Before: HUB_JSONLD_AND_VIDEO_STILLS
  // (2026-12-14T16:52:48+05:00), TOP_GUIDES_SNIPPETS (2026-12-14T08:40:37+05:00),
  // GUIDE_HEADLINES_AND_JSONLD (2026-12-12T15:57:21+05:00), RU_GUIDE_HEADLINES
  // (2026-12-12T20:45:35+00:00), MINIMUM_SITEWIDE (2026-12-12T10:21:11+05:00).
  '/guides': page(TEMPLATE_PREVIEWS, 'e7d881583d46', TEMPLATE_PREVIEWS, 'ebb7e36adba1'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8', RU_SEO_TITLES, 'c66339b22ac3'),
  '/community': page(ACCESS_POLISH, '7b171a1b531c', RU_AUDIT_POLISH, '6cf71c8a00cc'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(LANG_TAGGING, 'defc8ebd922c', RU_MINIMUM_SITEWIDE, '6d6062827d07'),
  '/faq': page(BUYER_PAGE_LINKING, '3219f77c3d18', RU_TRIM_DESCRIPTIONS, 'fefd6166fc35'),
  '/faq/orders-and-samples': page(
    BUYER_PAGE_LINKING,
    '83c526f54df2',
    RU_BUYER_PAGE_LINKING,
    '6729291a14f2',
  ),
  '/faq/quality-and-certifications': page(
    BUYER_PAGE_LINKING,
    '6a40b5e7b78e',
    RU_BUYER_PAGE_LINKING,
    '6e0484614bdd',
  ),
  '/faq/shipping-and-importing': page(
    BUYER_PAGE_LINKING,
    '36f02e7c44c4',
    RU_BUYER_PAGE_LINKING,
    'fa86bf3c7e42',
  ),
  '/faq/fabrics-and-printing': page(
    BUYER_PAGE_LINKING,
    '180e2b53bdce',
    RU_BUYER_PAGE_LINKING,
    'bd9a15044ee9',
  ),
  '/faq/working-with-us': page(
    BUYER_PAGE_LINKING,
    '0cd5e1cfdf9e',
    RU_BUYER_PAGE_LINKING,
    '3261d6a2bd21',
  ),
  // 15 Dec 2026: added `data-glossary-letter` and `data-glossary-letter-link` attributes to
  // GlossaryPage.tsx so client filtering keeps letter links synchronized with visible matches.
  '/glossary': page(
    '2026-12-15T06:04:00-08:00',
    'db14aa971487',
    RU_BUYER_PAGE_LINKING,
    '94a32e760298',
  ),
  // 15 Dec 2026: merged non-activewear buyer page links/titles (`NON_ACTIVEWEAR_SEO_FAQS`,
  // 2026-12-15T08:40:27+05:00) with tech pack Excel title/description (`TEMPLATE_PREVIEWS`,
  // 2026-12-15T11:29:43+05:00, #797). Measured Asia/Karachi time from `date`.
  '/journal': page('2026-12-15T15:36:09+05:00', '111637677136', RU_LAUNCH, 'fda027631a9d'),
  '/case-studies': page(LANG_TAGGING, '60669c892a7f', RU_AUDIT_POLISH, '16b43bb03058'),
  // 14 Dec 2026: merged BreadcrumbList (`HUB_JSONLD_AND_VIDEO_STILLS`, 2026-12-14T16:52:48+05:00)
  // with Russian /contact garment banner colour framing and FilePicker "Файлы" label
  // (2026-12-14T21:15:00-08:00), `pageDescriptions.ts` aligned with STANDARD_MINIMUM (#741,
  // 2026-12-14T08:40:50+05:00; prior merges 2026-12-14T18:05:31+05:00, 2026-12-14T19:53:31+05:00),
  // shared FieldError live-region slots in ContactPage (#770, WCAG 2.2 SC 4.1.3 / ARIA19,
  // 2026-12-14T18:06:04+05:00; prior 2026-12-14T08:42:50+05:00), and allowlisted `#inquiry-family-*`
  // category context on /contact (#732, `INQUIRY_CTAS_MERGED`, 2026-12-13T01:12:17+05:00);
  // measured Asia/Karachi time from `date`. Before: new-tab WhatsApp links (#729),
  // `data-contact-place` (#683), mobile inquiry top bar (#721), derived input attributes (#684),
  // WhatsApp link beside Send, MINIMUM_SITEWIDE, SUBJECT_LINKS, PARSER_FINGERPRINT,
  // "What happens next", required phone, wide AVIF hero, and one phone number.
  // Russian /contact updated on 14 Dec 2026 (merged BreadcrumbList with localized garment banner
  // colour framing and FilePicker "Файлы" label); before: #741 (commit 8c96fe9a,
  // pageDescriptions.ru.ts), #732 (commit b0e683ab, 2026-12-14T13:04:23+00:00), and RU_SEO_TITLES
  // (2026-12-12T17:55:30+00:00).
  // 15 Dec 2026: merged quiet Turnstile verification status copy (`VERIFYING_STATUS` /
  // `VERIFYING_STATUS_RU`) in `inquiryForm.ts` and `inquiryForm.ru.ts` with main's ContactPage and
  // FilePicker updates; measured Asia/Karachi time from `date`.
  '/contact': page(
    '2026-12-15T15:15:29+05:00',
    'af2f5fdff9b3',
    '2026-12-15T15:15:29+05:00',
    'a7a15f1fae6b',
  ),
  // /privacy: "and where on the page" added to the Google Analytics sentence (owner, 2026-12-12);
  // the time `date` printed after the edit. Before: after the post-merge review (owner,
  // 2026-12-12T12:40:45+05:00), "a Google tool" at Stitch Loop's first mention, Cloudflare's request
  // log beside Sentry in "Where it goes", and a retention line; the three sentences naming Stitch
  // Loop, the Google tool that can read what PostHog, Sentry and Cloudflare keep (owner's wording,
  // 2026-12-12T11:39:35+05:00); a free template is a request the owner decides (owner,
  // 2026-12-11T09:21:14+05:00), its section corrected after the review passes the same day (the
  // updates paragraph, "we" decide, Resend's second job); the template paragraph naming all four free
  // templates (2026-12-10T20:33:18+05:00), Meta's two cookies named, `_fbp` and `_fbc`
  // (2026-12-09T17:02:32+05:00), the Global Privacy Control sentence (#616, 2026-12-09T13:37:54+05:00; its
  // fingerprint moved again that day for a non-breaking space, the same words, so the date stayed),
  // the Meta Pixel named (#603, 2026-12-09T09:03:27+05:00), Sentry and the IP address (#530,
  // 2026-11-30T15:44:59+05:00), Ahrefs (#491), the language note (#413) and Turnstile (#376).
  '/videos/kaizen-360': page(
    CONTEXTUAL_INQUIRY_LINKS,
    '12a56d68cc0d',
    CONTEXTUAL_INQUIRY_LINKS,
    'b460d8bfe2af',
  ),
  '/videos/maxfly-360': page(
    CONTEXTUAL_INQUIRY_LINKS,
    'ffbfe97b628f',
    CONTEXTUAL_INQUIRY_LINKS,
    '83b83ae68726',
  ),
  '/videos/kura-360': page(
    CONTEXTUAL_INQUIRY_LINKS,
    'dbe142a17684',
    CONTEXTUAL_INQUIRY_LINKS,
    '8506958a3233',
  ),
  '/videos/orbx-360': page(
    CONTEXTUAL_INQUIRY_LINKS,
    '9ec39c310a90',
    CONTEXTUAL_INQUIRY_LINKS,
    '33f3c5d683d2',
  ),
  // 14 Dec 2026: added "or video-call booking link" ("или запись на видеозвонок") to the Google
  // Analytics and Meta Pixel contact_click sentences on /privacy and /ru/privacy (replaces
  // RU_PRIVACY_STITCH, 2026-12-12T13:29:49+05:00).
  '/privacy': page(
    '2026-12-14T08:42:37+05:00',
    'e397e16e20fa',
    '2026-12-14T08:42:37+05:00',
    'b4c7e93255ba',
  ),
  '/terms': page(SITE_CHECK, '852a77676dab', RU_AUDIT_POLISH, 'b9fbb8667711'),
}

/** The date of a page this registry holds, in the requested language (`en` by default). */
export function pageDateFor(path: string, locale: Locale = 'en'): PageWordStamp | undefined {
  const entry = PAGE_DATES[path]
  if (!entry) return undefined
  return locale === 'ru' ? entry.ru : entry
}
