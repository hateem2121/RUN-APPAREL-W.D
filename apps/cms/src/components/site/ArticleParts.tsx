import type { ContactPlace } from '@run-apparel/shared'
import { ExternalContactLink } from './ExternalContactLink'
import { IntentLink as Link } from './IntentLink'
import type { ReactNode } from 'react'
import { FAMILY_PAGE_ACTION } from '../../lib/familyPages'
import { CONTACT_INQUIRY_HREF, subjectHref } from '../../lib/inquiryForm'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import type { PublicImage } from '../../lib/journalPublic'

/**
 * Pieces the Journal and the case studies share (PLAN.md E4). Every sentence here is one the
 * site already says: the closing block is `GuidePage.tsx`'s and the home page's closing ask (the
 * row under №05, `FactsBento.tsx`; it was №06 until 2026-10-16), word for word, and its one
 * primary button is the buyer pages' (`e2e/copy.spec.ts`, CT-08).
 */

export type SiteClosingCategoryLink = {
  readonly href: string
  readonly label: string
}

/**
 * The site's closing block: "Tell us what you're making." and its one primary button. The ONE
 * place these words are written: the company pages, the FAQ pages, the glossary and the guides
 * each had a hand-typed copy until 2026-10-24, and a reword had to be made five times.
 *
 * `children` is drawn inside the column of words, under the button: the company pages' "More
 * about us" and the FAQ pages' "More to read" finish the column the button starts. A page whose
 * links sit under the whole block (the guides') draws them after `<SiteClosing />` instead.
 */
export function SiteClosing({
  children,
  locale = 'en',
  requestSample = false,
  inquiryHref = CONTACT_INQUIRY_HREF,
  categoryLink = null,
  whatsappHref,
  whatsappPlace = 'closing',
}: {
  children?: ReactNode
  /** The page's language (Russian section, 2026-11-15). */
  locale?: Locale
  /**
   * A second button, "Request a sample", to the form with "Samples" already chosen (owner,
   * 10 Dec 2026; `subjectHref`). The samples guide draws it; the one primary button stays one.
   */
  requestSample?: boolean
  /**
   * Contact form destination for the primary CTA, using an allowlisted `#inquiry-family-<slug>`
   * or `#inquiry-subject-<slug>` hash when topic/family context is available (defaults to
   * `/contact#inquiry`).
   */
  inquiryHref?: string
  /** Optional ghost button linking to the matching commercial category page beside the primary CTA. */
  categoryLink?: SiteClosingCategoryLink | null
  /** Optional ghost WhatsApp button shown beside the primary CTA. */
  whatsappHref?: string
  /** Allow-listed `data-contact-place` slug for the WhatsApp CTA (defaults to `'closing'`). */
  whatsappPlace?: ContactPlace
}) {
  const sample = requestSample ? (
    <Link className="btn btn--ghost" href={subjectHref('Samples')}>
      {t(locale, 'Request a sample')}
    </Link>
  ) : null
  const category = categoryLink ? (
    <Link className="btn btn--ghost" href={categoryLink.href}>
      {categoryLink.label}
    </Link>
  ) : null
  const whatsapp = whatsappHref ? (
    <ExternalContactLink
      className="btn btn--ghost"
      href={whatsappHref}
      place={whatsappPlace}
      locale={locale}
    >
      {t(locale, 'WhatsApp us')}
    </ExternalContactLink>
  ) : null
  if (locale === 'ru') {
    return (
      <div className="section-head">
        <h2 className="display display--section">{t(locale, 'Tell us what you’re making.')}</h2>
        <div className="section-head__words">
          <p className="site-lede">
            {t(
              locale,
              'Send the styles, quantities and specs you have. A sketch is enough to start. We reply within 24 hours.',
            )}
          </p>
          <div className="site-actions">
            <Link className="btn btn--primary" href={inquiryHref}>
              {t(locale, 'Start a conversation')}
            </Link>
            {sample}
            {category}
            {whatsapp}
          </div>
          {children}
        </div>
      </div>
    )
  }
  return (
    <div className="section-head">
      <h2 className="display display--section">Tell us what you&rsquo;re&nbsp;making.</h2>
      <div className="section-head__words">
        <p className="site-lede">
          Send the styles, quantities and specs you have. A sketch is enough to start. We reply
          within 24 hours.
        </p>
        <div className="site-actions">
          <Link className="btn btn--primary" href={inquiryHref}>
            {FAMILY_PAGE_ACTION}
          </Link>
          {sample}
          {category}
          {whatsapp}
        </div>
        {children}
      </div>
    </div>
  )
}

/** A group of links under its own heading, drawn as the guides draw theirs (44px rows). */
export function LinkList({
  id,
  title,
  links,
  plain = false,
}: {
  id: string
  title: string
  links: ReadonlyArray<{ href: string; name: string }>
  /**
   * Plain anchors, for the garment pages: the viewer Worker draws them, not Next, so Next's
   * client navigation and prefetch have nothing to load there (`CardGallery.tsx` links the same
   * way).
   */
  plain?: boolean
}) {
  if (links.length === 0) return null
  return (
    <nav className="see-also" aria-labelledby={id}>
      <div className="see-also__group">
        <h2 className="product-card__name" id={id}>
          {title}
        </h2>
        <ul className="see-also__list">
          {links.map((link) => (
            <li key={link.href}>
              {plain ? (
                <a href={link.href}>{link.name}</a>
              ) : (
                <Link href={link.href}>{link.name}</Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}

/**
 * A CMS picture. Width and height always (no layout shift); lazy unless it is the page's
 * largest paint. ⚠️ AN EAGER ONE GOES INSIDE `<picture>`: React 19 adds a preload for a bare
 * eager `<img>`, and `e2e/perfBudgets.spec.ts` allows one hint per page (contact/page.tsx).
 */
export function ArticleImage({
  image,
  className,
  sizes,
  eager = false,
  lang,
}: {
  image: PublicImage
  /** The alt text's language where it is not the page's (WCAG 2.2, 3.1.2). */
  lang?: 'en'
  className: string
  sizes: string
  eager?: boolean
}) {
  const img = (
    // biome-ignore lint/performance/noImgElement: no `sharp` on Workers, so next/image cannot resize — public editorial photos are served directly from media.wear-run.com.
    <img
      className={className}
      src={image.url}
      width={image.width}
      height={image.height}
      alt={image.alt}
      lang={lang}
      sizes={sizes}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
    />
  )
  return eager ? <picture>{img}</picture> : img
}
