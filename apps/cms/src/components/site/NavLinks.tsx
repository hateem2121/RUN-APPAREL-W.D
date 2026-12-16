'use client'

import {
  closeMenuOnLeave,
  holdPageWhileOpen,
  markMenuClosing,
  SITE_MENU_ID,
  SITE_MENU_LINKS,
  SITE_NAV_LINKS,
} from '@run-apparel/shared'
import { isRussianPath, RU_MENU_LINKS, RU_NAV_LINKS } from '../../lib/i18n/islandWords'
import { IntentLink as Link } from './IntentLink'
import { LinkPending } from './LinkPending'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

/**
 * The bar's links, with the current one marked — plus two courtesies for the phone menu.
 *
 * ⚠️ THIS IS A CLIENT COMPONENT AND NAVIGATION STILL DOES NOT DEPEND ON JAVASCRIPT.
 * `usePathname` is a client hook, but a client component is still RENDERED ON THE SERVER for
 * the initial response — and these pages are dynamically rendered, so the server knows the
 * path. `aria-current` is therefore in the delivered HTML before any script runs (verified
 * with curl). The links are ordinary `<a href>` elements either way, and the menu that holds
 * them is the browser's own popover (SiteHeader.tsx), so nothing here hides anything.
 *
 * The effects below only CLOSE the menu. If they never run, it stays open; nothing
 * becomes unreachable.
 *
 * ⚠️ DO NOT MOVE THIS BACK INTO SiteHeader. The header would become a client component, and
 * Next serialises every prop of one into the HTML — which is how the entire `settings`
 * global, `catalogueUrl` included, ended up in the page source on 2026-09-05.
 *
 * WHY NOT MIDDLEWARE, the other server-side route to a pathname: it would run on every
 * request to this Worker, including `/admin` and `/api/*`, to decorate two links.
 */
/**
 * The mobile-only Contact link rendered inline inside `.notch__nav` beside `.notch__menu-btn`,
 * reading from the same single link list (`SITE_NAV_LINKS` / `RU_NAV_LINKS`) with no props so
 * nothing extra is serialised into the page HTML. Hidden above the phone boundary by `notch.css`.
 */
export function NavContactLink() {
  const pathname = usePathname()
  const navLinks = isRussianPath(pathname) ? RU_NAV_LINKS : SITE_NAV_LINKS
  const contact = navLinks[navLinks.length - 1]
  if (!contact) return null
  const contactPath = contact.href.split('#')[0]
  return (
    <Link
      className="nav-link notch__contact notch__contact--mobile"
      href={contact.href}
      aria-current={pathname === contactPath ? 'page' : undefined}
    >
      {contact.label}
      <LinkPending />
    </Link>
  )
}

export function NavLinks() {
  const pathname = usePathname()
  // The Russian section's links (2026-11-15), chosen by the page's own address: no props here.
  const [navLinks, menuLinks] = isRussianPath(pathname)
    ? [RU_NAV_LINKS, RU_MENU_LINKS]
    : [SITE_NAV_LINKS, SITE_MENU_LINKS]

  /*
   * ⚠️ A NEXT LINK DOES NOT CLOSE THE MENU. The header lives in the layout, which Next keeps
   * mounted across a navigation, and a tap INSIDE a popover is not a tap outside it — so the
   * menu stayed open over the next page. Close it whenever the path changes. Without script
   * the link is a full page load and the menu is gone anyway.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is the trigger — the effect must run after every navigation.
  useEffect(() => {
    const menu = document.getElementById(SITE_MENU_ID)
    if (menu && typeof menu.hidePopover === 'function' && menu.matches(':popover-open')) {
      menu.hidePopover()
    }
  }, [pathname])

  /*
   * ⚠️ TWO CLOSES THE PATH EFFECT ABOVE CANNOT SEE (live audit, 2026-10-17): a tap on the link to
   * the page you are already on changes no path, and Tab past the last item walks focus out of
   * the menu into the page while it stays open. Why each one closes, and which focus changes do
   * not: closeMenuOnLeave in packages/shared/src/siteBar.ts. It closes with `hidePopover()`, so
   * the page hold and the exit drawn below follow on their own. Without script nothing changes:
   * the link is a page load, and the menu is gone with it.
   */
  useEffect(() => {
    const menu = document.getElementById(SITE_MENU_ID)
    const button = document.querySelector<HTMLElement>(`[popovertarget="${SITE_MENU_ID}"]`)
    if (!menu || !button || typeof menu.hidePopover !== 'function') return
    return closeMenuOnLeave(menu, button, document)
  }, [])

  /*
   * ⚠️ A MENU LEFT OPEN WHILE THE SCREEN WIDENS DRAWS AT THE TOP-LEFT CORNER. Measured
   * 2026-09-23 in Chromium, WebKit and Firefox: opened at 390px and widened to 1280px, the
   * popover — which notch.css now lays inline — stays in the top layer at x=0 with its
   * position computed `absolute`. When the button stops being displayed the phone layout has
   * ended (rotation, a resized window, larger text), so close it then.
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

  return (
    <>
      {navLinks.map(({ href, label }, index) =>
        index === navLinks.length - 1 ? (
          <Link
            className="nav-link notch__contact--desktop"
            key={href}
            href={href}
            // The path only: since #891 the href carries `#inquiry`, which a pathname never has.
            aria-current={pathname === href.split('#')[0] ? 'page' : undefined}
          >
            {label}
            <LinkPending />
          </Link>
        ) : (
          <Link
            className="nav-link"
            key={href}
            href={href}
            // `page`, not `true` — the value names WHAT is current, and assistive
            // technology announces "current page" for it. `true` is the generic fallback
            // and reads as "current item" with no context.
            aria-current={pathname === href ? 'page' : undefined}
          >
            {label}
            <LinkPending />
          </Link>
        ),
      )}
      {/* In the phone menu only (VA-37): `nav-link--menu` is hidden in the wide bar (notch.css). */}
      {menuLinks.map(({ href, label }) => (
        <Link
          className="nav-link nav-link--menu"
          key={href}
          href={href}
          aria-current={pathname === href ? 'page' : undefined}
        >
          {label}
          <LinkPending />
        </Link>
      ))}
    </>
  )
}
