import { FACTS, STANDARD_MINIMUM, WHAT_WE_ARE } from './companyFacts'

const FIRST_ORDER_MINIMUM =
  FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''

/**
 * The search descriptions of the marketing site's own pages.
 *
 * ⚠️ WORDED BY THE OWNER, 2026-09-16, chosen from options. Do not rephrase without asking.
 * The home text was chosen as "the first option, but remove Sialkot"; the products text as
 * offered. REWORDED BY THE OWNER 2026-10-11 (question tool): the home text now opens the way
 * every profile does ("RUN APPAREL is a private label sportswear manufacturer"), still without
 * Sialkot, and the contact text moved here from its page.
 *
 * ⚠️ 160 CHARACTERS IS THE CEILING. Search results show about that much of a description.
 * Measured live 2026-09-16, the home page's ran 296 and the products page's 186, so both
 * were cut mid-sentence in front of every searcher (audit L-06 / FI-01).
 * `pageDescriptions.test.ts` holds every page to it, including each family-filtered view of
 * the products page, which adds a prefix.
 *
 * Kept out of the page files because a Next page module may export only what Next expects,
 * and a test needs to import these.
 */
export const MAX_PAGE_DESCRIPTION = 160

/**
 * The home page's title, shown whole (no " — RUN APPAREL" suffix), and the layout's default for a
 * page that sets none.
 *
 * "PRIVATE LABEL SPORTSWEAR" LEADS (owner, 2026-10-23). It read "Custom B2B Sportswear & Team Wear
 * Manufacturer" until then, and Search Console (90 days to 21 Oct) showed Google sending "private
 * label sportswear manufacturer pakistan" and "private label sportswear" to the casual-wear page at
 * positions 60–90: the only page whose title said "private label". It now says what the description
 * below already opens with, which also names Pakistan: the title stays under the 60 characters a
 * result shows whole (owner, 2026-10-23).
 */
/*
 * WORDS FIRST, BRAND LAST, AND THE PLACE IN THE WORDS (owner, 2026-12-17, visual audit theme I). In 10
 * buyer searches that day wear-run.com did not appear, while the Sialkot makers that did put
 * "manufacturer" with the product and the place in their titles. 72 characters, past the 60 a result
 * usually shows whole: Google sets no limit and cuts as needed ("Influencing title links", updated
 * 2025-12-10), so the 58 characters before the bar are what must fit, and a cut drops only the brand.
 */
/*
 * "IN SIALKOT" DROPPED (owner, 2026-12-31, question tool). Bing Webmaster rated the 72 characters
 * "title too long" (High) that day. 61 now, 47 before the bar; the country stays.
 */
export const HOME_TITLE = 'Private Label Sportswear Manufacturer, Pakistan | RUN APPAREL'

export const HOME_DESCRIPTION =
  'RUN APPAREL is a private label sportswear manufacturer in Pakistan: teamwear, uniforms, casual wear, outerwear, sports accessories. ' +
  `${STANDARD_MINIMUM} MOQ, ${FIRST_ORDER_MINIMUM}-piece test run.`

/**
 * The contact page's description, moved here from its page on 2026-10-11 so the length and copy
 * rules hold it too. It names the company with `WHAT_WE_ARE`, the phrase every profile opens with.
 */
export const CONTACT_DESCRIPTION = `Get in touch with RUN APPAREL, a ${WHAT_WE_ARE}. We reply within 24 hours.`

/**
 * The products page's title, in the owner's own words (2026-09-30). It was "Products", which
 * told a search engine nothing; measured that day, all ten pages ranking for "custom
 * sportswear manufacturer" lead their title with what they sell.
 *
 * ⚠️ SHORTENED TO FIT (polish F18, 2026-10-04): the owner's words were 56 characters, 71 with the
 * " — RUN APPAREL" the layout adds, and Google cut them to "…RUN APPA…". These keep the owner's
 * words and say "Sportswear", the word buyers search ("custom sportswear manufacturer", the
 * 2026-09-30 study): 44 characters, 58 in all, inside the ~60 a result shows. On the owner's
 * end-of-build list of new words; e2e/findability.spec.ts holds the length.
 */
export const PRODUCTS_TITLE = 'Private Label Sportswear & Casual Wear in 3D'

/**
 * The products page's description. It had a variant for each family filter until polish S3
 * (2026-10-05), when the filter's addresses began forwarding to the families' own pages.
 */
export const PRODUCTS_DESCRIPTION =
  'Every RUN APPAREL garment in 3D. Turn it, check how it is made and see the print before a sample ships.'
