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
 * (`searchVisibility.ts`).
 */
export type PageDate = {
  /** ISO 8601 with the zone, like a byline's. */
  readonly on: string
  readonly words: string
}

const page = (on: string, words: string): PageDate => ({ on, words })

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
 * The case studies' first garment turns in live 3D over its studio render (owner, 11 Dec 2026). The
 * hub's words did not change, but `CaseStudyPage.tsx`'s source did, and the fingerprint dates that
 * too. The time from `date`. It replaced the date of the studio renders and their approved note
 * (2026-12-10T16:04:01+05:00), whose last use this was.
 */
const CASE_LIVE_3D = '2026-12-11T14:47:04+05:00'

/**
 * The soccer balls' film watch pages, `/videos/<ball>-360` (owner, 11 Dec 2026): the words the owner
 * approved that day, first published at 20:58:24. Laid out film beside words on a computer at
 * 22:30:26 (owner, "Film and text side by side"; the page component's source is in the fingerprint),
 * "The ball" made a small mono label at 23:40:55 (owner, "Smaller label, with space"), and the
 * search descriptions trimmed within 160 characters on 12 Dec 2026.
 * The time from `date` when the page last changed.
 */
const FILM_WATCH = '2026-12-12T15:48:00+05:00'

/**
 * The site-wide minimum (owner, 11-12 Dec 2026): clothing 250 per style as standard with a 50-piece
 * first-order test run, said on these pages; soccer balls and accessories stay at 50, the home page's
 * figure and the footer unchanged. The time from `date`.
 */
const MINIMUM_SITEWIDE = '2026-12-12T10:21:11+05:00'

/**
 * The minimum-order guide's new title and description, "Minimum Order for Private Label Clothing"
 * (owner, 11 Dec 2026, `STANDARD_MINIMUM` in `companyFacts.ts`), on the journal.
 */
const MINIMUM_GUIDE_TITLE = '2026-12-11T09:54:48+05:00'

/**
 * Buyer-page internal linking (2026-12-14): wired all 7 commercial buyer pages across /faq, all 5
 * /faq/* topics, /glossary, and FamilyLanding.tsx's "Other ranges" bar, plus Buyer Library guides
 * on the 5 family buyer pages. Measured `Asia/Karachi` time from `date`. Replaced the last uses of
 * `PARSER_FINGERPRINT` (2026-12-10T15:30:20+05:00) and `MOBILE_CONTACT_ROUTING`
 * (2026-12-13T01:20:00+05:00).
 */
const BUYER_PAGE_LINKING = '2026-12-14T08:41:41+05:00'

/**
 * Guide H1 alignment and apparel-trims search title/description update (2026-12-12): /guides lists
 * the updated apparel-trims description. Measured `Asia/Karachi` time from `date`.
 */
const GUIDE_HEADLINES_AND_JSONLD = '2026-12-12T15:57:21+05:00'

export const PAGE_DATES: Readonly<Record<string, PageDate>> = {
  // 12 Dec 2026: merged HomePage `locale` for `websiteJsonLd(settings, locale)`
  // (2026-12-12T15:56:55+05:00) with mobile sticky contact bar and `/contact` CTA routing
  // (MOBILE_CONTACT_ROUTING); the time `date` printed after the merge. Before:
  // MINIMUM_GUIDE_TITLE (2026-12-11T09:54:48+05:00), the clients' words between №04 and №05 on
  // 10 Dec (15:28:49), the parser-based fingerprint (PARSER_FINGERPRINT, 15:30:20) and the
  // video-call button (HOME_CALL_AND_QUOTES); Meta's domain tag (8 Dec), and the audit fixes of
  // 28 Nov (№02's colour dots change the garment, the shipping map draws its routes with country
  // names, and №03's first frame waits until it is on screen).
  '/': page('2026-12-12T22:56:35+05:00', '5158fb3e2a18'),
  // 13 Dec 2026: merged mobile sticky contact bar closing CTA with ProductsFilm.tsx reduced-motion
  // subscription (#728) and lazy `belowHero` gallery posters (#703); before: 21 Nov 2026
  // (ProductsFilm.tsx play() guard).
  '/products': page('2026-12-13T01:47:18+05:00', '882dfc88fa0d'),
  // 14 Dec 2026: added product-line pages to "Other ranges" and Buyer Library guides on the 5
  // family buyer pages (BUYER_PAGE_LINKING); before: 13 Dec 2026 (MOBILE_CONTACT_ROUTING).
  '/custom-teamwear-manufacturer': page(BUYER_PAGE_LINKING, 'b97cfab9157d'),
  '/custom-activewear-manufacturer': page(BUYER_PAGE_LINKING, '6b3abbca6365'),
  '/custom-outerwear-manufacturer': page(BUYER_PAGE_LINKING, 'c299b89bb0b4'),
  '/private-label-casual-wear-manufacturer': page(BUYER_PAGE_LINKING, '1f6010ef4f20'),
  '/custom-sports-accessories-manufacturer': page(BUYER_PAGE_LINKING, 'c4e9f22a0ee9'),
  '/custom-soccer-ball-manufacturer': page(BUYER_PAGE_LINKING, '3b54089d373b'),
  '/custom-football-kit-manufacturer': page(BUYER_PAGE_LINKING, 'd713d7d7927f'),
  // 2026-12-12: apparel-trims description updated on /guides cards (GUIDE_HEADLINES_AND_JSONLD);
  // before: MINIMUM_SITEWIDE (2026-12-12T10:21:11+05:00).
  '/guides': page(GUIDE_HEADLINES_AND_JSONLD, 'b587234b1587'),
  '/policies': page(EMPTY_SPACE, 'a164ef8730e8'),
  '/community': page(ACCESS_POLISH, '7b171a1b531c'),
  // The new factory photos' downloads (2026-12-09); the relationship sentence of 6 Dec before it.
  '/press': page(MINIMUM_SITEWIDE, 'a3027b60719a'),
  '/faq': page(BUYER_PAGE_LINKING, '3219f77c3d18'),
  '/faq/orders-and-samples': page(BUYER_PAGE_LINKING, '83c526f54df2'),
  '/faq/quality-and-certifications': page(BUYER_PAGE_LINKING, '6a40b5e7b78e'),
  '/faq/shipping-and-importing': page(BUYER_PAGE_LINKING, '36f02e7c44c4'),
  '/faq/fabrics-and-printing': page(BUYER_PAGE_LINKING, '180e2b53bdce'),
  '/faq/working-with-us': page(BUYER_PAGE_LINKING, '0cd5e1cfdf9e'),
  '/glossary': page(BUYER_PAGE_LINKING, '23666a9a3e5e'),
  '/journal': page(MINIMUM_GUIDE_TITLE, '1c7546d216ea'),
  '/case-studies': page(CASE_LIVE_3D, '441049c5437c'),
  // 12 Dec 2026: merged new-tab WhatsApp links with accessible indicators (WHATSAPP_NEW_TAB,
  // 2026-12-12T15:51:55+05:00; prior merge 2026-12-12T21:38:36+05:00) with `data-contact-place`
  // attributes (#683, 2026-12-12T21:43:33+05:00 / 2026-12-12T21:37:53+05:00 /
  // 2026-12-12T15:26:25+05:00), the mobile inquiry top WhatsApp/Email bar and split 3-step guide
  // below the form (#721, 2026-12-12T17:20:42+05:00 / 2026-12-12T15:56:56+05:00), and derived
  // email/phone/non-blank input attributes (#684, 2026-12-12T15:26:53+05:00); the time `date`
  // printed in Asia/Karachi (+05:00). Before: WhatsApp link beside the form's Send button
  // (2026-12-12T12:45:17+05:00), site-wide minimum (MINIMUM_SITEWIDE), the subjects' link ids
  // (SUBJECT_LINKS, 2026-12-10T15:15:55+05:00), then the parser-based fingerprint
  // (PARSER_FINGERPRINT). Before: "What happens next" beside the form (owner,
  // 2026-11-11T09:35:13+00:00), the phone became required (2026-11-10T22:50:33+05:00), the wide
  // AVIF hero (2026-11-04T19:52:09+05:00), and the one phone number (2026-10-26T20:13:15+05:00).
  '/contact': page('2026-12-12T23:17:24+05:00', '79b3471e3210'),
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
  '/videos/kaizen-360': page(FILM_WATCH, '435e59eeffa2'),
  '/videos/maxfly-360': page(FILM_WATCH, 'af9adffce0c6'),
  '/videos/kura-360': page(FILM_WATCH, 'ec1e48103076'),
  '/videos/orbx-360': page(FILM_WATCH, '26db8307734f'),
  '/privacy': page('2026-12-12T14:26:13+05:00', '236ac75772f7'),
  '/terms': page(SITE_CHECK, '852a77676dab'),
}

/** The date of a page this registry holds. */
export function pageDateFor(path: string): PageDate | undefined {
  return PAGE_DATES[path]
}
