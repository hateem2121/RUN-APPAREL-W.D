'use client'

import { SITE_MENU_ID, SITE_MENU_LINKS, SITE_NAV_LINKS } from '@run-apparel/shared'
import { useSiteMenuEffects } from '@run-apparel/ui/chrome'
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

  // Shared popover menu effects: close on leave, mark closing transition, and hold page while open.
  useSiteMenuEffects(SITE_MENU_ID)

  // Every link is in the menu, Contact LAST and drawn like the others (owner, 18 Dec 2026): the
  // bar's own links but Contact, then the menu-only ones (Guides, VA-37), then Contact.
  return (
    <>
      {navLinks.slice(0, -1).map(({ href, label }) => (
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
      ))}
      {/* Left out of the bar by a browser without popover support (`nav-link--menu`, notch.css). */}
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
      {navLinks.slice(-1).map(({ href, label }) => (
        <Link
          className="nav-link"
          key={href}
          href={href}
          // The path only: since #891 the href carries `#inquiry`, which a pathname never has.
          aria-current={pathname === href.split('#')[0] ? 'page' : undefined}
        >
          {label}
          <LinkPending />
        </Link>
      ))}
    </>
  )
}
