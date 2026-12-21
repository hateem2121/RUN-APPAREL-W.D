import '@run-apparel/ui/footer.css'
import '@run-apparel/ui/footer-prompt.css'
import {
  askAboutGarmentPath,
  buildContextualWhatsAppUrlEn,
  CONSENT_OPEN_EVENT,
  EMPTY_FOOTER,
  type ViewerSiteSettings,
} from '@run-apparel/shared'
import { footerClockLabels, SiteFooterShell } from '@run-apparel/ui/footer'
import { FooterClock, FooterGlow, FooterInView, FooterWordmark } from '@run-apparel/ui/footer-live'
import { track } from '../lib/analytics'
import { chrome, footerLine, russian, sitePath } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'
import type { AskedGarment } from './Contact'
import { FooterTab } from './FooterPrompt'

/**
 * The website's footer, drawn on the garment pages too (visual audit VA-31, owner-approved
 * 2026-10-01).
 *
 * Thin SPA adapter over `@run-apparel/ui/footer` (`SiteFooterShell`), shared with
 * `apps/cms/src/components/site/SiteFooter.tsx`. The differences are the framework's, never the
 * visitor's:
 * - every link is prefixed with `SITE_ORIGIN`, because another Worker draws this page;
 * - email and WhatsApp clicks are counted;
 * - garment and colourway context are carried to `/contact`.
 *
 * ⚠️ LOADED LAZILY FROM `App.tsx` AS ONE CACHED CHUNK AFTER FIRST PAINT, together with
 * `footer.css` and `footer-prompt.css`, behind `reloadOnChunkFailure` and `LazyPieceBoundary`.
 */
export function Footer({
  settings,
  garment,
}: {
  settings: ViewerSiteSettings
  /** Active garment and colourway on a garment page, carried to the Contact form. */
  garment?: Pick<AskedGarment, 'productSlug' | 'colourSlug'>
}) {
  // An API answer cached before the footer joined it (2026-10) has none: the copy's defaults,
  // and no claim — a claim never has a default.
  const f = settings.footer ?? EMPTY_FOOTER
  const c = chrome()
  const contactPath = garment
    ? sitePath(askAboutGarmentPath(garment.productSlug, garment.colourSlug))
    : sitePath('/contact')

  return (
    <SiteFooterShell
      settings={settings}
      chrome={c}
      whatsappHref={(russian()?.buildContextualWhatsAppUrl ?? buildContextualWhatsAppUrlEn)(
        settings.whatsappNumber,
        { kind: 'general' },
      )}
      translateLine={footerLine}
      onEmailClick={() => track('email_clicked')}
      onWhatsAppClick={() => track('whatsapp_clicked')}
      inView={<FooterInView />}
      tab={<FooterTab label={footerLine(f.ctaLabel)} href={`${SITE_ORIGIN}${contactPath}`} />}
      glow={<FooterGlow />}
      clock={
        <FooterClock hours={f.capacity.hours} labels={footerClockLabels(c, f.capacity.hours)} />
      }
      wordmark={<FooterWordmark text={settings.temporaryWordmark} />}
      renderLink={({ href, label, className }) => {
        const target =
          garment && (href === '/contact' || href === sitePath('/contact')) ? contactPath : href
        return (
          <a className={className} href={`${SITE_ORIGIN}${target}`}>
            {label}
          </a>
        )
      }}
      renderConsentLink={({ href, label }) => (
        <a
          className="nav-link"
          href={`${SITE_ORIGIN}${href}`}
          onClick={(event) => {
            // Not cancelled means no question was listening: let the link navigate.
            const answered = !document.dispatchEvent(
              new Event(CONSENT_OPEN_EVENT, { cancelable: true }),
            )
            if (answered) event.preventDefault()
          }}
        >
          {label}
        </a>
      )}
      otherLanguageHref={`${SITE_ORIGIN}/`}
    />
  )
}
