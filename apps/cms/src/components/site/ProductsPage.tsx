/**
 * The products gallery itself (moved here from app/(frontend)/products/page.tsx on 2026-11-15, word
 * for word, so /ru/products draws the same gallery; every comment below is the page's own).
 */
import { buildContextualWhatsAppUrl, PRODUCT_LINE_PAGES } from '@run-apparel/shared'
import { permanentRedirect } from 'next/navigation'
import { LinkList, SiteClosing } from './ArticleParts'
import { CatalogFilterBar } from './CatalogFilterBar'
import { ExternalContactLink } from './ExternalContactLink'
import { IntentLink as Link } from './IntentLink'
import { JsonLd } from './JsonLd'
import { ProductCardItem } from './ProductCardItem'
import { QuoteBar } from './QuoteBar'
import { FamilyChips } from './FamilyChips'
import { FamilyGroup } from './FamilyGroup'
import { ProductsFilmHero } from './ProductsFilm'
import { TicketDismiss } from './TicketDismiss'
import { buildCatalogCardMeta, initialCatalogFacetCounts } from '../../lib/catalogFilter'
import { getProductCards, getSiteSettings, type ProductCard } from '../../lib/content'
import { FAMILIES } from '../../lib/families'
import { familyFilterForward, familyIsSoon, familyPageFor } from '../../lib/familyPages'
import { preconnectHost } from '../../lib/posterHost'
import { breadcrumbJsonLd, productListJsonLd, webPageJsonLd } from '../../lib/structuredData'
import { t } from '../../lib/i18n/ui'
import { type Locale, ruPath } from '../../lib/locale'
import { PRODUCTS_DESCRIPTION, PRODUCTS_TITLE } from '../../lib/pageDescriptions'
import { PRODUCTS_DESCRIPTION_RU, PRODUCTS_TITLE_RU } from '../../lib/pageDescriptions.ru'
import { trustLinksFor } from '../../lib/trustLinks'

type PageProps = { searchParams: Promise<{ family?: string | string[] }> }

/**
 * The public product gallery.
 *
 * ⚠️ CARDS LINK OUT TO THE VIEWER, on its own host. The 3D reference is a separate
 * Worker reached from printed QR tags, and those URLs must not change. Linking to
 * `/{slug}/{colour}` on THIS host would 404 — nothing here serves that shape. Each card
 * says so in words, with the owner's caption (XS-09, `components/site/ViewerCue.tsx`).
 *
 * ⚠️ THE LIST IS FILTERED BY THE SAME RULE THE DETAIL PAGE USES. `getProductCards`
 * shares `isAddressableColourway` with `buildViewerResponse`; without that, a card
 * could advertise a garment whose viewer URL 404s, and both sides would stay green.
 */
/**
 * The origin the posters will actually be fetched from, when it is not this one.
 *
 * ⚠️ IN PRODUCTION EVERY POSTER COMES FROM A DIFFERENT HOST — media.wear-run.help — so
 * the first one pays a full DNS lookup, TCP handshake and TLS negotiation before a
 * single byte of image arrives. A `preconnect` gets that out of the way while the HTML
 * is still being parsed. It costs no bandwidth, which is exactly why it is here and why
 * preloading the FONTS is not: measured 2026-09-05 over a throttled connection,
 * preloading 110 KB of fonts delayed first paint by 68 ms because it competed with the
 * stylesheet for the pipe, while delivering the fonts no sooner.
 *
 * Derived from the URLs about to be rendered rather than from the environment variable,
 * so it cannot advertise an origin this page does not use.
 *
 * ⚠️ VERIFIED AGAINST PRODUCTION, BECAUSE NO LOCAL RUNTIME CAN SHOW IT. Under `next dev`,
 * `next start` AND `opennextjs-cloudflare preview` — workerd with real bindings — Payload
 * emits relative `/api/media/file/…` URLs, so this correctly returns null and nothing is
 * rendered. That is indistinguishable from a hint that never fires, which would make it
 * the same dead-code defect as the `aria-current` rule this audit found.
 *
 * So it was checked where it matters: `GET cms.wear-run.help/api/public/viewer/rxps/wine`
 * returns `https://media.wear-run.help/rxps-wine-poster.webp`. The hint fires in
 * production and stays silent everywhere else, which is exactly the intended behaviour.
 */
function crossOriginPosterHost(products: ProductCard[]): string | null {
  // Each card draws its first colour's picture (render, else poster), else the product poster.
  // Since 2026-09-29 a media.wear-run.com picture is resized on THIS page's address, so no hint
  // is emitted for it — `lib/posterHost.ts`.
  return preconnectHost(
    products.map((product) => product.colours[0]?.image?.url ?? product.posterUrl),
  )
}

/**
 * ⚠️ EVERY GARMENT ON ONE PAGE, UNDER ITS FAMILY'S HEADING (polish S2, the owner's answer Q25,
 * 2026-10-04).
 *
 * Owner decision 2026-09-07 (FA-I-08, docs/DECISIONS-BETA-WEBSITE.md D1): no pagination and no
 * "load more", so that `/products` keeps every garment in one document — a crawler sees the whole
 * catalogue at one URL, and the page works with scripting off. That reason holds. What changed is
 * the family filter: `?family=outerwear` showed a family's garments under a second address, beside
 * the family's own page that listed them too, so a family had two lists (Q24). The family's page
 * is the only list of its garments now (D27); this page shows every family under a heading that
 * opens that page, and the filter's addresses forward there (`familyFilterForward`).
 *
 * ⚠️ THE CHIPS JUMP, THEY DO NOT FILTER (polish S8, Q28): each is an ordinary link to its family's
 * group on this page (`#outerwear`), so it works with scripting off, lands below the bar
 * (`html { scroll-padding-top }`, site.css) and changes no address a search engine could keep.
 * Nothing here is a client component; the one on a card is `CardGallery`, for its colour dots.
 */
export async function ProductsPageView({
  searchParams,
  locale = 'en',
}: PageProps & {
  /** Russian section (2026-11-15): /ru/products, the same gallery; the garments' CMS words stay. */
  locale?: Locale
}) {
  const ru = locale === 'ru'
  // An old filter address forwards, permanently, to where its family is listed now (polish S3).
  // Next sends 308 for a permanent redirect; Google treats 308 as it treats 301 (Search Central,
  // "Redirects and Google Search", updated 14 April 2026).
  const { family } = await searchParams
  if (family !== undefined) {
    // A Russian old filter address forwards to the Russian buyer page, as the English one does.
    const to = familyFilterForward(Array.isArray(family) ? family[0] : family)
    permanentRedirect(ru ? ruPath(to) : to)
  }

  const [all, settings] = await Promise.all([getProductCards(locale), getSiteSettings()])
  const whatsappHref = buildContextualWhatsAppUrl(settings.whatsappNumber, locale, {
    kind: 'page',
    path: ru ? '/ru/products' : '/products',
  })
  // Numbered across the groups, so the page's first card is the one picture that loads first
  // (`ProductCardItem`'s `index`).
  let first = 0
  const groups = FAMILIES.map((entry) => {
    const products = all.filter((product) => product.category === entry.name)
    const start = first
    first += products.length
    const soon = familyIsSoon(entry, products.length)
    const productLines = PRODUCT_LINE_PAGES.filter((line) => line.category === entry.name)
    return { family: entry, page: familyPageFor(entry), productLines, products, soon, start }
  })
  // A garment whose category names no family still stands on the page (D1): after the groups.
  const named = new Set(FAMILIES.map((entry) => entry.name))
  const unnamed = all.filter((product) => !named.has(product.category))
  const catalogMeta = all.map((product) => buildCatalogCardMeta(product))
  const { sportCounts, audienceCounts } = initialCatalogFacetCounts(catalogMeta)
  const posterHost = crossOriginPosterHost(all)

  return (
    <>
      {/* No `crossOrigin` attribute: these are plain <img> requests, which use a
          non-CORS connection. A preconnect in CORS mode would open a SECOND connection
          the images never use, making it slower rather than faster. */}
      {posterHost ? <link rel="preconnect" href={posterHost} /> : null}
      <JsonLd
        data={breadcrumbJsonLd({ title: ru ? 'Продукция' : 'Products', path: '/products' }, locale)}
      />
      {all.length > 0 ? (
        <>
          <JsonLd
            data={{
              ...webPageJsonLd(
                {
                  title: ru ? PRODUCTS_TITLE_RU : PRODUCTS_TITLE,
                  description: ru ? PRODUCTS_DESCRIPTION_RU : PRODUCTS_DESCRIPTION,
                  path: '/products',
                },
                locale,
              ),
              '@type': 'CollectionPage',
            }}
          />
          <JsonLd
            data={productListJsonLd(
              all,
              ru ? 'RUN APPAREL: 3D-модели изделий' : undefined,
              locale,
              '/products',
            )}
          />
        </>
      ) : null}
      {/* The hoodie film plays behind these words (owner, 2026-10-01); the words stay the server's. */}
      <ProductsFilmHero>
        <p className="label">{t(locale, '[ 3D product references ]')}</p>
        {ru ? (
          <h1 className="display display--hero hero-products">
            Каждое изделие <span className="serif-accent">можно повернуть.</span>
          </h1>
        ) : (
          <h1 className="display display--hero hero-products">
            Every garment, <span className="serif-accent">turnable.</span>
          </h1>
        )}
        <p className="site-lede">
          {t(
            locale,
            'These are development references, not a shop. Open one to turn the garment, inspect the construction and see exactly how the artwork sits before a sample is ever cut.',
          )}
        </p>
        <div className="site-actions">
          <Link className="btn btn--primary" href="/contact#inquiry">
            {t(locale, 'Start a conversation')}
          </Link>
          <ExternalContactLink
            className="btn btn--ghost"
            href={whatsappHref}
            place="hero"
            locale={locale}
          >
            WhatsApp
          </ExternalContactLink>
        </div>
      </ProductsFilmHero>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          {all.length === 0 ? (
            // No garment at all is one fact, said once: the catalogue, not five families, is empty.
            <p className="site-empty">
              {t(
                locale,
                'The references are being updated. Email us and we will send the current set directly.',
              )}
            </p>
          ) : (
            <>
              {/* Progressive inline search + sport/audience facet bar (zero-CLS; hidden when scripting is off). */}
              {/*
               * One row on a phone: the filter's button, then the family chips (products.css,
               * .catalog-head). Two rows pushed the first picture below the first screen (M1).
               */}
              <div className="catalog-head">
                <CatalogFilterBar
                  total={all.length}
                  initialSportCounts={sportCounts}
                  initialAudienceCounts={audienceCounts}
                />

                {/* Plain links to the groups below, one sideways-scrolling row on a phone (VA-42). */}
                <FamilyChips groups={groups} locale={locale} />
              </div>

              {groups.map(({ family: entry, page, productLines, products, soon, start }) => (
                <FamilyGroup
                  key={entry.slug}
                  entry={entry}
                  page={page}
                  productLines={productLines}
                  products={products}
                  soon={soon}
                  start={start}
                  belowHero
                  filterable
                  locale={locale}
                />
              ))}

              {unnamed.length > 0 ? (
                <ul className="product-grid" data-catalog-unnamed="">
                  {unnamed.map((product, index) => (
                    <ProductCardItem
                      key={product.slug}
                      product={product}
                      index={first + index}
                      belowHero
                      heading="h3"
                      catalogMeta={buildCatalogCardMeta(product)}
                      locale={locale}
                    />
                  ))}
                </ul>
              ) : null}
              <QuoteBar />
              {/* Escape closes an open product ticket (polish D3b); once for every grid above. */}
              <TicketDismiss />
            </>
          )}
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <SiteClosing requestSample locale={locale} whatsappHref={whatsappHref}>
            <LinkList
              id="more-to-read"
              title={t(locale, 'More to read')}
              links={trustLinksFor(locale, { includeAbout: true })}
            />
          </SiteClosing>
        </div>
      </section>
    </>
  )
}
