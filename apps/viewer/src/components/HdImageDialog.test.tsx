import type { ViewerColourway } from '@run-apparel/shared'
import { act, createRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { MAX_SCALE } from '../lib/zoomPan'
import HdImageDialog from './HdImageDialog'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Single-pointer zoom, reset, and four-way pan controls in HdImageDialog (WCAG 2.5.1 & 2.5.7).
 * Verifies that every gesture operation (zoom in, zoom out, reset, pan left/right/up/down) is
 * reachable via single-pointer button clicks, respects disabled bounds, never dismisses the dialog,
 * and localizes its accessible names in English and Russian.
 */

const RENDER = {
  url: 'https://media.example/r-xx-wine-render.webp',
  alt: 'Tee in Wine, studio render',
  width: 1200,
  height: 1500,
  mimeType: 'image/webp',
}

const colourway = (slug: string): ViewerColourway =>
  ({
    variantId: slug.toUpperCase(),
    displayName: slug[0]?.toUpperCase() + slug.slice(1),
    slug,
    sequence: 1,
    poster: null,
    render: { ...RENDER, url: RENDER.url.replace('wine', slug) },
    glbUrl: null,
    isDefault: false,
    altText: slug,
    hexSwatch: null,
  }) as ViewerColourway

/** Parse `translate(Xpx[, Ypx]) scale(S)` from the layer's inline transform. */
function readTransform(): { x: number; y: number; scale: number } {
  const layer = document.querySelector<HTMLElement>('.hd-image__layer')
  expect(layer, 'missing .hd-image__layer').not.toBeNull()
  const match = layer?.style.transform.match(
    /translate\((-?[\d.]+)px(?:,\s*(-?[\d.]+)px)?\)\s*scale\((-?[\d.]+)\)/,
  )
  expect(match, `unexpected transform: ${layer?.style.transform}`).not.toBeNull()
  return {
    x: Number(match?.[1]),
    y: match?.[2] ? Number(match[2]) : 0,
    scale: Number(match?.[3]),
  }
}

function buttonByLabel(label: string): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  expect(button, `button "${label}" not found`).not.toBeNull()
  return button as HTMLButtonElement
}

let host: HTMLDivElement
let root: Root
let origClientWidth: PropertyDescriptor | undefined
let origClientHeight: PropertyDescriptor | undefined

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)

  // Give `.hd-image__frame` a deterministic 400×500 interior in jsdom so `fitInside` yields a
  // 400×500 box (exact 4:5 match for the 1200×1500 render) and pan bounds are non-zero.
  origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  origClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList?.contains('hd-image__frame') ? 400 : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList?.contains('hd-image__frame') ? 500 : 0
    },
  })

  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  if (origClientWidth) {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth)
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
  }
  if (origClientHeight) {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientHeight)
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
  }
  window.history.replaceState({}, '', '/')
  vi.unstubAllGlobals()
})

async function mountDialog(onOpenChange = vi.fn()) {
  const wine = colourway('wine')
  const lime = colourway('lime')
  const returnFocusTo = createRef<HTMLButtonElement>()
  await act(async () => {
    root.render(
      <HdImageDialog
        open
        onOpenChange={onOpenChange}
        productName="Velocity Performance Tee"
        colourways={[wine, lime]}
        selected={wine}
        onSelectColourway={vi.fn()}
        returnFocusTo={returnFocusTo}
      />,
    )
  })
  return { onOpenChange }
}

describe('HdImageDialog single-pointer zoom, reset, and pan controls', () => {
  it('starts at scale 1 with Zoom In enabled and Zoom Out, Reset, and all Pan buttons disabled', async () => {
    await mountDialog()

    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(buttonByLabel('Zoom in').disabled).toBe(false)
    expect(buttonByLabel('Zoom out').disabled).toBe(true)
    expect(buttonByLabel('Reset zoom').disabled).toBe(true)
    expect(buttonByLabel('Pan left').disabled).toBe(true)
    expect(buttonByLabel('Pan right').disabled).toBe(true)
    expect(buttonByLabel('Pan up').disabled).toBe(true)
    expect(buttonByLabel('Pan down').disabled).toBe(true)
  })

  it('zooms in to MAX_SCALE, disables Zoom In at the ceiling, and zooms back out to 1', async () => {
    const { onOpenChange } = await mountDialog()

    // First click: 1 -> 1.5
    act(() => buttonByLabel('Zoom in').click())
    expect(readTransform().scale).toBeCloseTo(1.5, 5)
    expect(buttonByLabel('Zoom out').disabled).toBe(false)
    expect(buttonByLabel('Reset zoom').disabled).toBe(false)
    expect(buttonByLabel('Pan left').disabled).toBe(false)
    expect(buttonByLabel('Pan right').disabled).toBe(false)
    expect(buttonByLabel('Pan up').disabled).toBe(false)
    expect(buttonByLabel('Pan down').disabled).toBe(false)

    // Repeated clicks reach MAX_SCALE (1.5 -> 2.25 -> 3.375 -> 4)
    for (let i = 0; i < 4; i++) {
      act(() => buttonByLabel('Zoom in').click())
    }
    expect(readTransform().scale).toBe(MAX_SCALE)
    expect(buttonByLabel('Zoom in').disabled).toBe(true)

    // Zooming all the way back out re-enables Zoom In and disables Zoom Out / Reset / Pan
    for (let i = 0; i < 6; i++) {
      act(() => buttonByLabel('Zoom out').click())
    }
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(buttonByLabel('Zoom in').disabled).toBe(false)
    expect(buttonByLabel('Zoom out').disabled).toBe(true)
    expect(buttonByLabel('Reset zoom').disabled).toBe(true)
    expect(buttonByLabel('Pan left').disabled).toBe(true)
    expect(buttonByLabel('Pan right').disabled).toBe(true)
    expect(buttonByLabel('Pan up').disabled).toBe(true)
    expect(buttonByLabel('Pan down').disabled).toBe(true)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('pans in all four directions, disables each direction at its bound, and resets to IDENTITY', async () => {
    const { onOpenChange } = await mountDialog()

    // Zoom in once: 400×500 at 1.5× -> centre (-100, -125), bounds x ∈ [-200, 0], y ∈ [-250, 0].
    act(() => buttonByLabel('Zoom in').click())
    const centred = readTransform()
    expect(centred.x).toBeCloseTo(-100, 2)
    expect(centred.y).toBeCloseTo(-125, 2)

    // Pan left (+dx)
    act(() => buttonByLabel('Pan left').click())
    const afterLeft = readTransform()
    expect(afterLeft.x).toBeGreaterThan(centred.x)
    expect(afterLeft.y).toBeCloseTo(centred.y, 2)

    // Pan right (-dx)
    act(() => buttonByLabel('Pan right').click())
    expect(readTransform().x).toBeCloseTo(centred.x, 2)

    // Pan up (+dy)
    act(() => buttonByLabel('Pan up').click())
    const afterUp = readTransform()
    expect(afterUp.y).toBeGreaterThan(centred.y)

    // Pan down (-dy)
    act(() => buttonByLabel('Pan down').click())
    expect(readTransform().y).toBeCloseTo(centred.y, 2)

    // Pan all the way left to x = 0: Pan left disables, Pan right stays enabled.
    for (let i = 0; i < 4; i++) {
      act(() => buttonByLabel('Pan left').click())
    }
    expect(readTransform().x).toBe(0)
    expect(buttonByLabel('Pan left').disabled).toBe(true)
    expect(buttonByLabel('Pan right').disabled).toBe(false)

    // Pan all the way right to x = -200: Pan right disables, Pan left stays enabled.
    for (let i = 0; i < 6; i++) {
      act(() => buttonByLabel('Pan right').click())
    }
    expect(readTransform().x).toBe(-200)
    expect(buttonByLabel('Pan right').disabled).toBe(true)
    expect(buttonByLabel('Pan left').disabled).toBe(false)

    // Pan all the way up to y = 0: Pan up disables, Pan down stays enabled.
    for (let i = 0; i < 4; i++) {
      act(() => buttonByLabel('Pan up').click())
    }
    expect(readTransform().y).toBe(0)
    expect(buttonByLabel('Pan up').disabled).toBe(true)
    expect(buttonByLabel('Pan down').disabled).toBe(false)

    // Pan all the way down to y = -250: Pan down disables, Pan up stays enabled.
    for (let i = 0; i < 8; i++) {
      act(() => buttonByLabel('Pan down').click())
    }
    expect(readTransform().y).toBe(-250)
    expect(buttonByLabel('Pan down').disabled).toBe(true)
    expect(buttonByLabel('Pan up').disabled).toBe(false)

    // Reset restores IDENTITY and disables Zoom Out / Reset / Pan.
    act(() => buttonByLabel('Reset zoom').click())
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(buttonByLabel('Zoom out').disabled).toBe(true)
    expect(buttonByLabel('Reset zoom').disabled).toBe(true)
    expect(buttonByLabel('Pan left').disabled).toBe(true)
    expect(buttonByLabel('Pan right').disabled).toBe(true)
    expect(buttonByLabel('Pan up').disabled).toBe(true)
    expect(buttonByLabel('Pan down').disabled).toBe(true)

    // None of the button clicks dismissed the dialog.
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('uses Russian accessible names on /ru/ pages', async () => {
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    await mountDialog()

    const group = document.querySelector(
      '[role="group"][aria-label="Управление масштабом и сдвигом"]',
    )
    expect(group).not.toBeNull()
    expect(buttonByLabel('Увеличить').disabled).toBe(false)
    expect(buttonByLabel('Уменьшить').disabled).toBe(true)
    expect(buttonByLabel('Сбросить масштаб').disabled).toBe(true)
    expect(buttonByLabel('Сдвинуть влево').disabled).toBe(true)
    expect(buttonByLabel('Сдвинуть вправо').disabled).toBe(true)
    expect(buttonByLabel('Сдвинуть вверх').disabled).toBe(true)
    expect(buttonByLabel('Сдвинуть вниз').disabled).toBe(true)
  })
})
