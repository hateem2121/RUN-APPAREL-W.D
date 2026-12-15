import { type ContactPlace, externalContactLinkProps } from '@run-apparel/shared'
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import type { Locale } from '../../lib/locale'

/**
 * Localized screen-reader new-tab hint, kept here as a tiny 2-entry map so this component can be
 * imported by both Server Components (`SiteFooter`, `FactsBento`, `FloorCall`, `ArticleParts`) and
 * Client Components (`MobileContactBar`, `TemplateDownload`) without pulling the server-only
 * `UI_RU` dictionary into client bundles. Matches `UI_RU['(opens in a new tab)']` and
 * `CHROME_RU.footer.newTab` verbatim (pinned by `externalContactLinks.test.ts`).
 */
export const EXTERNAL_LINK_NEW_TAB_HINT: Readonly<Record<Locale, string>> = {
  en: '(opens in a new tab)',
  ru: '(откроется в новой вкладке)',
}

export interface ExternalContactLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel'> {
  href: string
  place: ContactPlace
  locale: Locale
  children: ReactNode
}

/**
 * Shared external contact and booking anchor primitive.
 *
 * Guarantees every WhatsApp and `/meeting` booking CTA opens in a new tab with `noopener
 * noreferrer`, carries a typed allow-listed `data-contact-place` slug for `watchContactClicks`,
 * and announces the new-tab navigation to screen readers in the page's language.
 */
export function ExternalContactLink({
  href,
  place,
  locale,
  children,
  ...rest
}: ExternalContactLinkProps) {
  return (
    <a {...rest} href={href} {...externalContactLinkProps(place)}>
      {children}
      <span className="visually-hidden"> {EXTERNAL_LINK_NEW_TAB_HINT[locale]}</span>
    </a>
  )
}
