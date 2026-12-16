import { watchFooterGlow, watchWordmarkFit } from '@run-apparel/shared'
import { useEffect, useRef } from 'react'

/**
 * The footer's two live parts on the garment pages: the wordmark's fit and the light. The website
 * mounts the same two as separate client islands (apps/cms/src/components/site/FooterWordmark.tsx,
 * FooterGlow.tsx), and both delegate their DOM controllers to @run-apparel/shared (`wordmarkFit`,
 * `footerGlow`) and share the stylesheet.
 *
 * The website's third, its Sialkot clock, sits beside the footer's question, and a garment page's
 * footer has no question since polish Q42 (2026-10-04, `Footer.tsx` says why), so it left here.
 */

/** The company's name at the slab's width, fitted after the fonts arrive and on every resize. */
export function FooterWordmark({ text }: { text: string }) {
  const wrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el || !text) return
    return watchWordmarkFit(el)
  }, [text])

  return (
    <div className="footer-mark" ref={wrap} data-lit="false" translate="no">
      <div className="footer-mark__layer" aria-hidden="true">
        {text}
      </div>
      <div className="footer-mark__layer footer-mark__layer--lit" aria-hidden="true">
        {text}
      </div>
    </div>
  )
}

/**
 * ONE light for the whole slab, from the cursor ring's TRAILED point (the cursor bus), never the
 * raw pointer. It runs only while the cursor publishes — fine pointers, motion allowed, outside
 * automation — so it is exactly as present as the cursor, which polish/Cursor.tsx mounts under
 * the same three conditions.
 */
export function FooterGlow() {
  const first = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const slab = first.current?.parentElement
    if (!slab) return
    return watchFooterGlow(slab)
  }, [])

  return (
    <>
      <div className="footer-glow footer-glow--grid" aria-hidden="true" ref={first} />
      <div className="footer-glow footer-glow--transfer" aria-hidden="true" />
      <div className="footer-glow footer-glow--halo" aria-hidden="true" />
    </>
  )
}
