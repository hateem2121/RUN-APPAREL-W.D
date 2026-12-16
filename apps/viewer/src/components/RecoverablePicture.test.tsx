import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { RecoverablePicture } from './RecoverablePicture'

it('tries one distinct small alternative, then removes the broken image and permits explicit retry', () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const asset = (url: string) => ({
    url,
    mimeType: 'image/webp',
    alt: 'Jersey in blue',
    width: 100,
    height: 100,
  })
  act(() =>
    root.render(
      <RecoverablePicture
        pictures={[asset('/screen.webp'), asset('/poster.webp')]}
        description="Jersey"
        className="stage__picture"
      />,
    ),
  )
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/screen.webp')
  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp')
  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
  expect(host.querySelector('img')).toBeNull()
  expect(host.querySelector('[role="status"]')?.textContent).toContain('could not load')
  act(() => host.querySelector('button')?.click())
  const retryBtn = host.querySelector('button') as HTMLButtonElement | null
  expect(retryBtn?.disabled).toBe(true)
  expect(retryBtn?.textContent).toBe('TRYING PICTURE…')
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/screen.webp')
  expect(host.querySelector('img')?.hasAttribute('hidden')).toBe(true)

  // Candidate 1 fails: button stays disabled while trying candidate 2.
  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp')
  expect((host.querySelector('button') as HTMLButtonElement | null)?.disabled).toBe(true)

  // Candidate 2 loads: recovery overlay clears and loaded image is visible.
  act(() => host.querySelector('img')?.dispatchEvent(new Event('load')))
  expect(host.querySelector('button')).toBeNull()
  expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp')
  expect(host.querySelector('img')?.hasAttribute('hidden')).toBe(false)

  act(() => root.unmount())
  host.remove()
})

it('re-enables TRY PICTURE AGAIN when all retried candidates fail again', () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const asset = (url: string) => ({
    url,
    mimeType: 'image/webp',
    alt: 'Jersey in blue',
    width: 100,
    height: 100,
  })
  act(() =>
    root.render(
      <RecoverablePicture
        pictures={[asset('/screen.webp'), asset('/poster.webp')]}
        description="Jersey"
        className="stage__picture"
      />,
    ),
  )
  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))

  const retryBtn = host.querySelector('button') as HTMLButtonElement
  expect(retryBtn.disabled).toBe(false)
  expect(retryBtn.textContent).toBe('TRY PICTURE AGAIN')

  act(() => retryBtn.click())
  expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true)
  expect(host.querySelector('button')?.textContent).toBe('TRYING PICTURE…')

  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
  expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true)

  act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
  const resetBtn = host.querySelector('button') as HTMLButtonElement
  expect(resetBtn.disabled).toBe(false)
  expect(resetBtn.textContent).toBe('TRY PICTURE AGAIN')
  expect(host.querySelector('img')).toBeNull()

  act(() => root.unmount())
  host.remove()
})

describe('duplicate picture sources', () => {
  it('does not repeat the same failed URL automatically', () => {
    const host = document.createElement('div')
    const root = createRoot(host)
    const asset = { url: '/same.webp', mimeType: 'image/webp', alt: '', width: 10, height: 10 }
    act(() =>
      root.render(
        <RecoverablePicture
          pictures={[asset, asset]}
          description="Jersey"
          className="stage__picture"
        />,
      ),
    )
    act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
    expect(host.querySelector('img')).toBeNull()
    act(() => root.unmount())
  })
})
