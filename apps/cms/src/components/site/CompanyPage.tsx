import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { CHROME } from '../../lib/i18n/chrome'
import { IntentLink as Link } from './IntentLink'
import type { CompanyPage as CompanyContentType } from '../../lib/companyPages'
import { SiteClosing } from './ArticleParts'

/** Every address the footer, directly below this block, already links to. */
const { made, company, learn, footerLinks } = CHROME.en
const IN_FOOTER = new Set<string>(
  [...made, ...company, ...learn, ...footerLinks].map((link) => link.href),
)

/**
 * The company pages' closing block: the site's one primary action, and "More about us".
 *
 * Careers and community each have their own layout since 2026-10-07 (`CareersPage.tsx`,
 * `CommunityPage.tsx`): the guides' heading-left, list-right sections this file used to draw for
 * them left half of every screen empty, which the owner turned down.
 *
 * ⚠️ "MORE ABOUT US" SITS IN THE RIGHT COLUMN, UNDER THE BUTTON. Under the whole block it was four
 * short links in the left corner with the rest of the row empty (measured 9% of a 1312px column at
 * 1440, 2026-10-07); beside the heading it finishes the column the button starts.
 *
 * A page's link that the footer repeats is not drawn (owner, 31 Dec 2026); with none left, as on
 * /press, neither is the group.
 */
export function CompanyClosing({
  links,
  locale = 'en',
  pagePath,
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  links: CompanyContentType['links']
  /** Russian section (2026-11-15). */
  locale?: 'en' | 'ru'
  /** Canonical path of the company page (e.g. `/careers`), for the contextual WhatsApp prefill. */
  pagePath?: string
  whatsappNumber?: string
}) {
  const ru = locale === 'ru'
  const more = links.filter((link) => !IN_FOOTER.has(link.href))
  const whatsappHref = buildContextualWhatsAppUrl(
    whatsappNumber,
    locale,
    pagePath ? { kind: 'page', path: ru ? `/ru${pagePath}` : pagePath } : { kind: 'general' },
  )
  return (
    <section className="site-section" data-site-reveal>
      <div className="site-container">
        <SiteClosing locale={locale} whatsappHref={whatsappHref}>
          {more.length > 0 ? (
            <nav
              className="see-also company-closing__more"
              aria-label={ru ? 'Ещё о компании' : 'More about us'}
            >
              <div className="see-also__group">
                <h3 className="product-card__name" id="more-about-us">
                  {ru ? 'Ещё о компании' : 'More about us'}
                </h3>
                <ul className="see-also__list">
                  {more.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href}>{link.name}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            </nav>
          ) : null}
        </SiteClosing>
      </div>
    </section>
  )
}
