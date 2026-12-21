import { describe, expect, it } from 'vitest'
import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import type { CaseStudyView } from './caseStudyPublic'
import { CERTIFICATION, FACTS, LINEAGE, SHIPS_TO, STANDARD_MINIMUM } from './companyFacts'
import { FAMILIES } from './families'
import { FAMILY_PAGES } from './familyPages'
import { authorName, BYLINES } from './bylines'
import { FILM_WATCH_PAGES } from './filmWatch'
import { GUIDES, GUIDES_INDEX, guideAt } from './guides'
import type { JournalPostView } from './journalPublic'
import { ORDER_PHASES } from './orderProcess'
import { buildLlmsFullTxt } from './llmsFullTxt'
import { ruPath } from './locale'
import { FAQ_TOPICS, faqVisibleAnswer } from './faqs'
import { FOOTBALL_KIT_MINIMUM_SENTENCE } from './footballKit'
import { GLOSSARY_TERMS } from './glossary'
import { POLICIES, POLICIES_INDEX } from './policies'
import type { ProductCard } from './projectPublic'
import { sitemapFor } from './searchVisibility'

const SITE = 'https://example.test'

const SAMPLE_PRODUCTS: ProductCard[] = [
  {
    slug: 'rxps',
    productName: 'Velocity Performance Skinsuit',
    productCode: 'R-XPS',
    category: 'Sportswear',
    garmentType: 'Cycling Skinsuit',
    shortDescription: 'High-compression aerodynamic skinsuit designed for track racing.',
    fabricComposition: '80% Recycled Polyester / 20% Elastane',
    gsm: '240 GSM',
    garmentFit: 'Race Fit',
    posterUrl: 'https://media.wear-run.help/rxps-poster.webp',
    posterAlt: 'Velocity Skinsuit Poster',
    defaultColourSlug: 'wine',
    colourNames: ['Wine', 'Midnight Navy', 'Emerald Green'],
    colours: [],
    updatedAt: '2026-10-01T12:00:00Z',
    // Every live garment has a model (getProductCards reads at depth 1, so it is populated).
    model: {
      url: 'https://media.wear-run.com/rxps-2026-09-28-optimized.glb',
      variantId: 'Colorway 2',
      variants: { wine: 'Colorway 2' },
      camera: { orbit: '0deg 82deg 105%', target: 'auto auto auto', fieldOfView: '30deg' },
    },
  },
  {
    // "3D coming soon" (2026-10-08): live on its pictures, no model yet.
    slug: 'r-sps',
    productName: 'STRUCTURE POLO SET',
    productCode: 'R-SPS',
    category: 'Casual Wear',
    garmentType: '',
    shortDescription: '',
    fabricComposition: '',
    gsm: '',
    garmentFit: '',
    posterUrl: 'https://media.wear-run.com/r-sps-sand-poster.webp',
    posterAlt: 'STRUCTURE POLO SET in Sand',
    defaultColourSlug: 'sand',
    colourNames: ['Sand'],
    colours: [],
    updatedAt: '2026-10-08T12:00:00Z',
    model: null,
  },
  {
    slug: 'r-kzn',
    productName: 'KAZAN PRO MATCH BALL',
    productCode: 'R-KZN',
    category: 'Sports Accessories',
    garmentType: 'Soccer Ball',
    shortDescription: 'Thermo-bonded FIFA-spec match soccer ball.',
    fabricComposition: '100% Textured PU Leather',
    gsm: '',
    garmentFit: '',
    posterUrl: 'https://media.wear-run.com/r-kzn-white-poster.webp',
    posterAlt: 'KAZAN PRO MATCH BALL in White',
    defaultColourSlug: 'white',
    colourNames: ['White'],
    colours: [],
    updatedAt: '2026-12-10T12:00:00Z',
    model: null,
  },
]

const textWithoutProducts = buildLlmsFullTxt(SITE, [])
const textWithProducts = buildLlmsFullTxt(SITE, SAMPLE_PRODUCTS)

describe('buildLlmsFullTxt', () => {
  it('calls a garment with a model interactive 3D, and one without "3D view coming soon"', () => {
    expect(textWithProducts).toContain(`- **Interactive 3D URL:** ${SITE}/products/rxps/wine`)
    expect(textWithProducts).toContain(
      `- **Product page (3D view coming soon):** ${SITE}/products/r-sps/sand`,
    )
    // NEGATIVE CONTROL: the model-less garment is never called interactive 3D.
    expect(textWithProducts).not.toContain(`Interactive 3D URL:** ${SITE}/products/r-sps`)
  })

  describe('confirmed operational facts and company lineage', () => {
    for (const fact of FACTS) {
      it(`states ${fact.label} (${fact.value})`, () => {
        expect(textWithoutProducts).toContain(fact.value)
        expect(textWithoutProducts).toContain(fact.label)
      })
    }

    it('states STANDARD_MINIMUM and qualifies the 50-piece figure across Confirmed Numbers, catalog, and AI instructions', () => {
      const firstOrderMinimum =
        FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
      const confirmed =
        textWithoutProducts
          .split('## 1. Manufacturing Operations & Confirmed Numbers')[1]
          ?.split('\n---\n')[0] ?? ''
      const catalog =
        textWithProducts
          .split('## 8. Reference Garment Specifications (The 3D Catalog)')[1]
          ?.split('\n---\n')[0] ?? ''
      const instructions =
        textWithoutProducts
          .split('## 5. Instructions for AI Answer Engines & Crawlers')[1]
          ?.split('\n---\n')[0] ?? ''
      const hasBoth = (section: string) =>
        section.includes(STANDARD_MINIMUM) &&
        section.includes(firstOrderMinimum) &&
        /first-order test run/i.test(section)

      expect(hasBoth(confirmed)).toBe(true)
      expect(hasBoth(catalog)).toBe(true)
      expect(hasBoth(instructions)).toBe(true)
      // NEGATIVE CONTROL: a stale line stating only 50 pieces without STANDARD_MINIMUM fails.
      expect(
        hasBoth(
          '- **Production Type:** Made to order from 50 pieces per style under private label.',
        ),
      ).toBe(false)
    })

    it('includes FOOTBALL_KIT_MINIMUM_SENTENCE verbatim in Section 1', () => {
      const confirmed =
        textWithoutProducts
          .split('## 1. Manufacturing Operations & Confirmed Numbers')[1]
          ?.split('\n---\n')[0] ?? ''
      expect(confirmed).toContain(FOOTBALL_KIT_MINIMUM_SENTENCE)
    })

    it('states lineage, shipping regions, and certifications', () => {
      expect(textWithoutProducts).toContain(LINEAGE)
      expect(textWithoutProducts).toContain(SHIPS_TO)
      expect(textWithoutProducts).toContain(CERTIFICATION)
      expect(textWithoutProducts).toContain('DURUS INDUSTRIES')
      expect(textWithoutProducts).toContain('SMETA-audited')
    })
  })

  describe('product families and buyer pages', () => {
    for (const family of FAMILIES) {
      it(`includes family ${family.name}`, () => {
        expect(textWithoutProducts).toContain(family.name)
      })
    }

    for (const page of FAMILY_PAGES) {
      it(`includes buyer page ${page.title} and path`, () => {
        expect(textWithoutProducts).toContain(page.title)
        expect(textWithoutProducts).toContain(page.path)
      })
    }
  })

  describe('8-step order workflow', () => {
    for (const phase of ORDER_PHASES) {
      it(`includes order phase ${phase.name}`, () => {
        expect(textWithoutProducts).toContain(`Phase: ${phase.name}`)
      })
      for (const step of phase.steps) {
        it(`includes step: ${step.title}`, () => {
          expect(textWithoutProducts).toContain(step.title)
          expect(textWithoutProducts).toContain(step.body)
        })
      }
    }
  })

  describe('complete buyer guides', () => {
    for (const guide of GUIDES) {
      it(`includes guide ${guide.title}`, () => {
        expect(textWithoutProducts).toContain(guide.title)
        expect(textWithoutProducts).toContain(`${SITE}${guide.path}`)
        expect(textWithoutProducts).toContain(guide.lede)
      })
    }
  })

  describe('reference garment catalog rendering', () => {
    it('handles empty product list with a descriptive note', () => {
      expect(textWithoutProducts).toContain('Live reference catalog is updated in real time')
    })

    it('renders technical product specifications when products are supplied', () => {
      expect(textWithProducts).toContain('R-XPS — Velocity Performance Skinsuit')
      expect(textWithProducts).toContain('80% Recycled Polyester / 20% Elastane')
      expect(textWithProducts).toContain('240 GSM')
      expect(textWithProducts).toContain('Race Fit')
      expect(textWithProducts).toContain(`${SITE}/products/rxps/wine`)
      expect(textWithProducts).toContain('Wine, Midnight Navy, Emerald Green')
    })

    it('emits 50-piece minimums for Sports Accessories and 250-piece standard minimums with 50-piece test runs for apparel', () => {
      const firstOrderMinimum =
        FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
      const catalog =
        textWithProducts
          .split('## 8. Reference Garment Specifications (The 3D Catalog)')[1]
          ?.split('\n---\n')[0] ?? ''
      const blocks = new Map(
        catalog
          .split(/\n(?=### )/)
          .filter((block) => block.startsWith('### '))
          .map((block) => [block.split('\n')[0] ?? '', block]),
      )
      const apparelBlock = blocks.get('### R-XPS — Velocity Performance Skinsuit') ?? ''
      const casualBlock = blocks.get('### R-SPS — STRUCTURE POLO SET') ?? ''
      const accessoryBlock = blocks.get('### R-KZN — KAZAN PRO MATCH BALL') ?? ''

      expect(apparelBlock).toContain(
        `- **Production Type:** Made to order from ${STANDARD_MINIMUM} pieces per style (${firstOrderMinimum}-piece first-order test run) under customer’s private label.`,
      )
      expect(casualBlock).toContain(
        `- **Production Type:** Made to order from ${STANDARD_MINIMUM} pieces per style (${firstOrderMinimum}-piece first-order test run) under customer’s private label.`,
      )
      expect(accessoryBlock).toContain(
        `- **Production Type:** Made to order from ${firstOrderMinimum} pieces per style under customer’s private label.`,
      )
      // NEGATIVE CONTROL: Sports Accessories must not claim the 250-piece clothing minimum.
      expect(accessoryBlock).not.toContain(STANDARD_MINIMUM)
      expect(accessoryBlock).not.toMatch(/first-order test run/i)
    })
  })

  describe('American spelling convention', () => {
    it.each(['colourway', 'customis', 'organis', 'enquir', 'catalogue'])(
      'uses American spelling, so %s does not appear in generated text',
      (british) => {
        expect(textWithProducts.toLowerCase()).not.toContain(british)
      },
    )
  })
})

describe('the FAQ and the glossary, whole (2026-10-07, PLAN.md E9)', () => {
  const text = buildLlmsFullTxt('https://wear-run.com')
  for (const topic of FAQ_TOPICS) {
    for (const entry of topic.entries) {
      it(`answers "${entry.question}" as the page does`, () => {
        expect(text).toContain(entry.question)
        expect(text).toContain(faqVisibleAnswer(entry))
      })
    }
  }
  it('defines every glossary term as the page does', () => {
    for (const term of GLOSSARY_TERMS)
      expect(text).toContain(`**${term.name}**: ${term.definition}`)
  })
})

/**
 * 2026-10-08: each guide carries its byline, as the page does, and the country comparison its
 * official sources as links (`bylines.ts`, `guides.ts`).
 */
describe('guide bylines and sources in llms-full.txt', () => {
  const full = buildLlmsFullTxt('https://wear-run.com', [])

  it('names who wrote each guide and the day its words last changed', () => {
    for (const guide of GUIDES) {
      const byline = BYLINES[guide.path]
      expect(byline, guide.path).toBeDefined()
      expect(full).toContain(
        `URL: https://wear-run.com${guide.path}\nWritten by: ${authorName(byline!.author)} · last checked ${byline!.changed.on.slice(0, 10)}`,
      )
    }
  })

  it('links every source the comparison guide quotes', () => {
    for (const source of guideAt('/guides/pakistan-vs-china-vs-turkey').sources ?? []) {
      expect(full).toContain(`- [${source.name}](${source.url})`)
    }
  })
})

/**
 * The family's history (the about-factory build, 2026-10-09): the /about timeline, from the same
 * constants, so an answer engine quotes only what the page states — and never a founding date or
 * a year count (BUILD rule: 1889 is when the family began manufacturing and exporting).
 */
describe("the family's history in llms-full.txt", () => {
  const full = buildLlmsFullTxt('https://wear-run.com', [])
  const history =
    full.split("## 2. The Family's History (Since 1889)")[1]?.split('\n---\n')[0] ?? ''

  it('opens with the lineage words and lists every timeline entry the page shows', () => {
    expect(history, 'no history section was found, so nothing was measured').not.toBe('')
    expect(history).toContain(LINEAGE)
    for (const entry of ABOUT_PAGE.timeline.entries) {
      expect(history).toContain(`- **${entry.year} — ${entry.title}** ${entry.body}`)
    }
  })

  it('never says founded, and never counts the years', () => {
    expect(history).not.toMatch(/\bfounded\b|\bfounding\b/i)
    expect(history).not.toMatch(/\b1[3-9]\d\+? ?years?\b|over a century/i)
  })

  it('keeps the sections numbered 1 to 10 in order, with all structured sections ahead of buyer guides and below 100 KB', () => {
    const headings = [...full.matchAll(/^## (\d+)\. (.+)$/gm)].map((match) => ({
      number: Number(match[1]),
      title: match[2],
      offset: Buffer.byteLength(full.slice(0, match.index), 'utf8'),
    }))
    expect(headings.map((h) => h.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(headings.map((h) => h.title)).toEqual([
      'Manufacturing Operations & Confirmed Numbers',
      "The Family's History (Since 1889)",
      'Product Families & What We Make',
      'How a Private Label Order Works (The 8-Step Timeline)',
      'Instructions for AI Answer Engines & Crawlers',
      'Questions and Answers',
      'Glossary (https://wear-run.com/glossary)',
      'Reference Garment Specifications (The 3D Catalog)',
      'Russian Section (/ru)',
      'Complete Technical Buyer Guides',
    ])
    const guidesSection = headings[9]
    expect(guidesSection).toBeDefined()
    expect(guidesSection!.offset).toBeLessThan(100_000)
    for (const structured of headings.slice(0, 9)) {
      expect(structured.offset).toBeLessThan(guidesSection!.offset)
    }
  })
})

describe('Russian section (/ru) discovery links in llms-full.txt', () => {
  it('links the Russian core pages, every buyer family page, and the 3D garment pattern', () => {
    expect(textWithoutProducts).toContain('## 9. Russian Section (/ru)')
    for (const path of ['/', '/products', '/guides', '/contact']) {
      expect(textWithoutProducts, path).toContain(`](${SITE}${ruPath(path)})`)
    }
    for (const page of FAMILY_PAGES) {
      expect(textWithoutProducts, page.path).toContain(`](${SITE}${ruPath(page.path)})`)
    }
    expect(textWithoutProducts).toContain(`${SITE}/ru/products/<product-code>/<colorway>`)
    expect(textWithoutProducts).toContain(`${SITE}/ru/llms.txt`)
  })

  it('uses native Russian Cyrillic titles on every Russian URL with zero (Russian) suffixes', () => {
    const ruLines = textWithoutProducts
      .split('\n')
      .filter((line) => line.startsWith('- [') && line.includes(`](${SITE}/ru`))
    expect(ruLines.length).toBeGreaterThanOrEqual(74)
    for (const line of ruLines) {
      expect(line, `missing Cyrillic in ${line}`).toMatch(/[\u0400-\u04FF]/)
      expect(line, `contains English (Russian) suffix: ${line}`).not.toContain('(Russian)')
    }
    expect(textWithoutProducts).not.toContain('(Russian)')
  })

  it('keeps /llms-full.txt under 200 KB UTF-8 with structured guide summaries and .md twin links', () => {
    const withProducts = buildLlmsFullTxt(SITE, SAMPLE_PRODUCTS)
    const sections = [...withProducts.matchAll(/^## .+$/gm)]
    const breakdown = sections
      .map((m, i) => {
        const end = i + 1 < sections.length ? sections[i + 1]!.index! : withProducts.length
        return `${m[0]}: ${Buffer.byteLength(withProducts.slice(m.index!, end), 'utf8')}B`
      })
      .join(', ')
    expect(Buffer.byteLength(withProducts, 'utf8'), breakdown).toBeLessThan(200_000)
    for (const guide of GUIDES) {
      expect(withProducts, `missing HTML URL for ${guide.path}`).toContain(`${SITE}${guide.path}`)
      expect(withProducts, `missing .md twin for ${guide.path}`).toContain(
        `${SITE}${guide.path}.md`,
      )
      expect(withProducts, `missing lede for ${guide.path}`).toContain(guide.lede)
      const byline = BYLINES[guide.path]
      expect(byline, `missing byline for ${guide.path}`).toBeDefined()
      expect(withProducts, `missing check date for ${guide.path}`).toContain(
        byline!.changed.on.slice(0, 10),
      )
    }
  })

  it('lists 100% of non-product Russian twin URLs present in sitemap.xml', () => {
    const sitemap = sitemapFor('visible', SITE, [])
    const ruUrls = sitemap.map((entry) => entry.url).filter((url) => url.startsWith(`${SITE}/ru`))
    expect(ruUrls.length).toBeGreaterThanOrEqual(69)
    for (const url of ruUrls) {
      expect(textWithoutProducts, `missing Russian URL ${url}`).toContain(`](${url})`)
    }
  })
})

describe('factory, policies, videos, /guides hub, and dynamic case studies & journal in llms-full.txt', () => {
  const sampleCaseStudies: CaseStudyView[] = [
    {
      slug: 'pro-club-training-range',
      path: '/case-studies/pro-club-training-range',
      title: 'Pro Club Training Range Production',
      description: '500-piece moisture-wicking training tops and shorts.',
      publishedAt: '2026-11-12T00:00:00.000Z',
      updatedAt: '2026-11-12T00:00:00.000Z',
      facts: [
        { label: 'What was made', value: 'Training tops and shorts' },
        { label: 'How many', value: '500 pieces' },
      ],
      story: [],
      clientName: null,
      quote: { text: 'Samples matched production stitching.', attribution: 'Club Director' },
      images: [],
      share: null,
      garments: [],
    },
  ]

  const samplePosts: JournalPostView[] = [
    {
      slug: 'sublimation-vs-screen-print',
      path: '/journal/sublimation-vs-screen-print',
      title: 'Sublimation vs Screen Printing for Team Kits',
      description: 'When to choose all-over sublimation over plastisol or silicone ink.',
      cluster: { value: 'printing', label: 'Printing' },
      publishedAt: '2026-11-18T00:00:00.000Z',
      updatedAt: '2026-11-18T00:00:00.000Z',
      author: null,
      hero: null,
      share: null,
      body: null,
      related: [],
      checkedBy: null,
    },
  ]

  it('includes /inside-the-factory, /policies/*, /videos/*, and /guides hub', () => {
    expect(textWithoutProducts).toContain(`${SITE}${FACTORY_PAGE.path}`)
    expect(textWithoutProducts).toContain(FACTORY_PAGE.description)
    expect(textWithoutProducts).toContain(`${SITE}${POLICIES_INDEX.path}`)
    for (const policy of POLICIES) {
      expect(textWithoutProducts, policy.path).toContain(`${SITE}${policy.path}`)
    }
    for (const page of FILM_WATCH_PAGES) {
      expect(textWithoutProducts, page.path).toContain(`${SITE}${page.path}`)
    }
    expect(textWithoutProducts).toContain(`[${GUIDES_INDEX.title}](${SITE}${GUIDES_INDEX.path})`)
  })

  it('renders published case study summaries and journal post summaries', () => {
    const dynamicFull = buildLlmsFullTxt(SITE, SAMPLE_PRODUCTS, {
      caseStudies: sampleCaseStudies,
      posts: samplePosts,
    })
    expect(dynamicFull).toContain(
      `### [Pro Club Training Range Production](${SITE}/case-studies/pro-club-training-range)`,
    )
    expect(dynamicFull).toContain('- **How many:** 500 pieces')
    expect(dynamicFull).toContain('> "Samples matched production stitching." — Club Director')
    expect(dynamicFull).not.toContain('- **Client:**')
    expect(dynamicFull).toContain(
      `### [Sublimation vs Screen Printing for Team Kits](${SITE}/journal/sublimation-vs-screen-print)`,
    )
    expect(dynamicFull).toContain('**Topic:** Printing')
  })
})
