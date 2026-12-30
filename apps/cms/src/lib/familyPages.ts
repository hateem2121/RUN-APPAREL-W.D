import type { SpecTableData } from '../components/site/GuideTable'
import { colourHref } from './cardGallery'
import { FACTS, STANDARD_MINIMUM } from './companyFacts'
import { FAMILIES, type Family, familyBySlug } from './families'
import { FOOTBALL_KIT_MINIMUM, FOOTBALL_SOCKS_MINIMUM } from './footballKit'
import type { ProductCard } from './projectPublic'

/**
 * The buyer pages, one per product family: a real page with its own address, written for
 * the words a buyer types into a search engine.
 *
 * WHY THEY EXIST (2026-09-30). The five families were only filters (`/products?family=…`),
 * and a filter's canonical is `/products` on purpose, so a search engine could never list
 * "custom teamwear manufacturer" as a page of this site. Measured that day: all ten pages
 * ranking for the sister phrase "custom sportswear manufacturer" lead their title with those
 * words, and this site had no page that did.
 *
 * ⚠️ THE OWNER APPROVES EVERY PAGE'S WORDS BEFORE IT IS BUILT. Teamwear, Sportswear,
 * Outerwear and Casual Wear were approved on 2026-09-30, Sports Accessories and the soccer ball
 * page on 2026-10-31. A family with no entry here simply has no page yet: while it has no garments
 * either, its home-page card and its group on the products page say "[ ask us ]" and lead to Contact
 * (`familyIsSoon`), and its links elsewhere open that group (`familyHref`). Do not add an entry
 * from a draft.
 *
 * ⚠️ EVERY CLAIM BELOW IS ALREADY ON THE SITE. Nothing here may state a fact the home page
 * does not: no printing method beyond what is pictured, no customer names, no lead time
 * (`companyFacts.ts` records the owner removing one). The numbers are read from `FACTS`,
 * never retyped, for the reason `orderProcess.ts` gives. Since 2026-12-04 (owner's approval of
 * the search rewrite) a sentence may also come word for word from /about, /inside-the-factory or
 * a case study; each was read on the live site that day. Monthly capacity and the bulk lead time
 * stay off these pages (owner's decision 1, the same day).
 *
 * ⚠️ THE ADDRESS CANNOT LIVE UNDER `/products/`. `worker.mjs` hands every `/products/<x>`
 * to the viewer Worker before Next sees it (`viewerForward.mjs`), so a page there would be
 * answered as a garment that does not exist.
 *
 * ⚠️ A NEW PAGE MUST ALSO JOIN `FAMILY_PAGE_SOURCES` in `publicViewerHeaders.mjs`, which is
 * what gives it its Content-Security-Policy and its redirect from the admin host.
 * `familyPages.test.ts` fails when the two lists differ.
 */

export type FamilyPageQuestion = { question: string; answer: string }

/**
 * One line of "What we make". `garment` is the slug of the ONE garment the line names, when the
 * catalogue has exactly one; a line naming several has none and jumps to the cards instead.
 * Matched on 2026-10-29 from each garment's own words in the CMS (Leather: the only outerwear
 * garment whose data says leather; casual Fleece: the only one both fleece and half-zip; Polos
 * names two garments, so it jumps).
 */
export type FamilyMake = {
  group: string
  garments: string
  garment?: string
  /** Where the line leads when that is another page of this site (Soccer balls, 2026-11-01). */
  href?: string
  /**
   * A line with nothing on this page to open: a jump to the cards would land a buyer who tapped
   * "Bags and backpacks" on a ball, and "Your logo" names a choice, not a product.
   */
  plain?: boolean
}

/**
 * Where a "What we make" line leads (2026-10-29). PostHog, 26 and 27 Oct: a buyer on a phone tapped
 * "Sherpa fleece jackets." three times over two visits, and the words were plain text; the first
 * visit found the jacket only by way of /products. So a line naming one garment opens it, in its
 * first colour (row order is the default, root CLAUDE.md), and any other line jumps to `#garments`.
 *
 * ⚠️ ONLY A GARMENT THE PAGE LISTS. `garments` is the family's cards as drawn; a slug not among
 * them (unpublished, moved family) falls back to the jump rather than linking to a missing page.
 * No cards means no `#garments` section, so nothing to link to: `null`, and the line stays words.
 */
export function makesHref(
  entry: FamilyMake,
  garments: readonly ProductCard[],
  // `GARMENT_PAGES` from `seo.ts`, passed in: importing it here closes a loop (seo → shareImages
  // → journal → this file) and `FAMILY_PAGES` is undefined when the journal reads it.
  garmentPages: string,
): string | null {
  if (entry.plain) return null
  if (entry.href) return entry.href
  const named = entry.garment
    ? garments.find((product) => product.slug === entry.garment)
    : undefined
  if (named) return colourHref(garmentPages, named.slug, named.defaultColourSlug)
  return garments.length > 0 ? '#garments' : null
}

export type FamilyPage = {
  /** Root-relative, never under `/products/`. Public: a sent link must keep working. */
  readonly path: string
  /** The family whose garments the page shows: a `slug` in `FAMILIES`. */
  readonly familySlug: string
  /** The `<title>`; the layout adds " | RUN APPAREL". */
  readonly title: string
  readonly description: string
  /** The mono label above the heading. */
  readonly eyebrow: string
  /** The one `<h1>`, in two parts: plain, then the single serif accent. */
  readonly heading: string
  readonly headingAccent: string
  readonly lede: string
  /** The heading over `makes`. */
  readonly makesHeading: string
  /** What is made, in the groups a buyer asks by. Each line is a link: `makesHref` says where. */
  readonly makes: ReadonlyArray<FamilyMake>
  /**
   * Scannable specification table rendered with the shared `GuideTable` component, built strictly
   * from approved site constants and claims already on this page (no monthly capacity or bulk lead time).
   */
  readonly specTable?: SpecTableData
  /**
   * The heading over the link to the order guide. The page listed its own five steps under it until
   * polish S4 (2026-10-05); the guide tells how an order works, once, for every page.
   */
  readonly stepsHeading: string
  readonly questions: readonly FamilyPageQuestion[]
  /** The heading over the last call to action. */
  readonly closingHeading: string
  /**
   * A page for one product line inside a family, not the family's own page (the soccer ball page,
   * owner 2026-10-31). The family's links and its garment pages' trail keep opening its own page.
   */
  readonly productLine?: { readonly words: RegExp; readonly crossFamily?: true }
  /** A headline word too wide for a 320px phone at the display size ("ACCESSORIES,"). */
  readonly headingWideWord?: boolean
  /** The paragraph over the 3D cards, where "fabric, weight and fit" would not describe them. */
  readonly garmentsLede?: string
  /**
   * A published case study the page links under its guides (the football kit page, 2026-12-06): its
   * address and its own title and description, read on the live site that day, so the link adds no
   * claim. Case studies are English only, so the Russian page links the same English address.
   */
  readonly caseStudy?: { readonly path: string; readonly title: string; readonly why: string }
  /**
   * 360° film watch pages linked from a product-line buyer page (soccer balls: all four
   * `/videos/<ball>-360` pages). `IntentLink` takes them to `/ru/videos/*` on the Russian twin.
   */
  readonly films?: {
    readonly heading: string
    readonly items: readonly { readonly label: string; readonly path: string }[]
  }
}

const fact = (prefix: string): string =>
  FACTS.find((entry) => entry.label.startsWith(prefix))?.value ?? ''

/** The minimum order per style, as the home page's numbers state it (`FACTS`). */
const MINIMUM = fact('Minimum')
const SAMPLE_DAYS = fact('Working days')

/**
 * The one action every buyer page asks for, in the site's one name for it (polish X20, the owner's
 * answer Q9, 2026-10-03: "Start a conversation" everywhere; it was "Get a free quote" here and on
 * the guides). `e2e/copy.spec.ts` knows it as a primary label.
 */
export const FAMILY_PAGE_ACTION = 'Start a conversation'

/*
 * ⚠️ NO STEPS OF THEIR OWN, NO NUMBERS, NO FACTORY PHOTOS (polish S4, the owner's answer Q26,
 * 2026-10-04). Each page carried five steps of its own, the home page's numbers and two factory
 * photos: the order process told a third way (the home page has eight steps, the order guide
 * eight with other names; audit X21) and the home page copied four times. A buyer page is the list
 * of its family's garments now, with what is made and the questions; how an order works is the
 * order guide's job, and the page links to it (`FamilyLanding.tsx`).
 */

/*
 * ⚠️ FOUR OF THE SIX QUESTIONS EVERY PAGE SHARED WERE SAID TWICE (owner, 2026-10-26, site check:
 * "nothing said twice on one page"). The minimum and the sample time are in the label and the
 * opening paragraph; "can the garments carry our own brand" is the opening paragraph's "under your
 * own label"; "what do you need to quote" is the closing band's "A sketch is enough to start". So
 * those four went, and each page asks its own questions instead. Two shared ones stay: they say
 * something the page does not.
 *
 * ⚠️ NO COUNT OF THE CATALOGUE IS TYPED HERE (the same date). An answer names the garments it
 * speaks of, and the fabric, weight or method that garment's own page states, all read from the
 * public garment data on 2026-10-26. A figure for a named garment goes stale only if that garment's
 * page is edited; "nine of the ten" or "four use DTF" would go stale when a garment is added, so the
 * drafts' counts are left out.
 */
const SHARED_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'Do you keep stock designs we can pick from?',
    answer:
      'No. Every order is made to order. The 3D garments on this page are references that show what we can make.',
  },
  {
    question: 'Where do you ship?',
    answer:
      'Worldwide. We ship from Sialkot, Pakistan by courier, air freight or sea freight, or your own forwarder can collect. Quoted terms: EXW, FCA on request, FOB, CFR, CIF, DAP and DDP. Every shipment includes a commercial invoice, packing list, certificate of origin, and air waybill or bill of lading.',
  },
]

const EXPORT_DUTY_QUESTION: FamilyPageQuestion = {
  question: 'Who pays import duty on orders from Pakistan?',
  answer:
    'Under EXW, FCA, FOB, CFR, CIF and DAP, you pay import duty when the goods arrive in your country. Under DDP, we pay it and include it in the price. See our guide Pakistan vs China vs Turkey for Sportswear (/guides/pakistan-vs-china-vs-turkey) for official duty rates in six markets.',
}

/** The same two questions for pages that show balls: a ball is no garment (owner, 2026-11-01; low-MOQ 2026-12-24). */
const ACCESSORY_SHARED_QUESTIONS: readonly FamilyPageQuestion[] = SHARED_QUESTIONS.map((entry) => ({
  ...entry,
  answer: entry.answer.replace('3D garments', '3D products'),
}))

/*
 * ⚠️ THREE QUESTIONS THE HOME PAGE ANSWERS AND THE BUYER PAGES DID NOT (owner, 2026-12-04, "add all
 * three"). Each answer is the home page's own words: №03 (the 3D reference of your garment), №04
 * step 6 and /inside-the-factory stage 02 (the checks), and №04 steps 1 and 4 (your files). The
 * first two speak of garments, so only the four clothing pages ask them; the third suits all six.
 */
const CLOTHING_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'Can you build a 3D reference of our own design?',
    answer: 'Yes. We can build a 3D reference of your garment on request, before a sample is cut.',
  },
  {
    question: 'How is an order checked?',
    answer:
      'Incoming fabric is checked for colorfastness, shrinkage and tensile strength before it reaches the floor. Every batch is inspected in line and again at AQL final inspection, and seams, measurements, print and color are checked before packing.',
  },
]

const FILES_QUESTION: FamilyPageQuestion = {
  question: 'Who else sees our designs?',
  answer:
    'Only the team on your order sees your files, and your patterns are never made for anyone else. We keep your patterns and samples for your next order.',
}

/**
 * The family's story in one sentence, word for word from /about (`ABOUT_PAGE.quickAnswer` in
 * `aboutPages.ts`; `familyPages.test.ts` holds the two together). Only the soccer ball page says it
 * (owner's decision 3, 2026-12-04): the family began with leather footballs.
 */
export const BALL_LINEAGE =
  "Since 1889, one family in Sialkot has made gear for the world's athletes: first leather footballs/soccer balls, today performance fabric."

const DUTCH_CLUB_CASE_STUDY: NonNullable<FamilyPage['caseStudy']> = {
  path: '/case-studies/dutch-sports-club-team-kits-and-windbreakers',
  title: 'Team kits and windbreakers for a Dutch sports club',
  why: 'Team kits and windbreakers for a sports club in the Netherlands: sizing fixed at sampling, delivered on time for the season, then re-ordered.',
}

const US_ACTIVEWEAR_CASE_STUDY: NonNullable<FamilyPage['caseStudy']> = {
  path: '/case-studies/us-activewear-brand-hoodies-and-t-shirts',
  title: 'Screen-printed hoodies and tees for a US activewear brand',
  why: 'Hoodies and T-shirts, screen printed, for an independent US sportswear brand: a print color mismatch caught at sampling, delivered on time, re-ordered.',
}

/*
 * ⚠️ "FOOTBALL" ALONE MEANS SOCCER HERE (owner, 2026-12-06, answer 6): where the teamwear page means the
 * American game it says "American football", because the football kit page now answers "football".
 * The soccer jersey question moved to that page (answer 5), so it is asked once on the site.
 */
const TEAMWEAR_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What should an American football program send first?',
    answer:
      'A team sheet, a numbering font, sponsor artwork or a uniform you want matched. You do not need finished artwork. Most uniform programs begin with a color and a number font, and the panel layout is built around them. We develop the jersey and the padded trouser together.',
  },
  {
    // The owner's own answer of 2026-10-26 (fact 8a), word for word.
    question: 'Can each piece carry its own name and number?',
    answer:
      'Yes. Each piece can carry its own name and number, and they count toward the same minimum.',
  },
  {
    question: 'Which printing methods suit team kit?',
    answer:
      'Sublimation suits polyester and all-over designs, such as team jerseys. Heat transfer vinyl suits names and numbers. Embroidery suits logos and badges. On American football jerseys, silicone printing adds raised numbers and marks with grip and depth.',
  },
  {
    question: 'Do we need a finished design to start a cycling order?',
    answer:
      'No. Most skinsuit programs start from a sponsor sheet, and our team builds the pattern and print layout around it. Bring a tech pack, race artwork, a competitor sample or a sketch.',
  },
  {
    question: 'Is a tennis design different for pickleball?',
    answer:
      'The cut stays the same. Only the place where teams want their marks changes. Tell us whether the shirt is for tennis, pickleball or both.',
  },
  {
    // The Dutch sports club case study (/case-studies/dutch-sports-club-team-kits-and-windbreakers).
    question: 'Have you made team kit for a club?',
    answer:
      'Yes. One case study, from August 2026, covers 250 to 500 pieces of team kits and windbreakers for a sports club in the Netherlands that needed everything ready for its season. A sizing issue came up at the sample stage, and we adjusted the pattern before bulk production began. The club has since placed its next order.',
  },
]

const ACTIVEWEAR_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What do you need to know to make a sports bra?',
    answer:
      'Both the activity and the size range, before pattern work starts. Support comes from the two together, and a bra graded from one sample size is the commonest failure in this category.',
  },
  {
    question: 'Which fabrics do the activewear references use?',
    answer:
      'The cropped training top is 75% nylon and 25% spandex at 180 to 260 GSM. The sports bra is 95% nylon and 5% spandex at 200 to 240 GSM.',
  },
  {
    question: 'How are the activewear references printed?',
    answer:
      'DTF is on the pullover, the training jersey, the cropped training top and the zip-up vest. Screen printing is on the sports bra and the crop top. The sweatshirt uses digital printing. DTF is printed on film and heat-pressed on, and it works on most fabrics and colors.',
  },
  {
    question: 'What helps when you brief a training top?',
    answer:
      'Send a color story or a garment you want bettered, and say what session it is for: studio, lifting or running. For a jersey with two knits, decide which panels carry color and which carry texture, because the two knits read differently in the same shade.',
  },
  {
    question: 'Can you use recycled fabric?',
    answer:
      'Yes. The running shirt is 100% recycled polyester, and the zip-up vest is 85% recycled polyester with 15% spandex. We source recycled and organic fabrics from certified suppliers, and you get the certificates that prove it.',
  },
  {
    // The US activewear brand case study (/case-studies/us-activewear-brand-hoodies-and-t-shirts).
    question: 'Have you made an order for an activewear brand?',
    answer:
      'Yes. One case study, from January 2026, covers 250 to 1,000 screen-printed hoodies and T-shirts for an independent sportswear and activewear brand in the USA. We graded the patterns for fit across the sizes and caught a color and print mismatch at sampling, before bulk was approved. The run was delivered on time with no defects, and the brand has since re-ordered.',
  },
  {
    // Grounded in /guides/pakistan-vs-china-vs-turkey (official EU, UK and US tariff sources).
    question: 'What import duties apply to activewear made in Pakistan?',
    answer:
      'Activewear made in Sialkot, Pakistan enters the EU at 0% duty under GSP+ with a statement of origin, and the UK at 0% under the DCTS scheme with an origin declaration or Form A. US orders pay the general apparel rate of 7% to 32% plus a 10% Section 301 duty. See our guide Pakistan vs China vs Turkey for Sportswear (/guides/pakistan-vs-china-vs-turkey) for official rates in six markets.',
  },
  {
    // Grounded in /faq/shipping-and-importing (shipping modes, Incoterms and export documents).
    question: 'How do you ship private label activewear from Pakistan?',
    answer:
      'We ship from Sialkot, Pakistan by courier, air freight or sea freight. Your own forwarder can also collect. Quoted terms: EXW, FCA on request, FOB, CFR, CIF, DAP and DDP. Every shipment includes a commercial invoice, packing list, certificate of origin, and air waybill or bill of lading.',
  },
]

const OUTERWEAR_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'How heavy are the jackets?',
    answer:
      'The windbreaker and the longline jacket are nylon at 40 to 70 GSM and 40 to 90 GSM. The tech jacket is polyester at 220 to 260 GSM. The sherpa fleece jacket is 80% cotton and 20% polyester at 320 to 440 GSM. The leather jacket is measured by thickness, not by GSM.',
  },
  {
    question: 'How is a brand mark applied to a leather jacket?',
    answer:
      'It is screen-printed onto the hide, which holds a crisp edge on leather where a heat transfer would not survive the surface. Branding continues into the build itself: the panel splits, the stitching color and metal or embossed hardware all carry identity.',
  },
  {
    question: 'What do you need to start a leather jacket?',
    answer:
      'A tech pack, reference garments, hardware you want matched, or a written brief. A leather jacket is a hardware and construction program as much as a materials one.',
  },
  {
    question: 'What should a jacket brief say first?',
    answer:
      'How and where the jacket will be worn, such as training, commuting or outdoor use, and your colors. For a tech jacket the hood system and cuffs are discussed first.',
  },
  {
    // The Dutch sports club case study, told for the windbreakers.
    question: 'Have you made windbreakers for a club?',
    answer:
      'Yes. One case study, from August 2026, covers 250 to 500 pieces of team kits and windbreakers for a sports club in the Netherlands that needed everything ready for its season. We settled the sizing on physical samples and adjusted the pattern before bulk, and the order was delivered on time. The club has since placed its next order.',
  },
]

const CASUAL_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What are the casual pieces made from?',
    answer:
      'The crop hoodie is 98% recycled polyester and 2% spandex at 340 to 380 GSM. The tracksuit weighs 280 to 350 GSM. The half-zip fleece is 95% cotton and 5% spandex at 210 to 260 GSM. The lounge set is 65% cotton, 30% polyester and 5% spandex at 220 to 270 GSM. The half-zip polo is 90% nylon and 10% spandex at 140 to 180 GSM.',
  },
  {
    question: 'Can casual wear be made in organic cotton?',
    answer:
      'Yes. The tracksuit is 100% organic cotton, which is grown without synthetic pesticides or fertilizers. We source recycled and organic fabrics from certified suppliers, and you get the certificates that prove it.',
  },
  {
    question: 'What decides how a cropped hoodie fits?',
    answer:
      'Crop length and hood volume. Those two decisions define the garment, and a photograph of the look you want settles both faster than a spec sheet.',
  },
  {
    question: 'How do you develop a tracksuit or a lounge set?',
    answer:
      'We develop the hood and the pant as one set. Whether the top is a hood or a collar is the first decision, and it changes the pattern more than any other choice. For a lounge set, the polo collar and the width of the leg define the set.',
  },
  {
    question: 'Which decoration suits the polo?',
    answer:
      'Sublimation suits an all-over or tonal design. Embroidery suits a crest that should look stitched rather than printed.',
  },
  {
    // Home page №04 step 3, and the US brand case study.
    question: 'Can you match our brand colors?',
    answer:
      'Yes. When a color has to match a Pantone, you approve a lab dip or a strike-off before bulk. On one order of screen-printed hoodies and T-shirts for a US brand, a color and print mismatch was caught at sampling and corrected before bulk was approved.',
  },
  {
    /*
     * The streetwear block (owner, 2026-12-06, answer 7: no streetwear page, a block here). The
     * "Streetwear" line above names what is made; this answer adds distressing and names the three
     * references, each in its own page's words read live that day (R-CSO "Modern streetwear fit",
     * R-XMC "Soft-touch enzyme wash", R-CCH "Women's Crop Hoodie"), so nothing is said twice.
     */
    question: 'Do you make streetwear?',
    answer:
      'Yes, to your spec like the rest of the range, with distressing where a design calls for it. In 3D below: the Core Slogan Oversize, a cropped long-sleeve tee in a streetwear fit; the X-Milo Core Oversize, an oversized tee with a soft-touch enzyme wash; and the Capsule Core Hoodie, a women’s crop hoodie.',
  },
]

/*
 * ⚠️ THE BALL'S NUMBERS LIVE ON ITS 3D PAGE, IN THE CMS (owner, 2026-10-31, "nothing said twice").
 * The owner confirmed the lab tests and ruled the wording "according to FIFA Quality Pro"; the ball
 * holds no FIFA licence, so no FIFA mark is drawn and the answer below says so, because a mark is
 * what a FIFA competition requires (IFAB Law 2; FIFA Quality Programme page, 10 February 2026).
 */
const BALL_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What size are your balls?',
    answer:
      'All five are size 5, with a 69 cm circumference. The Laws of the Game allow 68 to 70 cm.',
  },
  {
    question: 'Are your balls FIFA licensed?',
    answer:
      'No. They are lab tested according to FIFA Quality Pro limits, and none carries a FIFA mark. Competitions that require a mark need a licensed ball.',
  },
  {
    question: 'What is Trinity Technology?',
    answer:
      'Our name for combining three ways of joining panels in one ball: thermobonding, machine stitching and hand stitching. The seams are sealed.',
  },
]

const ACCESSORIES_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'Which accessories can we see in 3D?',
    answer:
      'Five soccer balls, the Kaizen, MaxFly, KURA, ORBX and TORO, each in five colors. For bags, caps, socks and gloves, tell us what you need and we will talk you through it.',
  },
  {
    question: 'How do minimums work for bags, caps, socks and gloves?',
    answer: `Sports accessories start at ${MINIMUM} pieces per style, whether you order bags, caps, socks, gloves or soccer balls. Tell us the styles and quantities you need and we will quote each item.`,
  },
  {
    question: 'Can bags, caps, socks and gloves carry our brand and packaging?',
    answer:
      'Yes. Every accessory is made to order under your own label, with your logo, colors and custom packaging such as hang tags, bags and cartons. There is no set minimum for custom packaging.',
  },
]

/*
 * ⚠️ THE FOOTBALL KIT PAGE'S QUESTIONS (owner's plan, approved 2026-12-06). Each answer is words the
 * site already says, or the owner's answers of that day:
 * - the minimum: what a kit is, the socks, and every other piece (`footballKit.ts`); the opening
 *   paragraph says only "from 20 kits", so the two do not repeat each other;
 * - what a club sends first: the teamwear page's American football answer, told for a soccer club;
 * - the name and number: the owner's answer of 2026-10-26 (fact 8a), said of a shirt;
 * - the fabrics: moved from the teamwear page, each figure from that garment's own page, read live on
 *   2026-12-06 (R-CVN, R-VPJ, R-CSS, R-SRS, R-FFT; the raglan tee joined that day);
 * - the printing: the teamwear page's printing answer, as the printing guide says it;
 * - the club in Europe: the Dutch sports club case study, as the teamwear page tells it;
 * - the UK and the EU: the country guide's own description ("the duty in six markets").
 */
const FOOTBALL_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What counts as a kit?',
    answer: `A shirt and shorts. Socks come from our partner makers, from ${FOOTBALL_SOCKS_MINIMUM} pairs ordered with the kits. Every other piece starts at ${STANDARD_MINIMUM} pieces per style, or a ${MINIMUM}-piece first-order test run.`,
  },
  {
    question: 'What should a club send first?',
    answer:
      'A team sheet, a numbering font, your crest and sponsor artwork, or a kit you want matched. You do not need finished artwork. Most kit orders begin with the club colors and a number font, and the panel layout is built around them.',
  },
  {
    question: 'Can each shirt carry its own name and number?',
    answer:
      'Yes. Each shirt can carry its own name and number, and they count toward the same minimum.',
  },
  {
    question: 'What are the jerseys made from?',
    answer:
      'The V-neck jersey is 100% polyester at 140 to 180 GSM. The Velocity Performance Jersey is 90% polyester and 10% spandex at 150 to 180 GSM. The polo-collar jersey is a 50/50 polyester and cotton blend at 160 to 220 GSM. The raglan tee is 100% recycled polyester at 140 to 180 GSM. The training bib is 100% polyester at 80 to 100 GSM.',
  },
  {
    question: 'Which printing suits a football shirt?',
    answer:
      'Sublimation suits polyester and all-over designs, such as a match shirt. Heat transfer vinyl suits names and numbers. Embroidery suits crests and badges.',
  },
  {
    question: 'Have you made kit for a club in Europe?',
    answer:
      'Yes. One case study, from August 2026, covers 250 to 500 pieces of team kits and windbreakers for a sports club in the Netherlands that needed everything ready for its season. A sizing issue came up at the sample stage, and we adjusted the pattern before bulk production began. The club has since placed its next order.',
  },
  {
    question: 'Can you ship to the UK and the EU?',
    answer:
      'Yes. Our guide Pakistan vs China vs Turkey for Sportswear gives the import duty on sportswear in six markets, the UK and the EU among them, each from official sources.',
  },
]

const AMERICAN_FOOTBALL_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What American football garments can we inspect in 3D?',
    answer:
      'The Aggressor men’s and women’s jerseys and the Aggressor men’s full uniform are live in 3D below. Each piece shows the panel layout, fabric specification and colorway options before a sample is cut.',
  },
  {
    question: 'Do you develop the jersey and padded trousers together?',
    answer:
      'Yes. Most uniform programs start from a team color story and numbering font, and we build the jersey and padded trouser patterns together so panels and colorways match across the full kit.',
  },
  {
    question: 'Can American football jerseys carry raised numbers and individual names?',
    answer:
      'Yes. Each player’s jersey can carry its own name and number within the same minimum, and silicone printing adds raised numbers and marks with grip and depth.',
  },
]

const LEGGINGS_BRA_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'Which fabrics do the leggings and sports bra references use?',
    answer:
      'The Arisan high-support sports bra is 95% nylon and 5% spandex at 200 to 240 GSM. The Core Align compression yoga tights and ZenMove yoga tights are built in performance stretch knits matched to your spec.',
  },
  {
    question: 'How do you grade sports bras and tights across sizes?',
    answer:
      'We grade across your full size range before bulk rather than scaling blindly from a single sample size. Share the target activity and size chart upfront so support, waistband hold and stretch recovery stay consistent.',
  },
  {
    question: 'Can leggings and sports bras be made in recycled fabrics?',
    answer:
      'Yes. We source recycled and organic fabrics from certified suppliers, and you get the certificates that prove it.',
  },
]

const HOODIE_TRACKSUIT_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'What fabric weights do you offer for hoodies, fleece and tracksuits?',
    answer:
      'The Capsule Core crop hoodie is 98% recycled polyester and 2% spandex at 340 to 380 GSM. The Endurance tracksuit weighs 280 to 350 GSM in 100% organic cotton. The Crimson Stride half-zip fleece is 95% cotton and 5% spandex at 210 to 260 GSM, and the Pro-Pile sherpa fleece jacket is 80% cotton and 20% polyester at 320 to 440 GSM.',
  },
  {
    question: 'Do you develop matching tracksuit tops and bottoms together?',
    answer:
      'Yes. We develop the hoodie or zip top and the pant as one coordinated pattern set so dye lots, trim hardware and fit proportions match from sample approval through bulk.',
  },
  {
    question: 'Can you match Pantone colors on hoodies and fleece?',
    answer:
      'Yes. When a color has to match a Pantone reference, you approve a lab dip or strike-off before bulk production starts.',
  },
]

const SUBLIMATION_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'Is sublimation printing done in-house?',
    answer:
      'Yes. Sublimation printing and precision embroidery run inside our Sialkot factory alongside cutting, stitching and quality inspection.',
  },
  {
    question: 'Which fabrics work best for all-over sublimation printing?',
    answer:
      'Polyester and polyester-spandex performance fabrics hold all-over sublimation sharply without cracking or peeling, including soccer jerseys, cycling skinsuits, raglan tees and sublimated windbreakers.',
  },
  {
    question: 'Can sublimation be combined with embroidery or heat transfer names?',
    answer:
      'Yes. All-over jersey panels can be sublimated while club crests use precision embroidery and individual player names and numbers are applied without extra screen setup per player.',
  },
]

const LOW_MOQ_QUESTIONS: readonly FamilyPageQuestion[] = [
  {
    question: 'How does the 50-piece first-order test run work?',
    answer: `Our standard minimum is ${STANDARD_MINIMUM} pieces per style. For a first order, you can start with a test run of ${MINIMUM} pieces per style on the same production lines and under the same quality checks, then scale on reorders.`,
  },
  {
    question: 'Are football kits available at a lower minimum?',
    answer: `Yes. Custom football kits (a shirt and shorts) start at ${FOOTBALL_KIT_MINIMUM} kits, with match socks available from our partner makers from ${FOOTBALL_SOCKS_MINIMUM} pairs ordered with the kits.`,
  },
  {
    question: 'Can we split a 50-piece test run across sizes?',
    answer:
      'Yes. You can typically split the minimum across sizes within one style, and the sample fee is credited back against your bulk order.',
  },
  {
    question: 'Can we order fewer than 50 pieces?',
    answer:
      'Smaller runs below 50 pieces per style are sometimes possible at a higher price per piece. Send your styles and quantities and we will quote honestly.',
  },
]

export const FAMILY_PAGES: readonly FamilyPage[] = [
  {
    path: '/custom-teamwear-manufacturer',
    familySlug: 'teamwear-uniforms',
    title: 'Private Label Teamwear Manufacturer Pakistan',
    description: `Custom team kit and uniforms for soccer, American football, tennis and cycling, made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Teamwear & Uniforms · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Private label teamwear and uniforms,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a private label teamwear manufacturer in Sialkot, Pakistan, making team kit and uniforms under your own label. Orders start at ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order, and\u00a0you can typically split that minimum across sizes. A sample usually takes ${SAMPLE_DAYS} working days.`,
    makesHeading: 'What we make for teams',
    makes: [
      {
        // Opens the football kit page (owner, 2026-12-06, answer 5): that page lists these garments.
        group: 'Soccer',
        garments: 'Jerseys (V-neck and polo collar), raglan tees and training bibs.',
        href: '/custom-football-kit-manufacturer',
      },
      {
        group: 'American football',
        garments: 'Men’s and women’s jerseys, and full uniforms.',
        href: '/custom-american-football-uniform-manufacturer',
      },
      {
        group: 'Tennis and pickleball',
        garments: 'Dresses, bra and skirt sets, and court shirts.',
      },
      { group: 'Cycling', garments: 'Skinsuits and bib shorts.' },
      { group: 'Training', garments: 'Full-zip tops and sleeveless vests.' },
      { group: 'Water sports', garments: 'Neoprene wetsuits.' },
    ],
    specTable: {
      caption: 'Teamwear manufacturing specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        ['Standard minimum', `${STANDARD_MINIMUM} pieces per style (typically split across sizes)`],
        ['First-order test run', `${MINIMUM} pieces per style`],
        ['Sample turnaround', `Usually ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'Soccer, American football, tennis, pickleball, cycling, training and water sports',
        ],
        [
          'Personalization',
          'Individual player names and numbers count toward one minimum; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a team order works',
    questions: [
      ...TEAMWEAR_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a team that needs kit?',
    caseStudy: DUTCH_CLUB_CASE_STUDY,
  },
  /*
   * ⚠️ "ACTIVEWEAR" LEADS, NOT "SPORTSWEAR", AND THE ADDRESS SAYS SO (owner, 2026-09-30).
   * The home page's title aims at "private label sportswear manufacturer" (since 2026-10-23); a
   * second page aiming at the same words would compete with it in the same results.
   *
   * "PRIVATE LABEL" LEADS THE TITLE (owner, 2026-10-23). Search Console, 90 days to 21 Oct: Google
   * sent "private label activewear" and "private label sportswear manufacturer pakistan" to the
   * casual-wear page (positions 60–90), the only page whose title said "private label". It was
   * "Custom Activewear & Sportswear Manufacturer"; "& Sportswear" went because the title has to
   * keep "Manufacturer" (the word buyers type) and fit 60 characters with the brand.
   *
   * "PAKISTAN" JOINED THE TITLE (owner's decision 2, 2026-12-04). Search Console that day: the page
   * ranked 14.4 for "private label activewear manufacturer pakistan". With no comma it is exactly
   * 60 characters with " | RUN APPAREL"; the comma would have made 61.
   */
  {
    path: '/custom-activewear-manufacturer',
    familySlug: 'sportswear',
    title: 'Private Label Activewear Manufacturer Pakistan',
    description: `Private label sports bras, tights, training tops and running shirts, made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Sportswear · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Private label activewear,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a private label activewear manufacturer in Sialkot, Pakistan. We make sportswear to your specification, under your own label, from ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order. A\u00a0sample usually takes ${SAMPLE_DAYS} working days, and nothing goes into bulk until you sign it off.`,
    makesHeading: 'Activewear we make in Sialkot, Pakistan',
    makes: [
      {
        group: 'Training',
        garments: 'Pullovers, long-sleeve jerseys, cropped tops and sweatshirts.',
      },
      { group: 'Running', garments: 'Quarter-zip shirts.', garment: 'r-prs' },
      {
        group: 'Yoga and studio',
        garments: 'Compression tights, yoga tights and high-support sports bras.',
        href: '/custom-leggings-and-sports-bra-manufacturer',
      },
      {
        group: 'Sets and layers',
        garments: 'Crop top and shorts sets, zip-up sports vests and full-zip tracksuits.',
      },
    ],
    specTable: {
      caption: 'Activewear manufacturing specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        ['Standard minimum', `${STANDARD_MINIMUM} pieces per style`],
        ['First-order test run', `${MINIMUM} pieces per style`],
        [
          'Sample turnaround',
          `Usually ${SAMPLE_DAYS} working days; bulk starts after sample sign-off`,
        ],
        [
          'Product range',
          'Training tops, running shirts, compression and yoga tights, sports bras, sets and tracksuits',
        ],
        [
          'Printing & fabrics',
          'DTF, screen printing and digital printing; recycled polyester and nylon-spandex blends',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How an order works',
    questions: [
      ...ACTIVEWEAR_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a range that needs making?',
    caseStudy: US_ACTIVEWEAR_CASE_STUDY,
  },
  {
    path: '/custom-outerwear-manufacturer',
    familySlug: 'outerwear',
    title: 'Private Label Outerwear Manufacturer Pakistan',
    description: `Windbreakers, softshell, fleece and leather jackets for training and outdoor use, made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Outerwear · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Private label jackets and outerwear,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a private label outerwear manufacturer in Sialkot, Pakistan. We make jackets to your specification, under your own label, from ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order. A\u00a0sample usually takes ${SAMPLE_DAYS} working days. When a color has to match a Pantone, you approve a lab dip or a strike-off before bulk.`,
    makesHeading: 'What we make in outerwear',
    makes: [
      {
        group: 'Softshell',
        garments: 'Jackets, longline jackets, tech jackets and a commuter suit.',
      },
      { group: 'Windbreakers', garments: 'Printed windbreaker jackets.', garment: 'r-atw' },
      { group: 'Fleece', garments: 'Sherpa fleece jackets.', garment: 'r-pps' },
      { group: 'Leather', garments: 'Utility jackets.', garment: 'r-atj' },
    ],
    specTable: {
      caption: 'Outerwear manufacturing specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        ['Standard minimum', `${STANDARD_MINIMUM} pieces per style`],
        ['First-order test run', `${MINIMUM} pieces per style`],
        [
          'Sample turnaround',
          `Usually ${SAMPLE_DAYS} working days; lab dip or strike-off before bulk for Pantone colors`,
        ],
        [
          'Product range',
          'Softshell jackets and commuter suits, printed windbreakers, sherpa fleece and leather utility jackets',
        ],
        [
          'Quality & preview',
          'Incoming fabric checks, in-line checks and AQL final inspection; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How an order works',
    questions: [
      ...OUTERWEAR_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a jacket that needs making?',
    caseStudy: DUTCH_CLUB_CASE_STUDY,
  },
  {
    path: '/private-label-casual-wear-manufacturer',
    familySlug: 'casual-wear',
    title: 'Private Label Streetwear Manufacturer Pakistan',
    // "streetwear" joined on 2026-12-06 (owner, answer 7): Search Console sent "private label
    // streetwear manufacturer pakistan" here, and the snippet now says the word. Aligned across
    // eyebrow, heading, lede and makesHeading around streetwear and casual wear.
    description: `Private label streetwear and casual wear: hoodies, tracksuits, tees and fleece made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Streetwear & Casual Wear · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Private label streetwear and casual wear,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a private label streetwear and casual wear manufacturer in Sialkot, Pakistan. We make everyday clothing and\u00a0streetwear to your specification, under your own label, from ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order. A\u00a0sample usually\u00a0takes ${SAMPLE_DAYS} working days, and the sample fee is credited back against your bulk order.`,
    makesHeading: 'What we make in streetwear and casual wear',
    makes: [
      {
        group: 'Hoodies and tracksuits',
        garments: 'Women’s crop hoodies, men’s tracksuits and heavyweight fleece sets.',
        href: '/custom-hoodie-and-tracksuit-manufacturer',
      },
      { group: 'Polos', garments: 'Half-zip polo shirts.' },
      { group: 'Fleece', garments: 'Half-zip fleece pullovers.', garment: 'r-csp' },
      // Two garments (R-XMC, R-CSO), so no `garment`: the line jumps to the cards.
      { group: 'T-shirts', garments: 'Oversized and heavyweight tees.' },
      // The streetwear block (owner, 2026-12-06, answer 7). Three garments (R-CSO, R-XMC, R-CCH), so
      // no `garment`: the line jumps to the cards. "Heavyweight" kept by the owner the same day.
      {
        group: 'Streetwear',
        garments:
          'Heavyweight hoodies, sweatpants and joggers, graphic and oversized tees, puff print and acid or enzyme washes.',
      },
    ],
    specTable: {
      caption: 'Casual wear and streetwear specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        ['Standard minimum', `${STANDARD_MINIMUM} pieces per style`],
        ['First-order test run', `${MINIMUM} pieces per style`],
        [
          'Sample turnaround',
          `Usually ${SAMPLE_DAYS} working days; sample fee credited back against bulk`,
        ],
        [
          'Product range',
          'Hoodies, tracksuits, half-zip polos, fleece pullovers, oversized and heavyweight tees, streetwear',
        ],
        [
          'Finishes & washes',
          'Screen printing, puff print, and acid or enzyme washes; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How an order works',
    questions: [
      ...CASUAL_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a range that needs making?',
    caseStudy: US_ACTIVEWEAR_CASE_STUDY,
  },
  {
    path: '/custom-sports-accessories-manufacturer',
    familySlug: 'sports-accessories',
    title: 'Custom Sports Gear Manufacturer Pakistan',
    description: `Custom soccer balls and sports accessories made in Sialkot, Pakistan, from ${MINIMUM} pieces per style. Inspect five soccer balls in 3D, plus bags, caps and socks.`,
    eyebrow: `[ Sports Accessories · From ${MINIMUM} pieces per style ]`,
    heading: 'Custom soccer balls and sports accessories,',
    headingAccent: 'made in Pakistan.',
    headingWideWord: true,
    lede: `RUN APPAREL makes custom sports accessories in Sialkot, Pakistan, from ${MINIMUM} pieces per style: the supporting pieces that finish a program, under your own label. We supply match and training soccer balls, team and training bags, caps and headwear, plus socks and gloves. Every order is made to order to your specification, and you can inspect our five size 5 soccer balls in 3D before sampling.`,
    makesHeading: 'What we make',
    makes: [
      {
        group: 'Soccer balls',
        garments:
          'Five balls in size 5: the Kaizen match ball, the MaxFly, KURA and TORO match and training balls, and the ORBX training ball.',
        href: '/custom-soccer-ball-manufacturer',
      },
      { group: 'Bags and backpacks', garments: 'Team and training bags.', plain: true },
      { group: 'Caps and headwear', garments: 'Caps and other headwear.', plain: true },
      { group: 'Socks and gloves', garments: '', plain: true },
    ],
    specTable: {
      caption: 'Sports accessories specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        ['Minimum order', `From ${MINIMUM} pieces per style`],
        [
          'Product range',
          'Size 5 soccer balls (Kaizen, MaxFly, KURA, ORBX, TORO), team and training bags, caps and headwear, socks and gloves',
        ],
        ['Production basis', 'Made to order under your own label; no stock designs'],
        ['3D preview', 'Five soccer balls available to inspect in 3D before sampling'],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How an accessories order works',
    questions: [
      ...ACCESSORIES_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...ACCESSORY_SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a program to finish?',
    garmentsLede:
      'Each product below has its own 3D page. Turn it, zoom in and check the print and the specification. Share the link with your team before anyone pays for a sample.',
  },
  {
    path: '/custom-soccer-ball-manufacturer',
    familySlug: 'sports-accessories',
    title: 'Custom Soccer Ball Manufacturer Pakistan',
    description: `Custom soccer balls with your logo, made in Sialkot, Pakistan, from ${MINIMUM} pieces. Five size 5 balls of 12 to 32 panels. See each in 3D.`,
    eyebrow: `[ Soccer Balls · From ${MINIMUM} pieces per style ]`,
    heading: 'Custom soccer balls,',
    headingAccent: 'made in Pakistan.',
    // The family's first sentence opens the paragraph (owner's decision 3, 2026-12-04): it says why
    // a ball comes from this family, and the paragraph then says what to do here.
    lede: `${BALL_LINEAGE} RUN APPAREL makes match and training soccer balls under your label in Sialkot, Pakistan, with orders from ${MINIMUM} pieces. Turn any of our five balls in\u00a03D, check every panel, then tell us what to change: the logo, the colors, the full artwork, the materials or the size.`,
    makesHeading: 'What you can change',
    makes: [
      { group: 'Your logo', garments: 'Your team, club or brand logo on the panels.', plain: true },
      { group: 'Colors', garments: 'Colors beyond the five shown in 3D.', plain: true },
      { group: 'Full artwork', garments: 'A new design across every panel.', plain: true },
      {
        group: 'Materials and size',
        garments: 'Other covers, foam, bladders or sizes.',
        plain: true,
      },
      // The kit to go with the ball (owner's plan, 2026-12-06): one of the football kit page's links in.
      {
        group: 'Football kits',
        garments: 'Match shirts, shorts and goalkeeper kit for your club.',
        href: '/custom-football-kit-manufacturer',
      },
    ],
    specTable: {
      caption: 'Soccer ball specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        ['Minimum order', `From ${MINIMUM} pieces per style`],
        [
          'Reference models',
          'Five size 5 balls (Kaizen, MaxFly, KURA, ORBX, TORO), 12 to 32 panels',
        ],
        [
          'Custom options',
          'Your logo, custom colors, full-panel artwork, and other covers, foam, bladders or sizes',
        ],
        ['Licensing note', 'Made to order under your label; none carries a FIFA mark'],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a ball order works',
    questions: [
      ...BALL_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...ACCESSORY_SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a ball to make?',
    productLine: { words: /\bball\b/i },
    garmentsLede:
      'Turn each ball, zoom in and check the print on every panel. Each page lists the full specification. Share the link with your team before anyone pays for a sample.',
    films: {
      heading: '360° ball films',
      items: [
        { label: 'KAIZEN 360°', path: '/videos/kaizen-360' },
        { label: 'MAXFLY 360°', path: '/videos/maxfly-360' },
        { label: 'KURA 360°', path: '/videos/kura-360' },
        { label: 'ORBX 360°', path: '/videos/orbx-360' },
        { label: 'TORO 360°', path: '/videos/toro-360' },
      ],
    },
  },
  /*
   * ⚠️ THE FOOTBALL KIT PAGE (owner's plan, approved 2026-12-06): a product line page inside Teamwear,
   * as the soccer ball page is inside Sports Accessories. WHY: AI answers for "custom football kit
   * manufacturer" named only other makers, and Yandex measured "custom football kit" at 2,521
   * searches a month in Russian, the largest term measured. ONE page, no UK or EU copy: Google's spam
   * policy counts pages "targeted at specific regions or cities that funnel users to one page" as
   * doorways, so the UK and the EU are answered by real content here.
   *
   * "FOOTBALL KIT" LEADS and the text says "soccer" (answer 3); the minimum is 20 kits, not 50 pieces
   * per style (answer 2, `footballKit.ts`), the one buyer page whose description does not say "from 50
   * pieces per style". `words` picks exactly the five soccer tops of the 19 teamwear garments: the
   * four whose type says "Soccer" and the training bib, "Training Bib (Scrimmage Vest)" (types read
   * live on 2026-12-06). Shorts, socks and goalkeeper kit have no 3D reference yet, so their lines are
   * plain words.
   */
  {
    path: '/custom-football-kit-manufacturer',
    familySlug: 'teamwear-uniforms',
    title: 'Custom Football Kit Manufacturer Pakistan',
    description: `Custom football kits for clubs: match shirts, shorts and goalkeeper kit, made under your label in Sialkot, Pakistan, from ${FOOTBALL_KIT_MINIMUM} kits. See the jerseys in 3D.`,
    eyebrow: `[ Football Kit · From ${FOOTBALL_KIT_MINIMUM} kits ]`,
    heading: 'Custom football kits,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a football kit manufacturer in Sialkot, Pakistan, making soccer kits for clubs under your own label. Orders start at ${FOOTBALL_KIT_MINIMUM} kits, and you can typically split that minimum across sizes. A sample usually takes ${SAMPLE_DAYS} working days.`,
    makesHeading: 'What we make for clubs',
    makes: [
      // Three garments (R-CVN, R-CSS, R-VPJ), so the line jumps to the cards. No printing method in
      // the words (owner, 2026-12-06): the printing question below names them.
      { group: 'Match shirts', garments: 'V-neck, polo-collar and performance jerseys.' },
      // Two garments (R-SRS, R-FFT): it jumps too.
      { group: 'Training', garments: 'Raglan tees and training bibs.' },
      { group: 'Shorts', garments: 'Match shorts in your club colors.', plain: true },
      {
        group: 'Socks',
        garments: `Match socks from our partner makers, from ${FOOTBALL_SOCKS_MINIMUM} pairs.`,
        plain: true,
      },
      { group: 'Goalkeeper kit', garments: 'Goalkeeper shirts and shorts.', plain: true },
      {
        group: 'Match balls',
        garments: 'Match and training soccer balls under your label.',
        href: '/custom-soccer-ball-manufacturer',
      },
    ],
    specTable: {
      caption: 'Football kit specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        [
          'Kit minimum',
          `From ${FOOTBALL_KIT_MINIMUM} kits (shirt and shorts), typically split across sizes`,
        ],
        [
          'Match socks',
          `From ${FOOTBALL_SOCKS_MINIMUM} pairs, ordered with kits (supplied by partner makers)`,
        ],
        [
          'Other pieces',
          `${STANDARD_MINIMUM} pieces per style, or a ${MINIMUM}-piece first-order test run`,
        ],
        ['Sample turnaround', `Usually ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'Match shirts, training raglan tees and bibs, shorts, goalkeeper kit and matching balls',
        ],
        [
          'Personalization',
          'Individual player names and numbers count toward the same minimum; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a kit order works',
    questions: [
      ...FOOTBALL_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Have a club that needs kit?',
    productLine: { words: /\b(?:soccer|scrimmage)\b/i },
    garmentsLede:
      'Every top below has its own 3D page. Turn it, zoom in and check the print, the fabric composition, the weight and the fit. Share the link with your club before anyone pays for a sample.',
    caseStudy: DUTCH_CLUB_CASE_STUDY,
  },
  {
    path: '/custom-american-football-uniform-manufacturer',
    familySlug: 'teamwear-uniforms',
    title: 'Custom American Football Uniform Manufacturer',
    description: `Custom American football jerseys and full uniforms made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ American Football · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Custom American football uniforms,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a custom American football uniform manufacturer in Sialkot, Pakistan, making men’s and women’s jerseys and full uniforms under your own label. Orders start at ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order, split across sizes. A\u00a0sample usually takes ${SAMPLE_DAYS} working days.`,
    makesHeading: 'What we make for American football programs',
    makes: [
      {
        group: 'Men’s jerseys',
        garments: 'Game and practice jerseys built around your panel layout.',
      },
      { group: 'Women’s jerseys', garments: 'Tailored women’s American football jerseys.' },
      { group: 'Full uniforms', garments: 'Coordinated jersey and padded trouser uniform sets.' },
      {
        group: 'All teamwear',
        garments: 'Soccer kits, tennis, cycling and training apparel for multi-sport clubs.',
        href: '/custom-teamwear-manufacturer',
      },
    ],
    specTable: {
      caption: 'American football uniform specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        [
          'Minimum order',
          `${STANDARD_MINIMUM} pieces per style (${MINIMUM}-piece test run for a first order), split across sizes`,
        ],
        ['Sample turnaround', `Typically ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'Men’s and women’s game and practice jerseys, coordinated full uniform sets with padded trousers',
        ],
        [
          'Personalization & fit',
          'Individual player names, numbers, and custom panel layouts; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a uniform order works',
    questions: [
      ...AMERICAN_FOOTBALL_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Need uniforms for your program?',
    productLine: { words: /\bamerican football\b/i },
  },
  {
    path: '/custom-leggings-and-sports-bra-manufacturer',
    familySlug: 'sportswear',
    title: 'Custom Leggings & Sports Bra Manufacturer',
    description: `Private label compression tights, yoga leggings and high-support sports bras made in Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Leggings & Sports Bras · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Custom leggings and sports bras,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a custom leggings and sports bra manufacturer in Sialkot, Pakistan, making compression tights, yoga leggings and high-support sports bras under your own label. Orders start at ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order. A\u00a0sample usually takes ${SAMPLE_DAYS} working days.`,
    makesHeading: 'What we make for studio and training brands',
    makes: [
      {
        group: 'Compression tights',
        garments: 'High-recovery compression yoga and training tights.',
      },
      { group: 'Yoga leggings', garments: 'Soft-stretch studio and everyday activewear tights.' },
      {
        group: 'Sports bras',
        garments: 'High-support nylon-spandex sports bras graded across sizes.',
      },
      {
        group: 'Full activewear range',
        garments: 'Training tops, running shirts, crop sets and layering pieces.',
        href: '/custom-activewear-manufacturer',
      },
    ],
    specTable: {
      caption: 'Leggings and sports bra specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        [
          'Minimum order',
          `${STANDARD_MINIMUM} pieces per style (${MINIMUM}-piece test run for a first order), split across sizes`,
        ],
        ['Sample turnaround', `Typically ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'Compression yoga and training tights, soft-stretch studio leggings, high-support sports bras',
        ],
        [
          'Construction & branding',
          'Nylon-spandex blends, flatlock seams, custom sizing, woven labels and heat transfers; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How an activewear order works',
    questions: [
      ...LEGGINGS_BRA_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Building a leggings or sports bra line?',
    productLine: { words: /\b(?:tights|leggings|sports bra)\b/i },
  },
  {
    path: '/custom-hoodie-and-tracksuit-manufacturer',
    familySlug: 'casual-wear',
    title: 'Custom Hoodie & Tracksuit Manufacturer',
    description: `Custom hoodies, fleece pullovers and organic cotton tracksuits made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Hoodies & Tracksuits · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Custom hoodies and tracksuits,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a custom hoodie and tracksuit manufacturer in Sialkot, Pakistan, making heavyweight hoodies, organic cotton tracksuits and fleece layers under your own label. Orders start at ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order. A\u00a0sample usually\u00a0takes ${SAMPLE_DAYS} working days.`,
    makesHeading: 'What we make in hoodies, fleece and tracksuits',
    makes: [
      {
        group: 'Hoodies',
        garments: 'Cropped and heavyweight hoodies in cotton or recycled blends.',
      },
      {
        group: 'Tracksuits',
        garments: 'Matched top-and-pant tracksuits in organic cotton or performance blends.',
      },
      { group: 'Fleece layers', garments: 'Half-zip fleece pullovers and sherpa fleece jackets.' },
      {
        group: 'Streetwear and casual wear',
        garments: 'Oversized tees, polo shirts and full everyday collections.',
        href: '/private-label-casual-wear-manufacturer',
      },
    ],
    specTable: {
      caption: 'Hoodie and tracksuit specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        [
          'Minimum order',
          `${STANDARD_MINIMUM} pieces per style (${MINIMUM}-piece test run for a first order), split across sizes`,
        ],
        ['Sample turnaround', `Typically ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'Cropped and heavyweight hoodies, organic cotton and performance tracksuits, half-zip and sherpa fleece',
        ],
        [
          'Finishes & washes',
          'Screen printing, puff print, and acid or enzyme washes; 3D reference on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a hoodie or tracksuit order works',
    questions: [
      ...HOODIE_TRACKSUIT_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Ready to sample hoodies or tracksuits?',
    productLine: { words: /\b(?:hoodie|tracksuit|fleece|sweatshirt)\b/i, crossFamily: true },
    caseStudy: US_ACTIVEWEAR_CASE_STUDY,
  },
  {
    path: '/custom-sublimation-sportswear-manufacturer',
    familySlug: 'teamwear-uniforms',
    title: 'Custom Sublimation Sportswear Manufacturer',
    description: `In-house sublimation printing for custom jerseys, skinsuits and sportswear made in Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run.`,
    eyebrow: `[ Sublimation Sportswear · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Custom sublimation sportswear and jerseys,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a custom sublimation sportswear manufacturer in Sialkot, Pakistan, with in-house sublimation printing and precision embroidery on one factory floor. Orders start at ${STANDARD_MINIMUM} pieces per style, or a\u00a0${MINIMUM}-piece test run for a\u00a0first order. A\u00a0sample usually takes ${SAMPLE_DAYS} working days.`,
    makesHeading: 'What we sublimate in-house',
    makes: [
      {
        group: 'Team jerseys',
        garments: 'All-over sublimated soccer, training and American football jerseys.',
      },
      {
        group: 'Cycling and race kit',
        garments: 'Sublimated skinsuits and performance tops built from sponsor sheets.',
      },
      { group: 'Outerwear and polos', garments: 'Sublimated windbreakers and tonal polo shirts.' },
      {
        group: 'Custom football kits',
        garments: 'Club match shirts, shorts and goalkeeper kits.',
        href: '/custom-football-kit-manufacturer',
      },
    ],
    specTable: {
      caption: 'Sublimation sportswear specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        [
          'Minimum order',
          `${STANDARD_MINIMUM} pieces per style (${MINIMUM}-piece test run for a first order), split across sizes`,
        ],
        ['Sample turnaround', `Typically ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'All-over sublimated team jerseys, cycling skinsuits, performance tops, windbreakers and polo shirts',
        ],
        [
          'In-house decoration',
          'Full-coverage sublimation printing and precision embroidery on one factory floor; 3D preview on request',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a sublimation order works',
    questions: [
      ...SUBLIMATION_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...SHARED_QUESTIONS,
    ],
    closingHeading: 'Have artwork that covers the whole garment?',
    productLine: {
      words: /\b(?:sublimat\w*|jersey|skinsuit|polo shirt|american football)\b/i,
      crossFamily: true,
    },
  },
  {
    path: '/low-moq-sportswear-manufacturer',
    familySlug: 'sportswear',
    title: 'Custom Low-MOQ Sportswear Manufacturer',
    description: `Low-MOQ private label sportswear made in Sialkot, Pakistan, from ${STANDARD_MINIMUM} pieces per style or a ${MINIMUM}-piece test run for first orders.`,
    eyebrow: `[ Low-MOQ Sportswear · From ${STANDARD_MINIMUM} pieces per style · ${MINIMUM}-piece test run ]`,
    heading: 'Custom sportswear at a low MOQ,',
    headingAccent: 'made in Pakistan.',
    lede: `RUN APPAREL is a low-MOQ sportswear manufacturer in Sialkot, Pakistan. Our standard minimum is ${STANDARD_MINIMUM} pieces per style, and you can start with a\u00a0${MINIMUM}-piece test run for a\u00a0first order (or ${FOOTBALL_KIT_MINIMUM} kits for custom football kits). Soccer balls and accessories start at ${MINIMUM} pieces per style. A garment sample usually takes ${SAMPLE_DAYS} working days; for a ball, your quote states the time.`,
    makesHeading: 'What you can start with a test run of 50 pieces',
    makes: [
      {
        group: 'Activewear',
        garments: 'Training tops, running shirts, leggings and high-support sports bras.',
        href: '/custom-activewear-manufacturer',
      },
      {
        group: 'Hoodies and casual wear',
        garments: 'Heavyweight hoodies, tracksuits, oversized tees and fleece pullovers.',
        href: '/custom-hoodie-and-tracksuit-manufacturer',
      },
      {
        group: 'Teamwear and football kits',
        garments: `Team jerseys and uniforms, with club football kits starting from ${FOOTBALL_KIT_MINIMUM} kits.`,
        href: '/custom-football-kit-manufacturer',
      },
      {
        group: 'Outerwear',
        garments: 'Windbreakers, softshell jackets and fleece outerwear.',
        href: '/custom-outerwear-manufacturer',
      },
    ],
    specTable: {
      caption: 'Low-MOQ sportswear specifications at a glance',
      columns: ['Specification', 'Details'],
      rows: [
        [
          'Standard & test-run MOQ',
          `${STANDARD_MINIMUM} pieces per style, or a ${MINIMUM}-piece test run for a first order`,
        ],
        [
          'Club football kits',
          `From ${FOOTBALL_KIT_MINIMUM} kits (shirt and shorts), usually split across sizes`,
        ],
        ['Soccer balls and accessories', `From ${MINIMUM} pieces per style`],
        ['Sample turnaround', `Typically ${SAMPLE_DAYS} working days`],
        [
          'Product range',
          'Activewear, leggings and sports bras, hoodies and tracksuits, teamwear, and outerwear',
        ],
        [
          'Shipping & terms',
          'Worldwide from Sialkot, Pakistan (EXW, FCA on request, FOB, CFR, CIF, DAP, DDP)',
        ],
      ],
    },
    stepsHeading: 'How a first test run works',
    questions: [
      ...LOW_MOQ_QUESTIONS,
      ...CLOTHING_QUESTIONS,
      FILES_QUESTION,
      EXPORT_DUTY_QUESTION,
      ...ACCESSORY_SHARED_QUESTIONS,
    ],
    closingHeading: 'Planning your first production run?',
    // The page shows balls among the clothes (owner, 24 Dec 2026). The joined words keep a line under 75 characters.
    garmentsLede:
      'Every product below has its own 3D page. Turn it, zoom in and check the print, the materials, the weight and the fit or size. Share the link with\u00a0your team before anyone pays for a sample.',
    productLine: {
      // "soccer ball" since 24 Dec 2026: Kaizen is a "Match Soccer Ball" and was the one ball missing here.
      words:
        /\b(?:training|running|tights|sports bra|hoodie|tracksuit|soccer jersey|soccer ball|softshell)\b/i,
      crossFamily: true,
    },
  },
]

/**
 * The guides a buyer page lists beside the order guide, by address (`guides.ts` holds their words).
 *
 * Printing and fabrics on every page (owner, 2026-10-08). The country comparison on every page and
 * the start-up cost guide on the activewear page joined on 2026-10-23 (owner's yes): a crawl that
 * day found 2 internal links to each, against 8–9 for the others, and a page few pages link to is
 * one Google reads rarely.
 */
const RANGE_GUIDE_PATHS = [
  '/guides/garment-printing-methods',
  '/guides/sportswear-fabrics-and-weights',
  '/guides/pakistan-vs-china-vs-turkey',
] as const

/**
 * The printing and fabric guides speak of cloth, so the ball page keeps the country guide, and since
 * 2026-11-05 the soccer-ball guide (wave 1 of the buyer library): the one page that explains the
 * builds, sizes and FIFA marks this page sells.
 */
const BALL_GUIDE_PATHS = [
  '/guides/how-soccer-balls-are-made',
  '/guides/pakistan-vs-china-vs-turkey',
] as const

const FAMILY_GUIDE_PATHS: Readonly<Record<string, readonly string[]>> = {
  'teamwear-uniforms': [
    '/guides/how-to-order-team-kits',
    '/guides/dyeing-and-color-matching',
    '/guides/fabric-and-garment-testing',
    '/guides/apparel-design-software',
  ],
  sportswear: [
    '/guides/cost-to-start-an-activewear-brand',
    '/guides/sportswear-fibers',
    '/guides/yarn-count-and-denier',
    '/guides/fabric-and-garment-testing',
    '/guides/apparel-design-software',
  ],
  outerwear: [
    '/guides/outerwear-and-waterproof-fabrics',
    '/guides/stitch-and-seam-types',
    '/guides/fabric-and-garment-testing',
  ],
  'casual-wear': [
    '/guides/yarn-count-and-denier',
    '/guides/clothing-labels',
    '/guides/fabric-and-garment-testing',
  ],
  'sports-accessories': [
    '/guides/apparel-trims',
    '/guides/aql-inspection',
    '/guides/sportswear-compliance-by-market',
  ],
}

/**
 * A product line page's guides, by address. The soccer ball page keeps the two about balls; the
 * football kit page (owner's plan, 2026-12-06) speaks of cloth, so it lists the team kits guide first
 * (colors, numbers, names and sizes for a squad), then the printing, fabrics and country guides.
 */
const LINE_GUIDE_PATHS: Readonly<Record<string, readonly string[]>> = {
  '/custom-soccer-ball-manufacturer': BALL_GUIDE_PATHS,
  '/custom-football-kit-manufacturer': ['/guides/how-to-order-team-kits', ...RANGE_GUIDE_PATHS],
  '/custom-american-football-uniform-manufacturer': [
    '/guides/how-to-order-team-kits',
    '/guides/sportswear-pattern-making',
    ...RANGE_GUIDE_PATHS,
  ],
  '/custom-leggings-and-sports-bra-manufacturer': [
    '/guides/sportswear-fibers',
    '/guides/yarn-count-and-denier',
    ...RANGE_GUIDE_PATHS,
  ],
  '/custom-hoodie-and-tracksuit-manufacturer': [
    '/guides/clothing-labels',
    '/guides/yarn-count-and-denier',
    ...RANGE_GUIDE_PATHS,
  ],
  '/custom-sublimation-sportswear-manufacturer': [
    '/guides/dyeing-and-color-matching',
    '/guides/how-to-order-team-kits',
    ...RANGE_GUIDE_PATHS,
  ],
  '/low-moq-sportswear-manufacturer': [
    '/guides/minimum-order-and-samples',
    '/guides/how-a-private-label-order-works',
    ...RANGE_GUIDE_PATHS,
  ],
}

/**
 * The factory photo that is the whole background of "How an order works" on four buyer pages
 * (owner, 2026-11-05: one different photo per page, picked from the pictures the site already has,
 * none repeated; then "I do not want the images to be cut" and the photo as the whole background,
 * so each is a WHOLE picture, `WHOLE_PHOTOS` in `factoryPhotos.ts`). Keyed by family, so the soccer
 * ball page (the accessories family's second page, `productLine`) and the accessories page draw
 * none: the owner chose the four main pages.
 *
 * ⚠️ THESE ARE PICTURES OF ROOMS, NOT OF THE GARMENT: a printing room on the teamwear page is true
 * of the factory, it is not a photo of a team shirt being made (the owner accepted this for now,
 * 2026-11-05; swap a slug here when garment-specific photos exist). A test fails if a slug names
 * no whole photo, or two pages share one.
 *
 * Three of the four were swapped on 2026-12-09 (owner, "Build all of it"), when garment photos
 * came: a print on a sweatshirt for teamwear, a sports top stretched for sportswear, finished
 * sweatshirts for casual wear. Outerwear keeps its room photo: no outerwear garment photo yet.
 */
export const ORDER_PHOTO_BY_FAMILY: Readonly<Record<string, string>> = {
  'teamwear-uniforms': 'whole-print-sweatshirt',
  sportswear: 'whole-stretch',
  outerwear: 'whole-hand-inspection',
  'casual-wear': 'whole-finished-hoodies',
}

/** The slug of the whole photo a buyer page draws behind its order block, or null for none. */
export function orderPhotoSlug(page: FamilyPage): string | null {
  if (page.productLine) return null
  return ORDER_PHOTO_BY_FAMILY[page.familySlug] ?? null
}

export function rangeGuidePaths(page: FamilyPage): readonly string[] {
  if (page.productLine) {
    const paths = LINE_GUIDE_PATHS[page.path]
    // A new line page with no guides named here fails loudly at build, rather than borrowing the
    // ball's guides (which is what every line page got until the football page, 2026-12-06).
    if (!paths) throw new Error(`familyPages: no guides for the product line page ${page.path}`)
    return paths
  }
  return [...RANGE_GUIDE_PATHS, ...(FAMILY_GUIDE_PATHS[page.familySlug] ?? [])]
}

/** The buyer page for a family, or null when the owner has not approved one yet. */
export function familyPageFor(family: Family): FamilyPage | null {
  return FAMILY_PAGES.find((page) => page.familySlug === family.slug && !page.productLine) ?? null
}

/** The family a buyer page shows. Throws on a slug `FAMILIES` does not hold: a typo, caught at build. */
export function familyOf(page: FamilyPage): Family {
  const family = FAMILIES.find((entry) => entry.slug === page.familySlug)
  if (!family) throw new Error(`familyPages: no family "${page.familySlug}" in FAMILIES`)
  return family
}

/**
 * The garments a buyer page shows: its family's, or for a product line those whose type has one of
 * its words. The page and its sitemap entry (`searchVisibility.ts`) both read this one rule.
 */
export function garmentsOn<Garment extends { category?: string; garmentType?: string }>(
  page: FamilyPage,
  garments: readonly Garment[],
): Garment[] {
  const { name } = familyOf(page)
  const line = page.productLine
  return garments.filter(
    (garment) =>
      (line?.crossFamily || garment.category === name) &&
      (!line || line.words.test(garment.garmentType ?? '')),
  )
}

/**
 * Where a family's card or link should lead: its buyer page, else its group on the products page.
 *
 * ⚠️ ONE PAGE PER JOB (polish S1, the owner's answer Q24, 2026-10-04). A family's garments were
 * listed twice, on its buyer page and on its filtered gallery (`/products?family=<slug>`), and the
 * two linked to each other (visual audit VA-33). The buyer page is the ONLY list of its family now;
 * the products page shows every family under its own heading, which links here; and the filter's
 * addresses forward (`familyFilterForward`).
 */
export function familyHref(family: Family): string {
  return familyPageFor(family)?.path ?? `/products#${family.slug}`
}

/**
 * What a family with nothing to show says, in the owner's words: "[ ask us ]" since 2026-10-17
 * (home page audit, Q13: these are made today, only their 3D pages are missing), "[ soon ]" from
 * Q21 (2026-10-04) until then, which read as "not made yet" beside a real backpack photo. Its group on the products page and its card on the home page
 * both read these (polish F8), so the two cannot drift apart. The card goes straight to Contact:
 * its group holds no garments, and a buyer who clicked a picture of backpacks met an empty list.
 */
export const FAMILY_SOON = {
  label: '[ ask us ]',
  ask: 'Ask what we make',
  href: '/contact',
} as const

/**
 * Whether a family says "[ ask us ]": no page AND no garment yet (today, Sports Accessories). Once a
 * garment of it is published, its group lists it and its card opens that group, page or not; a
 * "soon" over a garment on show would be wrong.
 */
export function familyIsSoon(family: Family, garments: number): boolean {
  return garments === 0 && !familyPageFor(family)
}

/**
 * Where an old family-filter address forwards (polish S3): `/products?family=outerwear` to the
 * outerwear page, a family with no page to its group, and an empty or unknown value to the whole
 * products page. Sent links and anything a search engine had kept keep working, and land where the
 * family is listed now (Google, "Consolidate duplicate URLs", 10 July 2026).
 */
export function familyFilterForward(slug: string | undefined): string {
  const family = familyBySlug(slug)
  return family ? familyHref(family) : '/products'
}
