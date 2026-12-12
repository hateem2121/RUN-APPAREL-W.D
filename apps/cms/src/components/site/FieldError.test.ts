import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FieldError } from './FieldError'

describe('FieldError', () => {
  it('mounts an empty visual paragraph (hidden) and an always-mounted non-hidden alert live region', () => {
    const html = renderToStaticMarkup(
      createElement(FieldError, { id: 'template-name-error', message: undefined }),
    )
    expect(html).toContain('<p class="inquiry-form__error" id="template-name-error" hidden=""></p>')
    expect(html).toContain(
      '<span class="visually-hidden" role="alert" data-field-error-live="template-name-error"></span>',
    )
    // Visual paragraph must never carry live-region attributes (prevents duplicate announcements).
    expect(html).not.toMatch(/<p[^>]+(?:role|aria-live)=/)
  })

  it('renders the visible message and speaks it via role="alert" when assertive', () => {
    const html = renderToStaticMarkup(
      createElement(FieldError, {
        id: 'application-cv-error',
        message: 'CV must be a PDF.',
        politeness: 'assertive',
      }),
    )
    expect(html).toContain(
      '<p class="inquiry-form__error" id="application-cv-error">CV must be a PDF.</p>',
    )
    expect(html).toContain(
      '<span class="visually-hidden" role="alert" data-field-error-live="application-cv-error">CV must be a PDF.</span>',
    )
  })

  it('supports polite role="status" with decoupled announced text for debounced calculators', () => {
    const html = renderToStaticMarkup(
      createElement(FieldError, {
        id: 'gsm-error',
        message: 'Enter a number above 0.',
        announced: '',
        politeness: 'polite',
      }),
    )
    expect(html).toContain(
      '<p class="inquiry-form__error" id="gsm-error">Enter a number above 0.</p>',
    )
    expect(html).toContain(
      '<span class="visually-hidden" role="status" data-field-error-live="gsm-error"></span>',
    )
  })

  it('forwards custom className to the visual paragraph without altering the live region', () => {
    const html = renderToStaticMarkup(
      createElement(FieldError, {
        id: 'inquiry-files-error',
        message: 'Too many files.',
        className: 'form-notice form-notice--bad',
      }),
    )
    expect(html).toContain(
      '<p class="form-notice form-notice--bad" id="inquiry-files-error">Too many files.</p>',
    )
    expect(html).toContain(
      '<span class="visually-hidden" role="alert" data-field-error-live="inquiry-files-error">Too many files.</span>',
    )
  })
})
