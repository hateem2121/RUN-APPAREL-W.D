'use client'

// The site's own look, imported here because this page replaces the root layout that normally
// brings it (Next 16.4.6 `error.md`: "Global error UI must define its own <html> and <body> tags,
// global styles, fonts, or other dependencies that your error page requires").
// ⚠️ THE SAME EIGHT FILES, IN THE SAME ORDER, AS (frontend)/layout.tsx AND not-found.tsx. Turbopack
// chunks the site's CSS by the set of files imported together, and Next links global-error's CSS on
// EVERY page: a first version imported five of them, and every page linked a third render-blocking
// stylesheet (e2e/firstPaint.spec.ts allows two; Chromium and Firefox, 30 Nov 2026). The same set
// chunks into the same two files. `notch.css` also defines `--notch-h`: without it `.site-hero`'s
// `max(…, var(--notch-clearance))` is void and the label touched the window's top edge.
import '@run-apparel/ui/archivo.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@run-apparel/ui/tokens.css'
import '@run-apparel/ui/base.css'
import '@run-apparel/ui/notch.css'
import '@run-apparel/ui/footer.css'
import '@run-apparel/ui/footer-prompt.css'
import './(frontend)/site.css'

import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { SiteHeader } from '../components/site/SiteHeader'

/**
 * THE LAST CRASH PAGE: what a visitor sees when a ROOT layout itself fails (audit WEB-12,
 * 30 Nov 2026). `(frontend)/error.tsx` and `(ru)/error.tsx` sit inside their layouts, so they
 * cannot catch the layout's own failure (Next 16.4.6 `error.md`: "error.js … does not wrap the
 * layout.js … above it … To handle errors in the root layout, use global-error.js"). Until this
 * file, that case drew Next's plain English screen.
 *
 * ⚠️ IT REPLACES EVERY ROOT LAYOUT, SO IT BRINGS ITS OWN DOCUMENT. `<html>` and `<body>` are here,
 * and so are the stylesheets above. No `metadata` export: an error boundary is a Client Component,
 * where Next refuses one, so the tab title is React's `<title>`.
 *
 * ⚠️ IT READS NOTHING. The layout that failed is the one that reads the site settings, so this page
 * must not lean on them: the bar takes the shared defaults' wordmark and the page their address
 * (`DEFAULT_SITE_SETTINGS`, as `not-found.tsx` does), and its own links are plain `<a>`, which
 * load a whole fresh page rather than asking the broken layout to draw one. No footer: the 404's
 * footer reads the fallback settings through a server helper, and this page stays small.
 *
 * ⚠️ ONE PAGE FOR BOTH LANGUAGES, as the root 404 is (`not-found.tsx`, 2026-11-15): with the layout
 * gone there is nothing reliable left to say which section failed, so the page is English with one
 * Russian line pointing to the Russian site. That line goes through
 * `scripts/check-russian-text.mjs` like every Russian string.
 *
 * The button calls `retry()`, never `reset()`, for the reason in `(frontend)/error.tsx`. The
 * error's text never reaches the page (`src/errorPages.test.ts`).
 */
/** A string, not JSX text, so `scripts/check-russian-text.mjs` reads it (see `(ru)/error.tsx`). */
const RUSSIAN_LINE = 'Что-то пошло не так. Русская версия сайта:'

export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong | RUN APPAREL</title>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <SiteHeader wordmark={DEFAULT_SITE_SETTINGS.temporaryWordmark} />
        <main id="main" className="site-main" tabIndex={-1}>
          <section className="site-hero">
            <div className="blueprint site-hero__grid" aria-hidden="true" />
            <div className="site-container">
              <p className="label">[ Error · Something went wrong ]</p>
              <h1 className="display display--hero">
                This page didn&rsquo;t load. <span className="serif-accent">Try&nbsp;again.</span>
              </h1>
              <p className="site-lede">
                Something went wrong on our side, not yours. Trying again usually works; if it does
                not, write to us and we will send what you were looking for.
              </p>
              <div className="site-actions">
                <button className="btn btn--primary" type="button" onClick={() => retry()}>
                  Try again
                </button>
                <a className="btn btn--ghost" href="/products">
                  See products in 3D
                </a>
              </div>
              <p className="site-lede">
                Or write to us directly:{' '}
                <a className="prose__link" href={`mailto:${DEFAULT_SITE_SETTINGS.email}`}>
                  {DEFAULT_SITE_SETTINGS.email}
                </a>
              </p>
              <p className="site-lede" lang="ru">
                {RUSSIAN_LINE}{' '}
                <a className="prose__link" href="/ru" hrefLang="ru">
                  wear-run.com/ru
                </a>
              </p>
            </div>
          </section>
        </main>
      </body>
    </html>
  )
}
