import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StageControls } from './StageControls'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function makeProps(overrides: Partial<Parameters<typeof StageControls>[0]> = {}) {
  return {
    activeView: 'front' as const,
    onSelect: vi.fn(),
    disabled: false,
    showCameras: true,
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

const labels = () =>
  [...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent)

describe('StageControls', () => {
  // Owner, 17 Dec 2026 (theme B): FRONT, BACK, SIDE and HD IMAGE only; the step buttons are gone.
  it('renders the three views and HD image, and no step buttons', () => {
    renderControls(makeProps())
    expect(labels()).toEqual(['front', 'back', 'side', 'HD image'])
    expect(host.querySelector('button[aria-pressed="true"]')?.textContent).toBe('front')
    expect(host.querySelector('#stage-move-tray')).toBeNull()
  })

  it('selects a view on click and disables the views during the download', () => {
    const props = makeProps()
    renderControls(props)
    act(() => {
      host.querySelectorAll<HTMLButtonElement>('.stage__views button')[1]?.click()
    })
    expect(props.onSelect).toHaveBeenCalledWith('back')

    renderControls(makeProps({ disabled: true }))
    const views = [...host.querySelectorAll<HTMLButtonElement>('.stage__views button')]
    expect(views.map((b) => b.disabled)).toEqual([true, true, true])
  })

  it('keeps HD image alone when there is no camera to point (poster branch)', () => {
    renderControls(makeProps({ showCameras: false }))
    expect(labels()).toEqual(['HD image'])
    renderControls(makeProps({ showCameras: false, extra: null }))
    expect(host.querySelector('.stage__controls')).toBeNull()
  })
})
