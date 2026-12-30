import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => ({ refresh: vi.fn(), press: [] as (() => unknown)[] }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: page.refresh }) }))
vi.mock('@payloadcms/ui', () => ({
  Button: ({ children, onClick }: { children: ReactNode; onClick: () => unknown }) => {
    page.press.push(onClick)
    return createElement('span', null, children)
  },
  useAuth: () => ({ user: { role: 'admin' } }),
  useDocumentInfo: () => ({ id: 7 }),
  useFormFields: (pick: (state: unknown[]) => unknown) =>
    pick([{ requestStatus: { value: 'requested' }, email: { value: 'buyer@example.com' } }]),
}))

import { TemplateRequestDecision } from './TemplateRequestDecision'

afterEach(() => vi.unstubAllGlobals())

/** The server had already marked it "may have been sent"; the page went on saying "Waiting" (30 Dec 2026). */
it('reads the request again after a send nobody confirmed, not only after a good one', async () => {
  vi.stubGlobal('window', { confirm: () => true })
  vi.stubGlobal('fetch', async () =>
    Response.json({ ok: false, error: 'No answer.' }, { status: 504 }),
  )
  renderToStaticMarkup(createElement(TemplateRequestDecision as never))
  await page.press[0]?.()
  expect(page.refresh).toHaveBeenCalledTimes(1)
})
