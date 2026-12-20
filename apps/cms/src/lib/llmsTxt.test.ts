import { describe, expect, it } from 'vitest'
import { llmsTxtProblems } from '../../../../scripts/copy-rules.mjs'
import { TRAINING_ONLY_UAS } from '../../htmlLimitedBots.mjs'
import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import type { CaseStudyView } from './caseStudyPublic'
import { CERTIFICATION, FACTS, LINEAGE, SHIPS_TO, STANDARD_MINIMUM } from './companyFacts'
import { FAMILIES } from './families'
import { FAMILY_PAGES, familyHref } from './familyPages'
import { GUIDES_INDEX } from './guides'
import type { JournalPostView } from './journalPublic'
import { buildLlmsTxt } from './llmsTxt'
import { ruPath } from './locale'
import { sitemapFor } from './searchVisibility'

/**
 * The drift gate for `/llms.txt` (audit FA-N-16).
 *
 * The whole risk of this file is quiet disagreement: a number changes on the home page,
 * nobody remembers there is a second audience reading a second copy, and the site tells a
 * buyer one thing and a language model another. Nothing about that state looks wrong, and
 * an AI answer engine is precisely the reader least likely to be checked by hand.
 *
 * So every assertion below is generated from the same constants the pages render. There
 * is no literal `100,000` in this file either.
 */

const SITE = 'https://example.test'
const text = buildLlmsTxt(SITE)

describe('every confirmed fact reaches the file', () => {
  for (const fact of FACTS) {
    it(`states ${fact.label}`, () => {
      expect(text).toContain(fact.value)
      expect(text).toContain(fact.label)
    })
  }

  it('states STANDARD_MINIMUM and qualifies the 50-piece figure as a first-order test run', () => {
    const confirmed = text.split('## Confirmed numbers')[1]?.split('\n## ')[0] ?? ''
    const firstOrderMinimum =
      FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
    const hasQualifiedMinimum = (section: string) =>
      section.includes(STANDARD_MINIMUM) &&
      section.includes(firstOrderMinimum) &&
      /first-order test run/i.test(section)
    expect(hasQualifiedMinimum(confirmed)).toBe(true)
    // NEGATIVE CONTROL: a section listing only the 50-piece figure without STANDARD_MINIMUM fails.
    expect(hasQualifiedMinimum(`- Minimum order, per style: ${firstOrderMinimum}`)).toBe(false)
  })

  it('carries the shipping regions, the certification paragraph and the 1889 wording', () => {
    expect(text).toContain(SHIPS_TO)
    expect(text).toContain(CERTIFICATION)
    expect(text).toContain(LINEAGE)
  })

  /*
   * The certification paragraph names DURUS INDUSTRIES because a buyer's compliance team
   * checks the holder first. An llms.txt is quoted back verbatim more often than a page
   * is, so dropping the holder here would be worse than dropping it on the page.
   */
  it('names the certificate holder rather than implying the certificates are ours', () => {
    expect(text).toContain('DURUS INDUSTRIES')
    // The holder is still named — DURUS INDUSTRIES for SEDEX/SMETA, the suppliers for OEKO-TEX
    // and GRS — and since 2026-11-04 (legal review) never as RUN's parent, and with no GOTS.
    expect(text).toContain('RUN APPAREL holds no certificates or audits in its own name.')
    expect(text).toContain(
      'Our sister company, DURUS INDUSTRIES, is SEDEX-registered and SMETA-audited',
    )
    expect(text).toContain('SMETA-audited')
    // Owner, 2026-09-29 (corrected the same evening): ISO 9001 and amfori BSCI are the
    // SUPPLIERS', not DURUS's; both companies are registered with the SECP (a regulator, so
    // named, never a logo).
    expect(text).toContain('RUN APPAREL and DURUS INDUSTRIES are sister companies.')
    expect(text).toContain('Our fabric and trim suppliers hold ISO 9001, OEKO-TEX and GRS')
    expect(text).not.toMatch(/DURUS[^.]*ISO 9001/)
    expect(text).toContain('as well as amfori BSCI audits')
    expect(text).toContain(
      'Both companies are registered with the Securities and Exchange Commission of Pakistan (SECP)',
    )
    expect(text).not.toContain('ISO 22000')
    expect(text).not.toContain('SMETA-certified')
  })
})

describe('every family is listed, with a link to its one list (polish S1)', () => {
  for (const family of FAMILIES) {
    it(`lists ${family.name}`, () => {
      expect(text).toContain(family.name)
      expect(text).toContain(`${SITE}${familyHref(family)}`)
    })
  }

  it('names no filter address, which only forwards now', () => {
    expect(text).not.toContain('?family=')
  })
})

describe('the origins come from configuration, not from typing', () => {
  it('uses the origins it is given and hardcodes neither host', () => {
    expect(text).toContain(`${SITE}/products`)
    expect(text).toContain(`${SITE}/contact`)
    expect(text).toContain(`${SITE}/robots.txt`)
    expect(text).not.toContain('wear-run.')
  })

  // The garment pages moved into the site at /products on 2026-09-28 (domain move).
  it('describes the garment URL shape a QR tag actually produces, on this site', () => {
    expect(text).toContain(`${SITE}/products/<product-code>/<colorway>`)
    expect(text).not.toContain('separate host')
  })
})

describe('the conventions this site has already settled', () => {
  /*
   * Owner decision, docs/CUSTOMISATION-COPY-2026-09-04.md: American spelling, because
   * "colorway" is the higher-volume search term in the largest target market. FA-Q-05 was
   * this decision reaching one surface and not the other; a new surface must not reopen it.
   */
  it.each(['colour', 'customis', 'organis', 'enquir', 'catalogue'])(
    'uses American spelling, so %s does not appear',
    (british) => {
      expect(text.toLowerCase()).not.toContain(british)
    },
  )

  /*
   * Prices are absent everywhere by decision, and a model asked "how much?" will invent
   * one from silence. Saying so is the point of the section.
   */
  it('says explicitly that no price exists, rather than leaving it unsaid', () => {
    expect(text).toContain('Prices are deliberately absent')
    expect(text).toContain('would be invented')
  })

  /*
   * 1889 is a family trade, not a founding date — the same reason structuredData.ts omits
   * `foundingDate`. It is the single most quotable line here, so the correction is stated
   * where a summarizer will read it.
   */
  it('warns that 1889 is not the entity’s founding date', () => {
    expect(text).toContain('not the founding date')
  })

  /*
   * FA-Q-07 is still open: every mailto on this site names an unconfirmed address.
   * Repeating it into a file built to be quoted verbatim would multiply the error.
   */
  it('embeds no email address, and points at /contact instead', () => {
    expect(text).not.toMatch(/[\w.-]+@[\w.-]+\.\w+/)
    expect(text).toContain(`${SITE}/contact`)
  })
})

describe('it is a text file', () => {
  it('opens with an H1 and a blockquote summary, as the format asks', () => {
    const lines = text.split('\n')
    expect(lines[0]).toBe('# RUN APPAREL')
    expect(lines.some((line) => line.startsWith('> '))).toBe(true)
  })

  /*
   * ⚠️ THE OBVIOUS ASSERTION IS WRONG HERE. `/<[a-z][^>]*>/` was the first version and it
   * failed on `<product-code>/<colorway>` — the URL-shape placeholder, which is the most
   * useful line in the file. What must not appear is markup, so the check names closing
   * tags and the elements a stray copy-paste would actually bring.
   */
  it('contains no markup', () => {
    expect(text).not.toMatch(/<\/[a-z]/i)
    expect(text).not.toMatch(/<(a|p|div|span|br|html|head|body|script|meta|link)\b/i)
  })
})

describe('it passes Lighthouse 13.5.0’s llms-txt audit (FI-08)', () => {
  it('has an H1, at least one Markdown link, and enough text', () => {
    expect(llmsTxtProblems(text)).toEqual([])
  })

  it('links every page it names instead of printing bare addresses', () => {
    for (const path of ['', '/products', '/contact', '/privacy', '/terms', '/robots.txt']) {
      expect(text).toContain(`](${SITE}${path})`)
    }
    expect(text).toContain(`](${SITE}/sitemap.xml)`)
    for (const family of FAMILIES) {
      expect(text).toContain(`[${family.name}](${SITE}${familyHref(family)})`)
    }
  })
})

/**
 * The Journal and the case studies (PLAN.md E9): named from day one, even before anything is
 * published (owner, 2026-10-07: "Show them right away"; both hubs are indexable when empty).
 */
describe('the Journal and the case studies', () => {
  it('are linked to their hubs while nothing is published', () => {
    expect(text).toContain('## Journal')
    expect(text).toContain(`](${SITE}/journal)`)
    expect(text).toContain(`](${SITE}/case-studies)`)
    expect(llmsTxtProblems(text)).toEqual([])
  })
})

/**
 * Three sentences the findability audit of 2026-10-08 found untrue, read against the live site
 * that day: /products has jump links to each family but filters nothing; the case-studies hub
 * is empty; and robots.txt refuses the training-only crawlers while this file said it allowed
 * every user agent. An AI reader quotes llms.txt as the site's own word, so each is pinned.
 */
describe('says only what the site does (findability audit, 2026-10-08)', () => {
  it('does not call the product list filterable', () => {
    expect(text).not.toMatch(/filterable/i)
    expect(text).toContain('grouped by family')
  })

  it('does not promise case studies that are not published', () => {
    expect(text).not.toContain('orders we have made')
    expect(text).toContain('added as each is published')
  })

  it('names every crawler robots.txt refuses, from the same list robots.txt is built from', () => {
    expect(text).not.toMatch(/allows all user agents/i)
    expect(text).toContain(`${TRAINING_ONLY_UAS.length} crawlers that only gather training data`)
    expect(text).toContain(TRAINING_ONLY_UAS.join(', '))
  })

  // The about and factory pages (the about-factory build, 2026-10-09): each line is built from the
  // page's own title and description, in the file's `- [Title](url) — description` format.
  it('names the about and factory pages in the Company section, in the list format', () => {
    for (const page of [ABOUT_PAGE, FACTORY_PAGE]) {
      expect(text).toContain(`- [${page.title}](${SITE}${page.path}) — ${page.description}`)
      expect(text, `${page.path} fell back to a bare line`).not.toContain(
        `- [${page.path}](${SITE}${page.path})`,
      )
    }
  })
})

describe('Russian section (/ru) discovery links', () => {
  it('links the Russian core pages, every buyer family page, and the 3D garment pattern', () => {
    expect(text).toContain('## Russian Section (/ru)')
    for (const path of ['/', '/products', '/guides', '/contact']) {
      expect(text, path).toContain(`](${SITE}${ruPath(path)})`)
    }
    for (const page of FAMILY_PAGES) {
      expect(text, page.path).toContain(`](${SITE}${ruPath(page.path)})`)
    }
    expect(text).toContain(`${SITE}/ru/products/<product-code>/<colorway>`)
  })

  it('lists 100% of non-product Russian twin URLs present in sitemap.xml', () => {
    const sitemap = sitemapFor('visible', SITE, [])
    const ruUrls = sitemap.map((entry) => entry.url).filter((url) => url.startsWith(`${SITE}/ru`))
    expect(ruUrls.length).toBeGreaterThanOrEqual(69)
    for (const url of ruUrls) {
      expect(text, `missing Russian URL ${url}`).toContain(`](${url})`)
    }
  })
})

describe('dynamic case studies, journal posts, and /guides hub', () => {
  const sampleCaseStudies: CaseStudyView[] = [
    {
      slug: 'european-cycling-team',
      path: '/case-studies/european-cycling-team',
      title: 'Sublimated Cycling Kit Run for a European Team',
      description: '300-piece custom aero jersey and bib order delivered in 5 weeks.',
      publishedAt: '2026-11-10T00:00:00.000Z',
      updatedAt: '2026-11-10T00:00:00.000Z',
      facts: [{ label: 'Quantity', value: '300 pieces' }],
      story: [],
      clientName: null,
      quote: null,
      images: [],
      share: null,
      garments: [],
    },
  ]

  const samplePosts: JournalPostView[] = [
    {
      slug: 'gsm-guide-for-activewear',
      path: '/journal/gsm-guide-for-activewear',
      title: 'Choosing Fabric GSM for Activewear Lines',
      description: 'How fabric weight affects drape, durability, and moisture management.',
      cluster: { value: 'fabrics', label: 'Fabrics' },
      publishedAt: '2026-11-15T00:00:00.000Z',
      updatedAt: '2026-11-15T00:00:00.000Z',
      author: null,
      hero: null,
      share: null,
      body: null,
      related: [],
      checkedBy: null,
    },
  ]

  it('lists the English /guides hub', () => {
    expect(text).toContain(`[${GUIDES_INDEX.title}](${SITE}${GUIDES_INDEX.path})`)
  })

  it('lists published case studies and journal posts and replaces empty-hub wording when published studies exist', () => {
    const dynamicText = buildLlmsTxt(SITE, {
      caseStudies: sampleCaseStudies,
      posts: samplePosts,
    })
    expect(dynamicText).not.toContain('added as each is published')
    expect(dynamicText).toContain(
      `[Sublimated Cycling Kit Run for a European Team](${SITE}/case-studies/european-cycling-team)`,
    )
    expect(dynamicText).toContain(
      `[Choosing Fabric GSM for Activewear Lines](${SITE}/journal/gsm-guide-for-activewear)`,
    )
    expect(llmsTxtProblems(dynamicText)).toEqual([])
  })
})

describe('native Russian metadata, unique family descriptions, and Markdown twin links', () => {
  it('includes Cyrillic titles and descriptions for every Russian URL with zero (Russian) suffixes', () => {
    const ruLines = text
      .split('\n')
      .filter((line) => line.startsWith('- [') && line.includes(`](${SITE}/ru`))
    expect(ruLines.length).toBeGreaterThanOrEqual(74)
    for (const line of ruLines) {
      expect(line, `missing Cyrillic in ${line}`).toMatch(/[\u0400-\u04FF]/)
      expect(line, `contains English (Russian) suffix: ${line}`).not.toContain('(Russian)')
      expect(line, `missing description separator in ${line}`).toContain(' — ')
    }
    expect(text).not.toContain('(Russian)')
    expect(text).toContain(`${SITE}/ru/llms.txt`)
  })

  it('gives all 12 commercial family pages unique descriptions and explicit .md twin links', () => {
    const familyLines = FAMILY_PAGES.map((page) => {
      const line = text.split('\n').find((l) => l.includes(`[${page.title}](${SITE}${page.path})`))
      expect(line, `missing line for ${page.path}`).toBeDefined()
      expect(line, `missing page description for ${page.path}`).toContain(page.description)
      expect(line, `missing .md twin for ${page.path}`).toContain(`${SITE}${page.path}.md`)
      return line!
    })
    const descriptions = familyLines.map((line) => line.split(' — ')[1] ?? '')
    expect(new Set(descriptions).size).toBe(FAMILY_PAGES.length)
  })
})
