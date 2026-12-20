import {
  askAboutGarmentPath,
  buildMailtoUrl,
  buildWhatsAppUrl,
  type EnquiryContext,
  liftClearOfBottomOverlay,
  type TrackerWindow,
  trackerEvent,
  type ViewerSiteSettings,
} from '@run-apparel/shared'
import { memo, type MouseEvent, useEffect, useRef, useState } from 'react'
import { startActionBarStepsAside } from '../lib/actionBarStepsAside'
import { track } from '../lib/analytics'
import { chrome, russian, sitePath } from '../lib/locale'
import { shareGarmentLink } from '../lib/shareGarment'
import { SITE_ORIGIN } from '../lib/siteLinks'
import { words } from '../lib/words'

interface ContactProps {
  settings: ViewerSiteSettings
  enquiry: EnquiryContext
  /** When true, pulses the primary CTA with action-glow (engagement cue) */
  actionGlow?: boolean
}

/** The garment and the colour on the page, as slugs: what "Ask about this garment" carries. */
export interface AskedGarment {
  productSlug: string
  colourSlug: string
  /** "product" for an accessory: a ball is no garment. Clothing keeps the owner's words (Q42). */
  noun?: 'garment' | 'product'
}

/**
 * Builds the localized prefilled inquiry URL and dual analytics handler shared by every
 * "Ask about this garment" button (`ContactSection`, `StageContact`, `MobileActionBar`).
 *
 * The click is counted twice under one name, the owner's key event `ask_about_garment` (Q37): in
 * the site's own event log, and in Google Analytics only for a visitor who accepted it.
 */
function buildAskAboutGarment(garment: AskedGarment, enquiry: EnquiryContext) {
  // In the page's language (29 Nov 2026): a Russian page's «Спросить об этом изделии» opened the
  // ENGLISH form, while its footer's contact link was already Russian. The Russian form fills in
  // the same garment and colour (checked live that day: /ru/contact?garment=r-snp&colour=olive
  // answered in Russian with "R-SNP in Scrum Olive" written in).
  const href = `${SITE_ORIGIN}${sitePath(askAboutGarmentPath(garment.productSlug, garment.colourSlug))}`
  const onClick = () => {
    track('ask_about_garment', { product: enquiry.productCode, variant: garment.colourSlug })
    trackerEvent(window as unknown as TrackerWindow, 'ask_about_garment', {
      garment_code: enquiry.productCode,
      colour: enquiry.colourName,
    })
  }
  return { href, onClick }
}

function AskGarmentButton({
  garment,
  enquiry,
  actionGlow = false,
}: {
  garment: AskedGarment
  enquiry: EnquiryContext
  actionGlow?: boolean
}) {
  const { href, onClick } = buildAskAboutGarment(garment, enquiry)
  const askClass = `btn btn--primary contact__ask${actionGlow ? ' btn--action-glow' : ''}`
  return (
    <a className={askClass} href={href} onClick={onClick}>
      {words().askAbout(garment.noun ?? 'garment')}
    </a>
  )
}

function EmailButton({
  settings,
  enquiry,
  place,
}: Pick<ContactProps, 'settings' | 'enquiry'> & { place: string }) {
  const href = (russian()?.buildMailtoUrl ?? buildMailtoUrl)(settings.email, enquiry)
  return (
    <a
      className="btn btn--ghost"
      href={href}
      data-contact-place={place}
      onClick={() => track('email_clicked')}
    >
      {words().emailUs}
    </a>
  )
}

function WhatsAppButton({
  settings,
  enquiry,
  place,
}: Pick<ContactProps, 'settings' | 'enquiry'> & { place: string }) {
  const href = (russian()?.buildWhatsAppUrl ?? buildWhatsAppUrl)(settings.whatsappNumber, enquiry)
  return (
    <a
      className="btn btn--ghost"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-contact-place={place}
      onClick={() => track('whatsapp_clicked')}
    >
      {words().whatsappUs}
      {/* A new tab, seen and heard, as the footer's social links say it (audit 2026-11-28;
          owner 2026-10-17; W3C G201). The words come from the page's own language. */}
      <span aria-hidden="true"> ↗</span>
      <span className="visually-hidden"> {chrome().footer.newTab}</span>
    </a>
  )
}

const SHARE_FEEDBACK_MS = 2_500

type ShareStatus = 'idle' | 'copied' | 'failed'

/**
 * Share link and print spec sheet ghost buttons, reusing `.btn` and `.btn--ghost` from
 * `packages/ui/src/base.css` with zero additional CSS. Keeps a live status region mounted so
 * screen readers hear the clipboard result when the button label updates.
 */
export function GarmentSharePrintButtons({
  enquiry,
  garment,
}: {
  enquiry: EnquiryContext
  garment: AskedGarment
}) {
  const [status, setStatus] = useState<ShareStatus>('idle')
  const timerRef = useRef<number | null>(null)
  const printCountRef = useRef(0)
  const garmentKey = `${garment.productSlug}/${garment.colourSlug}`
  const prevGarmentKey = useRef(garmentKey)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (prevGarmentKey.current === garmentKey) return
    prevGarmentKey.current = garmentKey
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setStatus('idle')
  }, [garmentKey])

  const w = words()
  const showTemporaryStatus = (next: Exclude<ShareStatus, 'idle'>) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    setStatus(next)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setStatus('idle')
    }, SHARE_FEEDBACK_MS)
  }

  const onShare = async () => {
    const shareText = words().shareText(enquiry.productName, enquiry.colourName)
    const result = await shareGarmentLink({
      title: shareText,
      text: shareText,
      url: window.location.href,
    })
    if (result === 'shared') {
      track('garment_link_shared', {
        product: enquiry.productCode,
        variant: garment.colourSlug,
        method: 'share',
      })
      trackerEvent(window as unknown as TrackerWindow, 'garment_link_shared', {
        garment_code: enquiry.productCode,
        colour: enquiry.colourName,
        method: 'share',
      })
    } else if (result === 'copied') {
      track('garment_link_shared', {
        product: enquiry.productCode,
        variant: garment.colourSlug,
        method: 'clipboard',
      })
      trackerEvent(window as unknown as TrackerWindow, 'garment_link_shared', {
        garment_code: enquiry.productCode,
        colour: enquiry.colourName,
        method: 'clipboard',
      })
      showTemporaryStatus('copied')
    } else if (result === 'failed') {
      showTemporaryStatus('failed')
    }
  }

  const onPrint = (event: MouseEvent<HTMLButtonElement>) => {
    printCountRef.current += 1
    event.currentTarget.setAttribute('data-print-triggered', String(printCountRef.current))
    track('spec_sheet_printed', {
      product: enquiry.productCode,
      variant: garment.colourSlug,
    })
    trackerEvent(window as unknown as TrackerWindow, 'spec_sheet_printed', {
      garment_code: enquiry.productCode,
      colour: enquiry.colourName,
    })
    window.print()
  }

  const shareLabel =
    status === 'copied' ? w.linkCopied : status === 'failed' ? w.shareFailed : w.shareLink
  const announcement = status === 'copied' ? w.linkCopied : status === 'failed' ? w.shareFailed : ''

  return (
    <>
      <button type="button" className="btn btn--ghost" onClick={() => void onShare()}>
        {shareLabel}
      </button>
      <button type="button" className="btn btn--ghost" onClick={onPrint}>
        {w.printSpecSheet}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
    </>
  )
}

/**
 * The end of a garment page, and its closing contact section (polish S10 + Q42, owner 2026-10-04):
 * "Ask about this garment" opens the website's contact form with the garment and its colour already
 * in it (`askAboutGarmentPath`; the contact page looks both up and writes them in). Email and
 * WhatsApp stay beside it, quieter, because a buyer who wants their own record of what they sent,
 * or who lives in WhatsApp, still has the route they came for.
 *
 * The line saying what the buttons do comes BEFORE them, so a buyer reads it on the way to them;
 * after them it read as small print nobody reaches (the audit's X23).
 */
export function ContactSection({
  garment,
  actionGlow = false,
  settings,
  enquiry,
}: ContactProps & { garment: AskedGarment }) {
  return (
    <section className="contact" aria-labelledby="contact-heading" data-reveal>
      <p className="section-number">{words().contactNumber}</p>
      <h2 id="contact-heading" className="display display--section">
        {words().developWith[0]}
        <span className="serif-accent">{words().developWith[1]}</span>.
      </h2>
      <p className="contact__micro">{words().filledIn(garment.noun ?? 'garment')}</p>
      <div className="contact__buttons">
        {/* `.contact .contact__ask`: what the phone's bar steps aside for (lib/actionBarStepsAside.ts). */}
        <AskGarmentButton garment={garment} enquiry={enquiry} actionGlow={actionGlow} />
        <EmailButton settings={settings} enquiry={enquiry} place="garment-section" />
        <WhatsAppButton settings={settings} enquiry={enquiry} place="garment-section" />
        <GarmentSharePrintButtons enquiry={enquiry} garment={garment} />
      </div>
    </section>
  )
}

/*
 * `<StickyContactRail>` WAS DELETED HERE ON 2026-09-04, with its CSS, its two
 * unit tests and the `compact` prop that nothing else used.
 *
 * It had been dead on screen since 2026-08-20 and the CSS said so: `.contact-rail`
 * was `display: flex` inside `@media (min-width: 900px)` and then `display: none`
 * inside `@media (min-width: 900px), (min-width: 700px) and (min-aspect-ratio: 3/2)`
 * — same specificity, later source order wins, and the second query is a superset
 * of the first. It could not paint at any viewport.
 *
 * `<StageContact>` replaced it and says why: measured at 2560x1440 the rail was
 * 196x54px, 0.29% of the screen, 1,064px right of centre, while the four spec
 * callouts occupied 3.0x its area — the facts were louder than the only control
 * that starts a conversation.
 *
 * The removal was scheduled in page.css in the same commit that made it dead
 * ("Do it next, and delete this comment with it"), deliberately unbundled from the
 * layout change that caused it. This is that commit.
 *
 * `compact` went with it. It shortened the labels to "Email" / "WhatsApp" because
 * the rail was a narrow pill in a corner; both surviving surfaces
 * (<StageContact>, <MobileActionBar>) carry comments saying they deliberately do
 * NOT use it, because the verb is the point on the only conversion path here.
 */

/**
 * The contact controls INSIDE the stage band, for screens laid out in two columns.
 *
 * Leads with "Ask about this garment" (primary, full-width top row) above secondary
 * "WhatsApp Us" and "Email Us" ghost buttons so desktop buyers can start a prefilled
 * inquiry above the fold without scrolling past five sections.
 */
export const StageContact = memo(function StageContact({
  garment,
  actionGlow = false,
  settings,
  enquiry,
}: ContactProps & { garment: AskedGarment }) {
  return (
    <div className="stage__contact">
      <AskGarmentButton garment={garment} enquiry={enquiry} actionGlow={actionGlow} />
      <WhatsAppButton settings={settings} enquiry={enquiry} place="garment-top" />
      <EmailButton settings={settings} enquiry={enquiry} place="garment-top" />
    </div>
  )
})

/**
 * Attaches a `focusin` listener that scrolls overlapping external focused controls clear of
 * `.action-bar` on WebKit and browsers that do not auto-scroll already-in-viewport elements
 * (WCAG 2.2 SC 2.4.11 / 2.4.12).
 */
function attachMobileBarFocusClearance(
  barEl: HTMLElement,
  doc: Document = document,
  win: Window = window,
): () => void {
  const keepClear = (event: FocusEvent) => {
    const target = event.target
    if (!(target instanceof Element) || barEl.contains(target)) return
    if (target.id === 'viewer-top' || target.id === 'main-content') return
    if (barEl.hasAttribute('data-tucked')) return
    const style = win.getComputedStyle(barEl)
    if (style.display === 'none' || style.visibility === 'hidden') return
    const barBox = barEl.getBoundingClientRect()
    if (barBox.height <= 0) return
    const headerEl = doc.querySelector('.notch-shell')
    const headerStyle = headerEl ? win.getComputedStyle(headerEl) : null
    const headerRect =
      headerEl && headerStyle?.display !== 'none' && headerStyle?.visibility !== 'hidden'
        ? headerEl.getBoundingClientRect()
        : null
    const topInset =
      headerRect && headerRect.height > 0 && headerRect.bottom > 0 ? headerRect.bottom : 0
    const lift = liftClearOfBottomOverlay(barBox, target.getBoundingClientRect(), win.innerHeight, {
      topInset,
    })
    if (lift > 0) {
      win.scrollBy({ top: lift, behavior: 'instant' })
    }
  }
  doc.addEventListener('focusin', keepClear)
  return () => doc.removeEventListener('focusin', keepClear)
}

/**
 * Mobile persistent bottom action bar (safe-area aware).
 *
 * Pairs primary "Ask about this garment" (prefilled inquiry form) with ghost "WhatsApp Us"
 * so mobile buyers who scan a garment tag can inquire immediately without scrolling.
 * Email Us remains reachable in the closing ContactSection below.
 */
export function MobileActionBar({
  garment,
  actionGlow = false,
  settings,
  enquiry,
}: ContactProps & { garment: AskedGarment }) {
  const bar = useRef<HTMLElement>(null)
  /*
   * ⚠️ IT STEPS ASIDE WHILE THE PAGE'S OWN CONTACT BUTTON IS ON SCREEN (visual audit VA-54,
   * 2026-10-02). This sets one attribute on the bar while `.contact .contact__ask` or the footer
   * is in view above it; the fade, and keeping a hidden bar out of the Tab order and the
   * accessibility tree, are CSS (`.action-bar[data-tucked]`). The reasoning is in
   * `lib/actionBarStepsAside.ts`.
   */
  useEffect(() => (bar.current ? startActionBarStepsAside(bar.current) : undefined), [])
  useEffect(() => (bar.current ? attachMobileBarFocusClearance(bar.current) : undefined), [])
  /*
   * An <aside>, so the bar is a landmark a screen reader can name and jump to. It sat outside
   * every landmark: axe's `region` rule flagged it on all three garments at 390x844, the only
   * automated finding of the 2026-10-01 visual audit across 40 scans.
   */
  return (
    <aside ref={bar} className="action-bar" aria-label={words().contactBarLabel}>
      <AskGarmentButton garment={garment} enquiry={enquiry} actionGlow={actionGlow} />
      <WhatsAppButton settings={settings} enquiry={enquiry} place="garment-bar" />
    </aside>
  )
}
