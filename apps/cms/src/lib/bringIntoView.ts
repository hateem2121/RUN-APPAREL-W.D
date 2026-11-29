/**
 * Scroll the page just enough that `element` is on the screen, if it is not already.
 *
 * ⚠️ WHY (audit, 28 Nov 2026): a wrong file's alert on the contact and careers forms was drawn
 * under the file field, and when the visitor had pressed that field near the bottom of a phone's
 * screen, the alert appeared below the screen's edge: the file was refused and nothing on the
 * screen said so. `block: 'nearest'` moves the page the least it can; a visitor who asked for less
 * motion gets the jump without the glide (DESIGN.md §5).
 */
export function bringIntoView(element: Element | null): void {
  if (!element) return
  const box = element.getBoundingClientRect()
  if (box.height === 0) return
  if (box.top >= 0 && box.bottom <= window.innerHeight) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
}
