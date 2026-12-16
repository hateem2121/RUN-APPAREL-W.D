'use client'

import { usePathname } from 'next/navigation'
import { CONTACT_INQUIRY_HREF, isContactPath } from '../../lib/inquiryForm'
import { IntentLink as Link } from './IntentLink'

/**
 * The flipped notch: a volt tab seated on the slab's top edge, carrying the one
 * action. Everywhere it links to /contact#inquiry; ON /contact (or /ru/contact) — where the visitor
 * already is what the tab would send them to — it links to the email instead (owner decision
 * 2026-09-05). Both are real links with the label in the HTML, so JavaScript-off and
 * crawlers see the same thing. Same `usePathname` pattern NavLinks uses for
 * `aria-current`; it resolves during SSR, so the href is in the markup.
 */
export function FooterTab({ label, email }: { label: string; email: string }) {
  const onContact = isContactPath(usePathname())
  const inner = (
    <>
      <span className="site-footer__tab-label">{label}</span>
      <span className="site-footer__tab-arrow" aria-hidden="true">
        →
      </span>
    </>
  )
  return onContact ? (
    <a className="site-footer__tab" href={`mailto:${email}`} data-contact-place="footer-tab">
      {inner}
    </a>
  ) : (
    <Link className="site-footer__tab" href={CONTACT_INQUIRY_HREF}>
      {inner}
    </Link>
  )
}
