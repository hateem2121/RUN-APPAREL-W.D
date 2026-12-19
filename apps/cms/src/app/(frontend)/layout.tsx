/*
 * ⚠️ DO NOT "OPTIMISE" THESE INTO next/font TO GET A PRELOAD. IT WAS TRIED AND MEASURED
 * WORSE, on 2026-09-05, and the instinct to try it is entirely reasonable.
 *
 * A font declared inside a stylesheet cannot be fetched until that stylesheet has
 * arrived, so these start late — 639 ms against an HTML response finished at 350 ms.
 * Moving them to `next/font/local` fixes exactly that: the fetch starts at 318 ms.
 *
 * It also makes the page slower. Five runs each, throttled to 1.6 Mbps / 150 ms latency
 * (nothing is visible on localhost, where everything finishes inside 90 ms):
 *
 *                     fontsource      next/font + preload
 *   first paint         664 ms          732 ms      <- 68 ms WORSE
 *   font fetch starts   639 ms          318 ms
 *   Archivo delivered  1788 ms         1767 ms      <- unchanged
 *
 * The connection is the constraint, not the discovery order. Preloading 110 KB of fonts
 * ahead of a 4.4 KB stylesheet takes bandwidth from the one file that unblocks painting,
 * so text appears later — and the fonts still arrive at the same moment, because the
 * pipe was always the limit. `font-display: swap` already means nobody waits on them.
 *
 * The lesson generalises: preload is a priority hint, and raising the priority of
 * something large is the same as lowering the priority of everything else.
 * `products/page.tsx` preconnects to the media host, which costs no bandwidth at all —
 * that is the shape of hint worth adding.
 */
import '@run-apparel/ui/archivo.css'
import '@fontsource/instrument-serif/400-italic.css'
// ORDER IS LOAD-BEARING — tokens define the custom properties the files below
// read. The same four-import cascade apps/viewer uses, from the same package, so the
// public site and the 3D reference cannot drift apart visually.
import '@run-apparel/ui/tokens.css'
import '@run-apparel/ui/base.css'
import '@run-apparel/ui/notch.css'
import '@run-apparel/ui/footer.css'
// The footer's tab, question and clock: the website's alone since the garment pages dropped them
// (polish Q42), so the viewer does not download them (polish D1). After footer.css, as they were.
import '@run-apparel/ui/footer-prompt.css'
// site.css brings in the shared stand-in faces, dye layer and viewer-controls by @import (it says why).
import './site.css'

import type { Metadata, Viewport } from 'next'
import type React from 'react'
import { AboutPreloader } from '../../components/site/AboutPreloader'
import { Analytics } from '../../components/site/Analytics'
import { AttributionCapture } from '../../components/site/AttributionCapture'
import { CardOpening } from '../../components/site/CardOpening'
import { ConsentBanner } from '../../components/site/ConsentBanner'
import { ContactClicks } from '../../components/site/ContactClicks'
import { Cursor } from '../../components/site/Cursor'
import { GarmentWarm } from '../../components/site/GarmentWarm'
import { SmoothScroll } from '../../components/site/SmoothScroll'
import { JsonLd } from '../../components/site/JsonLd'
import { NavProgress } from '../../components/site/NavProgress'
import { MobileContactBar } from '../../components/site/MobileContactBar'
import { SiteFooter } from '../../components/site/SiteFooter'
import { LanguageNote } from '../../components/site/LanguageNote'
import { SiteHeader } from '../../components/site/SiteHeader'
import { ThemeBoot } from '../../components/site/ThemeBoot'
import { getSiteSettings } from '../../lib/content'
import { HOME_TITLE } from '../../lib/pageDescriptions'
import { robotsFor, searchVisibility } from '../../lib/searchVisibility'
import { LLMS_TXT_ALTERNATE, SITE_ORIGIN } from '../../lib/seo'
import { GARMENT_PREFETCH_RULES } from '../../lib/speculationRules'
import { organizationJsonLd } from '../../lib/structuredData'
import { THEME_COLOR } from '../../lib/themeColor'

/**
 * The phone's browser bar, one colour per scheme (audit CO-05). The viewer has declared it
 * since 2026-08-18; this site declared nothing, so Safari guessed. `themeColor.ts` explains
 * why the colours are a pinned copy of `--bg`.
 */
export const viewport: Viewport = { themeColor: THEME_COLOR }

/**
 * The PUBLIC marketing site.
 *
 * ⚠️ This route group used to be a stub carrying `robots: { index: false }`, because the
 * only thing on this Worker was the admin. It is now indexable on purpose. The admin and
 * the REST API live in the sibling `(payload)` group and are unaffected — they are
 * protected by authentication, never by this metadata, and `publicSite.test.ts` pins
 * that distinction.
 *
 * ⚠️ IT DECLARES `noindex` WHILE THE BETA IS HIDDEN, AND NOTHING WHEN VISIBLE — the
 * switch is `SITE_INDEXING` (src/lib/searchVisibility.ts). Declaring `index` here was
 * tried and is what the rest of this paragraph is about:
 * `index, follow` is what every crawler does without being told, so stating it bought
 * nothing — and it actively broke the 404. Measured 2026-09-05 on `/definitely-not-a-page`:
 *
 *   initial HTML      noindex  +  noindex, follow      <- correct
 *   AFTER HYDRATION   index, follow  +  noindex        <- contradictory
 *
 * React's client-side metadata reconciliation replaced the not-found page's own
 * `noindex, follow` with this layout's `index, follow`, so a crawler that executes
 * JavaScript — Googlebot does — ended up reading both instructions at once. Google
 * resolves that by taking the most restrictive, so it would probably have been fine;
 * "probably" is not a basis for whether the company's 404 is indexable.
 *
 * Removing the declaration fixes it at the source and changes nothing for the three real
 * pages, which are indexable by default. `publicSite.test.ts` therefore asserts the
 * ABSENCE of a noindex rather than the presence of an index — the leftover `noindex` is
 * the failure that was ever worth guarding against.
 */
/** Shipped fallback mark, served from public/. See the comment in that file. */
const DEFAULT_ICON = '/icon.svg'

/**
 * `generateMetadata`, not a static `metadata` export, because the tab icon is now the
 * owner's to set: Settings → "Company logo (browser tab icon)" in the admin.
 *
 * ⚠️ THE FALLBACK MARK HAD TO LEAVE app/ FOR THIS TO WORK. As `app/icon.svg` it was
 * Next's file-based metadata convention, and file-based metadata BEATS whatever
 * generateMetadata returns — so uploading a logo would have changed nothing, silently,
 * with the CMS field looking like it worked. It lives in public/ instead, referenced
 * here by URL, so there is exactly one place that decides.
 */
export async function generateMetadata(): Promise<Metadata> {
  const [settings, visibility] = await Promise.all([getSiteSettings(), searchVisibility()])
  return {
    metadataBase: new URL(SITE_ORIGIN),
    title: {
      template: '%s | RUN APPAREL',
      default: HOME_TITLE,
    },
    // `noindex` while the beta is hidden; NOTHING when visible — see searchVisibility.ts
    // and the paragraph above about why `index: true` must never be declared here.
    robots: robotsFor(visibility),
    icons: {
      icon: settings.logoUrl
        ? [{ url: settings.logoUrl, type: settings.logoMimeType ?? undefined }]
        : [
            { url: DEFAULT_ICON, type: 'image/svg+xml' },
            // Google Search reads no SVG and asks for a favicon over 48px (2026-11-15).
            { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
          ],
      /*
       * ⚠️ DECLARED, BECAUSE UNLIKE /favicon.ico THIS ONE IS NOT REQUESTED BY CONVENTION.
       * iOS reads a real file when someone adds the site to their home screen, and it
       * cannot be a data URI. It stays the built-in mark rather than following
       * `settings.logoUrl`: the CMS logo is whatever the owner uploaded, at whatever
       * shape, and a wide logo squashed into a 180px square is unreadable — the same
       * reason the logo field's own help text asks for a square picture.
       *
       * Placed AFTER `icon:` on purpose. `publicSite.test.ts` matches `settings.logoUrl`
       * to `DEFAULT_ICON` within a 200-character window, and inserting anything between
       * them would push that assertion apart and break a guard that is doing its job.
       */
      apple: '/apple-touch-icon.png',
    },
    // Android's home-screen shortcut and installed-site icon: the same picture (owner, 2026-12-11, D57).
    manifest: '/manifest.webmanifest',
    alternates: {
      types: LLMS_TXT_ALTERNATE,
    },
  }
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings()
  // suppressHydrationWarning: ThemeBoot sets data-theme on <html> before React hydrates it.
  // It silences that one element; its children are still checked.
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeBoot />
        {/* The first-arrival curtain: right after the theme, so it is drawn in the visitor's colours. */}
        <AboutPreloader />
        {/* Site-wide, so every page carries the company identity a crawler or an AI
            reader resolves the rest of the page against. The other blocks reference
            this node by @id rather than redescribing the company. */}
        <JsonLd data={organizationJsonLd(settings)} />
        {/* Chrome fetches a garment page's document when its card is pressed (speculationRules.ts).
            worker.mjs gives it the page's nonce, as it does every script. */}
        <script
          type="speculationrules"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a constant written in lib/speculationRules.ts, never content; the only way to put speculation rules in the page.
          dangerouslySetInnerHTML={{ __html: GARMENT_PREFETCH_RULES }}
        />
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        {/* The cookie choice; Google Analytics and Apollo start only after Accept.
            ⚠️ HERE, STRAIGHT AFTER THE SKIP LINK, NOT AT THE END OF <body> where it was until
            2026-10-01. It is fixed to the foot of the screen either way, so this moves no
            pixel; it moves the TAB ORDER. At the end, a keyboard user reached the question
            only after every link on the page and in the footer, while it covered the foot of
            the screen the whole time (visual audit, WCAG 2.2 SC 2.4.11). */}
        <ConsentBanner />
        {/* Counts a tap on the WhatsApp, phone or inquiry-email link for Google Analytics, only
            for a visitor who accepted (ContactClicks.tsx). Draws nothing. */}
        <ContactClicks email={settings.email} />
        {/* The loading line for a tap on a link inside the site (NavProgress.tsx). */}
        <NavProgress />
        <SiteHeader wordmark={settings.temporaryWordmark} />
        {/* "This page is also in your language": straight after the bar, so it is next in the reading
            order. Draws nothing on the server, and nothing until a person touches the page
            (LanguageNote.tsx). Not on the 404 page: a missing page has no twin. */}
        <LanguageNote />
        {/*
          ⚠️ tabindex="-1" IS WHAT MAKES THE SKIP LINK REACH A SCREEN READER.
          Measured 2026-09-05: activating the skip link set the hash and the NEXT Tab
          did land inside the content, so it worked for a sighted keyboard user — but
          `document.activeElement` stayed on BODY, which is what a screen reader follows.
          A non-focusable target only sets the "sequential focus navigation starting
          point"; it does not move focus. -1 keeps it out of the tab order while making
          it focusable programmatically.
        */}
        <main id="main" className="site-main" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter settings={settings} />
        <MobileContactBar whatsappNumber={settings.whatsappNumber} />
        <Analytics />
        <AttributionCapture />
        {/* The viewer's dot-and-ring cursor, dependency-free; fine pointers only. */}
        <Cursor />
        {/* The viewer's smooth scroll: trusted wheels only, off under reduced motion. */}
        <SmoothScroll />
        {/* A card's picture grows into the garment page; every other link loads as before (MO3). */}
        <CardOpening />
        {/* A card the visitor reaches for starts its garment's data drawing (faster-taps Part 3). */}
        <GarmentWarm siteOrigin={SITE_ORIGIN} />
      </body>
    </html>
  )
}
