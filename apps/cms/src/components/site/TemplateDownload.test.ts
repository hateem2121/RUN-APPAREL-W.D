import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SENDING_LABEL } from '../../lib/inquiryForm'
import { SENDING_LABEL_RU } from '../../lib/inquiryForm.ru'
import { TEMPLATE_FORM_WORDS } from '../../lib/templateDownload'
import { TEMPLATE_FORM_WORDS_RU } from '../../lib/templateDownload.ru'

const usePathnameMock = vi.hoisted(() => vi.fn(() => '/guides/tech-pack-template'))
vi.mock('next/navigation', () => ({ usePathname: usePathnameMock }))

import { TemplateDownload, templateSubmitLabel } from './TemplateDownload'

beforeEach(() => {
  usePathnameMock.mockReset().mockReturnValue('/guides/tech-pack-template')
})

describe('TemplateDownload busy button text and status live region', () => {
  it('returns Sending… (EN) and Отправляем… (RU) while busy, and the request label when idle', () => {
    expect(templateSubmitLabel(false, 'en')).toBe(TEMPLATE_FORM_WORDS.button)
    expect(templateSubmitLabel(true, 'en')).toBe(SENDING_LABEL)
    expect(templateSubmitLabel(true, 'en')).toBe('Sending…')

    expect(templateSubmitLabel(false, 'ru')).toBe(TEMPLATE_FORM_WORDS_RU.button)
    expect(templateSubmitLabel(true, 'ru')).toBe(SENDING_LABEL_RU)
    expect(templateSubmitLabel(true, 'ru')).toBe('Отправляем…')
  })

  it('renders the idle submit button with aria-busy="false" and a status live region in EN and RU', () => {
    const enHtml = renderToStaticMarkup(
      createElement(TemplateDownload, { notice: null, template: 'tech-pack' }),
    )
    expect(enHtml).toContain(
      `<button class="btn btn--primary" type="submit" aria-busy="false">${TEMPLATE_FORM_WORDS.button}</button>`,
    )
    expect(enHtml).toContain('<div class="template-download__status" role="status"></div>')

    usePathnameMock.mockReturnValue('/ru/guides/tech-pack-template')
    const ruHtml = renderToStaticMarkup(
      createElement(TemplateDownload, { notice: null, template: 'tech-pack' }),
    )
    expect(ruHtml).toContain(
      `<button class="btn btn--primary" type="submit" aria-busy="false">${TEMPLATE_FORM_WORDS_RU.button}</button>`,
    )
    expect(ruHtml).toContain('<div class="template-download__status" role="status"></div>')
  })
})
