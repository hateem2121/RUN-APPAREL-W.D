import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { BYLINES } from './bylines'
import { FACTS, RELATIONSHIP, STANDARD_MINIMUM } from './companyFacts'
import { AREA_SERVED_RU } from './companyFacts.ru'
import { RELATIONSHIP_RU } from './faqs.ru'
import { GUIDES, GUIDES_INDEX } from './guides'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES_INDEX_RU, GUIDES_RU } from './guides.ru'
import { guidesByTopic } from './guideTopics'
import { guideAtRu } from './i18n/ruNames'
import { ORDER_PHASES } from './orderProcess'
import { ORDER_PHASES_RU } from './orderProcess.ru'
import { EMPTY_FOOTER, type ProductCard, type PublicSiteSettings } from './projectPublic'
import { GARMENT_PAGES, SITE_NAME, SITE_ORIGIN, metaTitleOf } from './seo'
import { shareCardFor, shareImageUrl } from './shareImages'
import { TEMPLATE_CATALOG } from './templateCatalog'
import { TEMPLATE_FORM_ID } from './templateDownload'
import {
  aboutPageJsonLd,
  aboutPersonJsonLd,
  articleJsonLd,
  blogJsonLd,
  blogPostingJsonLd,
  breadcrumbTrailJsonLd,
  caseStudiesJsonLd,
  contactPageJsonLd,
  definedTermSetJsonLd,
  factoryPageJsonLd,
  faqJsonLd,
  formatAddress,
  guideArticleJsonLd,
  guideHowToJsonLd,
  guidesCollectionJsonLd,
  guideTemplateJsonLd,
  guideToolJsonLd,
  journalAuthorJsonLdInput,
  organizationJsonLd,
  POSTAL_ADDRESS,
  productListJsonLd,
  serviceJsonLd,
  VERIFIED_DIRECTORY_URLS,
  videoObjectJsonLd,
  webPageJsonLd,
  websiteJsonLd,
} from './structuredData'

const settings = (over: Partial<PublicSiteSettings> = {}): PublicSiteSettings => ({
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
  ...over,
})

const card = (over: Partial<ProductCard> = {}): ProductCard =>
  ({
    slug: 'rxps',
    defaultColourSlug: 'wine',
    productName: 'Velocity Performance Tee',
    productCode: 'R-XPS',
    category: 'Sportswear',
    shortDescription: null,
    posterUrl: null,
    posterAlt: '',
    colourNames: ['Wine'],
    ...over,
  }) as ProductCard

describe('organisation', () => {
  it('carries a stable @id the other blocks can point at', () => {
    // Without it each page declares an unrelated company and a crawler has no reason to
    // treat them as one entity.
    const org = organizationJsonLd(settings())
    expect(org['@id']).toBe(`${SITE_ORIGIN}/#organization`)
    expect(contactPageJsonLd(settings()).mainEntity['@id']).toBe(org['@id'])
  })

  /*
   * 2026-11-16 (owner): the Health Audit's rule gives 2 points for local-business data on the
   * home page, and the site had none. Google's LocalBusiness guide (read 2026-11-16) requires
   * only `name` and `address`, says LocalBusiness is a subtype of Organization, and takes several
   * types as an array, so the ONE company node carries both rather than a second node declaring
   * a second company. Organization stays first and present, which the logo and the @id links rely on.
   */
  it('is one node that is both the Organization and a LocalBusiness with a street address', () => {
    const org = organizationJsonLd(settings())
    expect(org['@type']).toEqual(['Organization', 'LocalBusiness'])
    expect(org.name).toBe(SITE_NAME)
    expect(org.address).toEqual({
      '@type': 'PostalAddress',
      streetAddress: POSTAL_ADDRESS.street,
      addressLocality: POSTAL_ADDRESS.locality,
      postalCode: POSTAL_ADDRESS.postalCode,
      addressCountry: POSTAL_ADDRESS.country,
    })
  })

  // Polish X14: the old picture showed the address of before the domain move.
  it('pictures the company with the home page’s share card, not the old one', () => {
    expect(organizationJsonLd(settings()).image).toBe(`${SITE_ORIGIN}/share/home.jpg?v=3`)
  })

  it('uses the owner uploaded logo when there is one, and the shipped mark otherwise', () => {
    // Same precedence as the browser tab icon, so the two cannot disagree about which
    // mark represents the company.
    // The solid square, not the see-through tab SVG (owner, 2026-12-04).
    expect(organizationJsonLd(settings()).logo).toBe(`${SITE_ORIGIN}/logo-square.png`)
    expect(organizationJsonLd(settings({ logoUrl: '/api/media/file/logo.webp' })).logo).toBe(
      `${SITE_ORIGIN}/api/media/file/logo.webp`,
    )
  })

  it('omits sameAs entirely rather than emitting an empty array', () => {
    // An empty sameAs is a claim that the company has no other presence anywhere, which
    // is not what an empty footer list means.
    expect(organizationJsonLd(settings())).not.toHaveProperty('sameAs')
  })

  /*
   * 2026-10-08: Google's Organization guide (updated 2026-09-08) defines sameAs as a page on
   * another website with more about the company. A wa.me chat link is not one; the number is
   * in `telephone` instead.
   */
  it('never lists the WhatsApp chat link as a profile', () => {
    const org = organizationJsonLd(
      settings({
        footer: {
          ...EMPTY_FOOTER,
          socialLinks: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/company/x' }],
        },
      }),
    )
    expect(JSON.stringify(org.sameAs)).not.toContain('wa.me')
  })

  /*
   * 2026-09-30: measured live, `sameAs` held the WhatsApp link and nothing else, while the
   * footer of the same page linked the company's LinkedIn and Instagram. Those links are
   * how a search engine ties the website to the company's other profiles. They come from
   * the one list the footer prints (`footer.socialLinks`), so the two cannot disagree.
   */
  it('names every profile the footer links, in order and without repeats', () => {
    const org = organizationJsonLd(
      settings({
        footer: {
          ...EMPTY_FOOTER,
          socialLinks: [
            { label: 'LinkedIn', url: 'https://www.linkedin.com/company/run-apparel-pvt-ltd' },
            { label: 'Instagram', url: 'https://www.instagram.com/runapparel.official' },
            {
              label: 'LinkedIn again',
              url: 'https://www.linkedin.com/company/run-apparel-pvt-ltd',
            },
          ],
        },
      }),
    )
    expect(org.sameAs).toEqual([
      'https://www.linkedin.com/company/run-apparel-pvt-ltd',
      'https://www.instagram.com/runapparel.official',
    ])
  })

  it('still names the profiles when there is no WhatsApp number', () => {
    const org = organizationJsonLd(
      settings({
        whatsappNumber: '',
        footer: {
          ...EMPTY_FOOTER,
          socialLinks: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/company/x' }],
        },
      }),
    )
    expect(org.sameAs).toEqual(['https://www.linkedin.com/company/x'])
  })

  /*
   * The owner, 2026-09-29: a 3D reference is available on request, NOT part of every order,
   * and buyers can be from anywhere. The description AI answers are built from must say
   * neither "every garment ships with a 3D reference" nor a closed list of regions.
   */
  it('claims 3D on request only, and serves the whole world', () => {
    const org = organizationJsonLd(settings())
    expect(org.description).not.toMatch(/every garment/i)
    expect(org.description).toMatch(/3D reference[^.]*on request|on request[^.]*3D reference/i)
    expect(org.areaServed).toBe('Worldwide')
  })

  /*
   * Owner, 2026-10-08: the site's name, the registered name, and the short form the pages print.
   * Google's Organization guide asks for the same name and alternateName as the site name.
   */
  it('is named as the site is, with the registered name and the short form beside it', () => {
    const org = organizationJsonLd(settings({ companyName: 'RUN APPAREL (PVT) LTD' }))
    expect(org.name).toBe('RUN APPAREL')
    expect(org.name).toBe(SITE_NAME)
    expect(org.legalName).toBe('RUN APPAREL (PRIVATE) LIMITED')
    expect(org.alternateName).toEqual(['RUN APPAREL (PVT) LTD', 'RUN APPAREL (PRIVATE) LIMITED'])
    expect(websiteJsonLd(settings({ companyName: 'RUN APPAREL (PVT) LTD' })).alternateName).toEqual(
      org.alternateName,
    )
  })

  it('never repeats the site name as an alternate name', () => {
    const org = organizationJsonLd(settings({ companyName: 'RUN APPAREL' }))
    expect(org.alternateName).toEqual(['RUN APPAREL (PRIVATE) LIMITED'])
  })

  /*
   * One number, the one the Contact page shows (owner, 2026-10-26). Google's structured-data
   * policy (updated 2026-07-10) says not to mark up what a visitor cannot see.
   */
  it('gives the one phone number as a single string', () => {
    const org = organizationJsonLd(settings({ whatsappNumber: '+923361777313' }))
    expect(org.telephone).toBe('+92 336 1777313')
  })

  it('states no phone number when the CMS has none', () => {
    expect(organizationJsonLd(settings({ whatsappNumber: '' }))).not.toHaveProperty('telephone')
  })

  it('claims no number the Contact page does not show', () => {
    // The number is the CMS value the page renders through formatPhoneForDisplay, and dials
    // through telHref. Remove either from the page and the structured data would describe a
    // number nobody can see or call.
    const page = readFileSync(
      fileURLToPath(new URL('../components/site/ContactPage.tsx', import.meta.url)),
      'utf8',
    )
    expect(page).toContain('{formatPhoneForDisplay(settings.whatsappNumber)}')
    expect(page).toContain('href={telHref(settings.whatsappNumber)}')
  })

  it('states the address in parts, from the same constant the page renders', () => {
    const org = organizationJsonLd(settings())
    expect(org.address.addressLocality).toBe(POSTAL_ADDRESS.locality)
    expect(org.address.addressCountry).toBe('PK')
    // the visible one-liner must be built from the same parts
    expect(formatAddress()).toContain(POSTAL_ADDRESS.street)
    expect(formatAddress()).toContain(POSTAL_ADDRESS.postalCode)
  })
})

describe('the website (FI-10)', () => {
  it('is a WebSite node for the home page, named as the title and og:site_name name it', () => {
    const site = websiteJsonLd(settings())
    expect(site['@type']).toBe('WebSite')
    expect(site.name).toBe(SITE_NAME)
    expect(site.url).toBe(`${SITE_ORIGIN}/`)
    expect(site['@id']).toBe(`${SITE_ORIGIN}/#website`)
  })

  it('is published by the same organisation node, not a second company', () => {
    expect(websiteJsonLd(settings()).publisher['@id']).toBe(organizationJsonLd(settings())['@id'])
  })
})

describe('the product list', () => {
  it('points every item at its garment page in the /products folder', () => {
    // The garment pages moved onto this site on 2026-09-28 (they were on
    // viewer.wear-run.help); each item names the page the card links to.
    const list = productListJsonLd([card(), card({ slug: 'r-xmp', defaultColourSlug: 'navy' })])
    for (const item of list.itemListElement) {
      expect(item.url.startsWith(`${GARMENT_PAGES}/`)).toBe(true)
    }
    expect(list.itemListElement[1]?.url).toBe(`${SITE_ORIGIN}/products/r-xmp/navy`)
  })

  it('numbers positions from 1 and counts what it lists', () => {
    const list = productListJsonLd([card(), card({ slug: 'b' }), card({ slug: 'c' })])
    expect(list.itemListElement.map((i) => i.position)).toEqual([1, 2, 3])
    expect(list.numberOfItems).toBe(3)
  })

  it('is an ItemList and NOT a Product, because there are no prices anywhere', () => {
    // A Product without price or availability is an incomplete claim, and this is a B2B
    // reference catalogue — the viewer's e2e suite asserts the absence of retail
    // language. ItemList describes what the page actually is.
    const json = JSON.stringify(productListJsonLd([card()]))
    expect(json).toContain('"ItemList"')
    expect(json).not.toContain('"Product"')
    expect(json).not.toMatch(/price|offers|availability/i)
  })

  it('survives an empty catalogue without emitting a broken list', () => {
    const list = productListJsonLd([])
    expect(list.numberOfItems).toBe(0)
    expect(list.itemListElement).toEqual([])
  })
})

describe('serialisation safety', () => {
  it('cannot break out of the script element', () => {
    // The HTML parser ends a <script> at the first literal `</script>`, inside a JSON
    // string or not. JsonLd.tsx escapes `<`; this asserts the escape actually defeats a
    // hostile value rather than assuming it.
    const hostile = organizationJsonLd(settings({ companyName: '</script><img src=x onerror=1>' }))
    const rendered = JSON.stringify(hostile).replace(/</g, '\\u003c')
    expect(rendered).not.toContain('</script>')
    expect(rendered).not.toContain('<img')
    // and it is still valid JSON that round-trips to the original value
    expect(JSON.parse(rendered).alternateName[0]).toBe('</script><img src=x onerror=1>')
  })
})

/**
 * FA-N-10 / owner decision D10 — "structured data stays price-free, and says so".
 *
 * ⚠️ THE ROW SCORED 9 AND THE DECISION WAS ONLY HALF GUARDED. `is an ItemList and NOT a
 * Product` above covers ONE builder. D10 is a claim about everything this site emits: a
 * `price`, an `offers` block or an `availability` added to the Organization or the
 * ContactPage would satisfy that test and still put a number on a made-to-order catalogue
 * that has never quoted one. Every garment here is quoted per inquiry after a
 * conversation about quantity and specification; inventing a figure to earn a rich result
 * is a false claim in the one format that travels furthest and is hardest to correct.
 *
 * ⚠️ AND "SAYS SO" IS A PROPERTY OF THE VISIBLE PAGE, NOT OF THE JSON. Google treats
 * structured data that contradicts the page as a spam signal, so the two have to agree —
 * and the page is where a buyer reads it. The second block below pins the sentence.
 *
 * ⚠️ THE GARMENT PAGES' HALF IS GUARDED IN `apps/viewer`, NOT HERE. Since D38 (2026-10-11) a
 * garment page carries no product label at all, only its breadcrumbs, and
 * `apps/viewer/worker/preview.test.ts` ("no product label for crawlers (D38)") asserts that, and
 * that no `price` key reaches its structured data. D10's made-to-order offer was built on
 * 2026-09-07 and removed by D38, because Google reads neither without a price. It is not a gap
 * to close: read D38 in docs/DECISIONS-BETA-WEBSITE.md before adding one back. Recorded here
 * because this is where a reader of FA-N-10 will look.
 */
describe('FA-N-10 — no price anywhere in the structured data, and the page says why', () => {
  const PRICE_SHAPED = /"(?:offers|price|priceCurrency|priceSpecification|availability)"/i
  /** A bare number attached to anything money-shaped, which is what D10 forbids. */
  const NUMERIC_PRICE = /"(?:price|lowPrice|highPrice)"\s*:\s*"?\d/i

  const everything = () =>
    [
      organizationJsonLd(settings()),
      productListJsonLd([card(), card({ slug: 'b', productName: 'Contour Jacket' })]),
      contactPageJsonLd(settings()),
    ].map((block) => JSON.stringify(block))

  it('covers all three builders, not just the gallery', () => {
    // The negative control for the loop: three real blocks, each with real content.
    const blocks = everything()
    expect(blocks).toHaveLength(3)
    for (const block of blocks) expect(block.length).toBeGreaterThan(80)
    expect(blocks.join(' ')).toContain('"ItemList"')
    expect(blocks.join(' ')).toContain('"Organization"')
    expect(blocks.join(' ')).toContain('"ContactPage"')
  })

  it('none of them names an offer, a price or an availability', () => {
    for (const block of everything()) {
      expect(
        PRICE_SHAPED.test(block),
        `a price-shaped key appeared in ${block.slice(0, 60)}…`,
      ).toBe(false)
      expect(NUMERIC_PRICE.test(block)).toBe(false)
    }
  })

  it('THE CONTROL — the same matchers do fire on a block that carries a price', () => {
    // Without this the two assertions above would pass on any regex that never matches.
    const withOffer = JSON.stringify({
      '@type': 'Product',
      offers: { '@type': 'Offer', price: 24.5, priceCurrency: 'USD' },
    })
    expect(PRICE_SHAPED.test(withOffer)).toBe(true)
    expect(NUMERIC_PRICE.test(withOffer)).toBe(true)
  })
})

/**
 * ⚠️ NOTHING ON THE WEBSITE IS NAMED `ProductGroup` (review of 2026-10-11). The products page's
 * group component carried that name for a day, and it is the schema.org type D38 took off the
 * garment pages. If Search Console's product reports come back, RUNBOOK sends a reader looking
 * for a product block, and that search must find the garment-page code, not a component.
 */
function websiteSources(): Array<[string, string]> {
  const cms = fileURLToPath(new URL('../..', import.meta.url))
  const files: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(cms, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (/\.tsx?$/.test(entry.name) && !/\.(?:test|spec)\.tsx?$/.test(entry.name)) {
        files.push(path)
      }
    }
  }
  walk('src')
  walk('e2e')
  return files.map((file) => [file, readFileSync(join(cms, file), 'utf8')])
}

const namedProductGroup = (sources: Array<[string, string]>) =>
  sources.filter(([, source]) => /\bProductGroup\b/.test(source)).map(([file]) => file)

describe('the website names nothing after the type D38 removed', () => {
  it('no source file or test harness uses the name ProductGroup', () => {
    const sources = websiteSources()
    expect(sources.length, 'the walk found no source').toBeGreaterThan(100)
    expect(namedProductGroup(sources)).toEqual([])
  })

  // NEGATIVE CONTROL: the same check sees the name planted in one file.
  it('sees the name planted in a file', () => {
    expect(namedProductGroup([['planted.tsx', 'export function ProductGroup() {}']])).toEqual([
      'planted.tsx',
    ])
  })
})

/**
 * PLAN.md E2 — the policy, company and CMS pages sit at any depth, so their trail is a
 * builder of any depth: Home, then each step, positions from 1, absolute URLs. The visible
 * breadcrumb on the page must be drawn from the same steps (each page's test holds that).
 */
describe('the breadcrumb trail of any depth', () => {
  it('starts at Home, numbers positions from 1 and gives absolute URLs', () => {
    const trail = breadcrumbTrailJsonLd([
      { name: 'Policies', path: '/policies' },
      { name: 'Health and safety', path: '/policies/health-and-safety' },
    ])
    expect(trail['@type']).toBe('BreadcrumbList')
    expect(trail.itemListElement.map((item) => item.name)).toEqual([
      'Home',
      'Policies',
      'Health and safety',
    ])
    expect(trail.itemListElement.map((item) => item.position)).toEqual([1, 2, 3])
    expect(trail.itemListElement[0]?.item).toBe(`${SITE_ORIGIN}/`)
    expect(trail.itemListElement[2]?.item).toBe(`${SITE_ORIGIN}/policies/health-and-safety`)
  })

  it('works at one step, where the trail is Home then the page', () => {
    const trail = breadcrumbTrailJsonLd([{ name: 'Careers', path: '/careers' }])
    expect(trail.itemListElement).toHaveLength(2)
    expect(trail.itemListElement[1]?.item).toBe(`${SITE_ORIGIN}/careers`)
  })
})

/**
 * DURUS INDUSTRIES is NOT RUN APPAREL's parent (legal review, 2026-11-04): it is not
 * RUN's holding company, so `parentOrganization` (schema.org: "the larger organization that this organization is a
 * subOrganization of") stated an untrue ownership to every crawler. It was here from PLAN.md
 * E2/T7 until that day. No foundingDate anywhere: 1889 is the family's trade, not this entity's
 * founding.
 */
describe('no parent company in the organisation data', () => {
  it('declares no parentOrganization and does not name DURUS INDUSTRIES as one', () => {
    const org = organizationJsonLd(settings())
    expect(org).not.toHaveProperty('parentOrganization')
    expect(JSON.stringify(org)).not.toMatch(/parentOrganization|subOrganization/)
  })

  it('still declares no foundingDate', () => {
    expect(JSON.stringify(organizationJsonLd(settings()))).not.toContain('foundingDate')
  })
})

/*
 * THE RELATIONSHIP, IN WORDS (owner's plan of 2026-12-06). schema.org V30.1 has no sister-company
 * property for an organisation: the 13 that take one organisation as another's value all say
 * parent, part, owner, member or the like. `disambiguatingDescription` ("a short description of the
 * item used to disambiguate from other, similar items") carries the page's own sentence instead.
 * Google's Organization guide does not read it; any other program gets the words the page says.
 */
describe('the relationship in the organisation data', () => {
  it('says the relationship sentence, word for word, in the page’s language', () => {
    expect(organizationJsonLd(settings()).disambiguatingDescription).toBe(RELATIONSHIP)
    expect(organizationJsonLd(settings(), 'ru').disambiguatingDescription).toBe(RELATIONSHIP_RU)
  })

  /*
   * `sameAs` is "a reference Web page that unambiguously indicates the item's identity", so a
   * DURUS INDUSTRIES page there would say RUN APPAREL is DURUS INDUSTRIES. The list is the
   * footer's (a CMS field), so a DURUS link added there must stop at this node.
   */
  it('never names a DURUS INDUSTRIES page as one of RUN’s own', () => {
    const org = organizationJsonLd(
      settings({
        footer: {
          ...EMPTY_FOOTER,
          socialLinks: [
            { label: 'LinkedIn', url: 'https://www.linkedin.com/company/run-apparel-pvt-ltd' },
            { label: 'Durus', url: 'https://www.linkedin.com/company/durus-industries' },
            { label: 'Durus site', url: 'https://www.durusind.com/' },
          ],
        },
      }),
    )
    expect(org.sameAs).toEqual(['https://www.linkedin.com/company/run-apparel-pvt-ltd'])
  })
})

/**
 * PLAN.md E2: the Journal as a Blog, each post a BlogPosting, a case study an Article (Google's
 * Article guide, updated 2026-09-08: headline, image, datePublished, dateModified, author with
 * name and url; schema.org V30.1). Built from what the page shows, pointing at the company by @id.
 */
describe('the Journal and case-study data', () => {
  const image = { url: 'https://media.wear-run.com/a.jpg', width: 1200, height: 630 }
  const post = {
    path: '/journal/made-properly',
    headline: 'What made properly means',
    description: 'How a garment is checked.',
    image,
    datePublished: '2026-10-08T09:00:00.000Z',
    dateModified: '2026-10-09T10:00:00.000Z',
  }

  it('the hub is a Blog listing its posts by address', () => {
    const blog = blogJsonLd([{ path: post.path, headline: post.headline }])
    expect(blog).toMatchObject({
      '@type': 'Blog',
      '@id': `${SITE_ORIGIN}/journal#blog`,
      url: `${SITE_ORIGIN}/journal`,
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    })
    expect(blog.blogPost).toEqual([
      {
        '@type': 'BlogPosting',
        headline: post.headline,
        url: `${SITE_ORIGIN}${post.path}`,
        inLanguage: 'en',
      },
    ])
  })

  it('a post with no named author is the company’s, by @id', () => {
    const data = blogPostingJsonLd({ ...post, author: null })
    expect(data).toMatchObject({
      '@type': 'BlogPosting',
      '@id': `${SITE_ORIGIN}${post.path}#article`,
      mainEntityOfPage: `${SITE_ORIGIN}${post.path}`,
      headline: post.headline,
      datePublished: post.datePublished,
      dateModified: post.dateModified,
      image: [{ '@type': 'ImageObject', ...image }],
      author: { '@type': 'Organization', '@id': `${SITE_ORIGIN}/#organization`, name: SITE_NAME },
      // Named here too (24 Dec 2026): the node itself is on /journal, and a reader of this page alone
      // had only an address to go by.
      isPartOf: {
        '@type': 'Blog',
        '@id': `${SITE_ORIGIN}/journal#blog`,
        name: 'RUN APPAREL Journal',
        url: `${SITE_ORIGIN}/journal`,
      },
    })
  })

  it('a named author is a Person, with a link only when there is one', () => {
    expect(
      blogPostingJsonLd({
        ...post,
        author: { name: 'A. Writer', url: 'https://www.linkedin.com/in/a' },
      }).author,
    ).toEqual({ '@type': 'Person', name: 'A. Writer', url: 'https://www.linkedin.com/in/a' })
    expect(blogPostingJsonLd({ ...post, author: { name: 'A. Writer' } }).author).toEqual({
      '@type': 'Person',
      name: 'A. Writer',
    })
  })

  it('a post without a usable picture states none rather than an empty one', () => {
    expect(blogPostingJsonLd({ ...post, image: null, author: null })).not.toHaveProperty('image')
  })

  it('a case study is an Article, by the company, part of no blog', () => {
    const data = articleJsonLd({ ...post, path: '/case-studies/club-kit', author: null })
    expect(data['@type']).toBe('Article')
    expect(data).not.toHaveProperty('isPartOf')
    expect(data.author).toMatchObject({ '@id': `${SITE_ORIGIN}/#organization` })
  })

  it('the case-study hub is a CollectionPage of its Articles', () => {
    expect(caseStudiesJsonLd([{ path: '/case-studies/club-kit', headline: 'Club kit' }])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${SITE_ORIGIN}/case-studies#page`,
      url: `${SITE_ORIGIN}/case-studies`,
      name: 'Case studies',
      inLanguage: 'en',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      hasPart: [
        {
          '@type': 'Article',
          headline: 'Club kit',
          url: `${SITE_ORIGIN}/case-studies/club-kit`,
          inLanguage: 'en',
        },
      ],
    })
  })

  it('none of them is Product data or a founding date (G15)', () => {
    const all = JSON.stringify([
      blogJsonLd([]),
      blogPostingJsonLd({ ...post, author: null }),
      articleJsonLd({ ...post, author: null }),
    ])
    expect(all).not.toMatch(/"Product"|foundingDate/)
  })
})

/**
 * The buyer guides as Articles (findability audit, 2026-10-08), from the facts their bylines print
 * (`bylines.ts`). Google's Article guide (updated 2026-09-08): only a name in `author.name`, a
 * Person for a person and an Organization for an organisation. A role names no person, so a
 * guide signed by a role is the company's.
 */
describe('a buyer guide’s Article data', () => {
  const guide = (path: string) => {
    const found = GUIDES.find((entry) => entry.path === path)
    if (!found) throw new Error(path)
    return found
  }

  it('is by the person when the byline names one', () => {
    const data = guideArticleJsonLd(guide('/guides/3d-garment-reference'))
    // Name alone, the role as `jobTitle`, canonical `@id`, `worksFor`, and the profile anchor (site check S-04).
    expect(data.author).toEqual({
      '@type': 'Person',
      '@id': `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      name: 'M. Hateem Jamshaid',
      jobTitle: 'Business Development Director',
      url: `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
    })
    expect(data.inLanguage).toBe('en')
  })

  it('emits one canonical Person @id across /about and /ru/about linked to Organization by @id', () => {
    expect(aboutPersonJsonLd('en')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Person',
      '@id': `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      name: 'M. Hateem Jamshaid',
      jobTitle: 'Business Development Director',
      url: `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
    })
    expect(aboutPersonJsonLd('ru')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Person',
      '@id': `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      name: 'M. Hateem Jamshaid',
      jobTitle: 'Директор по развитию бизнеса',
      url: `${SITE_ORIGIN}/ru/about#m-hateem-jamshaid`,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
    })
    expect(aboutPersonJsonLd('en')['@id']).toBe(aboutPersonJsonLd('ru')['@id'])
    expect(VERIFIED_DIRECTORY_URLS).toEqual([])
  })

  it('is the company’s when the byline is a role, never a role written as a name', () => {
    const data = guideArticleJsonLd(guide('/guides/minimum-order-and-samples'))
    expect(data.author).toEqual({
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: SITE_NAME,
      url: SITE_ORIGIN,
    })
    expect(JSON.stringify(data)).not.toContain('Merchandiser')
  })

  it('dates and pictures every guide from its byline and its own share card, with headline = metaTitleOf', () => {
    for (const entry of GUIDES) {
      const data = guideArticleJsonLd(entry)
      expect(data['@type']).toBe('Article')
      expect(data.headline).toBe(metaTitleOf(entry))
      expect(data).toHaveProperty('abstract', entry.answer)
      expect(data.datePublished).toBe(BYLINES[entry.path]?.published)
      expect(data.dateModified).toBe(BYLINES[entry.path]?.changed.on)
      expect(data.image?.[0]?.url).toBe(shareImageUrl(shareCardFor(entry.path), SITE_ORIGIN))
    }
    // Russian guides emit headline = metaTitleOf(entry), inLanguage: 'ru', and Russian dateModified.
    let distinctDates = 0
    for (const entry of [...GUIDES_RU, ...LIBRARY_GUIDES_RU]) {
      const data = guideArticleJsonLd(entry, 'ru')
      const byline = BYLINES[entry.path]
      expect(data['@type']).toBe('Article')
      expect(data.headline).toBe(metaTitleOf(entry))
      expect(data).toHaveProperty('abstract', entry.answer)
      expect(data.datePublished).toBe(byline?.published)
      expect(data.dateModified).toBe(byline?.changedRu.on)
      expect(data).toHaveProperty('inLanguage', 'ru')
      if (byline && byline.changed.on !== byline.changedRu.on) distinctDates += 1
    }
    expect(distinctDates).toBeGreaterThan(0)
  })

  // NEGATIVE CONTROL: if guideArticleJsonLd ignored metaTitle and emitted guide.title,
  // guides with a distinct metaTitle would mismatch metaTitleOf(entry).
  it('uses metaTitle when present instead of falling back to guide.title (negative control)', () => {
    const withMeta = GUIDES.filter((entry) => entry.metaTitle && entry.metaTitle !== entry.title)
    expect(withMeta.length).toBeGreaterThanOrEqual(6)
    for (const entry of withMeta) {
      const data = guideArticleJsonLd(entry)
      expect(data.headline).toBe(entry.metaTitle)
      expect(data.headline).not.toBe(entry.title)
    }
  })
})

describe('buyer guide WebApplication and DigitalDocument JSON-LD', () => {
  const TOOL_PATHS = [
    '/guides/sportswear-fabrics-and-weights',
    '/guides/shipping-and-import-duties',
    '/guides/how-soccer-balls-are-made',
    '/guides/yarn-count-and-denier',
  ] as const

  const TEMPLATE_PATHS = [
    '/guides/tech-pack-template',
    '/guides/sportswear-pattern-making',
    '/guides/cost-to-start-an-activewear-brand',
    '/guides/how-to-vet-a-clothing-manufacturer',
  ] as const

  const ALL_RU_GUIDES = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]

  it('emits valid WebApplication JSON-LD for all four calculator guides in EN and RU, and null elsewhere', () => {
    const emittedEn: string[] = []
    for (const entry of GUIDES) {
      const data = guideToolJsonLd(entry)
      if (TOOL_PATHS.includes(entry.path as (typeof TOOL_PATHS)[number])) {
        expect(data, entry.path).not.toBeNull()
        if (!data) continue
        emittedEn.push(entry.path)
        expect(data['@context']).toBe('https://schema.org')
        expect(data['@type']).toBe('WebApplication')
        expect(data.url).toMatch(new RegExp(`^${SITE_ORIGIN}${entry.path}#`))
        expect(data['@id']).toBe(data.url)
        expect(data.name.length).toBeGreaterThan(5)
        expect(data.description.length).toBeGreaterThan(10)
        expect(data.applicationCategory).toBe('UtilitiesApplication')
        expect(data.isAccessibleForFree).toBe(true)
        expect(data.offers).toEqual({ '@type': 'Offer', price: '0', priceCurrency: 'USD' })
        expect(data.publisher).toEqual({ '@id': `${SITE_ORIGIN}/#organization` })
        expect(data.isPartOf).toEqual({ '@id': `${SITE_ORIGIN}${entry.path}#article` })
        expect(data.inLanguage).toBe('en')
      } else {
        expect(data, entry.path).toBeNull()
      }
    }
    expect(emittedEn.sort()).toEqual([...TOOL_PATHS].sort())

    for (const entry of ALL_RU_GUIDES) {
      const data = guideToolJsonLd(entry, 'ru')
      if (TOOL_PATHS.includes(entry.path as (typeof TOOL_PATHS)[number])) {
        expect(data, `ru ${entry.path}`).not.toBeNull()
        if (!data) continue
        expect(data['@type']).toBe('WebApplication')
        expect(data.inLanguage).toBe('ru')
        expect(data.url).toMatch(new RegExp(`^${SITE_ORIGIN}/ru${entry.path}#`))
        expect(data.isPartOf).toEqual({ '@id': `${SITE_ORIGIN}/ru${entry.path}#article` })
        expect(data.name).toMatch(/[А-Яа-яЁё]/)
      } else {
        expect(data, `ru ${entry.path}`).toBeNull()
      }
    }
  })

  it('emits valid DigitalDocument JSON-LD for all four template guides in EN and RU, and null elsewhere', () => {
    const emittedEn: string[] = []
    for (const entry of GUIDES) {
      const data = guideTemplateJsonLd(entry)
      if (TEMPLATE_PATHS.includes(entry.path as (typeof TEMPLATE_PATHS)[number])) {
        expect(data, entry.path).not.toBeNull()
        if (!data) continue
        emittedEn.push(entry.path)
        const catalogEntry = Object.values(TEMPLATE_CATALOG).find(
          (item) => item.page === entry.path,
        )
        expect(catalogEntry).toBeDefined()
        expect(data['@context']).toBe('https://schema.org')
        expect(data['@type']).toBe('DigitalDocument')
        expect(data.url).toBe(`${SITE_ORIGIN}${entry.path}#${TEMPLATE_FORM_ID}`)
        expect(data.encodingFormat).toBe(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        expect('isAccessibleForFree' in data).toBe(false)
        expect(data.description).toBe(catalogEntry?.description)
        expect(data.description).not.toBe(entry.description)
        expect(data.description).toMatch(/email after manual review/i)
        expect(data.publisher).toEqual({ '@id': `${SITE_ORIGIN}/#organization` })
        expect(data.isPartOf).toEqual({ '@id': `${SITE_ORIGIN}${entry.path}#article` })
        expect(data.alternateName).toBe(catalogEntry?.fileName)
        expect(data.inLanguage).toBe('en')
      } else {
        expect(data, entry.path).toBeNull()
      }
    }
    expect(emittedEn.sort()).toEqual([...TEMPLATE_PATHS].sort())

    for (const entry of ALL_RU_GUIDES) {
      const data = guideTemplateJsonLd(entry, 'ru')
      if (TEMPLATE_PATHS.includes(entry.path as (typeof TEMPLATE_PATHS)[number])) {
        expect(data, `ru ${entry.path}`).not.toBeNull()
        if (!data) continue
        const catalogEntry = Object.values(TEMPLATE_CATALOG).find(
          (item) => item.page === entry.path,
        )
        expect(catalogEntry).toBeDefined()
        expect(data['@type']).toBe('DigitalDocument')
        expect(data.inLanguage).toBe('ru')
        expect(data.url).toBe(`${SITE_ORIGIN}/ru${entry.path}#${TEMPLATE_FORM_ID}`)
        expect(data.isPartOf).toEqual({ '@id': `${SITE_ORIGIN}/ru${entry.path}#article` })
        expect(data.name).toMatch(/[А-Яа-яЁё]/)
        expect('isAccessibleForFree' in data).toBe(false)
        expect(data.description).toBe(catalogEntry?.descriptionRu)
        expect(data.description).not.toBe(entry.description)
        expect(data.description).toMatch(/после ручной проверки/i)
      } else {
        expect(data, `ru ${entry.path}`).toBeNull()
      }
    }
  })

  it('emits valid HowTo JSON-LD with 8 ordered steps for how-soccer-balls-are-made and how-a-private-label-order-works in EN and RU, and null elsewhere', () => {
    const enBall = GUIDES.find((entry) => entry.path === '/guides/how-soccer-balls-are-made')
    if (!enBall) throw new Error('missing /guides/how-soccer-balls-are-made')
    const enHowTo = guideHowToJsonLd(enBall)
    expect(enHowTo).not.toBeNull()
    expect(enHowTo).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      '@id': `${SITE_ORIGIN}/guides/how-soccer-balls-are-made#howto`,
      url: `${SITE_ORIGIN}/guides/how-soccer-balls-are-made`,
      name: 'How a stitched ball is made, step by step',
      description: enBall.description,
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      isPartOf: { '@id': `${SITE_ORIGIN}/guides/how-soccer-balls-are-made#article` },
    })
    expect(enHowTo?.inLanguage).toBe('en')
    expect(enHowTo?.step).toHaveLength(8)
    expect(enHowTo?.step[0]).toMatchObject({ '@type': 'HowToStep', position: 1 })
    expect(enHowTo?.step[7]).toMatchObject({ '@type': 'HowToStep', position: 8 })

    const ruBall = ALL_RU_GUIDES.find((entry) => entry.path === '/guides/how-soccer-balls-are-made')
    if (!ruBall) throw new Error('missing ru /guides/how-soccer-balls-are-made')
    const ruHowTo = guideHowToJsonLd(ruBall, 'ru')
    expect(ruHowTo).not.toBeNull()
    expect(ruHowTo).toMatchObject({
      '@type': 'HowTo',
      '@id': `${SITE_ORIGIN}/ru/guides/how-soccer-balls-are-made#howto`,
      url: `${SITE_ORIGIN}/ru/guides/how-soccer-balls-are-made`,
      inLanguage: 'ru',
      isPartOf: { '@id': `${SITE_ORIGIN}/ru/guides/how-soccer-balls-are-made#article` },
    })
    expect(ruHowTo?.step).toHaveLength(8)
    expect(ruHowTo?.name).toMatch(/[А-Яа-яЁё]/)

    const enOrder = GUIDES.find((entry) => entry.path === '/guides/how-a-private-label-order-works')
    if (!enOrder) throw new Error('missing /guides/how-a-private-label-order-works')
    const enOrderSteps = ORDER_PHASES.flatMap((phase) => phase.steps)
    const enOrderHowTo = guideHowToJsonLd(enOrder)
    expect(enOrderHowTo).not.toBeNull()
    expect(enOrderHowTo).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      '@id': `${SITE_ORIGIN}/guides/how-a-private-label-order-works#howto`,
      url: `${SITE_ORIGIN}/guides/how-a-private-label-order-works`,
      name: 'The eight steps',
      description: enOrder.description,
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      isPartOf: { '@id': `${SITE_ORIGIN}/guides/how-a-private-label-order-works#article` },
    })
    expect(enOrderHowTo?.inLanguage).toBe('en')
    expect(enOrderHowTo?.step).toEqual(
      enOrderSteps.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: step.title,
        text: step.body,
      })),
    )

    const ruOrder = ALL_RU_GUIDES.find(
      (entry) => entry.path === '/guides/how-a-private-label-order-works',
    )
    if (!ruOrder) throw new Error('missing ru /guides/how-a-private-label-order-works')
    const ruOrderSteps = ORDER_PHASES_RU.flatMap((phase) => phase.steps)
    const ruOrderHowTo = guideHowToJsonLd(ruOrder, 'ru')
    expect(ruOrderHowTo).not.toBeNull()
    expect(ruOrderHowTo).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      '@id': `${SITE_ORIGIN}/ru/guides/how-a-private-label-order-works#howto`,
      url: `${SITE_ORIGIN}/ru/guides/how-a-private-label-order-works`,
      name: 'Восемь шагов',
      description: ruOrder.description,
      inLanguage: 'ru',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      isPartOf: { '@id': `${SITE_ORIGIN}/ru/guides/how-a-private-label-order-works#article` },
    })
    expect(ruOrderHowTo?.step).toEqual(
      ruOrderSteps.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: step.title,
        text: step.body,
      })),
    )

    const howToPaths = new Set([
      '/guides/how-soccer-balls-are-made',
      '/guides/how-a-private-label-order-works',
    ])
    for (const entry of GUIDES) {
      if (howToPaths.has(entry.path)) continue
      expect(guideHowToJsonLd(entry), entry.path).toBeNull()
    }

    // NEGATIVE CONTROLS: stripping `howTo` from the ordered list or removing `orderSteps` yields null.
    const withoutHowTo = {
      ...enBall,
      sections: enBall.sections.map((section) => ({
        ...section,
        blocks: section.blocks.map((block) =>
          block.kind === 'list' ? { ...block, howTo: undefined } : block,
        ),
      })),
    }
    expect(guideHowToJsonLd(withoutHowTo)).toBeNull()

    const withoutOrderSteps = {
      ...enOrder,
      sections: enOrder.sections.map((section) => ({
        ...section,
        blocks: section.blocks.filter((block) => block.kind !== 'orderSteps'),
      })),
    }
    expect(guideHowToJsonLd(withoutOrderSteps)).toBeNull()
  })

  // NEGATIVE CONTROL: a helper that checks every qualifying guide catches a missing node,
  // a contradictory isAccessibleForFree claim, or a fallback to guide.description.
  it('flags a qualifying guide if its WebApplication or DigitalDocument node is omitted or misaligned (negative control)', () => {
    const schemaProblems = (opts?: {
      omitToolPath?: string
      omitTemplatePath?: string
      plantFreeClaimPath?: string
      plantGuideDescPath?: string
    }): string[] => {
      const problems: string[] = []
      for (const entry of GUIDES) {
        const hasTool = entry.sections.some((s) => s.blocks.some((b) => b.kind === 'tool'))
        const hasDownload = entry.sections.some((s) => s.blocks.some((b) => b.kind === 'download'))
        const toolNode = entry.path === opts?.omitToolPath ? null : guideToolJsonLd(entry)
        let templateNode = entry.path === opts?.omitTemplatePath ? null : guideTemplateJsonLd(entry)
        if (templateNode && entry.path === opts?.plantFreeClaimPath) {
          templateNode = { ...templateNode, isAccessibleForFree: true } as typeof templateNode
        }
        if (templateNode && entry.path === opts?.plantGuideDescPath) {
          templateNode = { ...templateNode, description: entry.description }
        }
        if (hasTool && toolNode?.['@type'] !== 'WebApplication') problems.push(`tool:${entry.path}`)
        if (hasDownload) {
          if (templateNode?.['@type'] !== 'DigitalDocument') {
            problems.push(`template:${entry.path}`)
          } else {
            if ('isAccessibleForFree' in templateNode) problems.push(`free:${entry.path}`)
            if (templateNode.description === entry.description) problems.push(`desc:${entry.path}`)
          }
        }
      }
      return problems
    }
    expect(schemaProblems()).toEqual([])
    expect(schemaProblems({ omitToolPath: '/guides/yarn-count-and-denier' })).toEqual([
      'tool:/guides/yarn-count-and-denier',
    ])
    expect(schemaProblems({ omitTemplatePath: '/guides/tech-pack-template' })).toEqual([
      'template:/guides/tech-pack-template',
    ])
    expect(schemaProblems({ plantFreeClaimPath: '/guides/tech-pack-template' })).toEqual([
      'free:/guides/tech-pack-template',
    ])
    expect(schemaProblems({ plantGuideDescPath: '/guides/tech-pack-template' })).toEqual([
      'desc:/guides/tech-pack-template',
    ])
  })
})

/*
 * The about-factory build (2026-10-09): the two new pages' own nodes. They point at the
 * organization the layout already emits on every page, by `@id` — never a second Organization —
 * and neither states a `foundingDate` (1889 is the family's start in manufacturing, not this
 * legal entity's founding, and machine-readable form is where a wrong claim travels furthest).
 */
describe('the about and factory pages’ structured data', () => {
  const page = { title: 'About us', description: 'The about page.', path: '/about' }

  it('/about is an AboutPage about the existing organization with a self-contained WebSite isPartOf', () => {
    const data = aboutPageJsonLd(page)
    expect(data['@type']).toBe('AboutPage')
    expect(data['@id']).toBe(`${SITE_ORIGIN}/about#page`)
    expect(data.url).toBe(`${SITE_ORIGIN}/about`)
    expect(data.about).toEqual({ '@id': `${SITE_ORIGIN}/#organization` })
    expect(data.mainEntity).toEqual({ '@id': `${SITE_ORIGIN}/#organization` })
    expect(data.isPartOf).toEqual({
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
    })
  })

  it('/inside-the-factory is a WebPage whose images are the photos it shows', () => {
    const photos = [
      {
        src: '/factory/stitching-1600.webp',
        width: 1600,
        height: 1000,
        alt: 'The stitching floor.',
      },
      { src: '/factory/lab-1600.webp', width: 1600, height: 1000, alt: 'The testing lab.' },
    ]
    const data = factoryPageJsonLd(
      {
        title: 'Inside the factory',
        description: 'The factory page.',
        path: '/inside-the-factory',
      },
      photos,
    )
    expect(data['@type']).toBe('WebPage')
    expect(data.about).toEqual({ '@id': `${SITE_ORIGIN}/#organization` })
    expect(data.isPartOf).toEqual({
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
    })
    expect(data.primaryImageOfPage).toEqual({
      '@type': 'ImageObject',
      url: `${SITE_ORIGIN}/factory/stitching-1600.webp`,
      width: 1600,
      height: 1000,
      description: 'The stitching floor.',
    })
    expect(data.image).toHaveLength(2)
  })

  it('claims no founding date and declares no second organization', () => {
    for (const data of [aboutPageJsonLd(page), factoryPageJsonLd(page, [])]) {
      const text = JSON.stringify(data)
      expect(text).not.toContain('foundingDate')
      expect(text).not.toContain('"@type":"Organization"')
    }
    // CONTROL: a founding date in the block is caught, not passed.
    expect(JSON.stringify({ foundingDate: '1889' })).toContain('foundingDate')
  })
})

/*
 * The language each node is in (the language audit of 2026-11-15): Russian FAQ pages and the
 * glossary said nothing, and the Russian journal and case-study hubs described the ENGLISH hub (its
 * address and name). What would have to break: a Russian node without `inLanguage: 'ru'`, a Russian
 * hub pointing at /journal, or an English post listed as Russian.
 */
describe('structured data on Russian pages names its language', () => {
  it('FAQ pages and the glossary', () => {
    expect(faqJsonLd([{ question: 'В?', answer: 'О.' }], 'ru')).toMatchObject({ inLanguage: 'ru' })
    expect(faqJsonLd([{ question: 'Q?', answer: 'A.' }])).toMatchObject({ inLanguage: 'en' })
    expect(definedTermSetJsonLd({ name: 'Глоссарий', path: '/glossary' }, [], 'ru')).toMatchObject({
      inLanguage: 'ru',
      url: 'https://wear-run.com/ru/glossary',
    })
    expect(definedTermSetJsonLd({ name: 'Glossary', path: '/glossary' }, [])).toMatchObject({
      inLanguage: 'en',
      url: 'https://wear-run.com/glossary',
    })
  })

  it('the Russian hubs are the Russian pages, listing English posts', () => {
    const posts = [{ path: '/journal/made-properly', headline: 'Made properly' }]
    const blog = blogJsonLd(posts, { name: 'Журнал' })
    expect(blog).toMatchObject({
      '@id': 'https://wear-run.com/ru/journal#blog',
      url: 'https://wear-run.com/ru/journal',
      name: 'Журнал',
      inLanguage: 'ru',
    })
    expect(blog.blogPost[0]).toMatchObject({ inLanguage: 'en' })
    const english = blogJsonLd(posts)
    expect(english.url).toBe('https://wear-run.com/journal')
    expect(english).toMatchObject({ inLanguage: 'en' })
    expect(english.blogPost[0]).toMatchObject({ inLanguage: 'en' })
    const studies = caseStudiesJsonLd([{ path: '/case-studies/x', headline: 'X' }], {
      name: 'Кейсы',
    })
    expect(studies).toMatchObject({ url: 'https://wear-run.com/ru/case-studies', inLanguage: 'ru' })
    expect(studies.hasPart[0]).toMatchObject({ inLanguage: 'en' })
  })
})

/**
 * The Organization node on a Russian page (owner, 2026-11-16). It carried the English
 * `description` on /ru/contact. What would have to break: the Russian layout passing no locale, or
 * the English sentence changing while the Russian one was added.
 */
describe('the Organization node on a Russian page', () => {
  it('describes the company in both languages in the owner’s words of 24 Dec 2026', () => {
    const english = organizationJsonLd(settings())
    const russian = organizationJsonLd(settings(), 'ru')
    expect(russian.description).toContain('производитель спортивной одежды под брендами заказчиков')
    expect(russian.description).not.toMatch(/private label|sportswear/i)
    expect(russian.description.replaceAll('\u00a0', ' ')).toContain(
      'Командная форма, одежда для фитнеса, повседневная и верхняя одежда — под заказ, от 250 изделий на модель, пробный первый заказ — от 50; футбольные мячи и спортивные аксессуары — от 50 изделий на модель; мощности — до 100 000 изделий в месяц.',
    )
    expect(english.description).toBe(
      'RUN APPAREL is a private label sportswear manufacturer in Sialkot, Pakistan. Teamwear, ' +
        'activewear, casual wear and outerwear, made to order from 250 pieces per style (50-piece ' +
        'first-order test run), and soccer balls and sports accessories from 50 pieces per style, ' +
        'with capacity for 100,000 pieces a month. A 3D ' +
        'reference a customer can turn and inspect before a sample is cut is available on request.',
    )
    // Both EN and RU Organization descriptions state STANDARD_MINIMUM and the first-order test run.
    const firstOrderMinimum =
      FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
    const statesBothMinimums = (text: string) =>
      text.includes(STANDARD_MINIMUM) && text.includes(firstOrderMinimum)
    expect(statesBothMinimums(english.description)).toBe(true)
    expect(statesBothMinimums(russian.description)).toBe(true)
    // NEGATIVE CONTROL: a stale description citing only the 50-piece figure fails the check.
    expect(
      statesBothMinimums('made to order from 50 pieces per style, with capacity for 100,000'),
    ).toBe(false)
    // Everything but the localized copy (description, relationship, areaServed) and share card is the same node.
    expect(russian.areaServed).toBe(AREA_SERVED_RU)
    expect(english.areaServed).toBe('Worldwide')
    expect(russian.image).toBe(shareImageUrl(shareCardFor('/', 'ru'), SITE_ORIGIN))
    expect(russian.image).toContain('/share/ru/home.jpg')
    expect(english.image).toBe(shareImageUrl(shareCardFor('/', 'en'), SITE_ORIGIN))
    const bare = { areaServed: '', description: '', disambiguatingDescription: '', image: '' }
    expect({ ...russian, ...bare }).toEqual({ ...english, ...bare })
  })

  it('links Russian AboutPage and Factory WebPage isPartOf to self-contained /ru#website WebSite', () => {
    const ruWebsite = {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/ru#website`,
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/ru`,
    }
    const aboutRu = aboutPageJsonLd(
      { title: 'О компании', description: 'О компании RUN APPAREL.', path: '/about' },
      'ru',
    )
    expect(aboutRu.url).toBe(`${SITE_ORIGIN}/ru/about`)
    expect(aboutRu.isPartOf).toEqual(ruWebsite)
    expect(aboutRu).toHaveProperty('inLanguage', 'ru')

    const factoryRu = factoryPageJsonLd(
      {
        title: 'Внутри фабрики',
        description: 'Производство RUN APPAREL.',
        path: '/inside-the-factory',
      },
      [],
      'ru',
    )
    expect(factoryRu.url).toBe(`${SITE_ORIGIN}/ru/inside-the-factory`)
    expect(factoryRu.isPartOf).toEqual(ruWebsite)
    expect(factoryRu).toHaveProperty('inLanguage', 'ru')
  })

  it('localizes person author jobTitle and profile url in Russian guideArticleJsonLd while keeping canonical @id', () => {
    const guide = GUIDES.find((entry) => entry.path === '/guides/3d-garment-reference')
    if (!guide) throw new Error('missing /guides/3d-garment-reference')
    const ruArticle = guideArticleJsonLd(guide, 'ru')
    expect(ruArticle.author).toEqual({
      '@type': 'Person',
      '@id': `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      name: 'M. Hateem Jamshaid',
      jobTitle: 'Директор по развитию бизнеса',
      url: `${SITE_ORIGIN}/ru/about#m-hateem-jamshaid`,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
    })
  })

  it('lists the garments at their Russian pages on a Russian page, with Russian garment types and no language label (schema.org has none on a list)', () => {
    const list = productListJsonLd(
      [card({ garmentType: 'Soccer Jersey' })],
      'RUN APPAREL: 3D-модели изделий',
      'ru',
    )
    expect(list).not.toHaveProperty('inLanguage')
    expect(list.itemListElement[0]?.url).toBe(`${SITE_ORIGIN}/ru/products/rxps/wine`)
    expect(list.itemListElement[0]?.name).toBe('Velocity Performance Tee — Футбольное джерси')
    const english = productListJsonLd([card({ garmentType: 'Soccer Jersey' })])
    expect(english).not.toHaveProperty('inLanguage')
    expect(english.itemListElement[0]?.url).toBe(`${SITE_ORIGIN}/products/rxps/wine`)
    expect(english.itemListElement[0]?.name).toBe('Velocity Performance Tee')
  })

  it('emits Russian WebSite url, @id and inLanguage on /ru, and inLanguage: "en" on English', () => {
    const ruSite = websiteJsonLd(settings(), 'ru')
    expect(ruSite['@id']).toBe(`${SITE_ORIGIN}/ru#website`)
    expect(ruSite.url).toBe(`${SITE_ORIGIN}/ru`)
    expect(ruSite).toHaveProperty('inLanguage', 'ru')
    expect(ruSite.publisher['@id']).toBe(`${SITE_ORIGIN}/#organization`)
    expect(websiteJsonLd(settings())).toHaveProperty('inLanguage', 'en')
  })

  it('emits inLanguage on both Russian and English VideoObject nodes', () => {
    const video = {
      name: 'Мяч KAIZEN: студийный рендер 360°',
      description: 'Описание видео',
      thumbnailUrl: `${SITE_ORIGIN}/videos/kaizen.jpg`,
      contentUrl: 'https://media.wear-run.com/kaizen.mp4',
      uploadDate: '2026-12-11T00:00:00+05:00',
      duration: 'PT12S',
      path: '/videos/kaizen-360',
    }
    const ruVideo = videoObjectJsonLd(video, 'ru')
    expect(ruVideo).toHaveProperty('inLanguage', 'ru')
    expect(ruVideo.url).toBe(`${SITE_ORIGIN}/ru/videos/kaizen-360`)
    expect(videoObjectJsonLd(video, 'en')).toHaveProperty('inLanguage', 'en')
  })

  it('uses the Russian share card URL in Russian guideArticleJsonLd', () => {
    const guide = GUIDES[0]
    if (!guide) throw new Error('no guide')
    const ruArticle = guideArticleJsonLd(guide, 'ru')
    expect(ruArticle.image?.[0]?.url).toBe(
      shareImageUrl(shareCardFor(guide.path, 'ru'), SITE_ORIGIN),
    )
    expect(ruArticle.image?.[0]?.url).toContain('/share/ru/')
  })
})

describe('the guides hub CollectionPage and ItemList data', () => {
  const enGuides = guidesByTopic().flatMap((topic) => topic.guides)
  const ruGuides = enGuides.map((guide) => guideAtRu(guide.path))

  it('emits a CollectionPage with an ItemList of all 30 English guides and #organization publisher', () => {
    expect(enGuides).toHaveLength(30)
    const data = guidesCollectionJsonLd(GUIDES_INDEX, enGuides)
    expect(data).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${SITE_ORIGIN}/guides#page`,
      url: `${SITE_ORIGIN}/guides`,
      name: metaTitleOf(GUIDES_INDEX),
      description: GUIDES_INDEX.description,
      inLanguage: 'en',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    })
    expect(data.mainEntity['@type']).toBe('ItemList')
    expect(data.mainEntity.numberOfItems).toBe(30)
    expect(data.mainEntity.itemListElement).toHaveLength(30)
    expect(data.mainEntity.itemListElement[0]).toEqual({
      '@type': 'ListItem',
      position: 1,
      name: enGuides[0]?.title,
      url: `${SITE_ORIGIN}${enGuides[0]?.path}`,
    })
    expect(data.mainEntity.itemListElement[29]).toEqual({
      '@type': 'ListItem',
      position: 30,
      name: enGuides[29]?.title,
      url: `${SITE_ORIGIN}${enGuides[29]?.path}`,
    })
    const serialized = JSON.stringify(data)
    expect(serialized).not.toMatch(/\bCLO\b|foundingDate|"(?:price|offers|availability)"/i)
  })

  it('emits inLanguage: "ru" and /ru URLs for all 30 Russian guides', () => {
    const data = guidesCollectionJsonLd(GUIDES_INDEX_RU, ruGuides, 'ru')
    expect(data).toMatchObject({
      '@type': 'CollectionPage',
      '@id': `${SITE_ORIGIN}/ru/guides#page`,
      url: `${SITE_ORIGIN}/ru/guides`,
      name: metaTitleOf(GUIDES_INDEX_RU),
      description: GUIDES_INDEX_RU.description,
      inLanguage: 'ru',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    })
    expect(data.mainEntity.numberOfItems).toBe(30)
    for (const [index, item] of data.mainEntity.itemListElement.entries()) {
      expect(item.position).toBe(index + 1)
      expect(item.url.startsWith(`${SITE_ORIGIN}/ru/guides/`)).toBe(true)
      expect(item.name).toBe(ruGuides[index]?.title)
    }
    expect(JSON.stringify(data)).not.toMatch(/\bCLO\b/i)
  })

  // NEGATIVE CONTROL: dropping a guide or emitting English URLs on a Russian hub is caught.
  it('negative control: catches a dropped guide or unprefixed Russian item URL', () => {
    const missingOne = guidesCollectionJsonLd(GUIDES_INDEX, enGuides.slice(0, 29))
    expect(missingOne.mainEntity.numberOfItems).not.toBe(GUIDES.length)
    const wrongLocale = guidesCollectionJsonLd(GUIDES_INDEX_RU, ruGuides, 'en')
    expect(wrongLocale.inLanguage).toBe('en')
    expect(wrongLocale.mainEntity.itemListElement[0]?.url.startsWith(`${SITE_ORIGIN}/ru/`)).toBe(
      false,
    )
  })
})

describe('unified entity graph, Journal author enrichment, WebPage/Service anchors, and Organization signals', () => {
  it('links known Journal authors to the canonical founder Person @id and Organization, and preserves unknown authors safely', () => {
    const known = journalAuthorJsonLdInput({
      name: 'M. Hateem Jamshaid',
      role: 'Business Development Director',
      url: 'https://www.linkedin.com/in/m-hateem-jamshaid',
    })
    expect(known).toEqual({
      '@id': `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      name: 'M. Hateem Jamshaid',
      jobTitle: 'Business Development Director',
      url: `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
      sameAs: ['https://www.linkedin.com/in/m-hateem-jamshaid'],
    })

    const post = blogPostingJsonLd({
      path: '/journal/why-we-started-run-apparel',
      headline: 'Why we started RUN APPAREL',
      description: 'Our story.',
      image: null,
      datePublished: '2026-10-08T09:00:00.000Z',
      dateModified: '2026-10-08T09:00:00.000Z',
      author: known,
    })
    expect(post.inLanguage).toBe('en')
    expect(post.author).toEqual({
      '@type': 'Person',
      '@id': aboutPersonJsonLd('en')['@id'],
      name: 'M. Hateem Jamshaid',
      jobTitle: 'Business Development Director',
      url: `${SITE_ORIGIN}/about#m-hateem-jamshaid`,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
      sameAs: ['https://www.linkedin.com/in/m-hateem-jamshaid'],
    })

    const external = journalAuthorJsonLdInput({
      name: 'Guest Writer',
      role: 'Textile Engineer',
      url: 'https://www.linkedin.com/in/guest-writer',
    })
    expect(external).toEqual({
      name: 'Guest Writer',
      jobTitle: 'Textile Engineer',
      url: 'https://www.linkedin.com/in/guest-writer',
    })
    expect(external).not.toHaveProperty('@id')
    expect(journalAuthorJsonLdInput(null)).toBeNull()
  })

  it('emits WebPage and Service anchors for utility and commercial buyer pages without Product or Offer markup', () => {
    const pressEn = webPageJsonLd({
      title: 'Press',
      description: 'Press kit and media facts.',
      path: '/press',
    })
    expect(pressEn).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${SITE_ORIGIN}/press#page`,
      url: `${SITE_ORIGIN}/press`,
      name: 'Press',
      description: 'Press kit and media facts.',
      inLanguage: 'en',
      isPartOf: {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
      },
      about: { '@id': `${SITE_ORIGIN}/#organization` },
    })

    const pressRu = webPageJsonLd(
      { title: 'Прессе', description: 'Материалы для прессы.', path: '/press' },
      'ru',
    )
    expect(pressRu['@id']).toBe(`${SITE_ORIGIN}/ru/press#page`)
    expect(pressRu.url).toBe(`${SITE_ORIGIN}/ru/press`)
    expect(pressRu.inLanguage).toBe('ru')
    expect(pressRu.isPartOf['@id']).toBe(`${SITE_ORIGIN}/ru#website`)

    const buyerPage = {
      title: 'Custom Teamwear Manufacturer',
      description: 'Private label teamwear made to order.',
      path: '/custom-teamwear-manufacturer',
    }
    const buyerWebPage = webPageJsonLd(buyerPage, 'en', { mainEntityFragment: 'service' })
    const buyerService = serviceJsonLd(buyerPage, 'Teamwear', 'en')
    const buyerFaq = faqJsonLd([{ question: 'MOQ?', answer: '250 pieces.' }], 'en', buyerPage.path)
    const buyerList = productListJsonLd(
      [card()],
      'RUN APPAREL Teamwear in 3D',
      'en',
      buyerPage.path,
    )

    expect(buyerWebPage.mainEntity).toEqual({ '@id': `${SITE_ORIGIN}${buyerPage.path}#service` })
    expect(buyerService).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Service',
      '@id': `${SITE_ORIGIN}${buyerPage.path}#service`,
      name: buyerPage.title,
      description: buyerPage.description,
      serviceType: 'Teamwear',
      url: `${SITE_ORIGIN}${buyerPage.path}`,
      provider: { '@id': `${SITE_ORIGIN}/#organization` },
      areaServed: 'Worldwide',
      mainEntityOfPage: { '@id': `${SITE_ORIGIN}${buyerPage.path}#page` },
    })
    expect(buyerFaq.isPartOf).toEqual({ '@id': `${SITE_ORIGIN}${buyerPage.path}#page` })
    expect(buyerFaq.about).toEqual({ '@id': `${SITE_ORIGIN}/#organization` })
    expect(buyerList.mainEntityOfPage).toEqual({ '@id': `${SITE_ORIGIN}${buyerPage.path}#page` })

    const serialized = JSON.stringify([buyerWebPage, buyerService, buyerFaq, buyerList])
    expect(serialized).not.toMatch(/"Product"|"Offer"|"offers"|"price"|"availability"/i)
  })

  it('emits verified visible Organization signals when present and omits missing CMS fields cleanly', () => {
    const full = organizationJsonLd(
      settings({
        whatsappNumber: '+923361777313',
        footer: {
          ...EMPTY_FOOTER,
          worksCoordinates: '32.41° N · 74.46° E',
          capacity: {
            moq: '250',
            leadTime: '2–4 weeks',
            hours: { firstDay: 1, lastDay: 6, open: '08:00', close: '17:00' },
          },
        },
      }),
    )
    // The footer's coordinates have 2 decimal places and Google asks for 5 or more: no `geo`.
    expect(full).not.toHaveProperty('geo')
    expect(full.openingHoursSpecification).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '08:00',
        closes: '17:00',
      },
    ])
    expect(full.contactPoint).toEqual([
      {
        '@type': 'ContactPoint',
        contactType: 'sales',
        email: DEFAULT_SITE_SETTINGS.email,
        telephone: '+92 336 1777313',
      },
    ])

    // Owner legal guardrails: never attach third-party/sister certifications directly to RUN APPAREL.
    const serialized = JSON.stringify(full)
    expect(serialized).not.toContain('hasCertification')
    expect(serialized).not.toContain('foundingDate')
    expect(serialized).not.toContain('parentOrganization')

    // Settings with no phone and no hours leave those fields out.
    const fallback = organizationJsonLd(settings({ whatsappNumber: '' }))
    expect(fallback).not.toHaveProperty('openingHoursSpecification')
    expect(fallback).not.toHaveProperty('telephone')
    expect(fallback.contactPoint).toEqual([
      {
        '@type': 'ContactPoint',
        contactType: 'sales',
        email: DEFAULT_SITE_SETTINGS.email,
      },
    ])
  })
})
