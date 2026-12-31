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
/**
 * 22 Dec 2026: each of these pages gained a `WebPage` node (and the product lines a `Service` one) in
 * its structured data. Google counts that as a change; no visible word moved.
 */
const GOOGLE_DETAILS = '2026-12-22T22:05:42+05:00'

/** 31 Dec 2026: the factory map holds its name at large text; no word moved. */
const LARGE_TEXT_MAP = '2026-12-31T14:43:59+05:00'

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

/**
 * The Russian home page's category words, the collection data on /products, the case studies' link
 * to a post, and the chosen garments in /contact's email links (24 Dec 2026). The English home page
 * changed in markup alone, so it keeps its date.
 */
const STITCH_TEN = '2026-12-24T10:31:25+05:00'
/** The AI-made inspector left the site for a real photo (owner, 24 Dec 2026): bylines.ts has the same. */
const REAL_INSPECTION_PHOTO = '2026-12-24T15:07:20+05:00'
/** Their Russian twins. */
const RU_STITCH_TEN = '2026-12-24T10:32:11+05:00'

/** The five soccer balls: new files, colour names and texts, and TORO (owner, 24 and 25 Dec 2026). */
const BALLS = '2026-12-25T08:59:51+05:00'

/** Published case-study links added to five commercial buyer pages (owner, 29 Dec 2026). */
const BUYER_CASE_STUDIES = '2026-12-29T12:46:10+05:00'

/** "In Sialkot" left the home title, English and Russian (owner, 31 Dec 2026); the time `date` printed. */
const SHORTER_HOME_TITLE = '2026-12-31T11:02:07+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 15 Dec 2026: added AREA_SERVED_RU in companyFacts.ru.ts for Russian Organization JSON-LD;
  // merged FactsBento booking CTA ExternalContactLink migration (`works-ask`, new tab,
  // SR hint, #769) with mobile touch-accurate 3D zoom copy and interactive Works slab map pin &
  // certification popovers (#780, 2026-12-14T22:14:39+05:00 / RU 2026-12-14T23:05:18+05:00), home
  // meta description aligned with STANDARD_MINIMUM (#741), and WCAG 2.2 SC 3.1.2 language tagging
  // (#773). Measured Asia/Karachi time from `date`.
  // 18 Dec 2026: the plain line and four facts (theme I) and the accent typed as it shows (theme H).
  // 18 Dec 2026, later: the hero lists every width and №03 asks for resized copies (theme F, markup).
  // 24 Dec 2026: Pinterest's tag in the <head>, and three more profiles for Google; no visible copy.
  // 24 Dec 2026, later: a real photo on the "Approval" step in place of an AI-made one.
  // 25 Dec 2026: №03's garment facts are in Russian on the Russian page; the English one keeps its words.
  // 31 Dec 2026: a shorter home title, in both languages.
  // The same day: the map's pin carries its place for large text too (markup only).
  '/': page(LARGE_TEXT_MAP, '9df799c2d169', SHORTER_HOME_TITLE, '11c337d2da33'),
  // 15 Dec 2026: merged hub JSON-LD BreadcrumbList (`HUB_JSONLD_AND_VIDEO_STILLS`, #756,
  // 2026-12-14T16:52:48+05:00) with shared ExternalContactLink hero WhatsApp CTA
  // (`EXTERNAL_CONTACT_HERO`, `place="hero"`, #769, 2026-12-14T18:07:04+05:00), after in-page
  // inquiry CTAs (`INQUIRY_CTAS` / `INQUIRY_CTAS_MERGED`, #732) and WCAG 2.2 SC 3.1.2 language
  // tagging (`LANG_TAGGING`, #773). Measured Asia/Karachi time from `date`. Non-copy
  // `ProductsFilm` removed from the /products fingerprint without moving either date.
  // 23 Dec 2026: the cards' "Add to quote" and the "Request a quote" button (owner), then the words
  // on a full list.
  '/products': page(STITCH_TEN, '45e502c21ef4', RU_STITCH_TEN, 'f3feac2fc8f2'),
  // 15 Dec 2026: merged ExternalContactLink hero WhatsApp CTA (`EXTERNAL_CONTACT_BUYER_MERGED`,
  // 2026-12-14T22:16:41+05:00, #769) with updated EN/RU titles, headings, shared shipping and
  // import-duty FAQs, and accessories FAQs across buyer pages (`NON_ACTIVEWEAR_SEO_FAQS`,
  // 2026-12-15T08:40:27+05:00). Before: `BUYER_PAGE_LINKING_MERGED` (2026-12-14T18:05:44+05:00,
  // #779), `BUYER_PAGE_LINKING` (2026-12-14T08:41:41+05:00), `RU_BUYER_PAGE_LINKING`
  // (2026-12-14T16:19:50+00:00), `INQUIRY_CTAS_MERGED` (2026-12-13T01:12:17+05:00),
  // `MOBILE_CONTACT_ROUTING` / `WHATSAPP_NEW_TAB` / `MINIMUM_SITEWIDE` / `PARSER_FINGERPRINT`.
  // 19 Dec 2026: merged structured specTable on all 12 commercial family & product-line pages
  // (EN & RU) using GuideTable (#977) with wave-1 product-line launch and SiteClosing context (#973).
  // 30 Dec 2026: the rule for which garments stand on a page moved to `garmentsOn` (familyPages.ts). No word
  // changed, so all 12 fingerprints moved and no date did.
  '/custom-teamwear-manufacturer': page(
    BUYER_CASE_STUDIES,
    '611681ce3fd1',
    BUYER_CASE_STUDIES,
    'd1fca9286033',
  ),
  '/custom-activewear-manufacturer': page(
    BUYER_CASE_STUDIES,
    '788ec8fa8a47',
    BUYER_CASE_STUDIES,
    '5caf3c87d8af',
  ),
  '/custom-outerwear-manufacturer': page(
    BUYER_CASE_STUDIES,
    '944248515985',
    BUYER_CASE_STUDIES,
    'bdc5b6b998b8',
  ),
  '/private-label-casual-wear-manufacturer': page(
    BUYER_CASE_STUDIES,
    '68624a718355',
    BUYER_CASE_STUDIES,
    '4c779107ea53',
  ),
  '/custom-sports-accessories-manufacturer': page(BALLS, '789ab72dc5fa', BALLS, '736b27ee43f9'),
  '/custom-soccer-ball-manufacturer': page(BALLS, 'e158e10fc383', BALLS, '55381fb5525e'),
  '/custom-football-kit-manufacturer': page(
    GOOGLE_DETAILS,
    '2ad8846660b8',
    '2026-12-19T08:38:09+05:00',
    '17dfcbe0d45f',
  ),
  '/custom-american-football-uniform-manufacturer': page(
    GOOGLE_DETAILS,
    '23f58fac429e',
    '2026-12-19T14:03:00+05:00',
    'aae8e270a5fd',
  ),
  '/custom-leggings-and-sports-bra-manufacturer': page(
    GOOGLE_DETAILS,
    '2a7f0036cfaa',
    '2026-12-19T13:38:00+05:00',
    'c992a3d7bb06',
  ),
  '/custom-hoodie-and-tracksuit-manufacturer': page(
    BUYER_CASE_STUDIES,
    '2863a6a4f8d2',
    BUYER_CASE_STUDIES,
    '657ce59862bd',
  ),
  '/custom-sublimation-sportswear-manufacturer': page(
    GOOGLE_DETAILS,
    '9ca35a221b11',
    '2026-12-19T13:38:00+05:00',
    '8e8a13083b6f',
  ),
  '/low-moq-sportswear-manufacturer': page(BALLS, 'd6fdaac5d560', BALLS, 'ffea5cd6c782'),
  // 2026-12-15: added 4-card Free templates shelf, `[ Free template ]` card tags, and SiteClosing
  // CTA on /guides and /ru/guides (GUIDES_TEMPLATE_SHELF). Before: TEMPLATE_PREVIEWS
  // (2026-12-15T11:29:43+05:00), HUB_JSONLD_AND_VIDEO_STILLS (2026-12-14T16:52:48+05:00),
  // TOP_GUIDES_SNIPPETS (2026-12-14T08:40:37+05:00), GUIDE_HEADLINES_AND_JSONLD
  // (2026-12-12T15:57:21+05:00), RU_GUIDE_HEADLINES (2026-12-12T20:45:35+00:00), MINIMUM_SITEWIDE
  // (2026-12-12T10:21:11+05:00).
  // 29 Dec 2026: tightened English descriptions on /guides/fabric-and-garment-testing and
  // /guides/clothing-labels (owner approved, Search Console review).
  '/guides': page(
    '2026-12-29T11:06:52+05:00',
    '1718414f4695',
    '2026-12-16T15:07:40+05:00',
    'e7005aa3877b',
  ),
  '/policies': page(GOOGLE_DETAILS, '11a34e31f4f8', RU_SEO_TITLES, 'c66339b22ac3'),
  '/community': page(GOOGLE_DETAILS, '3121d008d350', RU_AUDIT_POLISH, '6cf71c8a00cc'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(REAL_INSPECTION_PHOTO, '80279b8ee330', RU_MINIMUM_SITEWIDE, '6d6062827d07'),
  '/faq': page(GOOGLE_DETAILS, 'cf00fa6aaad4', RU_TRIM_DESCRIPTIONS, 'fefd6166fc35'),
  '/faq/orders-and-samples': page(
    GOOGLE_DETAILS,
    '1cf7fff3b43c',
    WAVE_1_PRODUCT_LINES,
    '7104c61d0a62',
  ),
  '/faq/quality-and-certifications': page(
    GOOGLE_DETAILS,
    'b923bfb6c4cd',
    '2026-12-19T16:19:33+05:00',
    '02ac01ddfd94',
  ),
  '/faq/shipping-and-importing': page(
    GOOGLE_DETAILS,
    '4f9d03bef7dd',
    WAVE_1_PRODUCT_LINES,
    '1a7f2fffb14a',
  ),
  '/faq/fabrics-and-printing': page(
    GOOGLE_DETAILS,
    '2cc17f7caeae',
    WAVE_1_PRODUCT_LINES,
    '8f39e1943179',
  ),
  '/faq/working-with-us': page(
    GOOGLE_DETAILS,
    '2b5daf651441',
    WAVE_1_PRODUCT_LINES,
    '067f6f57d105',
  ),
  // 15 Dec 2026: added `data-glossary-letter` and `data-glossary-letter-link` attributes to
  // GlossaryPage.tsx so client filtering keeps letter links synchronized with visible matches.
  // 23 Dec 2026: the "OEM and ODM" entry, EN and RU (owner).
  '/glossary': page(
    '2026-12-23T09:20:45+05:00',
    '240091cea81e',
    '2026-12-23T09:20:45+05:00',
    '56419f43fefc',
  ),
  // 15 Dec 2026: merged non-activewear buyer page links/titles (`NON_ACTIVEWEAR_SEO_FAQS`,
  // 2026-12-15T08:40:27+05:00) with tech pack Excel title/description (`TEMPLATE_PREVIEWS`,
  // 2026-12-15T11:29:43+05:00, #797). Measured Asia/Karachi time from `date`.
  // 20 Dec 2026: added Russian summary teasers for published editorial cards on /ru/journal.
  // 23 Dec 2026: the cards' pictures say their words are English on the Russian hub (markup only).
  '/journal': page('2026-12-23T12:52:28+05:00', '69a11c71c8a5', RU_LAUNCH, 'fda027631a9d'),
  // 18 Dec 2026: each card shows its own study's render (`getCaseStudiesWithGarments`, #924);
  // passed allowlisted subject/family inquiry hashes through SiteClosing (#973).
  // 19 Dec 2026: added optional CASE_STUDY_SPECS labels for production specification tables.
  // 20 Dec 2026: added Russian summary teasers and localized render note on /ru/case-studies.
  // 23 Dec 2026: the cards' pictures say their words are English on the Russian hub (markup only).
  // 30 Dec 2026: a guide's card is in Russian on the Russian hub (markup only).
  '/case-studies': page('2026-12-30T15:39:38+05:00', '2f599c47e849', RU_STITCH_TEN, '028aa0bc32dd'),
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
  // 23 Dec 2026: the Russian page's garment search got Russian words (data, nothing shown): date kept.
  // 25 Dec 2026: the form's two "it did not go through" messages no longer speak of files to a buyer who
  // sent none (owner, D67); the times `date` printed after each edit.
  '/contact': page(
    '2026-12-25T00:50:17+05:00',
    // 25 Dec 2026: the quote search knows types and families; no visible word changed.
    // 31 Dec 2026: the home title beside this page's description changed; nothing here: dates kept.
    'de4f868a70dc',
    '2026-12-25T00:50:53+05:00',
    '7b9822df36e0',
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
  '/videos/kaizen-360': page(BALLS, '90d2f2575fb5', BALLS, '38e2af962534'),
  '/videos/maxfly-360': page(BALLS, '2ba3653b2db8', BALLS, 'aafd7c845451'),
  '/videos/kura-360': page(BALLS, '638da88b585a', BALLS, 'b37322e5c9b1'),
  '/videos/orbx-360': page(BALLS, '60f6442ecfc5', BALLS, '3e9bb12d2fd8'),
  '/videos/toro-360': page(BALLS, '237f59cf28a2', BALLS, '257752aa5d31'),
  // 14 Dec 2026: added "or video-call booking link" ("или запись на видеозвонок") to the Google
  // Analytics and Meta Pixel contact_click sentences on /privacy and /ru/privacy (replaces
  // RU_PRIVACY_STITCH, 2026-12-12T13:29:49+05:00). 22 Dec 2026: the Google Analytics sentence names the
  // garment page's two events, 3D and Ask (owner, word for word that day). 24 Dec 2026: an inquiry can
  // carry the page before the contact page (owner, word for word that day).
  '/privacy': page(
    '2026-12-24T10:46:18+05:00',
    '0adb0df263a6',
    '2026-12-24T10:46:19+05:00',
    'f64afe108f4c',
  ),
  '/terms': page(SITE_CHECK, '852a77676dab', RU_AUDIT_POLISH, 'b9fbb8667711'),
}

/** The date of a page this registry holds, in the requested language (`en` by default). */
export function pageDateFor(path: string, locale: Locale = 'en'): PageWordStamp | undefined {
  const entry = PAGE_DATES[path]
  if (!entry) return undefined
  return locale === 'ru' ? entry.ru : entry
}
