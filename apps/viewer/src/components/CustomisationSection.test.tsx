import type { ViewerApiSuccess } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { CustomisationSection } from './CustomisationSection'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ENGLISH_INTRO = '<div class="payload-richtext"><p>Custom made from 50 pieces.</p></div>'
const RUSSIAN_INTRO = '<div class="payload-richtext"><p>Пошив под заказ от 50 штук.</p></div>'
const ENGLISH_STEPS = [
  { number: 1, title: 'START WHERE YOU ARE', body: 'Bring a tech pack or sketch.' },
  { number: 2, title: 'LOCK THE SPECIFICATION', body: 'We fix the fabric and fit.' },
]
const RUSSIAN_STEPS = [
  { number: 1, title: 'С ЧЕГО НАЧАТЬ', body: 'Принесите техпак или эскиз.' },
  { number: 2, title: 'ФИКСИРУЕМ СПЕЦИФИКАЦИЮ', body: 'Фиксируем ткань и посадку.' },
]

const makeData = (product: Partial<ViewerApiSuccess['product']>): ViewerApiSuccess =>
  ({
    product: {
      customisationIntroHtml: ENGLISH_INTRO,
      customisationSteps: ENGLISH_STEPS,
      ...product,
    },
  }) as ViewerApiSuccess

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  window.history.replaceState({}, '', '/products/rxps/wine')
  registerRussian(null)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  window.history.replaceState({}, '', '/')
  registerRussian(null)
})

describe('CustomisationSection', () => {
  it('renders English intro and steps on English routes without lang="en" wrappers', () => {
    act(() => root.render(<CustomisationSection data={makeData({})} />))
    expect(host.textContent).toContain('Custom made from 50 pieces.')
    expect(host.textContent).toContain('START WHERE YOU ARE')
    expect(host.querySelector('[lang="en"]')).toBeNull()
  })

  it('renders projected Russian intro and steps on /ru routes without lang="en"', () => {
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    registerRussian(RU_PACK)
    act(() =>
      root.render(
        <CustomisationSection
          data={makeData({
            customisationIntroHtmlRu: RUSSIAN_INTRO,
            customisationStepsRu: RUSSIAN_STEPS,
          })}
        />,
      ),
    )
    expect(host.textContent).toContain('Пошив под заказ от 50 штук.')
    expect(host.textContent).toContain('С ЧЕГО НАЧАТЬ')
    expect(host.textContent).not.toContain('Custom made from 50 pieces.')
    expect(host.querySelector('[lang="en"]')).toBeNull()
  })

  it('tags unmatched English fallback intro and steps with lang="en" on /ru routes', () => {
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    registerRussian(RU_PACK)
    act(() => root.render(<CustomisationSection data={makeData({})} />))

    const introEl = host.querySelector('.customise__intro')
    expect(introEl?.getAttribute('lang')).toBe('en')
    expect(introEl?.textContent).toContain('Custom made from 50 pieces.')

    const stepWrappers = [...host.querySelectorAll('.step > div')]
    expect(stepWrappers).toHaveLength(2)
    for (const el of stepWrappers) expect(el.getAttribute('lang')).toBe('en')
  })
})
