/**
 * The checkable facts about the company, in ONE place.
 *
 * ⚠️ EVERY NUMBER HERE WAS CONFIRMED BY THE OWNER ON 2026-09-07 AND NOTHING ELSE GOES ON
 * THE PAGE. The audit found the whole marketing site contained exactly two checkable
 * numbers (FA-I-10, FA-I-09, FA-I-05): no capacity, no minimum, no lead time, no
 * certification — while the 3D pages already answered a buyer's first question. A
 * manufacturing buyer decides whether to inquire by looking for specifics, and adjectives
 * do not answer that.
 *
 * They are constants rather than CMS fields because this page's copy is code, and
 * splitting half of it into the CMS would create two places for one claim to live. The
 * footer's `capacity` fields are the CMS half of this and are the owner's to fill; if
 * these ever disagree, the footer is a claim the owner edited and this is a claim a
 * developer shipped, so the footer wins.
 *
 * ⚠️ THIS FILE EXISTS BECAUSE THERE ARE NOW TWO READERS. The numbers were declared inside
 * `(frontend)/page.tsx` until 2026-09-07, when `/llms.txt` began stating the same figures
 * to AI crawlers. A second hand-typed copy is how a site ends up telling a person 100,000
 * and a language model 10,000, with nothing to catch it — `lib/llmsTxt.test.ts` asserts
 * every value below appears in the served text, so the two cannot disagree.
 */

export type CompanyFact = { value: string; label: string }

export const FACTS: CompanyFact[] = [
  { value: '100,000', label: 'Pieces per month' },
  { value: '50', label: 'Minimum order, per style' },
  // ", usually" since 2026-11-05 (owner, question tool): sample time varies product to product, so
  // the 7 is typical, not a promise (`SAMPLE_TIME`). The label still starts "Working days", which is
  // how a dozen readers find this figure.
  { value: '7', label: 'Working days to a sample, usually' },
  { value: '200', label: 'People at the works' },
  // The unit was "Sq ft" until the owner confirmed on 2026-10-09 that the figure is square
  // METERS; the value is unchanged. `/llms.txt` and the press page read this label.
  { value: '193,000', label: 'Sq m under roof' },
]
/**
 * The standard minimum per style (owner, 2026-12-11, question tool): "Our standard minimum is 250
 * pieces per style. For a first order, you can start with a test run of 50 pieces per style." The
 * 50 in `FACTS` is that first-order test run. Until this day the site gave 50 alone, while the
 * company's email facts gave 250 with a 50 test run; the owner chose both, explained. The football
 * kit's 20 (`footballKit.ts`) stays, a reorder's minimum is quoted with the order, and fewer than 50
 * is still possible at a higher price per piece (all three his answers, same day). Outside
 * `FACTS` on purpose: the home page's numbers band and `/llms.txt` draw that list five at a time.
 */
export const STANDARD_MINIMUM = '250'

/*
 * ⚠️ "21–45 days, approved sample to shipment" WAS HERE UNTIL 2026-09-29, and was removed by
 * the owner: "days may vary order to order". A fixed window is a promise every order has to
 * keep; the quote states the real one. `companyFacts.test.ts` refuses it coming back.
 */

/**
 * The production figures the owner's copy deck added (2026-10-08) for the about and factory
 * pages: the people cards and the facts band on /about import them, and nothing retypes the
 * numbers. Beside `FACTS`, not inside it — the home page's №05 band and `/llms.txt`'s facts
 * list keep their five numbers.
 */
export const PRECISION_MACHINES: CompanyFact = { value: '200+', label: 'Precision machines' }

export const CUTTING_LINES: CompanyFact = { value: '3', label: 'Cutting lines' }

/**
 * Where we ship. Owner, 2026-09-29, replacing the named regions of 2026-09-07 ("Europe, North
 * and South America, and Oceania"): "customers can be new and from anywhere", so a list of
 * regions told a buyer outside it that they were not served.
 */
export const SHIPS_TO = 'Worldwide, wherever your team is.'

/**
 * ⚠️ THE CERTIFICATE HOLDER IS NAMED, DELIBERATELY. RUN APPAREL holds none in its own
 * name; SEDEX and SMETA are DURUS INDUSTRIES', and OEKO-TEX, GOTS and GRS are the
 * suppliers'. A buyer's compliance team checks the holder's name first, so implying
 * otherwise would fail at exactly the moment it mattered. Wording approved by the owner
 * 2026-09-07. SMETA is an AUDIT that was carried out, not a certificate that is held —
 * "SMETA-audited", never "SMETA-certified".
 *
 * REWORDED BY THE OWNER 2026-09-29, verbatim below. Their sentence drops "does not hold
 * certification in its own name" but keeps every holder named — the parent for SEDEX and
 * SMETA, the suppliers for OEKO-TEX, GOTS and GRS — which is the part the compliance check
 * above depends on. `llmsTxt.test.ts` pins both halves.
 *
 * CORRECTED BY THE OWNER THAT EVENING: ISO 9001 is the SUPPLIERS', not DURUS's. First recorded
 * as DURUS's (only 9001 — the badge file also
 * says ISO 22000, a food-safety standard that is not held), amfori BSCI audits are the
 * SUPPLIERS', and BOTH companies are registered with the SECP. The owner left the sentence to
 * us; the ruling kept every holder named and put the SECP in a sentence of its own, because a
 * regulator's registration is a legal fact about the companies, not a standard they meet —
 * which is also why the footer shows it as text and never as a logo.
 *
 * ⚠️ NOT "PARENT COMPANY", AND NO GOTS (owner's go-ahead 2026-11-04, legal review that day).
 * On the owner's facts of 2026-11-04, DURUS INDUSTRIES is not RUN APPAREL's holding company: the
 * two are separate companies of one family. Companies Act 2017 s.2(68) makes a company a subsidiary only where
 * the other "controls the composition of the board" or "more than one-half of its voting
 * securities", so "parent company" was untrue, and Competition Act 2010 s.10(2)(b) forbids
 * misleading information about the "place of production". GOTS's Conditions for Use of Signs
 * v4.0, s.3.3.1 (in force 2026-08-01): "Uncertified processors, manufacturers, Traders shall not
 * use GOTS Signs or make any claims referring to GOTS". `companyFacts.test.ts` refuses all three.
 */
export const CERTIFICATION =
  'RUN APPAREL holds no certificates or audits in its own name. Our sister company, DURUS ' +
  'INDUSTRIES, is SEDEX-registered and SMETA-audited, and we make our clothes in its buildings. ' +
  'Our fabric and trim suppliers hold ISO 9001, OEKO-TEX ' +
  'and GRS certifications, as well as amfori BSCI audits. Both companies are registered with ' +
  'the Securities and Exchange Commission of Pakistan (SECP). We are fully prepared to pursue ' +
  'any program-specific certifications required for your needs.'

/**
 * ⚠️ THE SAME CLAIMS, AS THE HOME PAGE SHOWS THEM SINCE POLISH X7 (2026-10-05): one line per
 * holder, each beside the marks it names (`logosFor`, the footer's logos), because the paragraph
 * above sat seven lines deep beside a one-line "Where we ship" (audit of 3 October). The owner's
 * paragraph stays whole in /llms.txt. The lines keep every holder named and SMETA an audit; the
 * SECP and the closing promise are the owner's own sentences, word for word. New wording, so it
 * goes to the owner with the end approvals. `companyFacts.test.ts` holds every line to the
 * paragraph: a mark or a holder the paragraph does not name fails it.
 */
export const CERTIFICATION_LINES = [
  'Our sister company, DURUS INDUSTRIES, whose buildings we make our clothes in: SEDEX-registered and SMETA-audited.',
  'Our fabric and trim suppliers: ISO 9001, OEKO-TEX and GRS certifications, and amfori BSCI audits.',
  'Both companies are registered with the Securities and Exchange Commission of Pakistan (SECP).',
] as const

export const CERTIFICATION_PROMISE =
  'We are fully prepared to pursue any program-specific certifications required for your needs.'

/**
 * ⚠️ 1889 IS A FAMILY TRADE, NOT A COMPANY FOUNDING DATE — which is why no `foundingDate`
 * appears in the structured data either. The page said "EST. LINEAGE 1889", which a buyer
 * could read either way and which understated the actual claim (FA-I-12). The owner's
 * words, 2026-09-07: the family began manufacturing and exporting in 1889 and has done so
 * since; company names have changed over that time and the roots have not.
 */
export const LINEAGE =
  'The family began manufacturing and exporting in 1889 and has done so since. Company ' +
  'names have changed over that time; the roots have not.'

/**
 * The bulk lead time, as every page states it (owner, 2026-10-06, question tool): a typical
 * window a buyer and an answer engine can quote, while each order's real date stays in its
 * quote. It replaces nothing in `FACTS` (the home page shows five numbers); the 21–45 day window
 * the owner removed on 2026-09-29 stays refused by `companyFacts.test.ts`.
 */
/**
 * The payment terms (owner, 2026-10-26, site check: "50% deposit, 50% before ship"), in the guides
 * and the FAQ alike. They replace "We agree payment terms with each buyer" (owner F4, 2026-10-07),
 * which the owner dropped the same day so the site says one thing.
 */
export const PAYMENT_TERMS =
  'Production starts on a 50% deposit; the balance is due before shipment.'

export const LEAD_TIME =
  'Usually 2–4 weeks from order confirmation; your quote states the exact date.'

/**
 * How long a sample takes, where a page states it on its own (owner, 2026-11-05, question tool).
 * The owner: sample time "vary product to product", for soccer balls and apparel alike, and he chose
 * "Usually 7 working days; your quote states the exact time." over keeping a fixed 7 or dropping the
 * number: a typical figure a buyer and an answer engine can quote, and the order's own in its quote,
 * the same shape as `LEAD_TIME` on purpose. The figure is `FACTS`', never typed here.
 */
export const SAMPLE_TIME = `Usually ${
  FACTS.find((entry) => entry.label.startsWith('Working days'))?.value ?? ''
} working days; your quote states the exact time.`

/**
 * The company whose site RUN APPAREL produces at, named as `CERTIFICATION` and `ABOUT` name it.
 * Called `PARENT_COMPANY` until 2026-11-04, which it is not (see `CERTIFICATION`).
 */
export const SITE_COMPANY = 'DURUS INDUSTRIES'

/**
 * How the two companies relate, in words a 10-year-old can follow, which every page, profile and
 * answer engine copies. The owner chose "sister company" and less detail (2026-11-04, question
 * tool). True on the owner's facts of that day: two separate companies of one family, and RUN makes
 * its clothes in the DURUS INDUSTRIES buildings. "Sister company" has no meaning in the Companies
 * Act 2017; the legal review of that day flagged that a buyer may read it as "same owner", which is
 * why the second and third sentences stay.
 *
 * Flesch–Kincaid grade 4.0 (`readingLevel.ts`) with each company's name counted as one word, 6.1
 * without; the sentence it replaced scored 14.7. `companyRelationship.test.ts` holds it at 5.
 */
export const RELATIONSHIP =
  'RUN APPAREL and DURUS INDUSTRIES are sister companies. The same family is behind both. ' +
  'Each one is its own company. We make our clothes in the DURUS INDUSTRIES buildings in Sialkot.'

/**
 * What the company is, in the phrase every profile opens with (owner, 2026-10-11, question tool:
 * the description kit's wording, for the website as well). Google's Organization data, /llms.txt,
 * /llms-full.txt, the contact page's description, the press page and the home hero all read it.
 * The findability audit of 2026-10-08 found the company described five different ways online, and
 * an AI answer repeats whichever one it read, so the site says it once. The home page's search
 * description keeps its own wording without Sialkot (owner, 2026-09-16, kept on 2026-10-11).
 * `companyFacts.test.ts`, `HomeHero.test.ts` and `PressPage.test.ts` hold every reader to it.
 */
export const WHAT_WE_ARE = 'private label sportswear manufacturer in Sialkot, Pakistan'

/** The five product families in the same words: "teamwear" and "activewear", one word each. */
export const WHAT_WE_MAKE = 'teamwear, activewear, casual wear, outerwear and sports accessories'

/**
 * The registered name, in full (owner, 2026-10-08: "our full legal name is RUN APPAREL (PRIVATE)
 * LIMITED"). The pages print its usual short form, the CMS `companyName` "RUN APPAREL (PVT) LTD";
 * the structured data names both, so a search engine reads them as one company.
 */
export const LEGAL_NAME = 'RUN APPAREL (PRIVATE) LIMITED'

/*
 * The company has ONE phone number, the CMS `whatsappNumber`, for calls and WhatsApp alike
 * (owner, 2026-10-26: "only have a single number, +92-336-1777313"). A second call line
 * lived here as `CALL_NUMBER` from 2026-10-08 and was removed that day;
 * `src/singlePhoneNumber.test.ts` fails if another real number is added anywhere.
 */

/** `tel:` link for a number however it is written (`+92 336 1777313` → `tel:+923361777313`). */
export function telHref(number: string): string {
  return `tel:${number.replace(/[^\d+]/g, '')}`
}
