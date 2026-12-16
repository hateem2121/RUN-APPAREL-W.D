import { SITE_MENU_ID } from '@run-apparel/shared'
import { CHROME, type ChromeWords } from '../../lib/i18n/chrome'
import { IntentLink as Link } from './IntentLink'
import { MotionSwitch } from './MotionSwitch'
import { NavContactLink, NavLinks } from './NavLinks'
import { ThemeSwitch } from './ThemeSwitch'

/**
 * The menu bar — the public site's only navigation, and since 2026-09-24 the 3D viewer's too:
 * apps/viewer/src/components/Header.tsx renders the same markup, packages/ui/src/notch.css
 * styles both, and apps/cms/src/auditGuards.test.ts fails if either host restyles it.
 *
 * ⚠️ THIS IS A SERVER COMPONENT, AND KEEPING IT ONE IS THE WHOLE POINT.
 *
 * It used to be a client component: `useState` for an open/closed flag, `useEffect` for
 * Escape-to-close and click-outside, a `<button>` with `aria-expanded`, and a `data-open`
 * attribute driving a CSS disclosure. Every piece of that was correct in isolation, and
 * together they made phone navigation depend on JavaScript — measured 2026-09-05 with
 * scripting disabled at 390px: **0 of 2 links reachable**, and the same for the second or two
 * before hydration on a slow connection. It was deleted, and the two links fitted the bar.
 *
 * ⚠️ THE MENU CAME BACK AS THE BROWSER'S OWN POPOVER (owner decisions 2026-09-11 — "in future
 * we will add more pages" — and 2026-09-23, the Speed Lines icon). `popoverTarget` and
 * `popover="auto"` are plain attributes in this component's HTML, so the menu opens, closes
 * on a second tap, on Escape and on a tap outside with scripting OFF and before hydration,
 * and the browser reports it expanded or collapsed to assistive technology itself —
 * measured in Chromium, WebKit and Firefox on 2026-09-23, and in `e2e/navbar.spec.ts` on
 * every change. No aria-expanded is written here, and none may be. The list sits IMMEDIATELY
 * after its button: that makes it next in the Tab order, and notch.css reads the open state
 * through `:has(+ …)`.
 *
 * ONE LIST, TWO PRESENTATIONS. Below the phone boundary the list is a dropdown under the bar;
 * above it notch.css forces the same elements inline. Contact is viewport-gated between the
 * inline phone slot (`.notch__contact--mobile`) and the desktop slot after Products
 * (`.notch__contact--desktop`), with the inactive copy `display: none` so the accessibility tree
 * and Tab order expose one Contact link in left-to-right visual order at every viewport.
 *
 * ⚠️ DO NOT REINTRODUCE `'use client'` HERE WITHOUT RE-MEASURING WHAT IT SHIPS. Next
 * serialises every prop of a client component into the HTML: when this took the whole
 * `settings` global it printed companyName, email, whatsappNumber, footerLine,
 * legalLine and catalogueUrl into all three pages, minutes after the owner had asked
 * for every catalogue reference removed. It renders one field, so it takes one field.
 * `publicSite.test.ts` pins both that signature and the absence of a client directive.
 *
 * THE THEME SWITCH (owner, 2026-09-17: "the theme switch sits INSIDE the bar") is the one
 * other client island, ThemeSwitch.tsx, with no props. Its name and icon are chosen by CSS
 * from the page's theme, so the server's HTML is right before any script runs.
 *
 * ⚠️ THIS PARAGRAPH SAID THE BUILT CSS WOULD IGNORE `data-theme`, and it was not measured
 * against the build. It read: Lightning CSS downlevels `light-dark()` into
 * `var(--lightningcss-light,<a>) var(--lightningcss-dark,<b>)` switched by
 * `@media (prefers-color-scheme)`, so `:root[data-theme="dark"]` "moves nothing in the built
 * CSS". Measured 2026-09-23: Lightning CSS compiles that rule to ALSO set
 * `--lightningcss-light: ; --lightningcss-dark: initial`, the viewer's production stylesheet
 * carries exactly that, and this site's build (measured 2026-09-23) does too.
 * e2e/themeSwitch.spec.ts clicks the switch in the BUILT site and measures the page it paints.
 */
export function SiteHeader({
  wordmark,
  chrome = CHROME.en,
}: {
  wordmark: string
  /** The Russian section passes CHROME.ru (lib/i18n/chrome.ts); English keeps the shared words. */
  chrome?: ChromeWords
}) {
  return (
    <header className="notch-shell">
      {/* The phone's status area takes the bar's colour from this strip (notch.css, VA-50).
          In the markup, not added by script: React removes a node it did not render. */}
      <div className="notch-strip" aria-hidden="true" />
      {/* The dim behind the open phone menu: its own element so it can hide, which lets iPhone Safari
          let go of its colour (notch.css, site check-up 2026-10-22). */}
      <div className="notch-dim" aria-hidden="true" />
      <div className="notch">
        {/* `translate="no"` (polish X27, 2026-10-04): buyers abroad read with the browser's
            Translate, which could turn the name into "LAUF BEKLEIDUNG". The garment names and
            codes, the footer's mark and its legal line carry it too, on both apps. */}
        <Link className="notch__wordmark" href={chrome.home} translate="no">
          {wordmark}
        </Link>

        <nav className="notch__nav" aria-label={chrome.navLabel}>
          <NavContactLink />
          <button type="button" className="notch__menu-btn" popoverTarget={SITE_MENU_ID}>
            <span className="notch__icon" aria-hidden="true">
              <span className="notch__icon-line" />
              <span className="notch__icon-line" />
              <span className="notch__icon-line" />
            </span>
            <span className="visually-hidden">{chrome.menuName}</span>
          </button>
          <div className="notch__menu" id={SITE_MENU_ID} popover="auto">
            <NavLinks />
            <MotionSwitch />
            <ThemeSwitch />
          </div>
        </nav>
      </div>
    </header>
  )
}
