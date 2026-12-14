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
 * The minimum-order guide's new title and description, "Minimum Order for Private Label Clothing"
 * (owner, 11 Dec 2026, `STANDARD_MINIMUM` in `companyFacts.ts`), on the journal.
 */
const MINIMUM_GUIDE_TITLE = '2026-12-11T09:54:48+05:00'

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
 * Consolidation of PRs #732–#780 (2026-12-14): combines external contact link unification (#769),
 * hub JSON-LD and video still metadata (#756), and mobile 3D curtain / hero refinements (#780) on
 * top of `origin/main`. Measured `Asia/Karachi` time from `date`. Replaced the last uses of
 * `BUYER_PAGE_LINKING_MERGED` (2026-12-14T18:05:44+05:00) and `TOP_GUIDES_SNIPPETS`
 * (2026-12-14T08:40:37+05:00).
 */
const CONSOLIDATION_732_780 = '2026-12-14T16:06:17+05:00'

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
/**
 * Consolidation of PRs #732–#780 Russian page updates (#756, #769, #780; measured `Asia/Karachi`
 * time from `date`). Replaced the last uses of `RU_PRIVACY_STITCH` (2026-12-12T13:29:49+05:00)
 * and `RU_MINIMUM_METADATA` (2026-12-14T16:18:02+00:00).
 */
const RU_CONSOLIDATION_732_780 = '2026-12-14T16:09:18+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 14 Dec 2026: merged home meta description aligned with STANDARD_MINIMUM (250 MOQ, 50-piece
  // test run) in `pageDescriptions.ts` (2026-12-14T08:40:50+05:00) with WCAG 2.2 SC 3.1.2
  // language tagging (#773, `LANG_TAGGING`, 2026-12-13T19:48:00-08:00); measured Asia/Karachi time
  // after merge (2026-12-14T15:45:55+05:00). Before: HomePage `locale` for
  // `websiteJsonLd(settings, locale)` (2026-12-12T15:56:55+05:00) and mobile sticky contact bar /
  // `/contact` CTA routing (#733, MOBILE_CONTACT_ROUTING, 2026-12-13T01:20:00+05:00; merged
  // 2026-12-12T22:56:35+05:00); MINIMUM_GUIDE_TITLE (2026-12-11T09:54:48+05:00), the clients'
  // words between №04 and №05 on 10 Dec (15:28:49), the parser-based fingerprint
  // (PARSER_FINGERPRINT, 15:30:20) and the video-call button (HOME_CALL_AND_QUOTES); Meta's domain
  // tag (8 Dec), and the audit fixes of 28 Nov (№02's colour dots change the garment, the shipping
  // map draws its routes with country names, and №03's first frame waits until it is on screen).
  '/': page(CONSOLIDATION_732_780, '6134f8b2f77f', RU_CONSOLIDATION_732_780, '5664ea350ffc'),
  // 14 Dec 2026: merged in-page inquiry CTAs (`INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; merged
  // with #703 lazy below-hero product card posters at `INQUIRY_CTAS_MERGED`,
  // 2026-12-13T01:12:17+05:00, and #728/#733 at 2026-12-13T02:28:29+05:00) with WCAG 2.2 SC 3.1.2
  // language tagging (#773, `LANG_TAGGING`, 2026-12-13T19:48:00-08:00). Updated in consolidation
  // (#769 ExternalContactLink, #780 mobile card refinements). Before: 2026-12-14T15:45:43+05:00,
  // 2026-12-13T01:47:54+05:00, and 21 Nov 2026 (ProductsFilm.tsx play() guard,
  // 2026-11-21T17:25:21+05:00).
  '/products': page(
    CONSOLIDATION_732_780,
    '71db4c8393d3',
    RU_CONSOLIDATION_732_780,
    '67eafedaff58',
  ),
  // 14 Dec 2026: merged product-line chips in "Other ranges" and Buyer Library guides on the 5
  // family buyer pages (`BUYER_PAGE_LINKING`, 2026-12-14T08:41:41+05:00) with hero WhatsApp CTA
  // and allowlisted `#inquiry-family-*` inquiry links (#732, `INQUIRY_CTAS_MERGED`,
  // 2026-12-13T01:12:17+05:00) and `<ExternalContactLink>` (#769). Before:
  // `BUYER_PAGE_LINKING_MERGED` / `MOBILE_CONTACT_ROUTING` / `WHATSAPP_NEW_TAB` /
  // `MINIMUM_SITEWIDE` / `PARSER_FINGERPRINT`.
  '/custom-teamwear-manufacturer': page(
    CONSOLIDATION_732_780,
    'fa28ffc825e1',
    RU_BUYER_PAGE_LINKING,
    '4371190eed16',
  ),
  // 14 Dec 2026: merged buyer-page internal linking (`BUYER_PAGE_LINKING_MERGED`) with #759
  // EN/RU activewear Pakistan sourcing headings and duty/shipping FAQs (2026-12-14T18:06:02+05:00;
  // RU updated in #759 commit c915a173, then #779 commit 98f093a9) and `<ExternalContactLink>`
  // (#769).
  '/custom-activewear-manufacturer': page(
    CONSOLIDATION_732_780,
    '8f2789489ed7',
    RU_BUYER_PAGE_LINKING,
    '211d6490cee6',
  ),
  '/custom-outerwear-manufacturer': page(
    CONSOLIDATION_732_780,
    '40a11ca74a2b',
    RU_BUYER_PAGE_LINKING,
    '9733a06209d7',
  ),
  '/private-label-casual-wear-manufacturer': page(
    CONSOLIDATION_732_780,
    '3c52cd83ddde',
    RU_BUYER_PAGE_LINKING,
    '63a4cb34f8ad',
  ),
  '/custom-sports-accessories-manufacturer': page(
    CONSOLIDATION_732_780,
    'df4ebbc4fbc1',
    RU_BUYER_PAGE_LINKING,
    '8fd634643e3c',
  ),
  '/custom-soccer-ball-manufacturer': page(
    CONSOLIDATION_732_780,
    '6136232883f6',
    RU_BUYER_PAGE_LINKING,
    '3a2986d2f32d',
  ),
  '/custom-football-kit-manufacturer': page(
    CONSOLIDATION_732_780,
    '77000bff869d',
    RU_BUYER_PAGE_LINKING,
    '047cd91c40f5',
  ),
  // 2026-12-14: fabric-and-garment-testing, yarn-count-and-denier, and how-soccer-balls-are-made
  // descriptions updated on /guides cards (TOP_GUIDES_SNIPPETS) and guides hub CollectionPage
  // JSON-LD (#756); before: GUIDE_HEADLINES_AND_JSONLD (2026-12-12T15:57:21+05:00),
  // RU_GUIDE_HEADLINES (2026-12-12T20:45:35+00:00), MINIMUM_SITEWIDE (2026-12-12T10:21:11+05:00).
  '/guides': page(CONSOLIDATION_732_780, '77919d086e16', RU_CONSOLIDATION_732_780, '02f77fafa33b'),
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
  '/glossary': page(BUYER_PAGE_LINKING, '23666a9a3e5e', RU_BUYER_PAGE_LINKING, '94a32e760298'),
  '/journal': page(MINIMUM_GUIDE_TITLE, '1c7546d216ea', RU_LAUNCH, 'fda027631a9d'),
  '/case-studies': page(LANG_TAGGING, '60669c892a7f', RU_AUDIT_POLISH, '16b43bb03058'),
  // 14 Dec 2026: merged `pageDescriptions.ts` (included in `/contact`'s fingerprint) aligned with
  // STANDARD_MINIMUM (2026-12-14T08:40:50+05:00; prior merge 2026-12-14T18:05:31+05:00) with shared
  // FieldError live-region slots in ContactPage (#770, WCAG 2.2 SC 4.1.3 / ARIA19,
  // 2026-12-14T18:06:04+05:00; prior 2026-12-14T08:42:50+05:00) and allowlisted `#inquiry-family-*`
  // category context on /contact (#732, `INQUIRY_CTAS_MERGED`, 2026-12-13T01:12:17+05:00;
  // `INQUIRY_CTAS`, 2026-12-12T16:28:47+05:00; prior merges 2026-12-12T23:47:46+05:00,
  // 2026-12-12T21:55:56+05:00, 2026-12-12T17:20:38+05:00); measured Asia/Karachi time from `date`.
  // Before: new-tab WhatsApp links and accessible indicators (#729, `WHATSAPP_NEW_TAB`,
  // 2026-12-12T23:17:24+05:00; prior 2026-12-12T21:38:36+05:00 / 2026-12-12T15:51:55+05:00),
  // `data-contact-place` attributes (#683, 2026-12-12T21:43:33+05:00 / 2026-12-12T21:37:53+05:00 /
  // 2026-12-12T15:26:25+05:00), mobile inquiry top WhatsApp/Email bar and split 3-step guide below
  // the form (#721, 2026-12-12T17:20:42+05:00 / 2026-12-12T15:56:56+05:00), and derived
  // email/phone/non-blank input attributes (#684, 2026-12-12T15:26:53+05:00). Before: WhatsApp
  // link beside the form's Send button (2026-12-12T12:45:17+05:00), site-wide minimum
  // (MINIMUM_SITEWIDE), the subjects' link ids (SUBJECT_LINKS, 2026-12-10T15:15:55+05:00), then
  // the parser-based fingerprint (PARSER_FINGERPRINT). Before: "What happens next" beside the form
  // (owner, 2026-11-11T09:35:13+00:00), the phone became required (2026-11-10T22:50:33+05:00), the
  // wide AVIF hero (2026-11-04T19:52:09+05:00), and the one phone number (2026-10-26T20:13:15+05:00).
  // Russian /contact updated on 14 Dec 2026 (#741, commit 8c96fe9a, pageDescriptions.ru.ts);
  // before: #732 (commit b0e683ab, 2026-12-14T13:04:23+00:00) and RU_SEO_TITLES (2026-12-12T17:55:30+00:00).
  '/contact': page(CONSOLIDATION_732_780, 'c5c12f62c122', RU_CONSOLIDATION_732_780, 'f3e7972202b9'),
  // /privacy: "and where on the page" added to the Google Analytics sentence (owner, 2026-12-12);
  // the time `date` printed after the edit (2026-12-12T14:26:13+05:00). Updated in consolidation
  // (#769 ExternalContactLink). Before: after the post-merge review (owner,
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
    CONSOLIDATION_732_780,
    '9bd859e7941c',
    RU_CONSOLIDATION_732_780,
    '371f6918ff19',
  ),
  '/videos/maxfly-360': page(
    CONSOLIDATION_732_780,
    '48e533b58ad8',
    RU_CONSOLIDATION_732_780,
    '276b24b45d35',
  ),
  '/videos/kura-360': page(
    CONSOLIDATION_732_780,
    '0466801d7a31',
    RU_CONSOLIDATION_732_780,
    '99d725a27a54',
  ),
  '/videos/orbx-360': page(
    CONSOLIDATION_732_780,
    'd25155a49dcf',
    RU_CONSOLIDATION_732_780,
    '58331c3cd2d2',
  ),
  '/privacy': page(CONSOLIDATION_732_780, 'e397e16e20fa', RU_CONSOLIDATION_732_780, 'b4c7e93255ba'),
  '/terms': page(SITE_CHECK, '852a77676dab', RU_AUDIT_POLISH, 'b9fbb8667711'),
}

/** The date of a page this registry holds, in the requested language (`en` by default). */
export function pageDateFor(path: string, locale: Locale = 'en'): PageWordStamp | undefined {
  const entry = PAGE_DATES[path]
  if (!entry) return undefined
  return locale === 'ru' ? entry.ru : entry
}
