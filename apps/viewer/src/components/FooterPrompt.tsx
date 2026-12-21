/**
 * The footer's volt tab on the garment pages, seated on the slab's top edge and linking to
 * the website's Contact page (this page is never Contact).
 *
 * ⚠️ LOADED AFTER THE PAGE HAS PAINTED, WITH THE FOOTER'S STYLESHEET. `App.tsx` imports `Footer.tsx`
 * lazily, and `Footer.tsx` statically imports this file alongside `footer.css` and
 * `footer-prompt.css`, so both stylesheets arrive in one cached asset chunk and never join the
 * inlined stylesheet that holds a garment page's first paint (2,400 ms on slow 3G,
 * apps/viewer/e2e/firstPaint.spec.ts).
 */

/** The volt tab on the slab's edge, to the website's Contact page (this page is never Contact). */
export function FooterTab({ label, href }: { label: string; href: string }) {
  return (
    <a className="site-footer__tab" href={href}>
      <span className="site-footer__tab-label">{label}</span>
      <span className="site-footer__tab-arrow" aria-hidden="true">
        →
      </span>
    </a>
  )
}
