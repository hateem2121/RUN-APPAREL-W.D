/**
 * The home page itself (moved here from app/(frontend)/page.tsx on 2026-11-15, word for word, so the
 * Russian home at /ru draws the same page; every comment below is the page's own).
 */
import { PRODUCT_LINE_LABELS_RU, PRODUCT_LINE_PAGES } from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import type { ReactNode } from 'react'
import { AboutSection } from './AboutSection'
import { ClientQuotes } from './ClientQuotes'
import { FactsBento } from './FactsBento'
import { FamilyCard } from './FamilyCard'
import { FamilyDye } from './FamilyDye'
import { HomeHero } from './HomeHero'
import { JsonLd } from './JsonLd'
import { OrderTimeline } from './OrderTimeline'
import { type ProofDetails, type ProofProduct, ProofShowcase } from './ProofShowcase'
import { TicketDismiss } from './TicketDismiss'
import { ViewerCue } from './ViewerCue'
import { getClientQuotes, getProductCards, type ProductCard } from '../../lib/content'
import { getSiteSettings } from '../../lib/content'
import { FAMILIES, familyGarments, familyPictures } from '../../lib/families'
import { familyColours } from '../../lib/familyColours'
import { familyIsSoon } from '../../lib/familyPages'
import { garmentCount, garmentCountRu, pickProofGarment } from '../../lib/proofShowcase'
import { garmentPagesFor } from '../../lib/seo'
import { websiteJsonLd } from '../../lib/structuredData'
import { GARMENT_TYPE_RU } from '../../lib/garmentTypes.ru'
import { resolveLocalizedText } from '../../lib/i18n/langAttr'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'

/**
 * One real garment, standing still, on the page that sells 3D (audit FA-A-04).
 *
 * ⚠️ THE PAGE ARGUED FOR 3D AND SHOWED NONE OF IT. Section №02 was four lines of prose
 * and a link — a manufacturer's site claiming a differentiator with nothing to look at,
 * which is the one section where a picture is the argument rather than decoration.
 *
 * ⚠️ SINCE 2026-09-29 THE STILL IS THE FALLBACK, NOT THE WHOLE STORY (decision D24): the owner
 * chose "live 3D on scroll", so `LiveGarment` lays the real model over this picture once the
 * section nears the screen. What follows is why the picture is still what the server sends.
 *
 * ⚠️ A STILL, NOT A LIVE MODEL — owner's decision 2026-09-07. `<model-viewer>` on the
 * home page would put a WebGL renderer and a multi-megabyte GLB on the first screen a
 * buyer ever loads: the live garment is 3.9 MB and the viewer measured its own page at
 * 4.37 s to a picture. A 40 KB poster says the same thing at 1% of the weight, and the
 * real thing is one click away.
 *
 * ⚠️ IT IS A REAL PRODUCT, READ FROM THE CMS, AND THAT IS THE POINT. A hardcoded file
 * would go stale the first time a garment was retired and nothing would say so — the
 * same failure the gallery avoids by sharing `isAddressableColourway`. This picks the
 * first published product that HAS a poster, which is the same ordering the gallery
 * shows, so the home page can never advertise a garment the gallery does not carry.
 *
 * ⚠️ FIXED DIMENSIONS, AND THE ASPECT BOX IS WHY. `.proof__figure` carries the same
 * `aspect-ratio: 4 / 5` the gallery cards use and `ProductPoster` ships explicit
 * width/height, so the space is reserved before a byte of image arrives. The home page
 * failed Cumulative Layout Shift in this audit (FA-L-51); adding an unsized image here
 * would have re-opened it in the same commit that closed it.
 *
 * Renders NOTHING when there is no product or no poster. An empty band is honest; a
 * broken image on the home page is not, and `ProductPoster` already carries the two
 * layers that handle a poster which exists and fails.
 *
 * ⚠️ THE CAPTION NAMES THE GARMENT; `<ViewerCue />` SAYS WHERE THE LINK GOES (XS-09,
 * 2026-09-17). The caption used to end "— open the 3D reference", which the owner's
 * approved line now says in their words, so the tail went rather than saying it twice.
 *
 * Since polish D2 (2026-10-05) the figure is drawn by `ProofShowcase`, beside the words and their
 * colour dots, which change it; this picks the garment and passes on only what it needs. Since D43
 * (owner, 2026-10-15) the garment is the Capsule Core Hoodie (`lib/proofShowcase.ts`).
 */
function proofProduct(product: ProductCard | null): ProofProduct | null {
  if (!product?.posterUrl) return null
  return {
    slug: product.slug,
    productName: product.productName,
    productCode: product.productCode,
    posterUrl: product.posterUrl,
    posterAlt: product.posterAlt,
    colours: product.colours,
    model: product.model,
  }
}

/**
 * The garment's details under its colours (D43, the owner's "hoodie details", approved 2026-10-15),
 * each read from its CMS record and left out when the record has none. The labels are the options
 * page's, word for word; the features are joined as they were shown there.
 */
function proofDetails(product: ProductCard | null, locale: Locale = 'en'): ProofDetails | null {
  if (!product) return null
  // Russian section (2026-11-15): the row names and the type in Russian; the values are the CMS's.
  const ru = locale === 'ru'
  const rows: [string, string][] = [
    [ru ? 'Ткань' : 'Fabric', product.fabricComposition ?? ''],
    [ru ? 'Плотность' : 'Weight', product.gsm ?? ''],
    [ru ? 'Посадка' : 'Fit', product.garmentFit ?? ''],
    [ru ? 'Особенности' : 'Built with', (product.performanceFeatures ?? []).join(' · ')],
  ]
  const type = resolveLocalizedText(
    ru,
    product.garmentType,
    product.garmentType ? GARMENT_TYPE_RU[product.garmentType] : undefined,
  )
  return {
    type: type.text,
    ...(type.lang ? { typeLang: type.lang } : {}),
    rows: rows.filter(([, value]) => value),
  }
}

/** A point's icon: the site's line drawing, 1.6 wide, round ends (the "Drag to turn" hint's). */
function PointIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="proof__point-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

export async function HomePageView({ locale = 'en' }: { locale?: Locale } = {}) {
  const ru = locale === 'ru'
  /*
   * Two reads, in parallel. `getProductCards` is the same 60-second in-process cache the
   * gallery uses (`lib/content.ts`), so the home page adds no D1 round trip of its own
   * once either page has been served, and both helpers degrade to a safe default rather
   * than throwing — a database wobble costs this section, not the page.
   */
  // A third read since 10 Dec 2026: the clients' words (`ClientQuotes`). /ru reads them too and
  // shows the same English quotes, marked as English (owner's decision, 10 Dec 2026).
  const [settings, products, quotes] = await Promise.all([
    getSiteSettings(),
    getProductCards(),
    getClientQuotes(),
  ])
  const proof = pickProofGarment(products)
  const pictures = familyPictures(products, ru)
  const garments = familyGarments(products, ru)
  const colours = familyColours(products)
  return (
    <>
      <JsonLd data={websiteJsonLd(settings, locale)} />
      <HomeHero locale={locale} whatsappNumber={settings.whatsappNumber} />

      {/*
        ⚠️ THE ORDER IS DECISION D23 (owner, 2026-09-29), WHICH AMENDS D6: who we are → what we
        make → the 3D → how an order works → the numbers, ending in the ask. D6's point survives —
        credibility still comes before capability — and `e2e/composition.spec.ts` (LA-01) pins
        the №01–№05 order so the next reorder is a decision, not a drift.

        ⚠️ A SEVENTH SECTION, "INSIDE THE FACTORY", SAT BETWEEN THE NUMBERS AND TALK TO US UNTIL
        2026-10-02. The owner removed it (visual audit VA-29 with VA-34, their choice): its ten
        photos repeated the eight in №04 and the two in №01, so every room it showed was already
        pictured, and the closing section took its number (№06). On 2026-10-16 the owner merged
        that closing section into №05 (D40), so the sequence ends at №05, still with no gap.

        ⚠️ `№` ALONE — NOT `N°` AND NOT `N№` (FA-Q-08, FA-Q-51). The numero sign already means
        "number"; measured present in `--font-mono` at the same advance as "0" and "N". Two
        digits, because there are five sections and `005` implies a scale that does not exist.
      */}
      <AboutSection locale={locale} />

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          {/* The heading beside its words from 900px (`.section-head`, polish D1). */}
          <div className="section-head">
            <div className="section-head__title">
              {ru ? (
                <p className="section-number">№02 · Что мы производим</p>
              ) : (
                <p className="section-number">№02 · What we make</p>
              )}
              <h2 className="display display--section">
                {ru ? (
                  <>Пять направлений, один стандарт.</>
                ) : (
                  <>Five families, one&nbsp;standard.</>
                )}
              </h2>
            </div>
            <p className="site-lede">
              {t(
                locale,
                'One standard means one factory, one set of hands and one set of tolerances. Every family below is cut, stitched and finished on the same site, to the same specification, whether it is a hundred pieces or a hundred thousand.',
              )}
            </p>
          </div>
          {/*
            ⚠️ ITS OWN GRID, NOT THE PRODUCT ONE (FA-E-01): five items in a generic `auto-fill`
            grid never resolve into a shape. The count mirrors the `category` options on
            Products, so the grid treats it as a composition rather than an unknown list.
          */}
          <ul className="family-grid">
            {FAMILIES.map((family, index) => {
              const count = products.filter((product) => product.category === family.name).length
              return (
                <FamilyCard
                  key={family.slug}
                  family={family}
                  picture={pictures[family.slug] ?? null}
                  garment={garments[family.slug] ?? null}
                  colours={colours[family.slug]}
                  list={settings.familyLists[family.slug] ?? []}
                  index={index}
                  soon={familyIsSoon(family, count)}
                  count={count}
                  locale={locale}
                />
              )
            })}
          </ul>
          <nav className="see-also" aria-labelledby="home-product-lines">
            <p className="subhead" id="home-product-lines">
              {t(locale, 'Dedicated product lines')}
            </p>
            <div className="filter-bar">
              {PRODUCT_LINE_PAGES.map((line) => (
                <Link key={line.path} className="filter-chip" href={line.path}>
                  {ru ? (PRODUCT_LINE_LABELS_RU[line.path] ?? line.label) : line.label}
                </Link>
              ))}
            </div>
          </nav>
          {/* Escape closes an open card; everything else about the cards is CSS (polish D3), but for
              the dye their pictures change colour with (FamilyDye.tsx, 2026-10-26). */}
          <TicketDismiss />
          <FamilyDye />
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container proof">
          <ProofShowcase
            product={proofProduct(proof)}
            details={proofDetails(proof, locale)}
            garmentPages={garmentPagesFor(locale)}
            cue={<ViewerCue locale={locale} />}
            actions={
              /*
                "See products in 3D" is the hero's name for the same link (X20: one name per destination,
                WCAG 3.2.4), so the count stands beside it rather than in it (owner, 2026-10-16),
                read from the same list the gallery shows.
              */
              <div className="site-actions">
                <Link className="btn btn--primary" href="/products">
                  {t(locale, 'See products in 3D')}
                </Link>
                {products.length > 0 ? (
                  <span className="proof__count">
                    {ru ? garmentCountRu(products.length) : garmentCount(products.length)}
                  </span>
                ) : null}
              </div>
            }
          >
            {ru ? (
              <p className="section-number">№03 · Увидеть ещё до пошива</p>
            ) : (
              <p className="section-number">№03 · See it before it exists</p>
            )}
            {/* "3D" keeps its capitals inside the lower-casing accent (owner, D43). */}
            <h2 className="display display--section">
              {ru ? (
                <>
                  Каждое изделие —{' '}
                  <span className="serif-accent">
                    в&nbsp;<span className="serif-accent__as-written">3D</span>.
                  </span>
                </>
              ) : (
                <>
                  Every reference,{' '}
                  <span className="serif-accent">
                    in&nbsp;<span className="serif-accent__as-written">3D</span>.
                  </span>
                </>
              )}
            </h2>
            {/*
              ⚠️ "ON REQUEST", AND THAT IS THE OWNER'S CORRECTION OF 2026-09-29. This said "Each
              garment we develop gets a 3D reference"; the owner confirmed that day a 3D
              reference is NOT part of every order, and chose this wording. Since D43 (2026-10-15)
              the sentence ends at "before a sample is cut": the two points below show what a
              visitor can do, so it no longer lists the verbs as well.
            */}
            <p className="site-lede">
              {t(
                locale,
                'We can build a 3D reference of your garment on request, before a sample is cut.',
              )}
            </p>
            {/*
              Two things a visitor can do (polish D2, written only from what the site already says):
              the garment here turns under a drag ("Drag to turn", LiveGarment.tsx); a garment's 3D
              page zooms ("Drag to rotate, use scroll or pinch to zoom", the viewer's Stage.tsx). A
              third, "Share a link", went with D43: the owner found it sounded like software.
            */}
            <ul className="proof__points">
              <li className="proof__point">
                <PointIcon>
                  <path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3M19.5 12a7.5 7.5 0 0 1-12.8 5.3" />
                  <path d="M17.3 3.4v3.3h-3.3M6.7 20.6v-3.3h3.3" />
                </PointIcon>
                <p>
                  {ru ? (
                    <>
                      <b>Осмотрите со всех сторон.</b> Потяните изделие, чтобы увидеть его целиком.
                    </>
                  ) : (
                    <>
                      <b>Turn it all the way around.</b> Drag the garment to see every side.
                    </>
                  )}
                </p>
              </li>
              <li className="proof__point">
                <PointIcon>
                  <circle cx="10.5" cy="10.5" r="6" />
                  <path d="m15 15 5 5M8 10.5h5M10.5 8v5" />
                </PointIcon>
                {/* The owner's words, 2026-10-17, once zoom came to the home page's garment
                    (LiveGarment.tsx: zoom waits for a click). */}
                <p>
                  {ru ? (
                    <>
                      <b>Приблизьте принт.</b> Коснитесь изделия или нажмите на него, затем
                      разведите пальцы или прокрутите колёсико мыши, чтобы рассмотреть ближе.
                    </>
                  ) : (
                    <>
                      <b>Zoom into the print.</b> Tap or click the garment, then pinch or scroll to
                      look closer.
                    </>
                  )}
                </p>
              </li>
            </ul>
          </ProofShowcase>
        </div>
      </section>

      <OrderTimeline locale={locale} />

      {/*
        The clients' words, between how an order works and the numbers (owner's choice, 10 Dec
        2026): what buyers said about orders that went that way, before the page's one ask. Not
        numbered, so №01–№05 keep their order and the page still ends on №05.
      */}
      <ClientQuotes quotes={quotes} locale={locale} />

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <div className="section-head">
            <div className="section-head__title">
              {ru ? (
                <p className="section-number">№05 · Производство</p>
              ) : (
                <p className="section-number">№05 · The works</p>
              )}
              <h2 className="display display--section">
                {ru ? (
                  <>
                    Цифры, за которые <span className="serif-accent">мы отвечаем.</span>
                  </>
                ) : (
                  <>
                    Numbers you can <span className="serif-accent">hold us&nbsp;to.</span>
                  </>
                )}
              </h2>
            </div>
            <p className="site-lede">
              {t(
                locale,
                'Confirmed capacity, not marketing. If any of these matters to your program, ask and we will put it in writing.',
              )}
            </p>
          </div>
          {/*
            ⚠️ №06 "TALK TO US" IS PART OF №05 SINCE 2026-10-16 (owner). Its heading and its "Start a
            conversation" are the row under the slab; its line said "a sketch is enough" and "we
            reply within 24 hours", which №04's step 01 says, and its email and WhatsApp buttons are
            the footer's contact block, the site's reference on every page. So the page ends here,
            on one ask.
          */}
          <FactsBento
            worksCoordinates={settings.footer.worksCoordinates}
            hours={settings.footer.capacity.hours}
            locale={locale}
            whatsappNumber={settings.whatsappNumber}
          />
        </div>
      </section>
    </>
  )
}
