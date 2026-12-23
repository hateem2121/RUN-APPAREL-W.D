import type { SpecGroup, ViewerProduct } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { SPEC_NOTES_NAME, SpecGroups } from './SpecGroups'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The garment's facts as four matching groups (polish D10). Built from the CMS's `specs`, with
 * the glossary's notes, or from the plain fields when an answer cached before that field has
 * none. The features are one to a line, as a list (visual audit VA-59).
 */

const FIELDS = {
  fabricComposition: '88% Nylon / 12% Spandex',
  gsm: '160–220 GSM',
  garmentFit: 'Race fit',
  performanceFeatures: [
    'Eco poly stretch',
    'Engineered seam placement',
    'Digital sublimation print',
  ],
}

const SPECS: SpecGroup[] = [
  {
    key: 'fabric',
    heading: 'Fabric',
    items: [
      { text: '88% Nylon', note: 'Smooth, tough and light.' },
      { text: '12% Spandex', note: 'The stretch in the fabric.' },
    ],
  },
  { key: 'weight', heading: 'Weight', items: [{ text: '160–220 GSM', note: 'Mid-weight.' }] },
  { key: 'fit', heading: 'Fit', items: [{ text: 'Race fit', note: null }] },
  {
    key: 'performance',
    heading: 'Performance',
    items: [
      { text: 'Eco poly stretch', note: 'A stretchy polyester knit.' },
      { text: 'Engineered seam placement', note: null },
      { text: 'Digital sublimation print', note: 'Dyed in, so it will not peel.' },
    ],
  },
]

const product = (o: Partial<ViewerProduct> = {}) =>
  ({ ...FIELDS, ...o }) as unknown as ViewerProduct

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const mount = (p: ViewerProduct, placement: 'corners' | 'list' = 'list') =>
  act(() => root.render(<SpecGroups product={p} placement={placement} />))

const groupWords = () =>
  [...host.querySelectorAll('.spec-group')].map((group) => [
    group.querySelector('dt')?.textContent,
    [...group.querySelectorAll('li')].map(
      (li) => li.querySelector('.spec-item__text')?.textContent,
    ),
  ])

describe('the four groups', () => {
  it('are drawn in corner order, each heading over its own list of bullets', () => {
    mount(product({ specs: SPECS }))
    expect(groupWords()).toEqual([
      ['Fabric', ['88% Nylon', '12% Spandex']],
      ['Weight', ['160–220 GSM']],
      ['Fit', ['Race fit']],
      [
        'Performance',
        ['Eco poly stretch', 'Engineered seam placement', 'Digital sublimation print'],
      ],
    ])
    for (const list of host.querySelectorAll('ul')) expect(list.getAttribute('role')).toBe('list')
  })

  it('carry the placement the page asked for, the list in the frame that sizes its columns', () => {
    mount(product({ specs: SPECS }), 'corners')
    expect(host.querySelector('dl')?.className).toBe('spec-groups spec-groups--corners')
    expect(host.querySelector('.spec-groups-frame')).toBeNull()
    mount(product({ specs: SPECS }), 'list')
    expect(host.querySelector('dl')?.className).toBe('spec-groups spec-groups--list')
    expect(host.querySelector('.spec-groups-frame > dl')).not.toBeNull()
  })

  it('leave out a group with nothing in it, and keep the others in their own corners', () => {
    mount(product({ specs: SPECS.filter((group) => group.key !== 'fit') }))
    expect(host.querySelector('.spec-group--fit')).toBeNull()
    expect(host.querySelector('.spec-group--performance')).not.toBeNull()
  })

  it('draw nothing at all for a garment with no facts', () => {
    mount(product({ fabricComposition: '', gsm: '', garmentFit: '', performanceFeatures: [] }))
    expect(host.innerHTML).toBe('')
  })
})

describe('a bullet with a note', () => {
  it('opens to its note: a closed <details> in the shared set, the words as its summary', () => {
    mount(product({ specs: SPECS }))
    const details = [...host.querySelectorAll('details')]
    expect(details).toHaveLength(5)
    for (const d of details) {
      expect(d.getAttribute('name')).toBe(SPEC_NOTES_NAME)
      expect(d.open).toBe(false)
    }
    const first = details[0]!
    expect(first.querySelector('summary')?.textContent).toBe('88% Nylon')
    expect(first.querySelector('.spec-item__note')?.textContent).toBe('Smooth, tough and light.')
  })

  it('keeps the note in the page while closed, where Find in page and a screen reader reach it', () => {
    mount(product({ specs: SPECS }))
    expect(host.textContent).toContain('Dyed in, so it will not peel.')
  })

  it('a bullet without a note is a plain line, with nothing to open', () => {
    mount(product({ specs: SPECS }))
    const fit = host.querySelector('.spec-group--fit li')!
    expect(fit.querySelector('details')).toBeNull()
    expect(fit.querySelector('.spec-item__row')?.textContent).toBe('Race fit')
  })
})

describe('an answer cached before the notes existed', () => {
  it('builds the same groups from the plain fields, with nothing to open', () => {
    mount(product())
    expect(groupWords()).toEqual([
      ['Fabric', ['88% Nylon', '12% Spandex']],
      ['Weight', ['160–220 GSM']],
      ['Fit', ['Race fit']],
      [
        'Performance',
        ['Eco poly stretch', 'Engineered seam placement', 'Digital sublimation print'],
      ],
    ])
    expect(host.querySelector('details')).toBeNull()
  })
})

describe('the features, one to a line (VA-59)', () => {
  it('are never joined with a slash', () => {
    mount(product())
    const performance = host.querySelector('.spec-group--performance dd')!
    expect(performance.textContent).not.toContain(' / ')
  })

  it('keep every row when two are worded alike', () => {
    mount(product({ performanceFeatures: ['Stretch', 'Stretch', 'Flex jersey panels'] }))
    const rows = [...host.querySelectorAll('.spec-group--performance li')].map(
      (li) => li.textContent,
    )
    expect(rows).toEqual(['Stretch', 'Stretch', 'Flex jersey panels'])
  })
})

function SpecGroupsHost({
  tick,
  specProduct,
  placement,
}: {
  tick: number
  specProduct: ViewerProduct
  placement: 'corners' | 'list'
}) {
  return (
    <div data-tick={tick}>
      <SpecGroups product={specProduct} placement={placement} />
    </div>
  )
}

describe('memoization', () => {
  it('skips re-rendering SpecGroups and running withKeys when product and placement are unchanged', () => {
    expect((SpecGroups as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'))

    const stableSpecs: SpecGroup[] = SPECS.map((group) => ({
      ...group,
      items: [...group.items],
    }))
    const itemMapSpies = stableSpecs.map((group) => vi.spyOn(group.items, 'map'))
    const specsGetter = vi.fn(() => stableSpecs)
    const stableProduct = product()
    Object.defineProperty(stableProduct, 'specs', {
      configurable: true,
      get: specsGetter,
    })

    act(() =>
      root.render(<SpecGroupsHost tick={1} specProduct={stableProduct} placement="corners" />),
    )
    expect(specsGetter).toHaveBeenCalledTimes(1)
    for (const spy of itemMapSpies) expect(spy).toHaveBeenCalledTimes(1)

    // Re-rendering the parent with the same `product` and `placement` skips `SpecGroups` and `withKeys`.
    act(() =>
      root.render(<SpecGroupsHost tick={2} specProduct={stableProduct} placement="corners" />),
    )
    expect(specsGetter).toHaveBeenCalledTimes(1)
    for (const spy of itemMapSpies) expect(spy).toHaveBeenCalledTimes(1)

    // Changing `placement` re-renders `SpecGroups`, but keeps the same `groups` reference so
    // `withKeys` stays memoized and does not re-map `group.items`.
    act(() => root.render(<SpecGroupsHost tick={3} specProduct={stableProduct} placement="list" />))
    expect(specsGetter).toHaveBeenCalledTimes(2)
    for (const spy of itemMapSpies) expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('Russian fabric composition translation on /ru routes', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/')
    registerRussian(null)
  })

  it('translates common fabric composition bullets into Russian without lang="en"', () => {
    window.history.replaceState({}, '', '/ru/products/r-prs/black')
    registerRussian(RU_PACK)
    mount(
      product({
        fabricComposition: '100% recycled polyester',
        specs: [
          {
            key: 'fabric',
            heading: 'Fabric',
            items: [{ text: '100% recycled polyester', note: null }],
          },
        ],
      }),
    )
    const item = host.querySelector('.spec-group--fabric .spec-item__text')
    expect(item?.textContent).toBe('100% переработанный полиэстер')
    expect(item?.getAttribute('lang')).toBeNull()
  })

  it('draws weight, fit and performance in Russian too', () => {
    window.history.replaceState({}, '', '/ru/products/rxps/wine')
    registerRussian(RU_PACK)
    mount(
      product({
        gsm: '160–220 GSM',
        garmentFit: 'Race fit',
        performanceFeatures: ['Moisture management', 'Glow in the dark'],
        specs: undefined,
      }),
    )
    const lines = [...host.querySelectorAll('.spec-item__text')].map((item) => [
      item.textContent,
      item.getAttribute('lang'),
    ])
    expect(lines).toContainEqual(['160–220\u00a0г/м²', null])
    expect(lines).toContainEqual(['Гоночная посадка', null])
    expect(lines).toContainEqual(['Отвод влаги', null])
    expect(lines).toContainEqual(['Glow in the dark', 'en'])
  })

  it('keeps unmatched fabric strings in English tagged with lang="en"', () => {
    window.history.replaceState({}, '', '/ru/products/r-prs/black')
    registerRussian(RU_PACK)
    mount(
      product({
        fabricComposition: '100% Unmapped Exotic Fiber',
        specs: [
          {
            key: 'fabric',
            heading: 'Fabric',
            items: [{ text: '100% Unmapped Exotic Fiber', note: null }],
          },
        ],
      }),
    )
    const item = host.querySelector('.spec-group--fabric .spec-item__text')
    expect(item?.textContent).toBe('100% Unmapped Exotic Fiber')
    expect(item?.getAttribute('lang')).toBe('en')
  })
})
