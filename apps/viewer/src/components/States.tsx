import type { EnquiryContext, ViewerSiteSettings } from '@run-apparel/shared'
import { DEFAULT_SITE_SETTINGS, buildMailtoUrl, buildWhatsAppUrl } from '@run-apparel/shared'
import { useEffect } from 'react'
import { track } from '../lib/analytics'
import type { ViewerFetchFailure } from '../lib/api'
import { russian, sitePath } from '../lib/locale'
import { currentRoute } from '../lib/router'
import { SITE_ORIGIN } from '../lib/siteLinks'
import { OfflineReloadNote, ReloadPageButton, useOnline } from './ReloadPageButton'
import { headingWithAccent } from './SerifAccent'
import { words } from '../lib/words'

// `LoadingScreen` lived here until 2026-08-03 with zero references anywhere in
// src/ or e2e/ — superseded by Preloader.tsx, which handles the same moment with
// the branded wipe. Removed with its three .loading-screen rules in page.css.

/** Accessible inline notice for a retired/missing QR colourway. */
export function RetiredNotice({ message }: { message: string }) {
  return (
    <div className="notice" role="status">
      <span className="label">{words().noteLabel}</span>
      <span>{message}</span>
    </div>
  )
}

/**
 * Branded state for a payload that could not be fetched — audit FA-P-05/FA-P-06.
 *
 * ⚠️ THE POINT OF THIS COMPONENT IS THE SENTENCE IT DOES NOT SAY. Until 2026-09-07
 * a 500 from the CMS and a phone with no signal both rendered `UnavailableState`:
 * "THIS REFERENCE IS NO LONGER LIVE — the QR code you scanned points to a garment
 * we no longer show here." Nothing had been retired in either case. Telling a buyer
 * who is holding the garment that it is discontinued, because a server had a bad
 * minute, is the most expensive wrong sentence this viewer can print.
 *
 * ⚠️ `noindex` FOR THE SAME REASON `UnavailableState` CARRIES IT, and a different
 * one: a crawler that catches a 5xx minute must not bank this page as the garment's
 * content. The effect is duplicated rather than shared because the two components
 * are separate exports and a shared hook would be a third thing to keep in step for
 * four lines; `States.test.tsx` asserts both halves for both.
 *
 * The offline copy is split from the server copy because only one of them is
 * something the visitor can do anything about.
 */
export function UnreachableState({
  reason,
  onRetry,
  retrying = false,
  settings,
}: {
  reason: ViewerFetchFailure
  onRetry: () => void
  retrying?: boolean
  settings?: ViewerSiteSettings
}) {
  const site = settings ?? DEFAULT_SITE_SETTINGS
  const offline = reason === 'offline'

  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  const ru = russian()
  const enquiry = withScannedReference(
    ru?.unreachableEnquiry ?? {
      productName: 'a product reference from your catalog',
      productCode: 'QR reference unavailable',
      colourName: 'N/A',
    },
  )
  const mailto = (ru?.buildMailtoUrl ?? buildMailtoUrl)(site.email, enquiry)
  const whatsapp = (ru?.buildWhatsAppUrl ?? buildWhatsAppUrl)(site.whatsappNumber, enquiry)

  return (
    <main id="main-content" tabIndex={-1} className="unavailable blueprint">
      <span className="label">
        {offline ? words().labelNoConnection : words().labelUnavailableNow}
      </span>
      <h1 className="display display--hero">
        {headingWithAccent(offline ? words().headingOffline : words().headingDidNotLoad)}
      </h1>
      {/*
        Both sentences say the same three things, in the order a visitor needs
        them: the garment is fine, this is temporary, here is what to do. The
        offline one names the cause because the visitor can act on it; the other
        deliberately does not speculate about ours.
      */}
      <p style={{ color: 'var(--muted)' }}>
        {offline ? words().bodyOffline : words().bodyDidNotLoad}
      </p>
      {/*
        ⚠️ A <button>, NOT A RELOAD LINK. Offline, `location.reload()` can replace a
        working page with the browser's own error page: the service worker's offline
        copy (`scripts/sw.mjs`) catches it only once installed, which a first visit or
        a private window never reaches (corrected 2026-10-14; this said the reload
        always lost the shell). This re-runs the fetch and nothing else, which is all
        a failed fetch needs. A crash needs a real reload; `ReloadPageButton` does
        that, and waits while offline.
      */}
      <div className="unavailable__actions" data-contact-place="garment-error">
        <button
          type="button"
          className="btn btn--primary"
          onClick={onRetry}
          disabled={retrying}
          aria-live="polite"
        >
          {retrying ? words().trying : words().tryAgain}
        </button>
        <a className="btn btn--ghost" href={mailto} onClick={() => track('email_clicked')}>
          {words().emailUs}
        </a>
        <a
          className="btn btn--ghost"
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('whatsapp_clicked')}
        >
          {words().whatsappUs}
        </a>
        <a className="btn btn--ghost" href={`${SITE_ORIGIN}${sitePath('/products')}`}>
          {words().seeProductsIn3d}
        </a>
      </div>
    </main>
  )
}

/**
 * The inquiry a failed page opens with, naming what the tag or link asked for (22 Dec 2026). The team
 * used to read only "QR reference unavailable" and could not tell which garment the buyer was holding.
 * The two slugs come from the address through `currentRoute`, which keeps letters, digits and hyphens.
 */
function withScannedReference(enquiry: EnquiryContext): EnquiryContext {
  const route = currentRoute()
  if (!route) return enquiry
  return {
    ...enquiry,
    productCode: `${enquiry.productCode}: ${route.productSlug}`,
    colourName: route.colourSlug ?? enquiry.colourName,
  }
}

/**
 * The screen for a crash: a part of the page threw while drawing, and `ErrorBoundary`
 * caught it (2026-10-14).
 *
 * ⚠️ THE CRASH USED TO PRINT "THIS REFERENCE IS NO LONGER LIVE". On 8 Oct 2026 a buyer in
 * Spain, on an iPhone with Safari translating the page, tapped HD IMAGE; React crashed on
 * the translated text (facebook/react#11538, PostHog replay) and `ErrorBoundary` drew
 * `UnavailableState`, the 404 screen, so a buyer holding the garment was told it was
 * discontinued. That crash was fixed in #181, but any other crash would have printed the
 * same false sentence, because the boundary had only the 404 screen to show. This is the
 * same mistake `UnreachableState` was written to stop for a failed download (2026-09-07).
 *
 * The words are the owner's choice (option A, 2026-10-14), written to GOV.UK's "There is a
 * problem with the service" pattern and NN/g's error-message guidelines: say plainly what
 * happened, no error codes, no "technical difficulties", do not blame the visitor, and give
 * one clear next step. The sentence says the garment is fine before it says anything else,
 * because that is the question a buyer holding it is asking.
 *
 * `noindex` for the same reason as the other two screens: a crawler that hits a crash must
 * not keep this page as the garment's content.
 *
 * ONE PRIMARY: Reload Page, the only thing that mends a crash (`ReloadPageButton` explains
 * why it is a real reload). Email, WhatsApp, and the secondary "See products in 3D" link stay
 * available so a visitor whose crash repeats still has a way to reach us or browse other garments.
 */
export function CrashedState({
  settings,
  reload,
}: {
  settings?: ViewerSiteSettings
  /** For the test, which cannot reload jsdom. */
  reload?: () => void
}) {
  const site = settings ?? DEFAULT_SITE_SETTINGS
  const online = useOnline()

  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  // The pre-filled enquiry names a crash, so the team does not read it as a dead QR tag
  // (owner's choice, 2026-10-14).
  const ru = russian()
  const enquiry = withScannedReference(
    ru?.crashedEnquiry ?? {
      productName: 'a product reference from your catalog',
      productCode: 'Page error: reference not shown',
      colourName: 'N/A',
    },
  )
  const mailto = (ru?.buildMailtoUrl ?? buildMailtoUrl)(site.email, enquiry)
  const whatsapp = (ru?.buildWhatsAppUrl ?? buildWhatsAppUrl)(site.whatsappNumber, enquiry)

  return (
    <main id="main-content" tabIndex={-1} className="unavailable blueprint">
      <span className="label">{words().labelPageError}</span>
      <h1 className="display display--hero">{headingWithAccent(words().headingPageError)}</h1>
      <p style={{ color: 'var(--muted)' }}>{words().bodyPageError}</p>
      <div className="unavailable__actions" data-contact-place="garment-error">
        <ReloadPageButton online={online} reload={reload} />
        <a className="btn btn--ghost" href={mailto} onClick={() => track('email_clicked')}>
          {words().emailUs}
        </a>
        <a
          className="btn btn--ghost"
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('whatsapp_clicked')}
        >
          {words().whatsappUs}
        </a>
        <a className="btn btn--ghost" href={`${SITE_ORIGIN}${sitePath('/products')}`}>
          {words().seeProductsIn3d}
        </a>
      </div>
      <OfflineReloadNote online={online} className="reload-page__offline" />
    </main>
  )
}

/** Branded state for an unpublished/absent product — a 404 from the API. */
export function UnavailableState({ settings }: { settings?: ViewerSiteSettings }) {
  const site = settings ?? DEFAULT_SITE_SETTINGS

  // Retired references shouldn't be indexed.
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  const ru = russian()
  const enquiry = withScannedReference(
    ru?.unavailableEnquiry ?? {
      productName: 'a product reference from your catalog',
      productCode: 'QR reference unavailable',
      colourName: 'N/A',
    },
  )
  const mailto = (ru?.buildMailtoUrl ?? buildMailtoUrl)(site.email, enquiry)
  const whatsapp = (ru?.buildWhatsAppUrl ?? buildWhatsAppUrl)(site.whatsappNumber, enquiry)

  return (
    <main id="main-content" tabIndex={-1} className="unavailable blueprint">
      <span className="label">{words().labelReferenceUnavailable}</span>
      <h1 className="display display--hero">{headingWithAccent(words().headingNoLongerLive)}</h1>
      {/*
        THE COPY AND THE BUTTONS CHANGED TOGETHER on 2026-09-04, and they had to.

        The catalogue button was removed by owner decision (search traffic must not
        be handed the catalogue). This sentence previously read "Our catalogue has
        every current reference" — which, with the button gone, would promise a
        thing the page no longer offers. A dead-end promise on the one screen a
        visitor reaches by scanning a QR tag that no longer resolves is worse than
        no promise at all, so the sentence names the route that does exist.

        `btn--primary` moved from the catalogue to Email, because this screen must
        still have exactly one obvious next step. Leaving three ghost buttons would
        make the recovery path from a dead QR tag ambiguous — and this is the only
        screen where the visitor arrived with intent and got nothing.
      */}
      {/*
        THE SENTENCE NAMES THE INDEX AGAIN FROM 2026-09-07 — audit FA-W-03.

        It read "Our catalogue has every current reference" until 2026-09-04, when
        the catalogue button was removed and the promise had to go with it. There
        is now a route it can honestly name: the marketing site's `/products` is an
        index of the published garments, an ordinary web page rather than the 54 MB
        PDF that decision was about (`lib/siteLinks.ts`).

        The audit's point was that the two 404s answered the same situation in
        opposite ways: a MISTYPED URL on the marketing site got "Browse the
        references" plus "Tell us what you were looking for", while a DEAD QR TAG —
        where the visitor arrived with intent, holding the garment — got the two
        enquiry buttons and nothing else. That is the wrong way round.
      */}
      <p style={{ color: 'var(--muted)' }}>{words().bodyNoLongerLive}</p>
      {/*
        ONE PRIMARY, STILL. `btn--primary` moved to Email on 2026-09-04 because this
        is the only screen where the visitor arrived with intent and got nothing, so
        it must have exactly one obvious next step. A second ghost does not change
        that — the warning recorded then was against THREE ghosts and no primary.
      */}
      <div className="unavailable__actions" data-contact-place="garment-error">
        <a className="btn btn--primary" href={mailto} onClick={() => track('email_clicked')}>
          {words().emailUs}
        </a>
        <a
          className="btn btn--ghost"
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('whatsapp_clicked')}
        >
          {words().whatsappUs}
        </a>
        {/* The site's one name for the way to the 3D garments (polish X20, the owner's answer Q40). */}
        <a className="btn btn--ghost" href={`${SITE_ORIGIN}${sitePath('/products')}`}>
          {words().seeProductsIn3d}
        </a>
      </div>
    </main>
  )
}
