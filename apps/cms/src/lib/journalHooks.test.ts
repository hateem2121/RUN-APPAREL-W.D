import { ValidationError } from 'payload'
import { describe, expect, it, vi } from 'vitest'
import {
  checkedByRequired,
  clientPermissionRequired,
  consentRecorded,
  linkedinUrl,
  relatedPagesRequired,
  lockPublishedSlug,
  markFirstPublished,
  requireShareImageSize,
  validSlug,
} from './journalHooks'

/**
 * The rules a Journal post (and a case study) is saved under (PLAN.md E7, E10).
 *
 * Each hook is called the way Payload calls it, with a stand-in `req`, so what is tested is the
 * decision, not Payload. What would have to break in production for these to fail: a published
 * post's address changing under the links already shared, a share picture too small for
 * LinkedIn's preview, or a quote shown without the client's permission.
 */

type Doc = Record<string, unknown>
const args = (over: {
  data?: Doc
  originalDoc?: Doc
  operation?: 'create' | 'update'
  find?: (id: unknown) => Promise<Doc>
}) =>
  ({
    data: over.data ?? {},
    originalDoc: over.originalDoc,
    operation: over.operation ?? 'update',
    collection: { slug: 'journal-posts' },
    context: {},
    req: {
      payload: {
        findByID: vi.fn(async ({ id }: { id: unknown }) =>
          over.find ? over.find(id) : { id, width: 1200, height: 630 },
        ),
      },
    },
  }) as never

describe('a published post keeps its address', () => {
  const published = { slug: 'made-properly', _status: 'published' }

  it('refuses a new slug on a post that is published', async () => {
    await expect(
      lockPublishedSlug(args({ data: { slug: 'made-well' }, originalDoc: published })),
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it('refuses it too on a post published once and since drafted again', async () => {
    // Payload hands a draft-over-published save the latest DRAFT as originalDoc, so the
    // status alone would let a renamed draft through and then publish it under a new address.
    await expect(
      lockPublishedSlug(
        args({
          data: { slug: 'made-well', _status: 'published' },
          originalDoc: {
            slug: 'made-properly',
            _status: 'draft',
            firstPublishedAt: '2026-10-07T08:00:00.000Z',
          },
        }),
      ),
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it('lets a never-published draft change its slug, and a published post save other edits', async () => {
    const draft = { slug: 'made-properly', _status: 'draft' }
    expect(
      await lockPublishedSlug(args({ data: { slug: 'made-well' }, originalDoc: draft })),
    ).toEqual({ slug: 'made-well' })
    expect(
      await lockPublishedSlug(args({ data: { title: 'New title' }, originalDoc: published })),
    ).toEqual({ title: 'New title' })
    expect(
      await lockPublishedSlug(
        args({ data: { slug: 'made-properly', title: 'x' }, originalDoc: published }),
      ),
    ).toEqual({ slug: 'made-properly', title: 'x' })
  })

  it('a create is never locked', async () => {
    expect(await lockPublishedSlug(args({ data: { slug: 'a' }, operation: 'create' }))).toEqual({
      slug: 'a',
    })
  })
})

describe('the first publication is remembered', () => {
  const at = new Date('2026-10-07T08:00:00.000Z')

  it('is stamped when a post is first published, and never moved after', () => {
    const first = markFirstPublished({
      data: { _status: 'published' },
      originalDoc: { _status: 'draft' },
      now: at,
    } as never)
    expect(first.firstPublishedAt).toBe('2026-10-07T08:00:00.000Z')

    const later = markFirstPublished({
      data: { _status: 'published', firstPublishedAt: '2099-01-01T00:00:00.000Z' },
      originalDoc: { firstPublishedAt: '2026-10-01T00:00:00.000Z' },
      now: at,
    } as never)
    expect(later.firstPublishedAt).toBe('2026-10-01T00:00:00.000Z')
  })

  it('is not stamped by a draft save', () => {
    const draft = markFirstPublished({
      data: { _status: 'draft' },
      originalDoc: undefined,
      now: at,
    } as never)
    // NULL, written out: left undefined, the column's own default (Payload gives every date
    // column `strftime('now')`, read in `generate:db-schema`) would stamp a draft as published
    // and lock its address before it was ever live.
    expect(draft.firstPublishedAt).toBeNull()
  })
})

describe('the share picture is large enough for a link preview (T8: at least 1200 × 630)', () => {
  it('accepts 1200 × 630 and larger', async () => {
    const data = { shareImage: 7 }
    expect(await requireShareImageSize(args({ data }))).toBe(data)
  })

  it('refuses a picture under either measure, naming its size', async () => {
    for (const size of [
      { width: 1199, height: 630 },
      { width: 1200, height: 629 },
    ]) {
      const call = requireShareImageSize(
        args({ data: { shareImage: 7 }, find: async () => ({ id: 7, ...size }) }),
      )
      await expect(call).rejects.toBeInstanceOf(ValidationError)
      await expect(call).rejects.toMatchObject({
        data: { errors: [expect.objectContaining({ path: 'shareImage' })] },
      })
    }
  })

  it('refuses a file with no measured size (not a picture, or not read)', async () => {
    await expect(
      requireShareImageSize(args({ data: { shareImage: 7 }, find: async () => ({ id: 7 }) })),
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it('reads the picture from a populated value too, and checks nothing when none is set', async () => {
    const find = vi.fn(async () => ({ width: 2400, height: 1260 }))
    await requireShareImageSize(args({ data: { shareImage: { id: 9 } }, find }))
    expect(find).toHaveBeenCalledWith(9)
    const none = { title: 'x' }
    expect(await requireShareImageSize(args({ data: none }))).toBe(none)
  })

  it('checks the picture already on the post when the save does not name one', async () => {
    const find = vi.fn(async () => ({ width: 600, height: 315 }))
    await expect(
      requireShareImageSize(
        args({ data: { _status: 'published' }, originalDoc: { shareImage: 4 }, find }),
      ),
    ).rejects.toBeInstanceOf(ValidationError)
    expect(find).toHaveBeenCalledWith(4)
  })
})

describe('the AI-help line names the person who checked it (T14)', () => {
  it('is required only when the post was drafted with AI help', () => {
    // The checker is an author row (2026-10-07): an id, or the populated row.
    expect(checkedByRequired(null, { aiAssisted: true })).toEqual(expect.any(String))
    expect(checkedByRequired(undefined, { aiAssisted: true })).toEqual(expect.any(String))
    expect(checkedByRequired(3, { aiAssisted: true })).toBe(true)
    expect(checkedByRequired({ id: 3 }, { aiAssisted: true })).toBe(true)
    // A typed name is not an author: refused, so no unconsented name reaches the page.
    expect(checkedByRequired('A. Writer', { aiAssisted: true })).toEqual(expect.any(String))
    expect(checkedByRequired(null, { aiAssisted: false })).toBe(true)
    expect(checkedByRequired(undefined, {})).toBe(true)
  })
})

describe('the field rules', () => {
  it('Read more holds at least one buyer guide and one buyer page (D7)', () => {
    const guide = '/guides/minimum-order-and-samples'
    const buyer = '/custom-teamwear-manufacturer'
    expect(relatedPagesRequired([guide, buyer])).toBe(true)
    expect(relatedPagesRequired([guide])).toEqual(expect.any(String))
    expect(relatedPagesRequired([buyer])).toEqual(expect.any(String))
    expect(relatedPagesRequired([guide, '/journal'])).toEqual(expect.any(String))
    expect(relatedPagesRequired(null)).toEqual(expect.any(String))
  })

  it('an author is saved only with consent recorded (G19)', () => {
    expect(consentRecorded(true)).toBe(true)
    expect(consentRecorded(false)).toEqual(expect.any(String))
    expect(consentRecorded(undefined)).toEqual(expect.any(String))
  })

  it('an author’s link is a LinkedIn page or nothing', () => {
    expect(linkedinUrl('https://www.linkedin.com/in/someone')).toBe(true)
    expect(linkedinUrl('')).toBe(true)
    expect(linkedinUrl(undefined)).toBe(true)
    for (const bad of [
      'http://www.linkedin.com/in/someone',
      'https://linkedin.com.evil.example/in/x',
      'https://evil.example/https://www.linkedin.com/',
      'javascript:alert(1)',
    ]) {
      expect(linkedinUrl(bad), bad).toEqual(expect.any(String))
    }
  })

  it('a case study names its client or quotes them only with their permission (E7)', () => {
    expect(clientPermissionRequired(false, { clientDescription: 'a club in the UK' })).toBe(true)
    expect(clientPermissionRequired(false, { clientNamed: true, clientName: 'A Club' })).toEqual(
      expect.any(String),
    )
    expect(clientPermissionRequired(false, { clientQuote: 'Great kit.' })).toEqual(
      expect.any(String),
    )
    expect(clientPermissionRequired(true, { clientNamed: true, clientName: 'A Club' })).toBe(true)
    // A name typed but not switched on is not shown, so it needs no permission yet.
    expect(clientPermissionRequired(false, { clientNamed: false, clientName: 'A Club' })).toBe(true)
  })
})

describe('a slug is lowercase words joined by single hyphens, up to 80 characters', () => {
  it('accepts and refuses the right shapes', () => {
    expect(validSlug('made-properly')).toBe(true)
    expect(validSlug('b2-sample-room')).toBe(true)
    for (const bad of ['Made-Properly', 'made--properly', '-made', 'made-', 'made properly', '']) {
      expect(validSlug(bad), bad).toEqual(expect.any(String))
    }
    expect(validSlug('a'.repeat(81))).toEqual(expect.any(String))
    expect(validSlug(null)).toEqual(expect.any(String))
  })
})
