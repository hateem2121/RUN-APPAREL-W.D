/**
 * What a visitor sees of the still under a live 3D garment, and how the 3D's buttons stand.
 *
 * ⚠️ BY WHAT IS ON SCREEN, NOT BY ONE ELEMENT'S STYLE (2 Jan 2027). Production serves a resized
 * still inside a `display: contents` <picture>, which has no box: its computed opacity reads 0 while
 * the photo inside is still drawn. The buyer pages showed two garments at once on all 24 pages
 * behind a test that read exactly that wrapper.
 */
import type { Page } from '@playwright/test'

/** How many pictures (or picture placeholders) inside `scope` are still drawn. */
export const stillsSeen = (page: Page, scope: string) =>
  page.evaluate((selector) => {
    const drawn = (element: Element) => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.display === 'contents') continue
        if (style.visibility === 'hidden' || Number(style.opacity) === 0) return false
      }
      return element.getClientRects().length > 0
    }
    const stills = document.querySelectorAll(
      `${selector} img, ${selector} .product-card__placeholder`,
    )
    return [...stills].filter(drawn).length
  }, scope)

/**
 * Puts the still in the <picture> production wraps it in (`ProductPoster.tsx`). Only pictures on
 * media.wear-run.com are resized (`cardImage.ts`), so this suite's localhost media never gets one,
 * and a test without it cannot fail the way the live site did. Call after `scriptsHaveRun`.
 */
export const asProductionServesIt = (page: Page, scope: string) =>
  page.evaluate((selector) => {
    const img = document.querySelector(`${selector} > img`)
    if (!img) return
    const picture = document.createElement('picture')
    picture.className = 'product-card__picture'
    img.replaceWith(picture)
    picture.append(img)
  }, scope)

/** How many rows the 3D's buttons stand on; 0 when there are none. */
export const controlRows = (page: Page) =>
  page.evaluate(
    () =>
      new Set(
        [...document.querySelectorAll('.live-garment__controls button')].map((button) =>
          Math.round(button.getBoundingClientRect().top),
        ),
      ).size,
  )
