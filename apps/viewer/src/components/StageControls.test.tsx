import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StageControls } from './StageControls'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeProps(
  overrides: Partial<Parameters<typeof StageControls>[0]> = {},
  inspectionOverrides: Partial<NonNullable<Parameters<typeof StageControls>[0]['inspection']>> = {},
) {
  return {
    activeView: 'front' as const,
    onSelect: vi.fn(),
    disabled: false,
    showCameras: true,
    inspection: {
      onZoomIn: vi.fn(),
      onZoomOut: vi.fn(),
      onReset: vi.fn(),
      onRotate: vi.fn(),
      onPan: vi.fn(),
      canZoomIn: true,
      canZoomOut: true,
      moveOpen: false,
      onToggleMove: vi.fn(),
      ...inspectionOverrides,
    },
    extra: (
      <button type="button" className="camera-btn">
        HD image
      </button>
    ),
    ...overrides,
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  host.remove()
})

function renderControls(props: Parameters<typeof StageControls>[0]) {
  act(() => {
    root.render(<StageControls {...props} />)
  })
}

function buttonByLabel(label: string): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  expect(button, `button "${label}" not found`).not.toBeNull()
  return button as HTMLButtonElement
}

function click(el: HTMLElement) {
  act(() => {
    el.click()
  })
}

describe('StageControls', () => {
  it('renders angle presets, zoom/reset/move pill, and HD image button at rest', () => {
    const props = makeProps()
    renderControls(props)

    expect(host.querySelector('button[aria-pressed="true"]')?.textContent).toBe('front')
    expect(buttonByLabel('Zoom out')).toBeTruthy()
    expect(buttonByLabel('Zoom in')).toBeTruthy()
    expect(buttonByLabel('Reset view')).toBeTruthy()

    const moveToggle = host.querySelector<HTMLButtonElement>(
      'button[aria-controls="stage-move-tray"]',
    )
    expect(moveToggle).not.toBeNull()
    expect(moveToggle?.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelector('#stage-move-tray')).toBeNull()
  })

  it('invokes zoom, reset, and move disclosure callbacks', () => {
    const props = makeProps()
    renderControls(props)

    click(buttonByLabel('Zoom in'))
    click(buttonByLabel('Zoom out'))
    click(buttonByLabel('Reset view'))
    const moveToggle = host.querySelector<HTMLButtonElement>(
      'button[aria-controls="stage-move-tray"]',
    )
    expect(moveToggle).not.toBeNull()
    click(moveToggle as HTMLButtonElement)

    expect(props.inspection?.onZoomIn).toHaveBeenCalledTimes(1)
    expect(props.inspection?.onZoomOut).toHaveBeenCalledTimes(1)
    expect(props.inspection?.onReset).toHaveBeenCalledTimes(1)
    expect(props.inspection?.onToggleMove).toHaveBeenCalledTimes(1)
  })

  it('respects aria-disabled zoom bounds without using HTML disabled', () => {
    const props = makeProps({}, { canZoomIn: false, canZoomOut: false })
    renderControls(props)

    const zoomOut = buttonByLabel('Zoom out')
    const zoomIn = buttonByLabel('Zoom in')
    expect(zoomOut.disabled).toBe(false)
    expect(zoomIn.disabled).toBe(false)
    expect(zoomOut.getAttribute('aria-disabled')).toBe('true')
    expect(zoomIn.getAttribute('aria-disabled')).toBe('true')

    click(zoomOut)
    click(zoomIn)
    expect(props.inspection?.onZoomOut).not.toHaveBeenCalled()
    expect(props.inspection?.onZoomIn).not.toHaveBeenCalled()
  })

  it('renders Rotate and Pan 4-way pads when moveOpen is true and calls handlers', () => {
    const props = makeProps({}, { moveOpen: true })
    renderControls(props)

    const moveToggle = host.querySelector<HTMLButtonElement>(
      'button[aria-controls="stage-move-tray"]',
    )
    expect(moveToggle?.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('#stage-move-tray')).not.toBeNull()

    click(buttonByLabel('Rotate left'))
    click(buttonByLabel('Rotate right'))
    click(buttonByLabel('Rotate up'))
    click(buttonByLabel('Rotate down'))
    expect(props.inspection?.onRotate).toHaveBeenNthCalledWith(1, 'left')
    expect(props.inspection?.onRotate).toHaveBeenNthCalledWith(2, 'right')
    expect(props.inspection?.onRotate).toHaveBeenNthCalledWith(3, 'up')
    expect(props.inspection?.onRotate).toHaveBeenNthCalledWith(4, 'down')

    click(buttonByLabel('Pan left'))
    click(buttonByLabel('Pan right'))
    click(buttonByLabel('Pan up'))
    click(buttonByLabel('Pan down'))
    expect(props.inspection?.onPan).toHaveBeenNthCalledWith(1, 'left')
    expect(props.inspection?.onPan).toHaveBeenNthCalledWith(2, 'right')
    expect(props.inspection?.onPan).toHaveBeenNthCalledWith(3, 'up')
    expect(props.inspection?.onPan).toHaveBeenNthCalledWith(4, 'down')
  })

  it('preserves single-tap parity without double-firing on pointerdown + pointerup + click', () => {
    vi.useFakeTimers()
    try {
      const props = makeProps({}, { moveOpen: true })
      renderControls(props)

      const rotateRight = buttonByLabel('Rotate right')
      act(() => {
        rotateRight.dispatchEvent(
          new MouseEvent('pointerdown', { bubbles: true, button: 0, cancelable: true }),
        )
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)
      expect(rotateRight.getAttribute('data-holding')).toBe('true')

      act(() => {
        rotateRight.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }))
        // Trailing synthetic click emitted by the browser after pointerup must be suppressed.
        rotateRight.click()
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)
      expect(rotateRight.getAttribute('data-holding')).toBeNull()

      // Secondary mouse buttons do not start a hold.
      act(() => {
        rotateRight.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }))
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)

      // Subsequent single click after pointer hold still works.
      act(() => {
        vi.advanceTimersByTime(10)
        rotateRight.click()
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('repeats rotate, pan, and zoom while held, leaving Reset view and Move as one-shot clicks', () => {
    vi.useFakeTimers()
    try {
      const props = makeProps({}, { moveOpen: true })
      renderControls(props)

      const rotateRight = buttonByLabel('Rotate right')
      act(() => {
        rotateRight.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)

      // Still inside initial 280 ms delay: no repeat yet.
      act(() => {
        vi.advanceTimersByTime(279)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)

      // Initial delay elapses -> step 2, then every 100 ms -> steps 3 and 4.
      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

      act(() => {
        vi.advanceTimersByTime(200)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(4)

      act(() => {
        rotateRight.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(500)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(4)

      // Pan and zoom also repeat when held.
      const panLeft = buttonByLabel('Pan left')
      act(() => {
        panLeft.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(380)
        panLeft.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }))
      })
      expect(props.inspection?.onPan).toHaveBeenCalledTimes(3)

      const zoomIn = buttonByLabel('Zoom in')
      act(() => {
        zoomIn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(380)
        zoomIn.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }))
      })
      expect(props.inspection?.onZoomIn).toHaveBeenCalledTimes(3)

      // Reset view and Move toggle stay one-shot clicks (pointerdown does not repeat).
      const resetBtn = buttonByLabel('Reset view')
      const moveToggle = host.querySelector<HTMLButtonElement>(
        'button[aria-controls="stage-move-tray"]',
      ) as HTMLButtonElement
      act(() => {
        resetBtn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        moveToggle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(600)
      })
      expect(props.inspection?.onReset).not.toHaveBeenCalled()
      expect(props.inspection?.onToggleMove).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('cleans up repeat timers on pointercancel, lostpointercapture, blur, and unmount', () => {
    vi.useFakeTimers()
    try {
      for (const stopEvent of ['pointercancel', 'lostpointercapture', 'blur'] as const) {
        const props = makeProps({}, { moveOpen: true })
        renderControls(props)

        const rotateLeft = buttonByLabel('Rotate left')
        act(() => {
          rotateLeft.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
          vi.advanceTimersByTime(280)
        })
        expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

        act(() => {
          if (stopEvent === 'blur') {
            rotateLeft.focus()
            rotateLeft.blur()
          } else {
            rotateLeft.dispatchEvent(new Event(stopEvent, { bubbles: true }))
          }
          vi.advanceTimersByTime(600)
        })
        expect(
          props.inspection?.onRotate,
          `timer kept firing after ${stopEvent}`,
        ).toHaveBeenCalledTimes(2)
      }

      // Unmount mid-hold cleans up timers.
      const props = makeProps({}, { moveOpen: true })
      renderControls(props)
      const rotateUp = buttonByLabel('Rotate up')
      act(() => {
        rotateUp.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(280)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

      act(() => {
        root.unmount()
      })
      act(() => {
        vi.advanceTimersByTime(600)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)
      // Recreate root for afterEach cleanup.
      root = createRoot(host)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops repeating mid-hold when disabled becomes true or zoom bounds are reached', () => {
    vi.useFakeTimers()
    try {
      const props = makeProps({}, { moveOpen: true, canZoomIn: true, canZoomOut: true })
      renderControls(props)

      const zoomIn = buttonByLabel('Zoom in')
      act(() => {
        zoomIn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(280)
      })
      expect(props.inspection?.onZoomIn).toHaveBeenCalledTimes(2)

      // Hit zoom-in limit mid-hold.
      renderControls(
        makeProps(
          { onSelect: props.onSelect },
          { ...props.inspection, canZoomIn: false, moveOpen: true },
        ),
      )
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(props.inspection?.onZoomIn).toHaveBeenCalledTimes(2)

      // Hit zoom-out limit mid-hold.
      const zoomOut = buttonByLabel('Zoom out')
      act(() => {
        zoomOut.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(280)
      })
      expect(props.inspection?.onZoomOut).toHaveBeenCalledTimes(2)

      renderControls(
        makeProps(
          { onSelect: props.onSelect },
          { ...props.inspection, canZoomIn: false, canZoomOut: false, moveOpen: true },
        ),
      )
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(props.inspection?.onZoomOut).toHaveBeenCalledTimes(2)

      // Controls become disabled (e.g. colourway swap) mid-hold.
      const rotateDown = buttonByLabel('Rotate down')
      act(() => {
        rotateDown.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
        vi.advanceTimersByTime(280)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

      renderControls(makeProps({ disabled: true }, { ...props.inspection, moveOpen: true }))
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses slower discrete repeat cadence when prefers-reduced-motion is active', () => {
    vi.useFakeTimers()
    const origMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    try {
      const props = makeProps({}, { moveOpen: true })
      renderControls(props)

      const rotateRight = buttonByLabel('Rotate right')
      act(() => {
        rotateRight.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)

      // Initial delay 280 ms -> 2nd step.
      act(() => {
        vi.advanceTimersByTime(280)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

      // At 150 ms after 2nd step: standard 100 ms interval would have fired, reduced-motion 250 ms has not.
      act(() => {
        vi.advanceTimersByTime(150)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

      // Reaching 250 ms fires the 3rd discrete step.
      act(() => {
        vi.advanceTimersByTime(100)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(3)
    } finally {
      window.matchMedia = origMatchMedia
      vi.useRealTimers()
    }
  })

  it('handles keyboard Space and Enter cleanly with native key repeat and prevents context menu', () => {
    const props = makeProps({}, { moveOpen: true })
    renderControls(props)

    const rotateRight = buttonByLabel('Rotate right')

    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      rotateRight.dispatchEvent(enterEvent)
    })
    expect(enterEvent.defaultPrevented).toBe(true)
    expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)

    const spaceRepeatEvent = new KeyboardEvent('keydown', {
      key: ' ',
      repeat: true,
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      rotateRight.dispatchEvent(spaceRepeatEvent)
    })
    expect(spaceRepeatEvent.defaultPrevented).toBe(true)
    expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

    // Modified Enter/Space combos are ignored.
    const ctrlEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    act(() => {
      rotateRight.dispatchEvent(ctrlEnter)
    })
    expect(ctrlEnter.defaultPrevented).toBe(false)
    expect(props.inspection?.onRotate).toHaveBeenCalledTimes(2)

    // Long-press context menu is suppressed on repeat buttons.
    const ctxMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    act(() => {
      rotateRight.dispatchEvent(ctxMenu)
    })
    expect(ctxMenu.defaultPrevented).toBe(true)
  })

  it('shows an inline loading hint linked via aria-describedby when disabled', () => {
    const props = makeProps({ disabled: true, loadingHint: 'Loading 3D model…' })
    renderControls(props)

    const hint = host.querySelector('#stage-controls-loading-hint')
    expect(hint).not.toBeNull()
    expect(hint?.textContent).toBe('Loading 3D model…')
    expect(hint?.getAttribute('aria-live')).toBe('off')
    expect(hint?.className).toContain('viewer-ctrl-pad__sub')

    const viewsGroup = host.querySelector('.stage__views')
    const inspectGroup = host.querySelector('.stage__inspect')
    expect(viewsGroup?.getAttribute('aria-describedby')).toBe('stage-controls-loading-hint')
    expect(inspectGroup?.getAttribute('aria-describedby')).toBe('stage-controls-loading-hint')

    // Once controls unlock, the loading hint disappears and aria-describedby is cleared.
    renderControls(makeProps({ disabled: false, loadingHint: undefined }))
    expect(host.querySelector('#stage-controls-loading-hint')).toBeNull()
    expect(host.querySelector('.stage__views')?.getAttribute('aria-describedby')).toBeNull()
    expect(host.querySelector('.stage__inspect')?.getAttribute('aria-describedby')).toBeNull()
  })
})
