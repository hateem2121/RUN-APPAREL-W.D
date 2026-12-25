import { beforeValidateTraverseFields, type FieldAccess } from 'payload'
import { describe, expect, it, vi } from 'vitest'
import { isAdminFieldLevel } from '../access/roles'
import { DEFAULT_RETIRED_MESSAGE, retiredMessageOf, Products } from './Products'
import { findBritishSpellings } from '../../../../scripts/copy-rules.mjs'

/** A field as this test needs to see it — name plus whatever hooks it carries. */
interface NamedField {
  name: string
  type?: string
  access?: {
    read?: FieldAccess
    create?: FieldAccess
    update?: FieldAccess
  }
  hooks?: {
    beforeValidate?: ((args: never) => unknown)[]
    beforeDuplicate?: ((args: never) => unknown)[]
  }
  // The field's own `validate` (e.g. isValidProductCode / isValidSlug). Used
  // below to prove a *duplicated* value survives the same check a *typed* one
  // would have to — see the productCode round-trip test for why that is not
  // free.
  validate?: (value: unknown, ctx?: unknown) => unknown
  // `shortDescription` only. Present so the test below can assert its ABSENCE —
  // see "the product description carries no length limit".
  maxLength?: number
  // A plain value on catalogueUrl / retiredMessage since catalogue-defaults was retired
  // (2026-10-25), and absent on customisationIntro / customisationSteps (2026-08-17). A
  // FUNCTION here would mean a shared screen seeds products again: see the tests below.
  defaultValue?: unknown
  fields?: unknown[]
  tabs?: { fields?: unknown[] }[]
}

/**
 * Products nests almost every field inside `{ type: 'tabs', tabs: [...] }`, so a
 * flat `.find` (as colourways.test.ts uses) cannot reach `productCode`, `slug`,
 * `glbAsset`, `fileColours` or `fileColourDetails`. This walks both `fields` and
 * `tabs[].fields` so the test does not care which tab a field lives on.
 *
 * Deliberately does NOT descend into an `array`/`blocks` field's own `.fields`.
 * `colourwaysField` has a row-level `slug` field of its own (Part B), a
 * different field in a different, row-scoped namespace — not a second
 * definition of the product's `slug`. Recursing into it made this collector
 * overwrite the product-level `slug` entry with the colour row's `slug` (no
 * `beforeDuplicate`), because both share the name `slug` and the array field
 * is declared after the product-level one. Caught by this test failing with
 * the colour row's hook shape instead of the product's.
 */
function collectNamedFields(fields: unknown[], out: Map<string, NamedField>): void {
  for (const raw of fields) {
    const field = raw as NamedField
    if (typeof field.name === 'string') out.set(field.name, field)
    if (field.type !== 'array' && field.type !== 'blocks' && Array.isArray(field.fields)) {
      collectNamedFields(field.fields, out)
    }
    if (Array.isArray(field.tabs)) {
      for (const tab of field.tabs) {
        if (Array.isArray(tab.fields)) collectNamedFields(tab.fields, out)
      }
    }
  }
}

const namedFields = new Map<string, NamedField>()
collectNamedFields(Products.fields as unknown[], namedFields)

const fieldNamed = (name: string): NamedField => {
  const field = namedFields.get(name)
  if (!field) throw new Error(`No field named "${name}" found on Products`)
  return field
}

const runDuplicate = (name: string, args: unknown) =>
  fieldNamed(name).hooks?.beforeDuplicate?.[0]?.(args as never)

/*
 * The two seeds the catalogue-defaults screen used to supply are plain values since that screen
 * was retired in place (owner, 2026-10-24). It was never saved (no row in the backup of
 * 2026-10-25), so every product already got exactly these values through the fallback; the
 * reader and its fail-open tests went with it. What would have to break: the screen reconnected
 * as a source (a defaultValue FUNCTION again), a changed literal, or the retired catalogue link
 * shown in the admin again.
 */
describe('Products defaultValue — plain values since catalogue-defaults was retired', () => {
  it('catalogueUrl defaults to the same literal as always, and is hidden in the admin', () => {
    const field = fieldNamed('catalogueUrl') as NamedField & { admin?: { hidden?: boolean } }
    expect(field.defaultValue).toBe('https://wear-run.help/catalogue')
    expect(field.admin?.hidden).toBe(true)
  })
  it('retiredMessage defaults to DEFAULT_RETIRED_MESSAGE and stays editable', () => {
    const field = fieldNamed('retiredMessage') as NamedField & { admin?: { hidden?: boolean } }
    expect(field.defaultValue).toBe(DEFAULT_RETIRED_MESSAGE)
    expect(field.admin?.hidden).not.toBe(true)
  })

  /**
   * ⚠️ SIX TESTS WERE DELETED HERE ON 2026-08-17, and they were correct when
   * they were written. They asserted that `customisationIntro` and
   * `customisationSteps` SEEDED themselves from Catalogue defaults at create
   * time, failing open to an empty Lexical document / an empty array.
   *
   * That behaviour is gone by owner decision, not by accident. "How we build
   * your product" is now ONE text for the whole catalogue, read live on every
   * public request from the `build-process` global — so seeding a per-product
   * copy would write a snapshot of the shared copy onto each new garment and
   * reintroduce exactly the drift the change removes. The projection tests in
   * endpoints/projectViewer.test.ts are where that behaviour is asserted now.
   *
   * What is asserted here instead is the pair of things that must stay true for
   * the OLD data: the fields still exist (so the deploy-window fallback in
   * projectViewer.ts has something to read, and so no D1 column is dropped —
   * see the migration's header), and they no longer seed anything.
   */
  it('no longer seeds a per-product copy of the shared build-process text', () => {
    expect(fieldNamed('customisationIntro').defaultValue).toBeUndefined()
    expect(fieldNamed('customisationSteps').defaultValue).toBeUndefined()
  })

  /**
   * ⚠️ THIS ASSERTED `hidden: true` UNTIL 2026-09-05, AND NOW ASSERTS THE
   * OPPOSITE. Both fields were hidden from 2026-08-17, when the copy moved to the
   * shared `build-process` global. That global is retired: it overrode every
   * product's own copy as soon as it was saved, so after the owner asked for
   * per-garment copy on 2026-09-04 the only thing a save there could do was erase
   * eleven bespoke step sets in one click.
   *
   * The owner now writes this copy per garment, so the fields have to be EDITABLE.
   * A hidden field the owner cannot reach, guarding live copy they are expected to
   * maintain, is the worse failure of the two.
   */
  it('shows both fields so the copy can be edited per garment', () => {
    for (const name of ['customisationIntro', 'customisationSteps']) {
      const field = fieldNamed(name)
      expect(field, `${name} was removed from the collection`).toBeDefined()
      expect(
        (field as { admin?: { hidden?: boolean } }).admin?.hidden,
        `${name} is hidden — the owner cannot edit the copy their garments ship with`,
      ).not.toBe(true)
    }
  })
})

describe('the product description carries no length limit', () => {
  /**
   * `maxLength: 400` was removed from `shortDescription` on 2026-08-17, by owner
   * decision, so the 67-product printed catalogue could be imported with its own
   * paragraphs intact — several run past 700 characters.
   *
   * ⚠️ THIS IS THE ONLY PLACE THAT CAN GUARD IT, and the obvious alternative is
   * a test that cannot fail. The first attempt asserted that a >400-character
   * description survives `buildViewerResponse` in endpoints/projectViewer.test.ts
   * — but that projection is `String(product.shortDescription ?? '')` and has
   * never truncated anything, so the assertion passed identically with the limit
   * in place. It would have read as protection while guarding nothing, which is
   * the fixtures-cannot-exhibit-the-failure pattern in CLAUDE.md.
   *
   * The limit lived on the FIELD, so the field is where it has to be watched.
   * Re-adding one is a silent data change: Payload validates on every write, so
   * the first casualty would be the shrink robot's own updates to any product
   * whose description is already longer than the new ceiling.
   */
  it('has no maxLength, so long catalogue copy saves whole', () => {
    expect(fieldNamed('shortDescription').maxLength).toBeUndefined()
  })

  it('is still a plain textarea, and still optional', () => {
    // Optional is load-bearing and predates the limit's removal: every product
    // created before 2026-08-17 has no description, and `required: true` would
    // make all of them unsaveable — including the shrink robot's writes, which
    // go through the same validation.
    const field = fieldNamed('shortDescription') as NamedField & { required?: boolean }
    expect(field.type).toBe('textarea')
    expect(field.required).toBeUndefined()
  })
})

describe('Products beforeDuplicate hooks', () => {
  // productCode and slug are both `unique: true`, and Payload copies a field's
  // value verbatim into the duplicate unless a beforeDuplicate hook says
  // otherwise — so without these, saving a duplicate hits the same
  // `products_product_code_idx` / `products_slug_idx` UNIQUE index the original
  // row already occupies. Confirmed by reading Payload 3.86.0's own
  // duplicateDocument/index.js and fields/hooks/beforeDuplicate/promise.js, and
  // the CREATE UNIQUE INDEX statements in migrations/20260729_070548_inline_colourways.ts.
  it('suffixes the product code so the unique index cannot collide', () => {
    expect(runDuplicate('productCode', { value: 'N001' })).toBe('N001-COPY')
  })
  it('leaves a non-string product code alone', () => {
    expect(runDuplicate('productCode', { value: null })).toBe(null)
  })

  /**
   * Typing `rx-ps` must not be met with an error about capital letters.
   *
   * `isValidProductCode` rejects lowercase on purpose — mixed case would let two
   * codes collide on the unique index while looking different to a person — so
   * without this hook the machine refuses something it could obviously fix
   * itself. The owner reported exactly that.
   *
   * ⚠️ Deliberately NOT the same rule as the slug field's hook two blocks down.
   * That one is create-only and fills a BLANK, never corrects a value, because a
   * colourway slug is printed on physical QR tags. A product code is on neither
   * a tag nor a URL, so normalising it on every write is safe.
   */
  const runProductCodeBeforeValidate = (value: unknown) =>
    fieldNamed('productCode').hooks?.beforeValidate?.[0]?.({ value } as never)

  it('accepts a lowercase product code and stores it in capitals', () => {
    expect(runProductCodeBeforeValidate('rx-ps')).toBe('RX-PS')
    expect(runProductCodeBeforeValidate('  n001  ')).toBe('N001')
    // And what it produced must satisfy the field's OWN validate — the pairing,
    // not the transformation, is what actually has to hold.
    expect(fieldNamed('productCode').validate?.(runProductCodeBeforeValidate('rx-ps'), {})).toBe(
      true,
    )
  })
  it('leaves a non-string product code alone before validation', () => {
    expect(runProductCodeBeforeValidate(null)).toBe(null)
  })

  it('accepts a hyphenated product code', () => {
    expect(fieldNamed('productCode').validate?.('RX-PS', {})).toBe(true)
  })

  /**
   * The slug field stays strict — it is in the URL a printed QR code points at —
   * so its error does the work instead of only naming the rule.
   */
  it('suggests a usable web address word instead of only refusing one', () => {
    const message = fieldNamed('slug').validate?.('X Milo Pro')
    expect(message).toContain('x-milo-pro')
  })
  /**
   * The help text's example must be the live product's own word. It said `n001` until
   * 2026-10-24, three months after that product was renamed `rxps` (2026-08-15, and `n001`
   * 404s in production). An example that is itself a valid word proves the message is usable.
   */
  it('gives the live product’s web address word as its example, and the example is valid', () => {
    const empty = String(fieldNamed('slug').validate?.('   '))
    const refused = String(fieldNamed('slug').validate?.('X Milo Pro'))
    for (const message of [empty, refused]) {
      expect(message).toContain('e.g. rxps.')
      expect(message).not.toContain('n001')
    }
    expect(fieldNamed('slug').validate?.('rxps')).toBe(true)
  })

  // ⚠️ THE SUFFIX WAS `COPY` WITH NO HYPHEN UNTIL 2026-08-17, and the comment
  // here explained at length that `-COPY` failed productCode's own validate:
  // the pattern was /^[A-Z][A-Z0-9]*$/, and beforeChange/index.js throws a
  // ValidationError the instant any field's validate returns a string, so a
  // hyphenated suffix would have traded the unique-constraint error this hook
  // exists to fix for a different, equally blocking one.
  //
  // The pattern now accepts a hyphen between groups (the owner asked for codes
  // like RX-PS), so that reasoning expired and the suffix is readable again.
  // The PAIRING is the thing worth keeping, and it is what the test below
  // asserts: it runs the field's REAL validate against the REAL suffix, so a
  // future change to either one that breaks the other fails here rather than on
  // the first duplicate someone tries to save.
  it('the duplicated product code still passes its own validation', () => {
    const duplicated = runDuplicate('productCode', { value: 'N001' })
    expect(fieldNamed('productCode').validate?.(duplicated, {})).toBe(true)
  })

  it('suffixes the slug so the unique index cannot collide', () => {
    expect(runDuplicate('slug', { value: 'n001' })).toBe('n001-copy')
  })
  it('leaves a non-string slug alone', () => {
    // A number, not `undefined` — a field with no hook at all also returns
    // `undefined` here, which would make this pass without the hook existing.
    expect(runDuplicate('slug', { value: 123 })).toBe(123)
  })
  // Unlike productCode, isValidSlug's pattern allows internal hyphens, so
  // `-copy` is fine — but pin it the same way, against the field's own real
  // validate function, so the two suffixes cannot silently drift apart again.
  it('the duplicated slug still passes its own validation', () => {
    const duplicated = runDuplicate('slug', { value: 'n001' })
    expect(fieldNamed('slug').validate?.(duplicated)).toBe(true)
  })
  // Part A put a `beforeValidate` hook on this same field. The brief is explicit
  // that this hook merges into that SAME hooks object rather than replacing it —
  // losing beforeValidate here would silently turn off the create-time slug
  // suggestion for every ordinary new product, not just duplicates.
  it('keeps the create-time slug suggestion — beforeDuplicate must not replace it', () => {
    expect(fieldNamed('slug').hooks?.beforeValidate?.[0]).toBeTypeOf('function')
    expect(fieldNamed('slug').hooks?.beforeDuplicate?.[0]).toBeTypeOf('function')
  })

  // A copy must not inherit the original's model or colour mappings: those
  // describe one specific CLO file, and the copy has not had one uploaded yet.
  it('clears the attached model', () => {
    expect(runDuplicate('glbAsset', { value: 42 })).toBe(null)
  })
  it('clears the colours found inside the file', () => {
    expect(runDuplicate('fileColours', { value: [{ variantId: 'a' }] })).toBe(null)
  })
  it('clears what colour each one actually is', () => {
    expect(runDuplicate('fileColourDetails', { value: [{ variantId: 'a' }] })).toBe(null)
  })

  // A copy must never arrive published — it has no model and no verified colours.
  it('always arrives as a draft, even duplicating a published product', () => {
    expect(runDuplicate('status', { value: 'published' })).toBe('draft')
  })
})

describe('the default message for a switched-off colorway', () => {
  it('is written in American spelling — owner decision 2026-09-04', () => {
    // A visitor reads this at a color address the product does not offer, with or without a QR tag.
    expect(findBritishSpellings(DEFAULT_RETIRED_MESSAGE)).toEqual([])
    expect(DEFAULT_RETIRED_MESSAGE).toContain('color ')
  })

  it('replaces the old default saved on every product, and leaves words the team typed (24 Dec 2026)', () => {
    const old =
      'The colorway linked by this QR is no longer active. You are viewing the current available reference.'
    expect(retiredMessageOf(old)).toBe(DEFAULT_RETIRED_MESSAGE)
    expect(retiredMessageOf('Ask us about this color.')).toBe('Ask us about this color.')
    expect(retiredMessageOf(undefined)).toBe('')
  })
})

describe('Products fileColours and fileColourDetails field-level access', () => {
  const HUMAN_ADMIN = { role: 'admin', _strategy: 'local-jwt' }
  const ROBOT_ADMIN_KEY = { role: 'admin', _strategy: 'api-key' }
  const EDITOR = { role: 'editor', _strategy: 'local-jwt' }
  const ANONYMOUS = null

  const callFieldAccess = (rule: FieldAccess | undefined, user: unknown) =>
    rule?.({ req: { user } } as never)

  it.each(['fileColours', 'fileColourDetails'] as const)(
    '%s restricts create and update to admins (human and admin API key) and blocks editors and anonymous',
    (fieldName) => {
      const field = fieldNamed(fieldName)
      expect(field.access?.create).toBe(isAdminFieldLevel)
      expect(field.access?.update).toBe(isAdminFieldLevel)

      for (const op of ['create', 'update'] as const) {
        const rule = field.access?.[op]
        expect(callFieldAccess(rule, HUMAN_ADMIN), `${fieldName}.${op} for human admin`).toBe(true)
        expect(
          callFieldAccess(rule, ROBOT_ADMIN_KEY),
          `${fieldName}.${op} for shrink robot admin API key`,
        ).toBe(true)
        expect(callFieldAccess(rule, EDITOR), `${fieldName}.${op} for editor`).toBe(false)
        expect(callFieldAccess(rule, ANONYMOUS), `${fieldName}.${op} for anonymous`).toBe(false)
      }
    },
  )

  it.each(['fileColours', 'fileColourDetails'] as const)(
    '%s leaves field-level read unset so collection-level isAuthenticated still lets editors read it',
    (fieldName) => {
      const field = fieldNamed(fieldName)
      expect(field.access?.read).toBeUndefined()
      expect(Products.access?.read?.({ req: { user: EDITOR } } as never)).toBe(true)
      expect(Products.access?.read?.({ req: { user: ANONYMOUS } } as never)).toBe(false)
    },
  )

  it('negative control: an editor-editable field like productName has no admin-only write guard', () => {
    const productName = fieldNamed('productName')
    expect(productName.access?.create).not.toBe(isAdminFieldLevel)
    expect(productName.access?.update).not.toBe(isAdminFieldLevel)
  })

  it('strips forged fileColours on an editor update before beforeChange so variantsVerified stays false and publishing is blocked', async () => {
    const originalDoc: Record<string, unknown> = {
      id: 1,
      status: 'draft',
      productName: 'X-MILO PRO BIB',
      productCode: 'R-XMP',
      slug: 'rxps',
      variantMode: 'single-glb',
      glbAsset: 42,
      fileColours: ['Actual File Colour'],
      fileColourDetails: null,
      colourways: [{ displayName: 'Wine', slug: 'wine', active: true, variantId: 'Forged Colour' }],
    }
    const forgedUpdate: Record<string, unknown> = {
      status: 'published',
      fileColours: ['Forged Colour'],
      fileColourDetails: [
        { variantId: 'Forged Colour', hex: '#722f37', name: 'Wine', slug: 'wine' },
      ],
    }
    const req = {
      user: EDITOR,
      payload: {
        config: { localization: false },
        findByID: vi.fn(async () => null),
        create: vi.fn(async () => ({})),
      },
    }

    const colourFields = [fieldNamed('fileColours'), fieldNamed('fileColourDetails')] as never

    await beforeValidateTraverseFields({
      collection: Products as never,
      context: {},
      data: forgedUpdate,
      doc: originalDoc,
      fields: colourFields,
      global: null,
      id: 1,
      operation: 'update',
      overrideAccess: false,
      parentIndexPath: '',
      parentPath: '',
      parentSchemaPath: '',
      req: req as never,
      siblingData: forgedUpdate,
      siblingDoc: originalDoc,
    })

    // Payload strips the disallowed write and keeps the stored database values.
    expect(forgedUpdate.fileColours).toEqual(['Actual File Colour'])
    expect(forgedUpdate.fileColourDetails).toBeNull()

    const beforeChange = Products.hooks?.beforeChange?.[0]
    expect(beforeChange).toBeTypeOf('function')
    await expect(
      beforeChange?.({
        data: forgedUpdate,
        originalDoc,
        req: req as never,
      } as never),
    ).rejects.toThrow()
    expect(forgedUpdate.variantsVerified).toBe(false)
  })

  it('allows the shrink robot admin API key to update fileColours and fileColourDetails and verify variants', async () => {
    const originalDoc: Record<string, unknown> = {
      id: 1,
      status: 'draft',
      productName: 'X-MILO PRO BIB',
      productCode: 'R-XMP',
      slug: 'rxps',
      variantMode: 'single-glb',
      glbAsset: 42,
      fileColours: ['Old Colour'],
      fileColourDetails: null,
      colourways: [{ displayName: 'Wine', slug: 'wine', active: true, variantId: 'Colorway 2' }],
    }
    const details = [{ variantId: 'Colorway 2', hex: '#722f37', name: 'Wine', slug: 'wine' }]
    const robotUpdate: Record<string, unknown> = {
      fileColours: ['Colorway 2'],
      fileColourDetails: details,
    }
    const req = {
      user: ROBOT_ADMIN_KEY,
      payload: {
        config: { localization: false },
        findByID: vi.fn(async () => null),
        create: vi.fn(async () => ({})),
      },
    }

    const colourFields = [fieldNamed('fileColours'), fieldNamed('fileColourDetails')] as never

    await beforeValidateTraverseFields({
      collection: Products as never,
      context: {},
      data: robotUpdate,
      doc: originalDoc,
      fields: colourFields,
      global: null,
      id: 1,
      operation: 'update',
      overrideAccess: false,
      parentIndexPath: '',
      parentPath: '',
      parentSchemaPath: '',
      req: req as never,
      siblingData: robotUpdate,
      siblingDoc: originalDoc,
    })

    expect(robotUpdate.fileColours).toEqual(['Colorway 2'])
    expect(robotUpdate.fileColourDetails).toEqual(details)

    const beforeChange = Products.hooks?.beforeChange?.[0]
    await beforeChange?.({
      data: robotUpdate,
      originalDoc,
      req: req as never,
    } as never)
    expect(robotUpdate.variantsVerified).toBe(true)
  })
})
