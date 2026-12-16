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
    // The tray carries its own zoom row; CSS shows it only on a narrow plinth (owner, 16 Dec 2026).
    expect(host.querySelector('.viewer-ctrl-tray__zoom')).not.toBeNull()
  })

  it('respects aria-disabled rotate and pan bounds and displays the polar limit label', () => {
    const props = makeProps(
      {},
      {
        moveOpen: true,
        canRotateUp: false,
        canRotateDown: true,
        canPanLeft: false,
        canPanRight: true,
        canPanUp: false,
        canPanDown: true,
      },
    )
    renderControls(props)

    const rotateUp = buttonByLabel('Rotate up')
    const panLeft = buttonByLabel('Pan left')
    const panUp = buttonByLabel('Pan up')
    expect(rotateUp.getAttribute('aria-disabled')).toBe('true')
    expect(panLeft.getAttribute('aria-disabled')).toBe('true')
    expect(panUp.getAttribute('aria-disabled')).toBe('true')
    expect(host.querySelector('.viewer-ctrl-pad__limit')?.textContent).toBe('Top limit reached')

    click(rotateUp)
    click(panLeft)
    click(panUp)
    expect(props.inspection?.onRotate).not.toHaveBeenCalled()
    expect(props.inspection?.onPan).not.toHaveBeenCalled()
  })

  it('repeats rotate steps while holding pointerdown and stops on pointerup', () => {
    vi.useFakeTimers()
    try {
      const props = makeProps({}, { moveOpen: true })
      renderControls(props)

      const rotateRight = buttonByLabel('Rotate right')
      act(() => {
        rotateRight.dispatchEvent(
          new MouseEvent('pointerdown', { bubbles: true, button: 0 }) as unknown as PointerEvent,
        )
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(1)

      act(() => {
        vi.advanceTimersByTime(260 + 90 * 3)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(5)

      act(() => {
        rotateRight.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
        vi.advanceTimersByTime(500)
      })
      expect(props.inspection?.onRotate).toHaveBeenCalledTimes(5)
    } finally {
      vi.useRealTimers()
    }
  })
})
