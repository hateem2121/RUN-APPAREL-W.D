import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { RecoverablePicture } from './RecoverablePicture'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * A screen reader announces a CHANGE inside a status region it already knows (WCAG 4.1.3, technique
 * ARIA22). Until 30 Dec 2026 the region was drawn with its words in it, and a second failure changed nothing.
 */
let host: HTMLElement
let root: Root
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  const picture = { url: '/poster.webp', alt: '', width: 4, height: 5 }
  act(() =>
    root.render(
      <RecoverablePicture
        pictures={[picture as never]}
        description="A tee"
        className="stage__picture"
      />,
    ),
  )
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const status = () => host.querySelector('[role="status"]')
const fail = () => act(() => void host.querySelector('img')?.dispatchEvent(new Event('error')))

it('has an empty status region before anything fails, and fills that same one', () => {
  const region = status()
  expect(region?.textContent).toBe('')
  fail()
  expect(status()).toBe(region)
  expect(region?.textContent).toBe('The picture could not load.')
})

it('empties it on a retry, so a second failure is announced again', () => {
  fail()
  act(() => host.querySelector('button')?.click())
  expect(status()?.textContent).toBe('')
  fail()
  expect(status()?.textContent).toBe('The picture could not load.')
})
