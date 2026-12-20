import {
  CLIMATE_COMMITMENT,
  capacityLines,
  type ChromeWords,
  EMPTY_FOOTER,
  externalContactLinkProps,
  type FooterHours,
  formatAddress,
  formatPhoneForDisplay,
  markBox,
  marksFor,
  splitLastWord,
  standardsLines,
  type ViewerSiteSettings,
} from '@run-apparel/shared'
import { Fragment, type ReactNode } from 'react'
import type { FooterClockLabels } from './live'

const CLOCK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/**
 * Pre-computes plain serializable closed-hours labels from `chrome.opensAt` so
 * `FooterClock` works identically across Next.js Server Components and the Vite SPA
 * without passing functions across the RSC boundary or duplicating `DAY_RU` helpers.
 */
export function footerClockLabels(
  chrome: ChromeWords,
  hours: FooterHours | null,
): FooterClockLabels {
  const opensByDay: Record<string, string> = {}
  if (hours) {
    for (const day of CLOCK_DAYS) {
      opensByDay[day] = chrome.opensAt(hours.open, day)
    }
  }
  return {
    clockCity: chrome.footer.clockCity,
    clockZone: chrome.footer.clockZone,
    openNow: chrome.footer.openNow,
    opensToday: hours ? chrome.opensAt(hours.open) : '',
    opensByDay,
  }
}

interface FooterLinkProps {
  readonly href: string
  readonly label: string
  readonly className?: string
}

interface SiteFooterShellProps {
  readonly settings: ViewerSiteSettings
  readonly chrome: ChromeWords
  readonly whatsappHref: string
  readonly renderLink: (props: FooterLinkProps) => ReactNode
  readonly renderConsentLink: (props: {
    readonly href: string
    readonly label: string
  }) => ReactNode
  readonly inView?: ReactNode
  readonly tab: ReactNode
  readonly glow: ReactNode
  readonly clock: ReactNode
  readonly wordmark: ReactNode
  readonly translateLine?: (english: string) => string
  readonly onEmailClick?: () => void
  readonly onWhatsAppClick?: () => void
  readonly otherLanguageHref?: string
}

/**
 * Shared server-safe footer shell ("The Quiet Room") consumed by both the public website
 * (`apps/cms`) and the 3D garment viewer (`apps/viewer`).
 *
 * ⚠️ <footer> IS UNCLIPPED AND THE SLAB INSIDE IT CARRIES `overflow: hidden`. The tab is
 * seated ON the slab's top edge — the header notch mirrored — and a tab inside a clipped
 * box is simply invisible. The wordmark needs the clip (it is cropped by the bottom
 * edge), so the clip lives one level down.
 *
 * ⚠️ EVERY CLAIM BLOCK IS CONDITIONAL. Capacity, Standards and Elsewhere render only
 * from real values; a blank claim renders no block and never an example. The one
 * exception is the company's own climate commitment (`CLIMATE_COMMITMENT`): a real fact,
 * held in code with its year's badge, so Standards always draws that line and the marks
 * row its badge.
 */
export function SiteFooterShell({
  settings,
  chrome,
  whatsappHref,
  renderLink,
  renderConsentLink,
  inView,
  tab,
  glow,
  clock,
  wordmark,
  translateLine = (text) => text,
  onEmailClick,
  onWhatsAppClick,
  otherLanguageHref = '/',
}: SiteFooterShellProps) {
  const f = settings.footer ?? EMPTY_FOOTER
  const q = splitLastWord(translateLine(f.ctaQuestion))
  const capacity = capacityLines(f.capacity)
  const marks = marksFor(f.certifications)
  const words = chrome.footer

  return (
    <footer className="site-footer">
      {inView}
      {tab}

      <div className="site-footer__slab">
        {glow}

        <div className="site-footer__inner">
          <div className="footer-cta">
            <div>
              <p className="footer-eyebrow">{words.eyebrow}</p>
              <h2 className="footer-q">
                {q.head}
                <em>{q.last}</em>
                {q.tail}
              </h2>
              <p className="footer-derisk">{translateLine(f.ctaSubline)}</p>
              <p className="footer-dim">{translateLine(f.ctaPromise)}</p>
            </div>
            <div className="footer-side">{clock}</div>
          </div>

          <div className="footer-grow" />

          <div className="footer-facts">
            <div className="footer-block footer-block--contact" data-contact-place="footer">
              <h3>{words.contact}</h3>
              <ul>
                <li>
                  <a href={`mailto:${settings.email}`} onClick={onEmailClick}>
                    {settings.email}
                  </a>
                </li>
                <li>
                  <a
                    href={whatsappHref}
                    {...externalContactLinkProps('footer')}
                    onClick={onWhatsAppClick}
                  >
                    WhatsApp {formatPhoneForDisplay(settings.whatsappNumber)}
                    <span className="visually-hidden"> {words.newTab}</span>
                  </a>
                </li>
                <li className="footer-block__address">{formatAddress()}</li>
                {f.worksCoordinates ? (
                  <li className="footer-block__sub">{translateLine(f.worksCoordinates)}</li>
                ) : null}
              </ul>
            </div>

            <div className="footer-block footer-block--made">
              <h3>{words.made}</h3>
              <ul>
                {chrome.made.map((link) => (
                  <li key={link.href}>{renderLink({ href: link.href, label: link.label })}</li>
                ))}
              </ul>
            </div>

            {(
              [
                ['footer-block footer-block--company', words.company, chrome.company],
                [
                  'footer-block footer-block--company footer-block--learn',
                  words.learn,
                  chrome.learn,
                ],
              ] as const
            ).map(([className, heading, links]) =>
              links.length > 1 ? (
                <div key={className} className={className}>
                  <h3>{heading}</h3>
                  <ul>
                    {links.map((link) => (
                      <li key={link.href}>{renderLink({ href: link.href, label: link.label })}</li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}

            {f.socialLinks.length > 0 ? (
              <div className="footer-block footer-block--elsewhere">
                <h3>{words.elsewhere}</h3>
                <ul>
                  {f.socialLinks.map((link) => (
                    <li key={link.url}>
                      <a href={link.url} target="_blank" rel="noopener">
                        {link.label}
                        <span aria-hidden="true"> ↗</span>
                        <span className="visually-hidden"> {words.newTab}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {capacity.length > 0 ? (
              <div className="footer-block footer-block--capacity">
                <h3>{words.capacity}</h3>
                <ul>
                  {capacity.map((line) => (
                    <li key={line}>{translateLine(line)}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="footer-block footer-block--standards">
              <h3>{words.standards}</h3>
              <ul>
                {standardsLines(f.certifications).map((line) => (
                  <li key={line}>{translateLine(line)}</li>
                ))}
                <li>{translateLine(CLIMATE_COMMITMENT.line)}</li>
              </ul>
            </div>

            <div className="footer-marks" role="group" aria-label={words.marks}>
              {marks.map((logo) => (
                <img
                  key={logo.slug}
                  className="footer-logo"
                  src={logo.src}
                  width={markBox(logo).width}
                  height={markBox(logo).height}
                  alt={logo.alt}
                  loading="lazy"
                  decoding="async"
                />
              ))}
              <a className="footer-commitment" href={CLIMATE_COMMITMENT.href} rel="noopener">
                <img
                  className="footer-logo"
                  src={CLIMATE_COMMITMENT.logo.src}
                  width={CLIMATE_COMMITMENT.logo.width}
                  height={CLIMATE_COMMITMENT.logo.height}
                  alt={translateLine(CLIMATE_COMMITMENT.logo.alt)}
                  loading="lazy"
                  decoding="async"
                />
              </a>
            </div>
          </div>

          <div className="footer-legal">
            <span translate="no">{settings.legalLine}</span>
            {/* The CMS slogan is English: marked so on a Russian page (WCAG 3.1.2). */}
            <span lang={chrome.lang === 'ru' ? 'en' : undefined}>{settings.footerLine}</span>
            {chrome.footerLinks.map((link) => (
              <Fragment key={link.href}>
                {link.consent
                  ? renderConsentLink({ href: link.href, label: link.label })
                  : renderLink({ href: link.href, label: link.label, className: 'nav-link' })}
              </Fragment>
            ))}
            {chrome.lang === 'ru' ? (
              <a
                className="nav-link"
                href={otherLanguageHref}
                hrefLang={chrome.otherLanguage.hrefLang}
                lang={chrome.otherLanguage.hrefLang}
              >
                {chrome.otherLanguage.label}
              </a>
            ) : null}
          </div>
        </div>

        {wordmark}
      </div>
    </footer>
  )
}
