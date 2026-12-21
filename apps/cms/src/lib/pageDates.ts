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
const WAVE_1_PRODUCT_LINES = '2026-12-19T08:42:10+05:00'
const WAVE_1_MAIN_MERGE = '2026-12-19T11:49:38+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 15 Dec 2026: added AREA_SERVED_RU in companyFacts.ru.ts for Russian Organization JSON-LD;
  // merged FactsBento booking CTA ExternalContactLink migration (`works-ask`, new tab,
  // SR hint, #769) with mobile touch-accurate 3D zoom copy and interactive Works slab map pin &
  // certification popovers (#780, 2026-12-14T22:14:39+05:00 / RU 2026-12-14T23:05:18+05:00), home
  // meta description aligned with STANDARD_MINIMUM (#741), and WCAG 2.2 SC 3.1.2 language tagging
  // (#773). Measured Asia/Karachi time from `date`.
  // 18 Dec 2026: the plain line and four facts (theme I) and the accent typed as it shows (theme H).
  // 18 Dec 2026, later: the hero lists every width and №03 asks for resized copies (theme F, markup).
  '/': page(
    '2026-12-19T16:19:33+05:00',
    '6384b09d97aa',
    '2026-12-18T01:41:11+05:00',
    '7c2b36aad74c',
  ),
  // 15 Dec 2026: merged hub JSON-LD BreadcrumbList (`HUB_JSONLD_AND_VIDEO_STILLS`, #756,
  // 2026-12-14T16:52:48+05:00) with shared ExternalContactLink hero WhatsApp CTA
  // (`EXTERNAL_CONTACT_HERO`, `place="hero"`, #769, 2026-12-14T18:07:04+05:00), after in-page
  // inquiry CTAs (`INQUIRY_CTAS` / `INQUIRY_CTAS_MERGED`, #732) and WCAG 2.2 SC 3.1.2 language
  // tagging (`LANG_TAGGING`, #773). Measured Asia/Karachi time from `date`. Non-copy
  // `ProductsFilm` removed from the /products fingerprint without moving either date.
  '/products': page(
    '2026-12-20T09:58:00+00:00',
    '82293a539203',
    '2026-12-16T10:27:17+05:00',
    'e687846c09f7',
  ),
  // 15 Dec 2026: merged ExternalContactLink hero WhatsApp CTA (`EXTERNAL_CONTACT_BUYER_MERGED`,
  // 2026-12-14T22:16:41+05:00, #769) with updated EN/RU titles, headings, shared shipping and
  // import-duty FAQs, and accessories FAQs across buyer pages (`NON_ACTIVEWEAR_SEO_FAQS`,
  // 2026-12-15T08:40:27+05:00). Before: `BUYER_PAGE_LINKING_MERGED` (2026-12-14T18:05:44+05:00,
  // #779), `BUYER_PAGE_LINKING` (2026-12-14T08:41:41+05:00), `RU_BUYER_PAGE_LINKING`
  // (2026-12-14T16:19:50+00:00), `INQUIRY_CTAS_MERGED` (2026-12-13T01:12:17+05:00),
  // `MOBILE_CONTACT_ROUTING` / `WHATSAPP_NEW_TAB` / `MINIMUM_SITEWIDE` / `PARSER_FINGERPRINT`.
  // 19 Dec 2026: merged structured specTable on all 12 commercial family & product-line pages
  // (EN & RU) using GuideTable (#977) with wave-1 product-line launch and SiteClosing context (#973).
  '/custom-teamwear-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    '5f1dfeec8c66',
    '2026-12-19T13:38:00+05:00',
    '83d1d356fa9b',
  ),
  '/custom-activewear-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    '652f8233551f',
    '2026-12-19T13:38:00+05:00',
    '045954183059',
  ),
  '/custom-outerwear-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    '8f1e236d7ffc',
    '2026-12-19T08:38:09+05:00',
    '425ed76ba3cb',
  ),
  '/private-label-casual-wear-manufacturer': page(
    '2026-12-19T20:30:08+05:00',
    '1b8fa7d68b34',
    '2026-12-19T13:38:00+05:00',
    'f5cced48a075',
  ),
  '/custom-sports-accessories-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    'ab02455f6d13',
    '2026-12-19T13:38:00+05:00',
    'd3874318c033',
  ),
  '/custom-soccer-ball-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    'dff4583211a8',
    '2026-12-19T08:38:09+05:00',
    'f0bdb2ae3bab',
  ),
  '/custom-football-kit-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    '6d6958808dfb',
    '2026-12-19T08:38:09+05:00',
    '17dfcbe0d45f',
  ),
  '/custom-american-football-uniform-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    '486540f0319a',
    '2026-12-19T14:03:00+05:00',
    'aae8e270a5fd',
  ),
  '/custom-leggings-and-sports-bra-manufacturer': page(
    '2026-12-19T16:19:33+05:00',
    '362f0ff5f3b3',
    '2026-12-19T13:38:00+05:00',
    'c992a3d7bb06',
  ),
  '/custom-hoodie-and-tracksuit-manufacturer': page(
    '2026-12-19T16:39:26+05:00',
    '13214d23e5ff',
    '2026-12-19T13:38:00+05:00',
    '90e7c52b4916',
  ),
  '/custom-sublimation-sportswear-manufacturer': page(
    '2026-12-19T20:30:08+05:00',
    'd98342b7040d',
    '2026-12-19T13:38:00+05:00',
    '8e8a13083b6f',
  ),
  '/low-moq-sportswear-manufacturer': page(
    '2026-12-19T20:30:08+05:00',
    '4d810beca9cf',
    '2026-12-19T13:38:00+05:00',
    '348125d5f5d8',
  ),
  // 2026-12-15: added 4-card Free templates shelf, `[ Free template ]` card tags, and SiteClosing
  // CTA on /guides and /ru/guides (GUIDES_TEMPLATE_SHELF). Before: TEMPLATE_PREVIEWS
  // (2026-12-15T11:29:43+05:00), HUB_JSONLD_AND_VIDEO_STILLS (2026-12-14T16:52:48+05:00),
  // TOP_GUIDES_SNIPPETS (2026-12-14T08:40:37+05:00), GUIDE_HEADLINES_AND_JSONLD
  // (2026-12-12T15:57:21+05:00), RU_GUIDE_HEADLINES (2026-12-12T20:45:35+00:00), MINIMUM_SITEWIDE
  // (2026-12-12T10:21:11+05:00).
  '/guides': page(
    '2026-12-16T15:07:39+05:00',
    '1c65ce9594ba',
    '2026-12-16T15:07:40+05:00',
    'e7005aa3877b',
  ),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8', RU_SEO_TITLES, 'c66339b22ac3'),
  '/community': page('2026-12-16T10:27:16+05:00', 'b0965969760e', RU_AUDIT_POLISH, '6cf71c8a00cc'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page('2026-12-17T23:56:00+05:00', '3b3e4e316303', RU_MINIMUM_SITEWIDE, '6d6062827d07'),
  '/faq': page('2026-12-18T19:37:00-08:00', 'e90384a5b506', RU_TRIM_DESCRIPTIONS, 'fefd6166fc35'),
  '/faq/orders-and-samples': page(
    WAVE_1_MAIN_MERGE,
    '731510cf360d',
    WAVE_1_PRODUCT_LINES,
    '7104c61d0a62',
  ),
  '/faq/quality-and-certifications': page(
    '2026-12-19T16:19:33+05:00',
    '590f4b108ccd',
    '2026-12-19T16:19:33+05:00',
    '02ac01ddfd94',
  ),
  '/faq/shipping-and-importing': page(
    WAVE_1_MAIN_MERGE,
    '3727204e4a09',
    WAVE_1_PRODUCT_LINES,
    '1a7f2fffb14a',
  ),
  '/faq/fabrics-and-printing': page(
    WAVE_1_MAIN_MERGE,
    '1cb3f805c269',
    WAVE_1_PRODUCT_LINES,
    '8f39e1943179',
  ),
  '/faq/working-with-us': page(
    WAVE_1_MAIN_MERGE,
    'bc15d680ff55',
    WAVE_1_PRODUCT_LINES,
    '067f6f57d105',
  ),
  // 15 Dec 2026: added `data-glossary-letter` and `data-glossary-letter-link` attributes to
  // GlossaryPage.tsx so client filtering keeps letter links synchronized with visible matches.
  '/glossary': page(WAVE_1_PRODUCT_LINES, 'e7d9b0793b58', WAVE_1_PRODUCT_LINES, 'ce17595c9406'),
  // 15 Dec 2026: merged non-activewear buyer page links/titles (`NON_ACTIVEWEAR_SEO_FAQS`,
  // 2026-12-15T08:40:27+05:00) with tech pack Excel title/description (`TEMPLATE_PREVIEWS`,
  // 2026-12-15T11:29:43+05:00, #797). Measured Asia/Karachi time from `date`.
  '/journal': page(WAVE_1_PRODUCT_LINES, 'a2b146f822fc', RU_LAUNCH, 'fda027631a9d'),
  // 18 Dec 2026: each card shows its own study's render (`getCaseStudiesWithGarments`, #924);
  // passed allowlisted subject/family inquiry hashes through SiteClosing (#973).
  // 19 Dec 2026: added optional CASE_STUDY_SPECS labels for production specification tables.
  // 20 Dec 2026: switched both index routes from getProductCards() to getProductCardsBySlugs().
  '/case-studies': page(
    '2026-12-20T09:54:00+00:00',
    '7684d5bb6dc2',
    '2026-12-20T09:54:00+00:00',
    '42e24c3f6bed',
  ),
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
  // FilePicker updates (`2026-12-15T15:15:29+05:00`); added FilePicker post-commit focus handoff,
  // polite removal status announcements (`fileRemovedStatus` / `fileRemovedStatusRu`), and
  // centralized `FILE_FIELD_LABEL` / `FILE_FIELD_LABEL_RU`. Measured Asia/Karachi time from `date`.
  // 18 Dec 2026: the accent typed as it shows ("a sketch is enough.", theme H), and the home title in
  // pageDescriptions.ts, which this fingerprint reads whole (theme I).
  // 18 Dec 2026, later: the hero lists every width, 1,440 and 1,600 among them (theme F, markup).
  // 19 Dec 2026: added hidden InquiryAttributionFields inside the contact form (markup).
  // 20 Dec 2026: consolidated split phone code + number into one international #inquiry-phone input
  // with international format guidance in PHONE_FIELD_NOTE / PHONE_FIELD_NOTE_RU.
  '/contact': page(
    '2026-12-20T09:48:33+00:00',
    'b6fd0faaf486',
    '2026-12-20T09:48:33+00:00',
    'b64366aef5e6',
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
    '2026-12-16T10:27:16+05:00',
    '9cdb8b7001ce',
    '2026-12-16T10:27:17+05:00',
    '3f01b9d26520',
  ),
  '/videos/maxfly-360': page(
    '2026-12-16T10:27:16+05:00',
    '57ec98216c46',
    '2026-12-16T10:27:17+05:00',
    '0ce0fbe4c5a9',
  ),
  '/videos/kura-360': page(
    '2026-12-16T10:27:16+05:00',
    '8b0016b82fcb',
    '2026-12-16T10:27:17+05:00',
    '61a0481dab26',
  ),
  '/videos/orbx-360': page(
    '2026-12-16T10:27:16+05:00',
    'aeef1de86a02',
    '2026-12-16T10:27:17+05:00',
    '74dd60af09c1',
  ),
  // 14 Dec 2026: added "or video-call booking link" ("или запись на видеозвонок") to the Google
  // Analytics and Meta Pixel contact_click sentences on /privacy and /ru/privacy (replaces
  // RU_PRIVACY_STITCH, 2026-12-12T13:29:49+05:00).
  '/privacy': page(
    '2026-12-19T21:55:43+05:00',
    'b9fc5f9796fb',
    '2026-12-19T21:51:35+05:00',
    'b5d704f768bf',
  ),
  '/terms': page(SITE_CHECK, '852a77676dab', RU_AUDIT_POLISH, 'b9fbb8667711'),
}

/** The date of a page this registry holds, in the requested language (`en` by default). */
export function pageDateFor(path: string, locale: Locale = 'en'): PageWordStamp | undefined {
  const entry = PAGE_DATES[path]
  if (!entry) return undefined
  return locale === 'ru' ? entry.ru : entry
}
