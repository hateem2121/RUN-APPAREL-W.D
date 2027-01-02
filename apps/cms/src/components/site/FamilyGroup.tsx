import { PRODUCT_LINE_LABELS_RU, type ProductLinePage } from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import { buildCatalogCardMeta } from '../../lib/catalogFilter'
import type { Family } from '../../lib/families'
import { FAMILY_NAMES_RU } from '../../lib/families.ru'
import { FAMILY_SOON, type FamilyPage } from '../../lib/familyPages'
import { FAMILY_SOON_RU } from '../../lib/familyPages.ru'
import { t } from '../../lib/i18n/ui'
import { familyInquiryHref } from '../../lib/inquiryForm'
import type { Locale } from '../../lib/locale'
import type { ProductCard } from '../../lib/projectPublic'
import { ProductCardItem } from './ProductCardItem'

type FamilyGroupProps = {
  entry: Family
  page: FamilyPage | null
  productLines?: readonly ProductLinePage[]
  products: ProductCard[]
  soon: boolean
  /** The first card's place on the whole page, for `startsFar` and (above the fold) loading priority. */
  start: number
  /** Cards sit below a full-bleed hero, so every card poster loads lazily behind the hero still. */
  belowHero?: boolean
  /** Emit `data-catalog-*` filter attributes for `CatalogFilterBar` on `/products`. */
  filterable?: boolean
  /** Russian section (2026-11-15): the family's name and the group's words in Russian. */
  locale?: Locale
}

/**
 * One family's group on `/products`: the heading that opens the family's own page (Q25), the
 * owner's "[ ask us ]" words for a family with no garments yet (Q21), and its garments.
 *
 * ⚠️ ITS OWN FILE SO A TEST CAN DRAW IT (11 Oct 2026). CI's database holds no Teamwear garment, so
 * the page there never has a group long enough to show how the groups stack.
 * `e2e/productsGroupsHarness.ts` draws this component with the 19 live Teamwear garments and the
 * real stylesheets, and `e2e/productsGroups.spec.ts` measures it.
 */
export function FamilyGroup({
  entry,
  page,
  productLines = [],
  products,
  soon,
  start,
  belowHero,
  filterable,
  locale = 'en',
}: FamilyGroupProps) {
  const name = locale === 'ru' ? (FAMILY_NAMES_RU[entry.name] ?? entry.name) : entry.name
  // `FAMILY_SOON.label` and `FAMILY_SOON.ask` (the one-list test reads them here), or their Russian.
  const soonWords =
    locale === 'ru'
      ? FAMILY_SOON_RU
      : { label: FAMILY_SOON.label, ask: FAMILY_SOON.ask, href: FAMILY_SOON.href }
  return (
    <section id={entry.slug} className="gallery-group" aria-labelledby={`${entry.slug}-heading`}>
      <div className="gallery-group__head">
        {/* The heading opens the family's own page, its only list (Q25). */}
        {/* Not `SectionHeading`: that takes the whole row, and the button beside this name would drop under it. */}
        <h2
          id={`${entry.slug}-heading`}
          className="display display--section display--grows gallery-group__title"
        >
          {page ? (
            <Link className="gallery-group__link" href={page.path}>
              {name}
              {/* The no-break space keeps the arrow beside the last word. */}
              <span aria-hidden="true">&nbsp;&rarr;</span>
            </Link>
          ) : (
            name
          )}
        </h2>
        {soon ? (
          // No page and no garments yet: the owner's words for this family (Q21).
          <p className="gallery-group__soon">
            <span className="label">{soonWords.label}</span>
            <Link className="gallery-group__ask" href={soonWords.href}>
              {soonWords.ask}
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </p>
        ) : (
          <Link className="gallery-group__ask" href={familyInquiryHref(entry.slug)}>
            {locale === 'ru'
              ? `${t(locale, 'Ask about')} «${name}»`
              : `${t(locale, 'Ask about')} ${name}`}
            <span aria-hidden="true">&rarr;</span>
          </Link>
        )}
        {/* No count here: the family's chip above the groups says it (owner, 2026-10-26, site
            check: "SPORTSWEAR 10" and "10 REFERENCES" on one screen; D17/D27 keep the chips'). */}
      </div>
      {products.length > 0 ? (
        <ul className="product-grid">
          {products.map((product, index) => (
            <ProductCardItem
              key={product.slug}
              product={product}
              index={start + index}
              belowHero={belowHero}
              heading="h3"
              catalogMeta={filterable ? buildCatalogCardMeta(product) : undefined}
              locale={locale}
            />
          ))}
        </ul>
      ) : page ? (
        <p className="site-empty">
          {locale === 'ru' ? (
            `В разделе «${name}» пока нет 3D-моделей. Сами изделия уже есть, а модели ещё готовятся. Напишите нам — пришлём то, что есть.`
          ) : (
            <>
              No 3D references in {entry.name} yet. The garments exist and the references are still
              being built. Email us and we will send what we have.
            </>
          )}
        </p>
      ) : null}
      {/* AFTER THE GARMENTS (owner, 19 Dec 2026): above them, two product-line links pushed the first
          garment on /products down to 18% of its picture on a 390x844 screen (e2e/productsGrid.spec.ts). */}
      {productLines.length > 0 ? (
        <div className="gallery-group__soon">
          {productLines.map((line) => (
            <Link key={line.path} className="gallery-group__ask" href={line.path}>
              {locale === 'ru' ? (PRODUCT_LINE_LABELS_RU[line.path] ?? line.label) : line.label}
              <span aria-hidden="true">&rarr;</span>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  )
}
