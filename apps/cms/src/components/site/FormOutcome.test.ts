import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const usePathnameMock = vi.hoisted(() => vi.fn(() => '/contact'))
const trackerEventMock = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  usePathname: usePathnameMock,
}))

vi.mock('@run-apparel/shared', async () => {
  const actual = await vi.importActual<typeof import('@run-apparel/shared')>('@run-apparel/shared')
  return {
    ...actual,
    trackerEvent: trackerEventMock,
  }
})

import { SEND_ANOTHER_APPLICATION } from '../../lib/careersForm'
import { SEND_ANOTHER_APPLICATION_RU } from '../../lib/careersForm.ru'
import { ApplicationProblem, ApplicationReceived } from './ApplicationOutcome'
import { resetOutcomeForm, setupArrival } from './FormOutcome'
import { InquiryProblem } from './InquiryOutcome'

function makeMockWindow(pathname: string) {
  const listeners = new Map<string, Set<EventListener>>()
  const replaceState = vi.fn()
  const addEventListener = vi.fn((type: string, listener: EventListener) => {
    const set = listeners.get(type) ?? new Set<EventListener>()
    set.add(listener)
    listeners.set(type, set)
  })
  const removeEventListener = vi.fn((type: string, listener: EventListener) => {
    listeners.get(type)?.delete(listener)
  })
  const fire = (type: string) => {
    for (const listener of [...(listeners.get(type) ?? [])]) {
      listener(new Event(type))
    }
  }
  return {
    win: {
      history: { replaceState } as unknown as History,
      location: { pathname } as unknown as Location,
      addEventListener: addEventListener as unknown as Window['addEventListener'],
      removeEventListener: removeEventListener as unknown as Window['removeEventListener'],
    },
    replaceState,
    addEventListener,
    removeEventListener,
    fire,
  }
}

beforeEach(() => {
  usePathnameMock.mockReset().mockReturnValue('/contact')
  trackerEventMock.mockReset()
})

describe('setupArrival', () => {
  it('focuses the target and fires trackerEvent immediately once per tracked ref before load', () => {
    const target = { focus: vi.fn() }
    const tracked = { current: false }
    const { win, replaceState, addEventListener, fire } = makeMockWindow('/careers')

    const cleanup1 = setupArrival(target, 'apply', 'job_application_sent', tracked, win, {
      readyState: 'interactive',
    })
    expect(target.focus).toHaveBeenCalledTimes(1)
    expect(trackerEventMock).toHaveBeenCalledTimes(1)
    expect(trackerEventMock).toHaveBeenCalledWith(win, 'job_application_sent')
    expect(replaceState).not.toHaveBeenCalled()
    expect(addEventListener).toHaveBeenCalledWith('load', expect.any(Function), { once: true })

    // Re-running with the same ref (e.g. React StrictMode double effect) must not fire twice.
    cleanup1?.()
    setupArrival(target, 'apply', 'job_application_sent', tracked, win, {
      readyState: 'interactive',
    })
    expect(trackerEventMock).toHaveBeenCalledTimes(1)

    // Load tidies the URL to the careers anchor without firing trackerEvent again.
    fire('load')
    expect(replaceState).toHaveBeenCalledTimes(1)
    expect(replaceState).toHaveBeenCalledWith(null, '', '/careers#apply')
    expect(trackerEventMock).toHaveBeenCalledTimes(1)
  })

  it('tidies the URL immediately when document.readyState is already complete', () => {
    const target = { focus: vi.fn() }
    const tracked = { current: false }
    const { win, replaceState, addEventListener } = makeMockWindow('/contact')

    const cleanup = setupArrival(target, 'inquiry', 'inquiry_sent', tracked, win, {
      readyState: 'complete',
    })
    expect(cleanup).toBeUndefined()
    expect(addEventListener).not.toHaveBeenCalled()
    expect(replaceState).toHaveBeenCalledWith(null, '', '/contact#inquiry')
    expect(trackerEventMock).toHaveBeenCalledTimes(1)
    expect(trackerEventMock).toHaveBeenCalledWith(win, 'inquiry_sent')
  })

  it('skips trackerEvent when keyEvent is omitted and removes the load listener on cleanup', () => {
    const target = { focus: vi.fn() }
    const tracked = { current: false }
    const { win, replaceState, removeEventListener, fire } = makeMockWindow('/contact')

    const cleanup = setupArrival(target, 'inquiry', undefined, tracked, win, {
      readyState: 'loading',
    })
    expect(trackerEventMock).not.toHaveBeenCalled()
    cleanup?.()
    expect(removeEventListener).toHaveBeenCalledWith('load', expect.any(Function))
    fire('load')
    expect(replaceState).not.toHaveBeenCalled()
  })
})

describe('resetOutcomeForm', () => {
  it('resets inquiry-form, dispatches inquiry-reset, hides panel, and focuses [name="name"]', () => {
    const nameInput = { focus: vi.fn() }
    const fallbackInput = { focus: vi.fn() }
    const dispatched: string[] = []
    const form = {
      hidden: true,
      reset: vi.fn(),
      dispatchEvent: vi.fn((event: Event) => {
        dispatched.push(event.type)
        return true
      }),
      querySelector: vi.fn((selector: string) =>
        selector === '[name="name"]' ? nameInput : fallbackInput,
      ),
    }
    const event = { preventDefault: vi.fn() }
    const onReset = vi.fn()

    const handled = resetOutcomeForm(
      event,
      {
        formId: 'inquiry-form',
        resetEventName: 'inquiry-reset',
        focusSelector: '[name="name"]',
        onReset,
      },
      { getElementById: (id) => (id === 'inquiry-form' ? (form as unknown as HTMLElement) : null) },
    )

    expect(handled).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(form.reset).toHaveBeenCalledTimes(1)
    expect(form.hidden).toBe(false)
    expect(dispatched).toEqual(['inquiry-reset'])
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(nameInput.focus).toHaveBeenCalledTimes(1)
    expect(fallbackInput.focus).not.toHaveBeenCalled()
  })

  it('resets application-form without dispatching a custom event and focuses first visible input', () => {
    const firstInput = { focus: vi.fn() }
    const form = {
      hidden: true,
      reset: vi.fn(),
      dispatchEvent: vi.fn(),
      querySelector: vi.fn(() => firstInput),
    }
    const event = { preventDefault: vi.fn() }
    const onReset = vi.fn()

    const handled = resetOutcomeForm(
      event,
      {
        formId: 'application-form',
        onReset,
      },
      {
        getElementById: (id) =>
          id === 'application-form' ? (form as unknown as HTMLElement) : null,
      },
    )

    expect(handled).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(form.reset).toHaveBeenCalledTimes(1)
    expect(form.hidden).toBe(false)
    expect(form.dispatchEvent).not.toHaveBeenCalled()
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(firstInput.focus).toHaveBeenCalledTimes(1)
  })

  it('leaves default link navigation intact when the target form is not in the DOM', () => {
    const event = { preventDefault: vi.fn() }
    const onReset = vi.fn()

    const handled = resetOutcomeForm(
      event,
      { formId: 'missing-form', resetEventName: 'inquiry-reset', onReset },
      { getElementById: () => null },
    )

    expect(handled).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(onReset).not.toHaveBeenCalled()
  })
})

describe('outcome panel markup', () => {
  it('renders ApplicationReceived with careers anchor and labels in EN and RU', () => {
    usePathnameMock.mockReturnValue('/careers')
    const enHtml = renderToStaticMarkup(
      createElement(ApplicationReceived, { thanks: 'We received your application.' }),
    )
    expect(enHtml).toContain('id="application-done"')
    expect(enHtml).toContain('aria-labelledby="application-done-title"')
    expect(enHtml).toContain('href="/careers#apply"')
    expect(enHtml).toContain(SEND_ANOTHER_APPLICATION)

    usePathnameMock.mockReturnValue('/ru/careers')
    const ruHtml = renderToStaticMarkup(
      createElement(ApplicationReceived, { thanks: 'Мы получили ваш отклик.' }),
    )
    expect(ruHtml).toContain('href="/ru/careers#apply"')
    expect(ruHtml).toContain(SEND_ANOTHER_APPLICATION_RU)
  })

  it('renders InquiryProblem and ApplicationProblem as focusable alerts with expected ids', () => {
    const inquiryHtml = renderToStaticMarkup(
      createElement(InquiryProblem, null, 'Please try again.'),
    )
    expect(inquiryHtml).toContain('id="inquiry-problem"')
    expect(inquiryHtml).toContain('role="alert"')
    expect(inquiryHtml).toContain('tabindex="-1"')
    expect(inquiryHtml).toContain('Please try again.')

    const appHtml = renderToStaticMarkup(
      createElement(ApplicationProblem, null, 'Too many attempts.'),
    )
    expect(appHtml).toContain('id="application-problem"')
    expect(appHtml).toContain('role="alert"')
    expect(appHtml).toContain('tabindex="-1"')
    expect(appHtml).toContain('Too many attempts.')
  })
})
