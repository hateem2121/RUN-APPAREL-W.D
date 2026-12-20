import type { ViewerColourway } from '@run-apparel/shared'
import { act, createRef, Profiler } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { words } from '../lib/words'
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

function isAriaDisabled(label: string): boolean {
  const button = buttonByLabel(label)
  // Never use HTML `disabled` on these controls: disabling a focused button drops keyboard focus
  // to `document.body` outside the dialog's focus trap.
  expect(button.disabled, `"${label}" must not use HTML disabled`).toBe(false)
  return button.getAttribute('aria-disabled') === 'true'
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

async function mountDialog(onOpenChange = vi.fn(), onSelectColourway = vi.fn()) {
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
        onSelectColourway={onSelectColourway}
        returnFocusTo={returnFocusTo}
      />,
    )
  })
  return { onOpenChange, onSelectColourway, wine, lime }
}

describe('HdImageDialog single-pointer zoom, reset, and pan controls', () => {
  it('starts at scale 1 with Zoom In enabled and Zoom Out, Reset, and all Pan buttons aria-disabled', async () => {
    await mountDialog()

    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(isAriaDisabled('Zoom in')).toBe(false)
    expect(isAriaDisabled('Zoom out')).toBe(true)
    expect(isAriaDisabled('Reset zoom')).toBe(true)
    expect(isAriaDisabled('Pan left')).toBe(true)
    expect(isAriaDisabled('Pan right')).toBe(true)
    expect(isAriaDisabled('Pan up')).toBe(true)
    expect(isAriaDisabled('Pan down')).toBe(true)

    // Guarded handlers ignore clicks while aria-disabled="true".
    act(() => {
      buttonByLabel('Zoom out').click()
      buttonByLabel('Reset zoom').click()
      buttonByLabel('Pan left').click()
      buttonByLabel('Pan right').click()
      buttonByLabel('Pan up').click()
      buttonByLabel('Pan down').click()
    })
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
  })

  it('zooms in to MAX_SCALE, marks Zoom In aria-disabled at the ceiling, and zooms back out to 1', async () => {
    const { onOpenChange } = await mountDialog()

    // First click: 1 -> 1.5
    act(() => buttonByLabel('Zoom in').click())
    expect(readTransform().scale).toBeCloseTo(1.5, 5)
    expect(isAriaDisabled('Zoom out')).toBe(false)
    expect(isAriaDisabled('Reset zoom')).toBe(false)
    expect(isAriaDisabled('Pan left')).toBe(false)
    expect(isAriaDisabled('Pan right')).toBe(false)
    expect(isAriaDisabled('Pan up')).toBe(false)
    expect(isAriaDisabled('Pan down')).toBe(false)

    // Repeated clicks reach MAX_SCALE (1.5 -> 2.25 -> 3.375 -> 4)
    for (let i = 0; i < 4; i++) {
      act(() => buttonByLabel('Zoom in').click())
    }
    expect(readTransform().scale).toBe(MAX_SCALE)
    expect(isAriaDisabled('Zoom in')).toBe(true)
    // Extra click at ceiling is a no-op.
    act(() => buttonByLabel('Zoom in').click())
    expect(readTransform().scale).toBe(MAX_SCALE)

    // Zooming all the way back out re-enables Zoom In and marks Zoom Out / Reset / Pan aria-disabled
    for (let i = 0; i < 6; i++) {
      act(() => buttonByLabel('Zoom out').click())
    }
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(isAriaDisabled('Zoom in')).toBe(false)
    expect(isAriaDisabled('Zoom out')).toBe(true)
    expect(isAriaDisabled('Reset zoom')).toBe(true)
    expect(isAriaDisabled('Pan left')).toBe(true)
    expect(isAriaDisabled('Pan right')).toBe(true)
    expect(isAriaDisabled('Pan up')).toBe(true)
    expect(isAriaDisabled('Pan down')).toBe(true)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('pans in all four directions, marks each direction aria-disabled at its bound, and resets to IDENTITY', async () => {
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

    // Pan all the way left to x = 0: Pan left becomes aria-disabled, Pan right stays enabled.
    for (let i = 0; i < 4; i++) {
      act(() => buttonByLabel('Pan left').click())
    }
    expect(readTransform().x).toBe(0)
    expect(isAriaDisabled('Pan left')).toBe(true)
    expect(isAriaDisabled('Pan right')).toBe(false)

    // Pan all the way right to x = -200: Pan right becomes aria-disabled, Pan left stays enabled.
    for (let i = 0; i < 6; i++) {
      act(() => buttonByLabel('Pan right').click())
    }
    expect(readTransform().x).toBe(-200)
    expect(isAriaDisabled('Pan right')).toBe(true)
    expect(isAriaDisabled('Pan left')).toBe(false)

    // Pan all the way up to y = 0: Pan up becomes aria-disabled, Pan down stays enabled.
    for (let i = 0; i < 4; i++) {
      act(() => buttonByLabel('Pan up').click())
    }
    expect(readTransform().y).toBe(0)
    expect(isAriaDisabled('Pan up')).toBe(true)
    expect(isAriaDisabled('Pan down')).toBe(false)

    // Pan all the way down to y = -250: Pan down becomes aria-disabled, Pan up stays enabled.
    for (let i = 0; i < 8; i++) {
      act(() => buttonByLabel('Pan down').click())
    }
    expect(readTransform().y).toBe(-250)
    expect(isAriaDisabled('Pan down')).toBe(true)
    expect(isAriaDisabled('Pan up')).toBe(false)

    // Reset restores IDENTITY and marks Zoom Out / Reset / Pan aria-disabled.
    act(() => buttonByLabel('Reset zoom').click())
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(isAriaDisabled('Zoom out')).toBe(true)
    expect(isAriaDisabled('Reset zoom')).toBe(true)
    expect(isAriaDisabled('Pan left')).toBe(true)
    expect(isAriaDisabled('Pan right')).toBe(true)
    expect(isAriaDisabled('Pan up')).toBe(true)
    expect(isAriaDisabled('Pan down')).toBe(true)

    // None of the button clicks dismissed the dialog.
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('keeps keyboard focus inside the dialog when activating Reset or a limit button', async () => {
    await mountDialog()
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialog).not.toBeNull()

    const activateFromKeyboard = (button: HTMLButtonElement, key: 'Enter' | ' ') => {
      act(() => {
        button.focus()
        button.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
        button.click()
      })
    }

    // Activate Zoom in with Enter until MAX_SCALE: stays focused inside dialog.
    const zoomIn = buttonByLabel('Zoom in')
    for (let i = 0; i < 4; i++) {
      activateFromKeyboard(zoomIn, 'Enter')
    }
    expect(readTransform().scale).toBe(MAX_SCALE)
    expect(isAriaDisabled('Zoom in')).toBe(true)
    expect(document.activeElement).toBe(zoomIn)
    expect(document.activeElement).not.toBe(document.body)
    expect(dialog?.contains(document.activeElement)).toBe(true)

    // Activate Pan left with Space until edge: stays focused inside dialog.
    const panLeft = buttonByLabel('Pan left')
    for (let i = 0; i < 16; i++) {
      activateFromKeyboard(panLeft, ' ')
    }
    expect(isAriaDisabled('Pan left')).toBe(true)
    expect(document.activeElement).toBe(panLeft)
    expect(document.activeElement).not.toBe(document.body)
    expect(dialog?.contains(document.activeElement)).toBe(true)

    // Activate Reset zoom with Enter: returns to scale 1 and stays focused inside dialog.
    const reset = buttonByLabel('Reset zoom')
    activateFromKeyboard(reset, 'Enter')
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(isAriaDisabled('Reset zoom')).toBe(true)
    expect(document.activeElement).toBe(reset)
    expect(document.activeElement).not.toBe(document.body)
    expect(dialog?.contains(document.activeElement)).toBe(true)
  })

  it('uses Russian accessible names on /ru/ pages', async () => {
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    await mountDialog()

    const group = document.querySelector(
      '[role="group"][aria-label="Управление масштабом и сдвигом"]',
    )
    expect(group).not.toBeNull()
    expect(isAriaDisabled('Увеличить')).toBe(false)
    expect(isAriaDisabled('Уменьшить')).toBe(true)
    expect(isAriaDisabled('Сбросить масштаб')).toBe(true)
    expect(isAriaDisabled('Сдвинуть влево')).toBe(true)
    expect(isAriaDisabled('Сдвинуть вправо')).toBe(true)
    expect(isAriaDisabled('Сдвинуть вверх')).toBe(true)
    expect(isAriaDisabled('Сдвинуть вниз')).toBe(true)
  })
})

describe('HdImageDialog keyboard shortcuts and modifier guards (WCAG 2.1.4 & 1.4.4)', () => {
  function dispatchKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    })
    act(() => {
      document.dispatchEvent(event)
    })
    return event
  }

  it('does not intercept bare +, =, -, or 0 at scale 1 or while zoomed in', async () => {
    await mountDialog()

    for (const key of ['+', '=', '-', '0']) {
      const event = dispatchKey(key)
      expect(event.defaultPrevented, `bare "${key}" at scale 1 must not call preventDefault`).toBe(
        false,
      )
      expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    }

    // Zoom in via the focusable button, then verify bare character keys still do nothing.
    act(() => buttonByLabel('Zoom in').click())
    const zoomedTransform = readTransform()
    expect(zoomedTransform.scale).toBeCloseTo(1.5, 5)

    for (const key of ['+', '=', '-', '0']) {
      const event = dispatchKey(key)
      expect(
        event.defaultPrevented,
        `bare "${key}" while zoomed must not call preventDefault`,
      ).toBe(false)
      expect(readTransform()).toEqual(zoomedTransform)
    }
  })

  it('passes through Ctrl, Meta, and Alt chords for zoom keys and arrow keys untouched', async () => {
    const { onSelectColourway } = await mountDialog()
    const modifiers: Array<[string, KeyboardEventInit]> = [
      ['Ctrl', { ctrlKey: true }],
      ['Meta', { metaKey: true }],
      ['Alt', { altKey: true }],
    ]
    const keys = ['+', '=', '-', '0', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']

    // At scale 1: no zoom, no colourway step, no preventDefault.
    for (const [label, mod] of modifiers) {
      for (const key of keys) {
        const event = dispatchKey(key, mod)
        expect(
          event.defaultPrevented,
          `${label}+${key} at scale 1 must not call preventDefault`,
        ).toBe(false)
      }
    }
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(onSelectColourway).not.toHaveBeenCalled()

    // While zoomed in: no zoom, no pan, no colourway step, no preventDefault.
    act(() => buttonByLabel('Zoom in').click())
    const zoomedTransform = readTransform()
    for (const [label, mod] of modifiers) {
      for (const key of keys) {
        const event = dispatchKey(key, mod)
        expect(
          event.defaultPrevented,
          `${label}+${key} while zoomed must not call preventDefault`,
        ).toBe(false)
      }
    }
    expect(readTransform()).toEqual(zoomedTransform)
    expect(onSelectColourway).not.toHaveBeenCalled()
  })

  it('preserves bare arrow keys for colourway stepping at scale 1 and panning while zoomed', async () => {
    const { onSelectColourway, lime } = await mountDialog()

    // At scale 1, ArrowRight and ArrowLeft step colourways.
    const rightAt1 = dispatchKey('ArrowRight')
    expect(rightAt1.defaultPrevented).toBe(true)
    expect(onSelectColourway).toHaveBeenCalledWith(lime)

    const leftAt1 = dispatchKey('ArrowLeft')
    expect(leftAt1.defaultPrevented).toBe(true)
    expect(onSelectColourway).toHaveBeenCalledTimes(2)

    // Shift+Arrow is not guarded out.
    const shiftRight = dispatchKey('ArrowRight', { shiftKey: true })
    expect(shiftRight.defaultPrevented).toBe(true)
    expect(onSelectColourway).toHaveBeenCalledTimes(3)

    // While zoomed in, arrow keys pan without stepping colourways.
    onSelectColourway.mockClear()
    act(() => buttonByLabel('Zoom in').click())
    const centred = readTransform()

    expect(dispatchKey('ArrowLeft').defaultPrevented).toBe(true)
    expect(readTransform().x).toBeGreaterThan(centred.x)

    expect(dispatchKey('ArrowRight').defaultPrevented).toBe(true)
    expect(readTransform().x).toBeCloseTo(centred.x, 2)

    expect(dispatchKey('ArrowUp').defaultPrevented).toBe(true)
    expect(readTransform().y).toBeGreaterThan(centred.y)

    expect(dispatchKey('ArrowDown').defaultPrevented).toBe(true)
    expect(readTransform().y).toBeCloseTo(centred.y, 2)

    expect(onSelectColourway).not.toHaveBeenCalled()
  })
})

describe('HdImageDialog status live region announcements (WCAG 4.1.3 & F103)', () => {
  let rafCallbacks: Map<number, FrameRequestCallback>
  let nextRafId: number
  let cancelRafSpy: ReturnType<typeof vi.fn>

  function flushRafFrames() {
    const entries = [...rafCallbacks.entries()]
    rafCallbacks.clear()
    for (const [, cb] of entries) cb(16)
  }

  function getHdActionLive(): HTMLElement {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialog, 'Dialog.Popup must be mounted').not.toBeNull()
    const live = dialog?.querySelector<HTMLElement>(
      'p.visually-hidden[role="status"][data-hd-action-live]',
    )
    expect(live, 'data-hd-action-live must be mounted inside Dialog.Popup').not.toBeNull()
    expect(live?.hasAttribute('hidden')).toBe(false)
    return live as HTMLElement
  }

  function dispatchKey(key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    act(() => {
      document.dispatchEvent(event)
    })
    return event
  }

  beforeEach(() => {
    rafCallbacks = new Map()
    nextRafId = 1
    cancelRafSpy = vi.fn((id: number) => {
      rafCallbacks.delete(id)
    })
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++
        rafCallbacks.set(id, cb)
        return id
      }),
    )
    vi.stubGlobal('cancelAnimationFrame', cancelRafSpy)
  })

  it('announces zoom, pan, reset, and colourway buttons inside Dialog.Popup without writing to .hd-image__status', async () => {
    const w = words()
    const { onSelectColourway } = await mountDialog()

    const actionLive = getHdActionLive()
    const visibleStatus = document.querySelector<HTMLElement>('.hd-image__status')
    const count = document.querySelector<HTMLElement>('.hd-image__count')
    expect(visibleStatus?.textContent).toBe(w.loadingHd)
    expect(count?.getAttribute('aria-hidden')).toBe('true')
    expect(actionLive.textContent).toBe('')

    // Clicking aria-disabled buttons does not announce.
    act(() => {
      buttonByLabel(w.zoomOut).click()
      buttonByLabel(w.zoomReset).click()
      buttonByLabel(w.panLeft).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe('')

    // Zoom in announces on next animation frame.
    act(() => buttonByLabel(w.zoomIn).click())
    expect(actionLive.textContent).toBe('')
    act(() => flushRafFrames())
    expect(actionLive.textContent).toBe(w.announceZoomedIn)
    expect(visibleStatus?.textContent).toBe(w.loadingHd)

    // Pan buttons announce direction.
    const panButtons: Array<[string, string]> = [
      [w.panLeft, w.announcePannedLeft],
      [w.panRight, w.announcePannedRight],
      [w.panUp, w.announcePannedUp],
      [w.panDown, w.announcePannedDown],
    ]
    for (const [label, expected] of panButtons) {
      act(() => {
        buttonByLabel(label).click()
        flushRafFrames()
      })
      expect(actionLive.textContent, `pan button ${label}`).toBe(expected)
      expect(visibleStatus?.textContent).toBe(w.loadingHd)
    }

    // Zoom out announces when zoomed.
    act(() => {
      buttonByLabel(w.zoomIn).click()
      flushRafFrames()
      buttonByLabel(w.zoomOut).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomedOut)

    // Reset zoom announces zoom reset.
    act(() => {
      buttonByLabel(w.zoomReset).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomReset)
    expect(visibleStatus?.textContent).toBe(w.loadingHd)

    // Next and Previous colour buttons announce colourway name and 1-based position.
    act(() => {
      buttonByLabel(w.nextColour('Lime')).click()
      flushRafFrames()
    })
    expect(onSelectColourway).toHaveBeenCalledTimes(1)
    expect(actionLive.textContent).toBe(w.announceHdColour('Lime', 2, 2))
    expect(visibleStatus?.textContent).toBe(w.loadingHd)

    act(() => {
      buttonByLabel(w.previousColour('Lime')).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceHdColour('Lime', 2, 2))
  })

  it('announces keyboard arrow pan directions when zoomed and colourway position when unzoomed', async () => {
    const w = words()
    await mountDialog()
    const actionLive = getHdActionLive()

    // Unzoomed ArrowRight announces next colourway with position.
    dispatchKey('ArrowRight')
    act(() => flushRafFrames())
    expect(actionLive.textContent).toBe(w.announceHdColour('Lime', 2, 2))

    // Zoom in, then arrow keys announce directional pan.
    act(() => {
      buttonByLabel(w.zoomIn).click()
      flushRafFrames()
    })

    const arrowCases: Array<[string, string]> = [
      ['ArrowLeft', w.announcePannedLeft],
      ['ArrowRight', w.announcePannedRight],
      ['ArrowUp', w.announcePannedUp],
      ['ArrowDown', w.announcePannedDown],
    ]
    for (const [key, expected] of arrowCases) {
      dispatchKey(key)
      act(() => flushRafFrames())
      expect(actionLive.textContent, `arrow key ${key}`).toBe(expected)
    }
  })

  it('clears pending action status when the dialog closes and localizes announcements in Russian', async () => {
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    const w = words()
    const wine = colourway('wine')
    const lime = colourway('lime')
    const returnFocusTo = createRef<HTMLButtonElement>()

    await act(async () => {
      root.render(
        <HdImageDialog
          open
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={wine}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })

    const actionLive = getHdActionLive()
    act(() => {
      buttonByLabel(w.zoomIn).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceZoomedIn)

    act(() => {
      buttonByLabel(w.nextColour('Lime')).click()
      flushRafFrames()
    })
    expect(actionLive.textContent).toBe(w.announceHdColour('Lime', 2, 2))

    // Queue another announcement and close the dialog before its animation frame runs.
    cancelRafSpy.mockClear()
    act(() => {
      buttonByLabel(w.zoomIn).click()
    })
    expect(rafCallbacks.size).toBeGreaterThan(0)

    await act(async () => {
      root.render(
        <HdImageDialog
          open={false}
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={wine}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })
    expect(cancelRafSpy).toHaveBeenCalled()

    // Reopening the dialog starts with an empty status live region (the cancelled frame never lands).
    await act(async () => {
      flushRafFrames()
      root.render(
        <HdImageDialog
          open
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={wine}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })
    expect(getHdActionLive().textContent).toBe('')
  })
})

describe('HdImageDialog render error recovery and retry', () => {
  it('clears LOADING HD IMAGE, unmounts the broken image, disables zoom/pan, and retries while preserving dialog focus', async () => {
    await mountDialog()

    const initialImg = document.querySelector<HTMLImageElement>('.hd-image__render')
    expect(initialImg).not.toBeNull()
    expect(document.querySelector('.hd-image__status')?.textContent).toBe('LOADING HD IMAGE')

    // Dispatch error on the render image.
    act(() => {
      initialImg?.dispatchEvent(new Event('error'))
    })

    expect(document.querySelector('.hd-image__status')?.textContent).toBe('')
    expect(document.querySelector('.hd-image__render')).toBeNull()
    const recovery = document.querySelector('.stage__picture-recovery')
    expect(recovery?.textContent).toContain('The picture could not load.')
    const retryBtn = recovery?.querySelector<HTMLButtonElement>('.stage__retry')
    expect(retryBtn?.textContent).toBe('TRY PICTURE AGAIN')

    // All zoom and pan controls become aria-disabled="true" (never HTML disabled).
    for (const label of [
      'Zoom in',
      'Zoom out',
      'Reset zoom',
      'Pan left',
      'Pan right',
      'Pan up',
      'Pan down',
    ]) {
      expect(isAriaDisabled(label), `${label} should be aria-disabled on error`).toBe(true)
    }

    // Focus retry button and click it: remounts a fresh <img> and keeps focus inside the dialog.
    act(() => {
      retryBtn?.focus()
      retryBtn?.click()
    })

    const remountedImg = document.querySelector<HTMLImageElement>('.hd-image__render')
    expect(remountedImg).not.toBeNull()
    expect(remountedImg).not.toBe(initialImg)
    expect(document.querySelector('.stage__picture-recovery')).toBeNull()
    expect(document.querySelector('.hd-image__status')?.textContent).toBe('LOADING HD IMAGE')

    const dialog = document.querySelector('.hd-image')
    expect(document.activeElement).not.toBe(document.body)
    expect(dialog?.contains(document.activeElement)).toBe(true)

    // After load succeeds on the retry, image marks loaded and Zoom in re-enables.
    act(() => {
      remountedImg?.dispatchEvent(new Event('load'))
    })
    expect(remountedImg?.getAttribute('data-loaded')).toBe('true')
    expect(document.querySelector('.hd-image__status')?.textContent).toBe('')
    expect(isAriaDisabled('Zoom in')).toBe(false)
  })

  it('resets failed state when switching to another colourway and localizes recovery copy in Russian', async () => {
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/rxps/wine')

    const wine = colourway('wine')
    const lime = colourway('lime')
    const returnFocusTo = createRef<HTMLButtonElement>()
    await act(async () => {
      root.render(
        <HdImageDialog
          open
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={wine}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })

    const img = document.querySelector<HTMLImageElement>('.hd-image__render')
    act(() => {
      img?.dispatchEvent(new Event('error'))
    })
    expect(document.querySelector('.stage__picture-recovery')?.textContent).toContain(
      'Изображение не\u00a0загрузилось.',
    )
    expect(document.querySelector('.stage__retry')?.textContent).toBe('ПОВТОРИТЬ ЗАГРУЗКУ')

    // Switching colourway resets failed state and mounts the new render.
    await act(async () => {
      root.render(
        <HdImageDialog
          open
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={lime}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })
    expect(document.querySelector('.stage__picture-recovery')).toBeNull()
    expect(document.querySelector<HTMLImageElement>('.hd-image__render')?.src).toBe(
      lime.render?.url,
    )
  })
})

describe('HdImageDialog gesture transforms via refs and stable wheel listener', () => {
  function dispatchPointer(
    target: EventTarget,
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
    init: { pointerId: number; clientX: number; clientY: number; pointerType?: string },
  ) {
    const EventCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent
    const event = new EventCtor(type, {
      bubbles: true,
      cancelable: true,
      clientX: init.clientX,
      clientY: init.clientY,
    })
    Object.defineProperties(event, {
      pointerId: { value: init.pointerId },
      pointerType: { value: init.pointerType ?? 'touch' },
    })
    target.dispatchEvent(event)
  }

  it('commits zero extra renders during 60 in-bounds pointermove and wheel events, binds wheel once, and caches getBoundingClientRect per gesture', async () => {
    const wine = colourway('wine')
    const lime = colourway('lime')
    const returnFocusTo = createRef<HTMLButtonElement>()
    let renderCount = 0
    const onRender = () => {
      renderCount++
    }

    const wheelAddSpy = vi.spyOn(HTMLElement.prototype, 'addEventListener')

    await act(async () => {
      root.render(
        <Profiler id="hd-dialog" onRender={onRender}>
          <HdImageDialog
            open
            onOpenChange={vi.fn()}
            productName="Velocity Performance Tee"
            colourways={[wine, lime]}
            selected={wine}
            onSelectColourway={vi.fn()}
            returnFocusTo={returnFocusTo}
          />
        </Profiler>,
      )
      // Let base-ui clear its opening data-starting-style animation frame before measuring gestures.
      await new Promise((resolve) => setTimeout(resolve, 40))
    })

    const viewport = document.querySelector<HTMLElement>('.hd-image__viewport')
    expect(viewport, 'missing .hd-image__viewport').not.toBeNull()
    if (!viewport) return

    const rectSpy = vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 50,
      left: 100,
      top: 50,
      right: 500,
      bottom: 550,
      width: 400,
      height: 500,
      toJSON: () => ({}),
    } as DOMRect)

    // Zoom in once via wheel so the image is zoomed (~1.8x, strictly inside all pan/zoom bounds)
    // without scheduling an unrelated useStatusAnnouncement rAF from the Zoom in button.
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -400,
          clientX: 300,
          clientY: 300,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    expect(readTransform().scale).toBeGreaterThan(1.5)

    // 1) 60 consecutive in-bounds single-pointer pan pointermove events (one per frame).
    rectSpy.mockClear()
    act(() => {
      dispatchPointer(viewport, 'pointerdown', {
        pointerId: 1,
        clientX: 300,
        clientY: 300,
        pointerType: 'mouse',
      })
    })
    renderCount = 0
    for (let i = 1; i <= 60; i++) {
      // Oscillate +/- 1px so we stay strictly inside the pan bounds.
      const dx = i % 2 === 0 ? 0 : 1
      act(() => {
        dispatchPointer(viewport, 'pointermove', {
          pointerId: 1,
          clientX: 300 + dx,
          clientY: 300 + dx,
          pointerType: 'mouse',
        })
      })
    }
    const panRenders = renderCount
    act(() => {
      dispatchPointer(viewport, 'pointerup', {
        pointerId: 1,
        clientX: 300,
        clientY: 300,
        pointerType: 'mouse',
      })
    })
    const panRectCalls = rectSpy.mock.calls.length

    // 2) 60 consecutive in-bounds two-finger pinch pointermove events (one per frame).
    rectSpy.mockClear()
    act(() => {
      dispatchPointer(viewport, 'pointerdown', {
        pointerId: 1,
        clientX: 260,
        clientY: 300,
        pointerType: 'touch',
      })
      dispatchPointer(viewport, 'pointerdown', {
        pointerId: 2,
        clientX: 340,
        clientY: 300,
        pointerType: 'touch',
      })
    })
    renderCount = 0
    for (let i = 1; i <= 60; i++) {
      const delta = i % 2 === 0 ? 0 : 4
      act(() => {
        dispatchPointer(viewport, 'pointermove', {
          pointerId: 2,
          clientX: 340 + delta,
          clientY: 300,
          pointerType: 'touch',
        })
      })
    }
    const pinchRenders = renderCount
    act(() => {
      dispatchPointer(viewport, 'pointerup', {
        pointerId: 2,
        clientX: 340,
        clientY: 300,
        pointerType: 'touch',
      })
      dispatchPointer(viewport, 'pointerup', {
        pointerId: 1,
        clientX: 260,
        clientY: 300,
        pointerType: 'touch',
      })
    })
    const pinchRectCalls = rectSpy.mock.calls.length

    // 3) 60 consecutive in-bounds wheel events after window resize invalidates cached rect.
    window.dispatchEvent(new Event('resize'))
    renderCount = 0
    rectSpy.mockClear()
    const wheelBeforeBurst = readTransform().scale
    for (let i = 1; i <= 60; i++) {
      act(() => {
        viewport.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: i % 2 === 0 ? 15 : -18,
            clientX: 300,
            clientY: 300,
            bubbles: true,
            cancelable: true,
          }),
        )
      })
    }
    const wheelRenders = renderCount
    const wheelRectCalls = rectSpy.mock.calls.length
    expect(readTransform().scale).toBeGreaterThan(wheelBeforeBurst)

    const wheelBinds = wheelAddSpy.mock.calls.filter(
      ([type], index) => type === 'wheel' && wheelAddSpy.mock.instances[index] === viewport,
    ).length
    wheelAddSpy.mockRestore()
    rectSpy.mockRestore()

    expect(
      {
        panRenders,
        pinchRenders,
        wheelRenders,
        wheelBinds,
        panRectCalls,
        pinchRectCalls,
        wheelRectCalls,
      },
      'gesture metrics',
    ).toEqual({
      panRenders: 0,
      pinchRenders: 0,
      wheelRenders: 0,
      wheelBinds: 1,
      panRectCalls: 1,
      pinchRectCalls: 1,
      wheelRectCalls: 1,
    })
  })

  it('preserves imperative transform across setLoaded and announceAction re-renders, resets on colourway switch and error, and updates aria-disabled on wheel bounds', async () => {
    const wine = colourway('wine')
    const lime = colourway('lime')
    const returnFocusTo = createRef<HTMLButtonElement>()

    await act(async () => {
      root.render(
        <HdImageDialog
          open
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={wine}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })

    const viewport = document.querySelector<HTMLElement>('.hd-image__viewport')
    const img = document.querySelector<HTMLImageElement>('.hd-image__render')
    expect(viewport).not.toBeNull()
    expect(img).not.toBeNull()
    if (!viewport || !img) return

    // Wheel zoom in from 1x -> crosses zoomed bound synchronously.
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -400,
          clientX: 200,
          clientY: 250,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    const zoomedView = readTransform()
    expect(zoomedView.scale).toBeGreaterThan(1)
    expect(isAriaDisabled('Zoom out')).toBe(false)
    expect(isAriaDisabled('Reset zoom')).toBe(false)

    // Re-render triggered by image onLoad (setLoaded(true)) must not overwrite imperative transform.
    act(() => {
      img.dispatchEvent(new Event('load'))
    })
    expect(img.getAttribute('data-loaded')).toBe('true')
    expect(readTransform()).toEqual(zoomedView)

    // Wheel all the way to MAX_SCALE -> Zoom in becomes aria-disabled synchronously.
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -4000,
          clientX: 200,
          clientY: 250,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    expect(readTransform().scale).toBe(MAX_SCALE)
    expect(isAriaDisabled('Zoom in')).toBe(true)

    // Switching colourway resets transform and controlBounds to IDENTITY.
    await act(async () => {
      root.render(
        <HdImageDialog
          open
          onOpenChange={vi.fn()}
          productName="Velocity Performance Tee"
          colourways={[wine, lime]}
          selected={lime}
          onSelectColourway={vi.fn()}
          returnFocusTo={returnFocusTo}
        />,
      )
    })
    expect(readTransform()).toEqual({ x: 0, y: 0, scale: 1 })
    expect(isAriaDisabled('Zoom in')).toBe(false)
    expect(isAriaDisabled('Zoom out')).toBe(true)
    expect(isAriaDisabled('Reset zoom')).toBe(true)

    // At 1x scale, dragging does not rewrite style.transform (applyView short-circuits).
    const layer = document.querySelector<HTMLElement>('.hd-image__layer')
    expect(layer).not.toBeNull()
    if (layer) {
      let transformWrites = 0
      const origStyle = layer.style
      const descriptor = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'transform')
      Object.defineProperty(origStyle, 'transform', {
        configurable: true,
        get() {
          return descriptor?.get?.call(this) ?? ''
        },
        set(value: string) {
          transformWrites++
          descriptor?.set?.call(this, value)
        },
      })
      act(() => {
        dispatchPointer(viewport, 'pointerdown', {
          pointerId: 1,
          clientX: 200,
          clientY: 200,
          pointerType: 'touch',
        })
        dispatchPointer(viewport, 'pointermove', {
          pointerId: 1,
          clientX: 220,
          clientY: 200,
          pointerType: 'touch',
        })
        dispatchPointer(viewport, 'pointerup', {
          pointerId: 1,
          clientX: 220,
          clientY: 200,
          pointerType: 'touch',
        })
      })
      Reflect.deleteProperty(origStyle, 'transform')
      expect(transformWrites, '1x drag should skip style.transform DOM writes').toBe(0)
    }

    // Zooming in and then hitting image onError resets view and disables controls.
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -400,
          clientX: 200,
          clientY: 250,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    expect(readTransform().scale).toBeGreaterThan(1)
    const limeImg = document.querySelector<HTMLImageElement>('.hd-image__render')
    act(() => {
      limeImg?.dispatchEvent(new Event('error'))
    })
    expect(isAriaDisabled('Zoom in')).toBe(true)
    expect(isAriaDisabled('Zoom out')).toBe(true)
    expect(isAriaDisabled('Reset zoom')).toBe(true)
  })
})
