import { describe, expect, it } from 'vitest'
import {
  MEDIA_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES,
  MEDIA_HAS_MANY_CONTENT_FIELDS,
  MEDIA_REFERENCE_PATHS,
  collectRichTextMediaIds,
  extractMediaId,
  hasRichTextMediaReference,
  matchesMediaId,
} from './mediaReferences.ts'

describe('canonical media reference registries', () => {
  it('lists all six product media reference paths', () => {
    expect(MEDIA_REFERENCE_PATHS).toEqual([
      'glbAsset',
      'posterFallback',
      'colourways.posterPreview',
      'colourways.glbAsset',
      'colourways.renderImage',
      'colourways.renderScreen',
    ])
  })

  it('lists content collection direct fields, rich-text fields, hasMany fields, and globals', () => {
    expect(MEDIA_CONTENT_REFERENCES).toEqual({
      'journal-posts': ['heroImage', 'shareImage'],
      'case-studies': ['images', 'shareImage'],
      authors: ['photo'],
    })
    expect(MEDIA_CONTENT_RICH_TEXT).toEqual({
      'journal-posts': ['body'],
    })
    expect(MEDIA_GLOBAL_REFERENCES).toEqual({
      'site-settings': ['logo'],
    })
    expect([...MEDIA_HAS_MANY_CONTENT_FIELDS]).toEqual(['case-studies.images'])
  })
})

describe('extractMediaId', () => {
  it('extracts bare numeric and string IDs, including 0', () => {
    expect(extractMediaId(42)).toBe('42')
    expect(extractMediaId('42')).toBe('42')
    expect(extractMediaId(0)).toBe('0')
  })

  it('extracts IDs from populated media objects', () => {
    expect(extractMediaId({ id: 7, filename: 'logo.png' })).toBe('7')
    expect(extractMediaId({ id: 'abc' })).toBe('abc')
  })

  it('returns null for nullish values and objects without an id', () => {
    expect(extractMediaId(null)).toBeNull()
    expect(extractMediaId(undefined)).toBeNull()
    expect(extractMediaId({})).toBeNull()
    expect(extractMediaId({ id: null })).toBeNull()
    expect(extractMediaId({ id: undefined })).toBeNull()
  })
})

describe('matchesMediaId', () => {
  it('matches bare IDs and populated objects across number and string forms', () => {
    expect(matchesMediaId(42, 42)).toBe(true)
    expect(matchesMediaId(42, '42')).toBe(true)
    expect(matchesMediaId('42', 42)).toBe(true)
    expect(matchesMediaId({ id: 42 }, '42')).toBe(true)
    expect(matchesMediaId({ id: '42' }, 42)).toBe(true)
  })

  it('returns false for non-matching, nullish, or id-less values', () => {
    expect(matchesMediaId(41, 42)).toBe(false)
    expect(matchesMediaId({ id: 41 }, 42)).toBe(false)
    expect(matchesMediaId(null, 42)).toBe(false)
    expect(matchesMediaId(undefined, 42)).toBe(false)
    expect(matchesMediaId({}, 42)).toBe(false)
  })
})

describe('collectRichTextMediaIds and hasRichTextMediaReference', () => {
  const sampleTree = {
    root: {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', text: 'Hello' },
            { type: 'upload', relationTo: 'media', value: 12 },
          ],
        },
        {
          type: 'upload',
          relationTo: 'media',
          value: { id: '34', filename: 'photo.webp' },
        },
        {
          type: 'upload',
          relationTo: 'other-collection',
          value: 99,
        },
        {
          type: 'upload',
          relationTo: 'media',
          value: null,
        },
      ],
    },
  }

  it('collects only media upload IDs from nested Lexical trees', () => {
    const ids = collectRichTextMediaIds(sampleTree)
    expect([...ids].sort()).toEqual(['12', '34'])
  })

  it('works when given the root node directly and accumulates into an existing Set', () => {
    const existing = new Set(['1'])
    const result = collectRichTextMediaIds(sampleTree.root, existing)
    expect(result).toBe(existing)
    expect([...result].sort()).toEqual(['1', '12', '34'])
  })

  it('handles null, undefined, and non-object inputs cleanly', () => {
    expect([...collectRichTextMediaIds(null)]).toEqual([])
    expect([...collectRichTextMediaIds(undefined)]).toEqual([])
    expect([...collectRichTextMediaIds('not-a-tree')]).toEqual([])
    expect(hasRichTextMediaReference(null, 12)).toBe(false)
    expect(hasRichTextMediaReference('not-a-tree', 12)).toBe(false)
  })

  it('detects matching media references and ignores other relations or IDs', () => {
    expect(hasRichTextMediaReference(sampleTree, 12)).toBe(true)
    expect(hasRichTextMediaReference(sampleTree, '12')).toBe(true)
    expect(hasRichTextMediaReference(sampleTree, 34)).toBe(true)
    expect(hasRichTextMediaReference(sampleTree, 99)).toBe(false)
    expect(hasRichTextMediaReference(sampleTree, 100)).toBe(false)
  })
})
