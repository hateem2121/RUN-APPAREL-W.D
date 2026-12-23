import type { AdminViewServerProps } from 'payload'
import { type ReactNode, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@payloadcms/ui', () => ({
  Gutter: ({ children }: { children: ReactNode }) => createElement('div', null, children),
}))

import { Dashboard } from './Dashboard'

/** The dashboard as one signed-in person sees it, with one upload being shrunk and no drafts. */
async function shownTo(role: 'admin' | 'editor') {
  const upload = { id: 7, filename: 'jersey.glb', status: 'processing' }
  const payload = {
    logger: { error: vi.fn() },
    count: async () => ({ totalDocs: 0 }),
    find: async ({ collection }: { collection: string }) =>
      collection === 'raw-uploads' ? { docs: [upload], totalDocs: 1 } : { docs: [], totalDocs: 0 },
  }
  const props = { payload, initPageResult: { req: { user: { role } } } }
  return renderToStaticMarkup(await Dashboard(props as unknown as AdminViewServerProps))
}

/**
 * `RawUploads.admin.hidden` closes the upload's own page to everyone but an admin, and Payload
 * answers it with a 404. Until 23 Dec 2026 the dashboard, an Editor's first screen, linked there.
 */
describe('an upload being processed', () => {
  it('links to its page for an admin, who can open it', async () => {
    expect(await shownTo('admin')).toContain(
      '<a href="/admin/collections/raw-uploads/7">jersey.glb</a>',
    )
  })

  it('shows an Editor its name, and no link to a page they cannot open', async () => {
    const html = await shownTo('editor')
    expect(html).toContain('jersey.glb')
    expect(html).not.toContain('/admin/collections/raw-uploads/')
  })
})
