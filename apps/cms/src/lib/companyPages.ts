import { ABOUT_FACTORY_PATHS } from './aboutPages'
import { CERTIFICATION_LINES, LINEAGE, RELATIONSHIP, WHAT_WE_MAKE } from './companyFacts'
import type { GuideBlock } from './guides'

/**
 * The company pages (PLAN.md D3/D4): careers and community.
 *
 * ⚠️ THE OWNER APPROVED THESE WORDS ON 2026-10-07, page by page, from drafts built on the
 * owner's own answers (docs/DECISIONS-BETA-WEBSITE.md D30). Nothing here may state a fact the
 * owner has not given.
 *
 * ⚠️ THE BENEFITS ARE ONE LIST, shared by both pages, so they cannot disagree (PLAN.md D4).
 * The "How to apply" email is the applications inbox, `APPLICATIONS_TO` in `application.ts`
 * (owner, 2026-10-07, D32), and is NEVER typed here — `companyPages.test.ts` refuses an `@` in this file's source. The photos are the
 * owner's factory photos, used only where the section's own words name what they show
 * (`guides.test.ts`'s rule): only the floor and the building exist (C-8, 2026-10-07).
 */

/** One section of a company page, drawn like a guide's. */
export type CompanySection = {
  /** Anchor id inside the page, lowercase and hyphens (`#what-we-offer`, `#training`, `#apply` are load-bearing: LinkedIn points at them). */
  readonly id: string
  readonly heading: string
  /** One of the owner's factory photos (`FACTORY_PHOTOS`), only where the words name it. */
  readonly photo?: string
  readonly blocks: readonly GuideBlock[]
}

export type CompanyPage = {
  readonly path: string
  /** The `<title>`; the layout adds " | RUN APPAREL". */
  readonly title: string
  /** The search-result `<title>`, when the short `title` says too little (owner, 2026-10-26). */
  readonly metaTitle?: string
  /** ≤ 160 characters: the meta description. */
  readonly description: string
  /** The page's mono label, brackets included. */
  readonly eyebrow: string
  /** The one `<h1>`, in two parts: plain, then the single serif accent. */
  readonly heading: string
  readonly headingAccent: string
  readonly lede: string
  readonly sections: readonly CompanySection[]
  /** The links at the foot of the page, in the owner's approved set. */
  readonly links: readonly { readonly href: string; readonly name: string }[]
}

/**
 * The benefits everyone who works here gets (owner C-2, corrected 2026-10-07: PAID EMERGENCY
 * leave, not annual leave) — shared by Careers and Community.
 */
export const WORK_HERE: readonly string[] = [
  'A written contract',
  'Paid emergency leave',
  'A festival bonus at Eid and other celebrations',
  'Medical coverage for the worker and their family',
  'Transport support to and from the works',
  'Training and promotion from within',
]

/*
 * ⚠️ THE CAREERS PAGE IS DRAWN BY ITS OWN LAYOUT SINCE 2026-10-07 (`CareersPage.tsx`): the
 * owner turned down the guides' heading-left, list-right sections for it ("too much empty space
 * on left", "looks AI generated"). The lists below give that layout its structure. Every word in
 * them is already in the approved sections, and `companyPages.test.ts` holds each one to them.
 */

/** The real example under "Training and promotion", one step per role, drawn as a path. */
export const CAREER_PATH = ['Helper', 'Stitcher', 'Line supervisor'] as const

/**
 * The roles, split the way "How to apply" already splits them: floor roles need no CV, office
 * roles include one. The section's list is built from these, so the two cannot disagree.
 */
export const ROLE_GROUPS = [
  {
    name: 'Floor roles',
    roles: ['Stitchers and machinists', 'Cutters and printers', 'Quality checkers'],
  },
  {
    name: 'Office roles',
    roles: ['Merchandisers and coordinators', 'Pattern makers and designers', 'Administrators'],
  },
] as const

/**
 * ⚠️ EACH ROLE LEADS TO THE FORM (owner, 28 Nov 2026). The audit found the six rows drawn like
 * links that did nothing; the owner chose to make them work. Pressing one goes to "What you do"
 * with that answer chosen. "Cutters and printers" covers two answers, so it goes to the first and
 * chooses neither. Laid out as `ROLE_GROUPS` is, row for row; the values are the form's own
 * (`ROLE_OPTIONS` in `application.ts`), and `companyPages.test.ts` holds both.
 */
export const ROLE_ANSWERS: readonly (readonly (readonly string[])[])[] = [
  [['Stitching and machining'], ['Cutting', 'Printing'], ['Quality checking']],
  [['Merchandising and coordination'], ['Pattern making and design'], ['Administration']],
]

/**
 * The careers photos (C-8: floor and building photos only). The hero shows printing, a maker at
 * work; "Life at RUN APPAREL" shows the sewing, checking and packing its sentence names.
 */
export const CAREERS_HERO_PHOTO = 'screen-printing'
export const CAREERS_LIFE_PHOTOS = ['stitching', 'hand-inspection', 'packing'] as const

/**
 * The community photos (C-8: floor and building photos only), for its own layout since
 * 2026-10-07 (`CommunityPage.tsx`, the careers page's reasons): the hero shows the building the
 * lede names; "The works, in pictures" the building from above and the floor its sentence names.
 */
export const COMMUNITY_HERO_PHOTO = 'exterior'
export const COMMUNITY_WORKS_PHOTOS = ['solar-roof', 'stitching'] as const

export const CAREERS_PAGE: CompanyPage = {
  path: '/careers',
  title: 'Careers',
  metaTitle: 'Careers at a Sialkot Sportswear Factory',
  description:
    'Join a family of makers in Sialkot. A written contract, paid emergency leave, a festival bonus, medical coverage, transport, and training from within.',
  eyebrow: '[ Careers ]',
  heading: 'Join a family,',
  headingAccent: 'of makers.',
  lede: `${LINEAGE} If you take pride in craft, there may be a place for you here.`,
  sections: [
    {
      id: 'what-we-offer',
      heading: 'What we offer',
      blocks: [{ kind: 'list', items: WORK_HERE }],
    },
    {
      id: 'training',
      heading: 'Training and promotion',
      blocks: [
        {
          kind: 'text',
          text: 'Training happens on the job. Many of our senior team started as trainees.',
        },
        {
          kind: 'text',
          text: 'One real example, no name: one person on our team started as a helper, became a stitcher, and is now a line supervisor.',
        },
      ],
    },
    {
      id: 'roles',
      heading: 'Who we’re always looking for',
      blocks: [
        {
          kind: 'list',
          items: ROLE_GROUPS.flatMap((group) => group.roles),
        },
        {
          kind: 'text',
          text: 'Everyone is welcome to apply. We keep good candidates on file for future openings.',
        },
      ],
    },
    {
      id: 'apply',
      heading: 'How to apply',
      blocks: [
        // The email line above this text is rendered from `SiteSettings` by `CompanyPage`.
        { kind: 'text', text: 'Tell us what you do and how to reach you.' },
        {
          kind: 'text',
          text: 'Applying for an office role — merchandising and coordination, pattern making and design, or administration — includes your CV. Floor roles do not need one.',
        },
      ],
    },
    {
      id: 'life',
      heading: 'Life at RUN APPAREL',
      // C-8 (2026-10-07): only floor and building photos exist. The words name the floor.
      photo: 'stitching',
      blocks: [
        {
          kind: 'text',
          text: 'The factory floor is where the work in the policies happens: cutting, printing, sewing, checking and packing, on one site in Sialkot.',
        },
      ],
    },
  ],
  links: [
    { href: '/community', name: 'Community' },
    { href: '/policies', name: 'Policies' },
    { href: '/policies/equal-opportunity', name: 'Equal opportunity' },
    // The two policies a new hire lives by, linked from here (owner, 2026-10-26: each had 1-2
    // links pointing to it; claude-seo S-14).
    { href: '/policies/workplace-conduct', name: 'Workplace conduct' },
    { href: '/policies/health-and-vaccination', name: 'Health and vaccination' },
    { href: '/contact', name: 'Contact' },
  ],
}

export const COMMUNITY_PAGE: CompanyPage = {
  path: '/community',
  title: 'Community',
  metaTitle: 'Work and Community in Sialkot Since 1889',
  description:
    'Steady, dignified work is the most important thing RUN APPAREL does for Sialkot — the people, the training and the help in hard times.',
  eyebrow: '[ Community ]',
  heading: 'Steady work, honest craft,',
  headingAccent: 'since 1889.',
  // "is a" is tied with a non-breaking space (the owner's words unchanged): untied, "is" ended a
  // 76-character line at the site measure, one over FA-C-52's 75 (apps/cms/e2e/legibility.spec.ts,
  // 2026-10-07); tied, the longest line is 73 at 768, 1180 and 1440px.
  lede: `Our works sit among the people of Sialkot. Steady, dignified work is the most important thing we do for Sialkot. Their children see that craft is\u00a0a career, not a last resort. ${LINEAGE}`,
  sections: [
    {
      id: 'work',
      heading: 'What work here means',
      // The six benefits are listed on Careers only since 28 Nov 2026: the look-and-feel audit found
      // this page repeating them line for line, and the owner chose a line pointing there instead.
      blocks: [
        {
          kind: 'text',
          text: 'About 10–15% of the people who work here are women, and every role is open to them.',
        },
        {
          kind: 'text',
          text: 'Senior stitchers and cutters train the next generation; many experienced people here started as trainees.',
        },
        {
          kind: 'text',
          text: 'What every job here comes with is listed on our careers page.',
          links: [{ phrase: 'our careers page', href: '/careers' }],
        },
      ],
    },
    {
      id: 'hard-times',
      heading: 'Help in hard times',
      blocks: [
        {
          kind: 'text',
          text: 'We help when the community faces hardship — in floods, emergencies and personal crises.',
        },
      ],
    },
    {
      id: 'buyers',
      heading: 'Why this matters to buyers',
      blocks: [
        {
          kind: 'text',
          text: 'Every order is made by the people on this page. Our policies, in writing, are how that work stays steady.',
        },
      ],
    },
    {
      id: 'the-works',
      heading: 'The works, in pictures',
      // C-8 (2026-10-07): only floor and building photos exist. The words name the building.
      photo: 'exterior',
      blocks: [
        {
          kind: 'text',
          text: 'Our buildings in Sialkot — the works the policies above are practiced in.',
        },
      ],
    },
  ],
  links: [
    { href: '/careers', name: 'Careers' },
    { href: '/policies', name: 'Policies' },
    { href: '/', name: 'Who we are' },
  ],
}

/**
 * The press page (PLAN.md D8; words approved by the owner 2026-10-07). Its email address, photo
 * list and fact rows are in `press.ts`; the first "About" sentence names the legal name from Site
 * Settings at render time (`PressPage.tsx`), so it is not typed here.
 */
export const PRESS_PAGE: CompanyPage = {
  path: '/press',
  title: 'Press',
  metaTitle: 'Press Kit: Facts, Photos and Media Contact',
  description:
    'Company facts, photographs and a direct media contact for journalists and anyone writing about RUN APPAREL, a sportswear manufacturer in Pakistan.',
  eyebrow: '[ Press ]',
  heading: 'For journalists, researchers,',
  headingAccent: 'and the curious.',
  lede: 'Facts, photos and a contact for anyone writing about RUN APPAREL.',
  sections: [
    {
      id: 'about',
      heading: 'About RUN APPAREL',
      blocks: [
        { kind: 'text', text: LINEAGE },
        // How the two companies relate, word for word as every page says it (owner, 2026-12-06).
        { kind: 'text', text: RELATIONSHIP },
        {
          kind: 'text',
          // The families in the words every profile uses (`WHAT_WE_MAKE`, owner 2026-10-11); "those
          // six buildings" are the ones the sentence above names (owner, 2026-12-06, question tool).
          text: `RUN APPAREL makes ${WHAT_WE_MAKE} to order. All cutting, printing, stitching, checking and packing happen in those six buildings.`,
        },
        { kind: 'list', items: CERTIFICATION_LINES },
      ],
    },
    { id: 'quick-facts', heading: 'Quick facts', blocks: [] },
    { id: 'photos', heading: 'Factory photos', blocks: [] },
    { id: 'news', heading: 'News', blocks: [] },
    {
      id: 'media-contact',
      heading: 'Media contact',
      blocks: [{ kind: 'text', text: 'We reply within 24 hours.' }],
    },
  ],
  links: [
    { href: '/community', name: 'Community' },
    { href: '/careers', name: 'Careers' },
    { href: '/policies', name: 'Policies' },
    { href: '/journal', name: 'Journal' },
    { href: '/products', name: 'Products' },
  ],
}

/** Every company address, hub-free and in wiring order. */
export const COMPANY_PATHS: readonly string[] = [
  CAREERS_PAGE.path,
  COMMUNITY_PAGE.path,
  PRESS_PAGE.path,
  // The about and factory pages (the about-factory build, 2026-10-09); their words are in
  // `aboutPages.ts`, which does not fit this file's `CompanyPage` shape.
  ...ABOUT_FACTORY_PATHS,
]
