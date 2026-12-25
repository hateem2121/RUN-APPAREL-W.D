import type { ProductCategory } from './types.ts'

/**
 * Each garment category's page on the website: where a garment page's trail (polish S5) and its
 * search-result breadcrumb send a buyer who wants the rest of the category.
 *
 * The pages themselves, and their words, live in apps/cms/src/lib/familyPages.ts (the owner
 * approves every one). The garment pages cannot import from there (`biome.jsonc` forbids imports
 * between apps), so the addresses are repeated here, and `apps/cms/src/lib/familyPages.test.ts`
 * fails when the two lists differ in either direction.
 *
 * A category with no entry goes to its group on the products page, as the website's `familyHref`
 * does.
 */
export const CATEGORY_PAGE_PATHS: Readonly<Partial<Record<ProductCategory, string>>> = {
  'Teamwear & Uniforms': '/custom-teamwear-manufacturer',
  Sportswear: '/custom-activewear-manufacturer',
  Outerwear: '/custom-outerwear-manufacturer',
  'Casual Wear': '/private-label-casual-wear-manufacturer',
  'Sports Accessories': '/custom-sports-accessories-manufacturer',
}

/**
 * A product line's own page on the website, inside a category that also has its family page: the
 * soccer-ball page inside Sports Accessories. `words` picks the line's garments by their garment
 * type, as the website's `productLine` does (apps/cms/src/lib/familyPages.ts), and `label` is that
 * page's own heading. `apps/cms/src/lib/familyPages.test.ts` fails when the two lists differ.
 *
 * WHY (owner, 2026-11-15): the soccer-ball page had 2 links from the whole site (Screaming Frog,
 * 274 pages; the other buyer pages 69–159), because every site-wide list is built from the five
 * families. A ball's garment page links it beside "See all sports accessories in 3D", for people
 * and for robots alike. The trail and `categoryPath` keep the family page (owner, 2026-10-31).
 */
export type ProductLinePage = {
  readonly category: ProductCategory
  readonly words: RegExp
  readonly path: string
  readonly label: string
}

export const PRODUCT_LINE_PAGES: readonly ProductLinePage[] = [
  {
    category: 'Sports Accessories',
    words: /\bball\b/i,
    path: '/custom-soccer-ball-manufacturer',
    label: 'Custom soccer balls',
  },
  /*
   * The football kit page inside Teamwear (owner's plan, 2026-12-06): each soccer top's garment page
   * links it beside "See all teamwear in 3D". The words pick the four types that say "Soccer" and the
   * training bib, "Training Bib (Scrimmage Vest)", and no other of the 19 teamwear garments (types
   * read live that day; `apps/cms/e2e/fixtures/teamwear.ts` holds the list).
   */
  {
    category: 'Teamwear & Uniforms',
    words: /\b(?:soccer|scrimmage)\b/i,
    path: '/custom-football-kit-manufacturer',
    label: 'Custom football kits',
  },
  {
    category: 'Teamwear & Uniforms',
    words: /\bamerican football\b/i,
    path: '/custom-american-football-uniform-manufacturer',
    label: 'Custom American football uniforms',
  },
  {
    category: 'Sportswear',
    words: /\b(?:tights|leggings|sports bra)\b/i,
    path: '/custom-leggings-and-sports-bra-manufacturer',
    label: 'Custom leggings and sports bras',
  },
  {
    category: 'Casual Wear',
    words: /\b(?:hoodie|tracksuit|fleece|sweatshirt)\b/i,
    path: '/custom-hoodie-and-tracksuit-manufacturer',
    label: 'Custom hoodies and tracksuits',
  },
  {
    category: 'Teamwear & Uniforms',
    words: /\b(?:sublimat\w*|jersey|skinsuit|polo shirt|american football)\b/i,
    path: '/custom-sublimation-sportswear-manufacturer',
    label: 'Custom sublimation sportswear and jerseys',
  },
  {
    category: 'Sportswear',
    words:
      /\b(?:training|running|tights|sports bra|hoodie|tracksuit|soccer jersey|soccer ball|softshell)\b/i,
    path: '/low-moq-sportswear-manufacturer',
    label: 'Custom sportswear at a low MOQ',
  },
]

/** The product line page a garment belongs to, or null (most garments). */
export function productLinePage(category: string, garmentType: string): ProductLinePage | null {
  const name = category.trim()
  return (
    PRODUCT_LINE_PAGES.find((line) => line.category === name && line.words.test(garmentType)) ??
    null
  )
}

/**
 * A category's slug, spelled the way the website spells it: `Teamwear & Uniforms` →
 * `teamwear-uniforms` (apps/cms/src/lib/families.ts, where each family's `name` is the category
 * verbatim). It names the category's group on the products page (`/products#teamwear-uniforms`),
 * and the old filter addresses (`/products?family=teamwear-uniforms`) that now forward.
 * `apps/viewer/src/familySlugs.test.ts` reads that file and fails if the two spellings ever part.
 */
export function familySlug(category: string): string {
  return (
    category
      .toLowerCase()
      .replace(/&/g, ' ')
      // Split on every run of other characters and join with one hyphen: no hyphen at either end,
      // and no `^-+|-+$` trim, which the code scan flags as slow on long runs (PR #128).
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .join('-')
  )
}

/**
 * Where a category's garments are listed on the website, root-relative.
 *
 * ⚠️ ONE PAGE PER JOB (polish S1, the owner's answer Q24, 2026-10-04): a category's own page is the
 * ONLY list of its garments. The family filter (`/products?family=…`) showed the same garments under
 * a second address and now forwards to the category's page, so the garment pages' trail, their
 * search-result breadcrumb and "See all … in 3D" all open the page itself. A category with no page
 * goes to its group on the products page.
 */
export function categoryPath(category: string): string {
  const name = category.trim()
  return CATEGORY_PAGE_PATHS[name as ProductCategory] ?? `/products#${familySlug(name)}`
}

/**
 * "See all outerwear in 3D": the words the owner approved on 2026-10-02 for a link to all of a
 * category's garments (visual audit VA-33). Built from the category's own name, lower-cased, so the
 * words cannot drift from the category they name. Since polish S1 the link opens the category's own
 * page (`categoryPath`), which shows every one of them.
 */
export function seeAllInCategoryLabel(category: string): string {
  return `See all ${category.trim().toLowerCase()} in 3D`
}
