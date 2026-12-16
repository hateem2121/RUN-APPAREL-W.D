import {
  askAboutGarmentPath,
  closeMenuOnLeave,
  holdPageWhileOpen,
  isMotionReduced,
  liftClearOfTopOverlay,
  markMenuClosing,
  SITE_MENU_ID,
  subscribeMotion,
  toggleMotion,
} from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { startBarAutoHide } from '../lib/barAutoHide'
import { chrome, sitePath } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'
import { appliedTheme, type Theme, toggleTheme } from '../lib/theme'
import type { AskedGarment } from './Contact'

interface HeaderProps {
  wordmark: string
  /** Active garment and colourway on a garment page, carried to the Contact form. */
  garment?: Pick<AskedGarment, 'productSlug' | 'colourSlug'>
}

/**
 * The website's menu bar, in the viewer — owner decisions 2026-09-11 (a menu button on
 * phones), 2026-09-17 ("Same menu bars everywhere. The one I prefer is at wear-run.help";
 * V1: the switch inside the bar, the label on its own line under it) and 2026-09-23 (the
 * Speed Lines icon, named "Menu").
 *
 * THE SAME MARKUP AS THE SITE'S apps/cms/src/components/site/SiteHeader.tsx, styled by the
 * same packages/ui/src/notch.css; the words come from packages/shared/src/siteBar.ts.
 * apps/cms/src/auditGuards.test.ts checks both headers carry the same markers, and both
 * browser suites hold the rendered bar to one accessibility tree. Two differences, both
 * deliberate: the links go to the site's origin, and the switch keeps this app's own
 * behaviour (lib/theme.ts: the stored choice, the view-transition cross-fade).
 *
 * ⚠️ THE MENU IS THE BROWSER'S OWN POPOVER. `popoverTarget` + `popover="auto"`: Escape and a
 * tap outside close it, and the browser reports it expanded or collapsed. No aria-expanded
 * is written here, and none may be.
 *
 * ⚠️ IN THE PAGE FLOW. page.css makes this bar sticky (the site fixes its own), so the stage
 * band starts where the bar and the label row under it end, and --header-h is that measured start.
 */
/**
 * Attaches a `focusin` listener that scrolls overlapping external focused controls clear of
 * `.notch-shell` on WebKit and browsers that do not auto-scroll already-in-viewport elements
 * (WCAG 2.2 SC 2.4.11 / 2.4.12).
 */
export function attachTopBarFocusClearance(
  headerEl: HTMLElement,
  doc: Document = document,
  win: Window = window,
): () => void {
  const keepClear = (event: FocusEvent) => {
    const target = event.target
    if (!(target instanceof Element) || headerEl.contains(target)) return
    if (
      target.id === 'viewer-top' ||
      target.id === 'main-content' ||
      target.classList.contains('skip-link')
    ) {
      return
    }
    const style = win.getComputedStyle(headerEl)
    if (style.display === 'none' || style.visibility === 'hidden') return
    const headerBox = headerEl.getBoundingClientRect()
    if (headerBox.height <= 0 || headerBox.bottom <= 0) return

    let bottomLimit = win.innerHeight
    const bottomOverlay = doc.querySelector('.consent__card') ?? doc.querySelector('.action-bar')
    if (bottomOverlay && !bottomOverlay.hasAttribute('data-tucked')) {
      const bottomStyle = win.getComputedStyle(bottomOverlay)
      if (bottomStyle.display !== 'none' && bottomStyle.visibility !== 'hidden') {
        const bottomBox = bottomOverlay.getBoundingClientRect()
        if (bottomBox.height > 0 && bottomBox.top < bottomLimit) {
          bottomLimit = bottomBox.top
        }
      }
    }

    const offset = liftClearOfTopOverlay(
      headerBox,
      target.getBoundingClientRect(),
      win.innerHeight,
      { bottomLimit },
    )
    if (offset < 0) {
      win.scrollBy({ top: offset, behavior: 'instant' })
    }
  }
  doc.addEventListener('focusin', keepClear)
  return () => doc.removeEventListener('focusin', keepClear)
}

export function Header({ wordmark, garment }: HeaderProps) {
  const c = chrome()
  const contactPath = garment
    ? sitePath(askAboutGarmentPath(garment.productSlug, garment.colourSlug))
    : null
  // Lazy init from the already-applied theme (client-only SPA), so the tooltip is right on
  // first paint. The NAME and the ICON are chosen by CSS (notch.css), not by this state.
  const [theme, setThemeState] = useState<Theme>(() => appliedTheme())
  const [motionReduced, setMotionReducedState] = useState<boolean>(() => isMotionReduced())

  useEffect(() => subscribeMotion(setMotionReducedState), [])

  /*
   * ⚠️ A MENU LEFT OPEN WHILE THE SCREEN WIDENS DRAWS AT THE TOP-LEFT CORNER (measured
   * 2026-09-23 in three engines): the popover stays in the top layer while notch.css lays the
   * list inline. When the button stops being displayed — a phone rotated, a window widened —
   * the phone layout has ended, so close it. Same as the site's NavLinks.tsx.
   */
  useEffect(() => {
    const menu = document.getElementById(SITE_MENU_ID)
    const button = document.querySelector<HTMLElement>(`[popovertarget="${SITE_MENU_ID}"]`)
    if (!menu || !button || typeof menu.hidePopover !== 'function') return
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (button.getClientRects().length === 0 && menu.matches(':popover-open')) {
        menu.hidePopover()
      }
    })
    observer.observe(button)
    return () => observer.disconnect()
  }, [])

  /*
   * ⚠️ TAB PAST THE LAST ITEM CLOSES THE MENU (home page audit, 2026-10-17; the owner: fix the
   * garment pages too). A popover is not modal, so focus walked into the page behind while the
   * menu stayed open over a held page. The same helper as the site's NavLinks.tsx, which says why
   * each focus change does or does not close it (closeMenuOnLeave, packages/shared/src/siteBar.ts).
   */
  useEffect(() => {
    const menu = document.getElementById(SITE_MENU_ID)
    const button = document.querySelector<HTMLElement>(`[popovertarget="${SITE_MENU_ID}"]`)
    if (!menu || !button || typeof menu.hidePopover !== 'function') return
    return closeMenuOnLeave(menu, button, document)
  }, [])

  // The menu's exit is drawn only while it closes, never on a change of layout (VA-51).
  useEffect(() => {
    const menu = document.getElementById(SITE_MENU_ID)
    return menu ? markMenuClosing(menu) : undefined
  }, [])

  // The page holds still while the menu is open (polish F3; packages/shared/src/siteBar.ts).
  useEffect(() => {
    const menu = document.getElementById(SITE_MENU_ID)
    return menu ? holdPageWhileOpen(menu, document) : undefined
  }, [])

  // On a phone the bar leaves while the visitor scrolls down and returns as they scroll up
  // (VA-40). The script only sets `data-bar-hidden`; notch.css does the rest.
  const shell = useRef<HTMLElement>(null)
  useEffect(() => (shell.current ? startBarAutoHide(shell.current) : undefined), [])
  useEffect(() => (shell.current ? attachTopBarFocusClearance(shell.current) : undefined), [])

  const title = theme === 'dark' ? c.themeNames.toLight : c.themeNames.toDark
  const contactLink = c.navLinks[c.navLinks.length - 1]
  const contactTarget = contactPath ?? contactLink?.href ?? ''
  const motionTitle = motionReduced ? c.motionNames.toResume : c.motionNames.toReduce

  return (
    <header className="notch-shell" ref={shell}>
      {/* The phone's status area takes the bar's colour from this strip (notch.css, VA-50). */}
      <div className="notch-strip" aria-hidden="true" />
      {/* The dim behind the open phone menu: its own element so it can hide, which lets iPhone Safari
          let go of its colour (notch.css, site check-up 2026-10-22). */}
      <div className="notch-dim" aria-hidden="true" />
      <div className="notch">
        {/*
          THE WORDMARK IS A LINK HOME since 2026-09-07 — owner decision D5,
          `docs/DECISIONS-BETA-WEBSITE.md`. It once linked to "/", which this SPA has no route
          for (a buyer went from a working garment to "This reference is no longer live");
          then to the 54 MB catalogue PDF; then it was a <span> while the site had no pages.
          The destination is the site's ORIGIN: a wordmark is a home affordance, and every
          visitor here already has a garment in front of them. `viewer.spec.ts` guards it.
          `translate="no"` (polish X27, 2026-10-04): a browser's Translate must not rename the
          company; the garment's name and code carry it too (ProductIdentity.tsx).
        */}
        <a
          className="notch__wordmark"
          href={`${SITE_ORIGIN}${sitePath('/') === '/' ? '' : sitePath('/')}`}
          translate="no"
        >
          {wordmark}
        </a>
        <nav className="notch__nav" aria-label={c.navLabel}>
          {contactLink ? (
            <a
              className="nav-link notch__contact notch__contact--mobile"
              href={`${SITE_ORIGIN}${contactTarget}`}
            >
              {contactLink.label}
            </a>
          ) : null}
          <button type="button" className="notch__menu-btn" popoverTarget={SITE_MENU_ID}>
            <span className="notch__icon" aria-hidden="true">
              <span className="notch__icon-line" />
              <span className="notch__icon-line" />
              <span className="notch__icon-line" />
            </span>
            <span className="visually-hidden">{c.menuName}</span>
          </button>
          <div className="notch__menu" id={SITE_MENU_ID} popover="auto">
            {/*
              Every garment page lives under the site's /products, so Products is the section the
              visitor is in (VA-37: nothing in the menu said where you were). `true`, not `page`:
              the link is the section, not this page.
            */}
            {c.navLinks.map(({ href, label }, index) => {
              if (index === c.navLinks.length - 1) {
                return (
                  <a
                    className="nav-link notch__contact--desktop"
                    key={href}
                    href={`${SITE_ORIGIN}${contactTarget}`}
                  >
                    {label}
                  </a>
                )
              }
              return (
                <a
                  className="nav-link"
                  key={href}
                  href={`${SITE_ORIGIN}${href}`}
                  aria-current={href === sitePath('/products') ? 'true' : undefined}
                >
                  {label}
                </a>
              )
            })}
            {c.menuLinks.map(({ href, label }) => (
              <a className="nav-link nav-link--menu" key={href} href={`${SITE_ORIGIN}${href}`}>
                {label}
              </a>
            ))}
            <button
              type="button"
              className="motion-toggle"
              title={motionTitle}
              onClick={() => setMotionReducedState(toggleMotion())}
            >
              <span className="motion-toggle__face motion-toggle__face--to-reduce">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" />
                  <rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor" />
                </svg>
                <span className="motion-toggle__words" aria-hidden="true">
                  {c.motionWords.toReduce}
                </span>
                <span className="visually-hidden">{c.motionNames.toReduce}</span>
              </span>
              <span className="motion-toggle__face motion-toggle__face--to-resume">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M8 5.5v13l10.5-6.5L8 5.5Z"
                    fill="currentColor"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="motion-toggle__words" aria-hidden="true">
                  {c.motionWords.toResume}
                </span>
                <span className="visually-hidden">{c.motionNames.toResume}</span>
              </span>
            </button>
            <button
              type="button"
              className="theme-toggle"
              title={title}
              onClick={() => setThemeState(toggleTheme())}
            >
              <span className="theme-toggle__face theme-toggle__face--to-dark">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M20.3 14.6A8.5 8.5 0 0 1 9.4 3.7a8.5 8.5 0 1 0 10.9 10.9Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="theme-toggle__words" aria-hidden="true">
                  {c.themeWords.toDark}
                </span>
                <span className="visually-hidden">{c.themeNames.toDark}</span>
              </span>
              <span className="theme-toggle__face theme-toggle__face--to-light">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.6" />
                  <path
                    d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.2 5.2l1.9 1.9M16.9 16.9l1.9 1.9M18.8 5.2l-1.9 1.9M7.1 16.9l-1.9 1.9"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="theme-toggle__words" aria-hidden="true">
                  {c.themeWords.toLight}
                </span>
                <span className="visually-hidden">{c.themeNames.toLight}</span>
              </span>
            </button>
          </div>
        </nav>
      </div>
    </header>
  )
}
