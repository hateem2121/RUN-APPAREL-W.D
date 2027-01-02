import { describe, expect, it } from 'vitest'
import { hasRichTextMediaReference } from './mediaReference.ts'

const upload = (value: unknown, relationTo = 'media') => ({ type: 'upload', relationTo, value })
const body = (...children: unknown[]) => ({ root: { type: 'root', children } })

describe('a picture inside rich text', () => {
  it('is found however deep it is, by its id or as a whole document', () => {
    expect(hasRichTextMediaReference(body({ type: 'list', children: [upload(7)] }), '7')).toBe(true)
    expect(hasRichTextMediaReference(body(upload({ id: 7 })), 7)).toBe(true)
  })

  it('is not another picture, another collection, or nothing', () => {
    expect(hasRichTextMediaReference(body(upload(8)), 7)).toBe(false)
    expect(hasRichTextMediaReference(body(upload(7, 'authors')), 7)).toBe(false)
    expect(hasRichTextMediaReference(null, 7)).toBe(false)
  })
})
