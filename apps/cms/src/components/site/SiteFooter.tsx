import { buildContextualWhatsAppUrl } from '@run-apparel/shared'
import { footerClockLabels, SiteFooterShell } from '@run-apparel/ui/footer'
import { FooterClock, FooterGlow, FooterInView, FooterWordmark } from '@run-apparel/ui/footer-live'
import { CHROME, type ChromeWords } from '../../lib/i18n/chrome'
import { ruFooter } from '../../lib/i18n/footerRu'
import type { PublicSiteSettings } from '../../lib/projectPublic'
import { ConsentLink } from './ConsentLink'
import { FooterTab } from './FooterTab'
import { IntentLink as Link } from './IntentLink'

/**
 * The public site footer — "The Quiet Room".
 *
 * Thin Server Component adapter over `@run-apparel/ui/footer` (`SiteFooterShell`), which is shared
 * with the 3D garment viewer (`apps/viewer/src/components/Footer.tsx`). The four interactive parts
 * (`FooterInView`, `FooterGlow`, `FooterClock`, `FooterWordmark`) plus `FooterTab` and
 * `ConsentLink` hydrate as small client islands over server-rendered HTML.
 */
export function SiteFooter({
  settings,
  chrome = CHROME.en,
}: {
  settings: PublicSiteSettings
  /** The Russian section passes CHROME.ru (lib/i18n/chrome.ts); English keeps the shared words. */
  chrome?: ChromeWords
}) {
  const f = settings.footer
  // The CMS's own lines, in Russian where lib/i18n/footerRu.ts has them (it says why it falls back).
  const say = chrome.lang === 'ru' ? ruFooter : (text: string) => text
  const hours = f.capacity.hours

  return (
    <SiteFooterShell
      settings={settings}
      chrome={chrome}
      whatsappHref={buildContextualWhatsAppUrl(settings.whatsappNumber, chrome.lang, {
        kind: 'general',
      })}
      translateLine={say}
      inView={<FooterInView />}
      tab={<FooterTab label={say(f.ctaLabel)} email={settings.email} />}
      glow={<FooterGlow />}
      clock={<FooterClock hours={hours} labels={footerClockLabels(chrome, hours)} />}
      wordmark={<FooterWordmark text={settings.temporaryWordmark} />}
      renderLink={({ href, label, className }) => (
        <Link className={className} href={href}>
          {label}
        </Link>
      )}
      renderConsentLink={({ href, label }) => (
        <ConsentLink {...(chrome.lang === 'en' ? {} : { label, href })} />
      )}
      otherLanguageHref="/"
    />
  )
}
