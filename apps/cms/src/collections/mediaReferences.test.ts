import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  MEDIA_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES,
  MEDIA_HAS_MANY_CONTENT_FIELDS,
  MEDIA_REFERENCE_PATHS,
} from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { BuildProcess } from '../globals/BuildProcess'
import { CatalogueDefaults } from '../globals/CatalogueDefaults'
import { SiteSettings } from '../globals/SiteSettings'
import { Authors } from './Authors'
import { CaseStudies } from './CaseStudies'
import { JournalPosts } from './JournalPosts'
import { Products } from './Products'
import { RawUploads } from './RawUploads'

/**
 * Pin every field in the CMS that can point at a Media document against the single
 * canonical registry in `packages/shared/src/mediaReferences.ts`.
 *
 * WHY. Three runtimes decide whether a Media file is in use — `Media.beforeDelete` in
 * `apps/cms/src/collections/Media.ts`, `isMediaReferenced` in `apps/shrink/src/cms.ts`,
 * and `scripts/find-orphan-media.mjs` — and two of them guard or issue irreversible
 * DELETEs against production media. All three consume `@run-apparel/shared`, so checking
 * the real Payload collection and global configs against the shared registry guards all
 * three at once without regex-parsing script source files.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..', '..')

type Field = {
  name?: string
  type?: string
  relationTo?: string
  hasMany?: boolean
  fields?: Field[]
  tabs?: { fields?: Field[] }[]
}

/**
 * Every dotted path from a collection's root to a `relationTo: 'media'` field.
 *
 * Walks the real config rather than the source text. A regex cannot tell whether a
 * field sits inside an array, which is exactly the distinction that made the old
 * version blind — and it is the distinction the consumers' queries encode.
 */
function mediaPaths(fields: Field[] | undefined, prefix = ''): string[] {
  const found: string[] = []
  for (const field of fields ?? []) {
    // Tabs and rows carry fields without contributing a path segment of their own.
    for (const tab of field.tabs ?? []) found.push(...mediaPaths(tab.fields, prefix))

    // Narrowed via the value, not a boolean: TypeScript does not carry a
    // `typeof x === 'string'` result through an intermediate variable.
    const name = field.name
    if (typeof name !== 'string' || name.length === 0) {
      found.push(...mediaPaths(field.fields, prefix))
      continue
    }
    const path = prefix ? `${prefix}.${name}` : name
    if (field.relationTo === 'media') found.push(path)
    // An array or group contributes its name as a segment, which is what produces
    // `colourways.posterPreview` — the form all consumers query with.
    found.push(...mediaPaths(field.fields, path))
  }
  return found
}

/** Every dotted path to a `hasMany: true` `relationTo: 'media'` field. */
function hasManyMediaPaths(fields: Field[] | undefined, prefix = ''): string[] {
  const found: string[] = []
  for (const field of fields ?? []) {
    for (const tab of field.tabs ?? []) found.push(...hasManyMediaPaths(tab.fields, prefix))
    const name = field.name
    if (typeof name !== 'string' || name.length === 0) {
      found.push(...hasManyMediaPaths(field.fields, prefix))
      continue
    }
    const path = prefix ? `${prefix}.${name}` : name
    if (field.relationTo === 'media' && field.hasMany === true) found.push(path)
    found.push(...hasManyMediaPaths(field.fields, path))
  }
  return found
}

/** Every rich-text field's dotted path: an upload inside one points at a Media file too. */
function richTextPaths(fields: Field[] | undefined, prefix = ''): string[] {
  return (fields ?? []).flatMap((field) => {
    const name = field.name
    if (typeof name !== 'string') return richTextPaths(field.fields, prefix)
    const path = prefix ? `${prefix}.${name}` : name
    return field.type === 'richText' ? [path] : richTextPaths(field.fields, path)
  })
}

function sortRecord(record: Record<string, readonly string[]>): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(record).map(([slug, paths]) => [slug, [...paths].sort()]),
  )
}

describe('the website content collections’ pictures are covered by the shared media registry', () => {
  const CONTENT = {
    'journal-posts': JournalPosts,
    'case-studies': CaseStudies,
    authors: Authors,
  } as const

  it('every Media field on them is in MEDIA_CONTENT_REFERENCES', () => {
    const actual = Object.fromEntries(
      Object.entries(CONTENT).map(([slug, collection]) => [
        slug,
        mediaPaths(collection.fields as Field[]).sort(),
      ]),
    )
    expect(
      sortRecord(MEDIA_CONTENT_REFERENCES),
      'A Media field was added to a website content collection. Add it to ' +
        'MEDIA_CONTENT_REFERENCES in packages/shared/src/mediaReferences.ts, or ' +
        'the CMS, shrink Worker, and orphan finder will miss pictures a published page uses.',
    ).toEqual(actual)
  })

  it('every rich-text field on them is in MEDIA_CONTENT_RICH_TEXT (a picture inside a post body)', () => {
    const actual = Object.fromEntries(
      Object.entries(CONTENT)
        .map(([slug, collection]) => [slug, richTextPaths(collection.fields as Field[]).sort()])
        .filter(([, paths]) => (paths as string[]).length > 0),
    )
    expect(
      sortRecord(MEDIA_CONTENT_RICH_TEXT),
      'A rich-text field was added to a website content collection. Add it to ' +
        'MEDIA_CONTENT_RICH_TEXT in packages/shared/src/mediaReferences.ts so embedded ' +
        'media uploads remain protected.',
    ).toEqual(actual)
  })

  it('every hasMany Media field on them is in MEDIA_HAS_MANY_CONTENT_FIELDS', () => {
    const actual = Object.entries(CONTENT)
      .flatMap(([slug, collection]) =>
        hasManyMediaPaths(collection.fields as Field[]).map((path) => `${slug}.${path}`),
      )
      .sort()
    expect(
      [...MEDIA_HAS_MANY_CONTENT_FIELDS].sort(),
      'A hasMany Media field changed on a website content collection. Update ' +
        'MEDIA_HAS_MANY_CONTENT_FIELDS in packages/shared/src/mediaReferences.ts so ' +
        'queries use `in` rather than `equals`.',
    ).toEqual(actual)
  })

  it('⚠️ CONTROL: the walkers find the post’s two pictures and its body', () => {
    expect(mediaPaths(JournalPosts.fields as Field[]).sort()).toEqual(['heroImage', 'shareImage'])
    expect(richTextPaths(JournalPosts.fields as Field[])).toEqual(['body'])
  })
})

describe('Media relationships are all accounted for', () => {
  /**
   * `resultGlb` on RawUploads is deliberately NOT in the Products path list: it is the
   * pointer being replaced rather than a third-party reference, and the shrink Worker and
   * orphan finder handle it separately with their own query.
   */
  const HANDLED_SEPARATELY = ['resultGlb']

  it('every Media relationship on Products is in MEDIA_REFERENCE_PATHS', () => {
    const actual = mediaPaths(Products.fields as Field[]).sort()

    expect(
      actual,
      'A Media relationship was added to Products. Add its DOTTED path to ' +
        'MEDIA_REFERENCE_PATHS in packages/shared/src/mediaReferences.ts — otherwise ' +
        'Media.beforeDelete, the shrink Worker, and the orphan finder will treat assets ' +
        'in this field as unused.',
    ).toEqual([...MEDIA_REFERENCE_PATHS].sort())
  })

  it('RawUploads exposes only the relationship handled separately', () => {
    expect(mediaPaths(RawUploads.fields as Field[]).sort()).toEqual([...HANDLED_SEPARATELY].sort())
  })

  it('⚠️ CONTROL: the walker produces DOTTED paths, not bare names', () => {
    /*
     * THE BUG THIS TEST HAD. If the walker ever returns `posterPreview` instead of
     * `colourways.posterPreview`, every assertion above still compares two lists and
     * still passes — while a nested relationship becomes invisible again. So assert the
     * shape, not just the equality.
     */
    const actual = mediaPaths(Products.fields as Field[])
    expect(actual.some((p) => p.includes('.'))).toBe(true)
    expect(actual).toContain('colourways.posterPreview')
  })

  it('⚠️ CONTROL: a NESTED relationship at a known name is detected', () => {
    /*
     * The exact case the old version could not see: a new array field that also contains
     * a `posterPreview`. It adds no new bare NAME, so the old test stayed green. Run
     * against a synthetic config so it needs no repository change.
     */
    const withHeroShots: Field[] = [
      { name: 'glbAsset', type: 'upload', relationTo: 'media' },
      {
        name: 'heroShots',
        type: 'array',
        fields: [{ name: 'posterPreview', type: 'upload', relationTo: 'media' }],
      },
    ]
    const actual = mediaPaths(withHeroShots)

    expect(actual).toContain('heroShots.posterPreview')
    // ...and it is NOT already covered, so the assertions above would fail on it.
    expect([...MEDIA_REFERENCE_PATHS]).not.toContain('heroShots.posterPreview')
  })

  it('⚠️ CONTROL: the walker finds something at all', () => {
    // A walker that silently returned [] would make every comparison above pass for
    // the wrong reason — the failure shape this repo keeps paying for.
    expect(mediaPaths(Products.fields as Field[]).length).toBeGreaterThanOrEqual(4)
  })
})

describe('Media relationships on GLOBALS are covered by the shared media registry (2026-10-24)', () => {
  /**
   * The site logo was the one Media field no consumer knew: this guard walked collection
   * configs only, and neither the finder nor the robot's `isMediaReferenced` fetched a global.
   * Every global registered in payload.config.ts is walked, so a Media field added to any of
   * them fails here until it is listed in `packages/shared/src/mediaReferences.ts`.
   */
  const GLOBALS = { SiteSettings, CatalogueDefaults, BuildProcess }

  const actual = () =>
    Object.fromEntries(
      Object.values(GLOBALS)
        .map((global) => [global.slug, mediaPaths(global.fields as Field[]).sort()] as const)
        .filter(([, paths]) => paths.length > 0),
    )

  it('walks every global that payload.config.ts registers', async () => {
    const source = await readFile(
      join(REPO_ROOT, 'apps', 'cms', 'src', 'payload.config.ts'),
      'utf8',
    )
    const registered = /globals:\s*\[([^\]]*)\]/.exec(source)?.[1]
    if (!registered) throw new Error('globals: [...] not found in payload.config.ts')
    expect(
      registered
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        .sort(),
      'A global was registered in payload.config.ts. Add it to GLOBALS in this test so its ' +
        'Media fields are checked.',
    ).toEqual(Object.keys(GLOBALS).sort())
  })

  it('every Media field on a global is in MEDIA_GLOBAL_REFERENCES', () => {
    expect(
      sortRecord(MEDIA_GLOBAL_REFERENCES),
      'A Media field was added to a global. Add it to MEDIA_GLOBAL_REFERENCES in ' +
        'packages/shared/src/mediaReferences.ts, or a live picture looks unused.',
    ).toEqual(actual())
  })

  it('⚠️ CONTROL: the walker finds the site logo', () => {
    // A walker that returned {} would make every comparison above pass for the wrong reason.
    expect(actual()).toEqual({ 'site-settings': ['logo'] })
  })

  it('⚠️ CONTROL: a Media field planted on a global is detected', () => {
    const planted: Field[] = [...(SiteSettings.fields as Field[])]
    planted.push({ name: 'ogImage', type: 'upload', relationTo: 'media' })
    expect(mediaPaths(planted).sort()).toEqual(['logo', 'ogImage'])
    expect(unlisted('ogImage')).toBe(true)
  })
})

/** `ogImage` is not in MEDIA_GLOBAL_REFERENCES, so the assertions above would fail on it. */
function unlisted(path: string): boolean {
  return !Object.values(MEDIA_GLOBAL_REFERENCES).some((paths) =>
    (paths as readonly string[]).includes(path),
  )
}
