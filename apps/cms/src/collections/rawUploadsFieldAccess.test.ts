import { describe, expect, it } from 'vitest'
import { isAdminFieldLevel } from '../access/roles'
import { RawUploads } from './RawUploads'

/**
 * RawUploads field-level access guards.
 *
 * `RawUploads.access.update` allows `isAdminOrEditor` so editors can upload raw exports, pick
 * `targetProduct` and `detail`, and tick `retry`. Setting only `admin.readOnly: true` on
 * `status`, `resultGlb`, and `report` is UI-only: an editor could PATCH `resultGlb` to point at
 * another Media record, and `retireSupersededResult` in `apps/shrink/src/index.ts` would delete
 * it with the admin robot key on the next run.
 *
 * Guarding `create` and `update` with `isAdminFieldLevel` blocks editors while keeping the shrink
 * robot API key (`role: 'admin'`) able to update job state and keeping `read` open to editors so
 * the product drawer still renders job status, reports, and results.
 */

const ROBOT_ONLY_FIELDS = ['status', 'resultGlb', 'report'] as const
const EDITOR_WRITABLE_FIELDS = ['targetProduct', 'detail', 'retry'] as const

type FieldLike = {
  name?: string
  access?: {
    read?: unknown
    create?: unknown
    update?: unknown
  }
}

const allFields = (): FieldLike[] => {
  const out: FieldLike[] = []
  const walk = (fields: unknown[]) => {
    for (const f of fields) {
      const field = f as FieldLike & { fields?: unknown[]; tabs?: { fields?: unknown[] }[] }
      if (field.name) out.push(field)
      if (Array.isArray(field.fields)) walk(field.fields)
      for (const tab of field.tabs ?? []) if (Array.isArray(tab.fields)) walk(tab.fields)
    }
  }
  walk((RawUploads.fields ?? []) as unknown[])
  return out
}

const adminPerson = { role: 'admin', _strategy: 'local-jwt' }
const adminRobot = { role: 'admin', _strategy: 'api-key' }
const editorPerson = { role: 'editor', _strategy: 'local-jwt' }

describe('RawUploads field-level access', () => {
  it('finds every guarded and editor-writable field so nothing below passes vacuously', () => {
    const names = allFields().map((f) => f.name)
    for (const field of [...ROBOT_ONLY_FIELDS, ...EDITOR_WRITABLE_FIELDS]) {
      expect(names, `the field walk never reached "${field}"`).toContain(field)
    }
  })

  it.each(ROBOT_ONLY_FIELDS)('guards %s create and update with isAdminFieldLevel', (name) => {
    const field = allFields().find((f) => f.name === name)
    expect(field, `RawUploads has no field named ${name}`).toBeDefined()
    expect(
      field?.access?.create,
      `${name}.access.create must be isAdminFieldLevel so editors cannot spoof job state on create`,
    ).toBe(isAdminFieldLevel)
    expect(
      field?.access?.update,
      `${name}.access.update must be isAdminFieldLevel so editors cannot overwrite job state or resultGlb`,
    ).toBe(isAdminFieldLevel)
    // Editors still need to read status, resultGlb, and report in the product drawer.
    expect(field?.access?.read).toBeUndefined()
  })

  it('blocks editors and anonymous callers on guarded fields while allowing admin humans and the shrink robot', () => {
    expect(isAdminFieldLevel({ req: { user: editorPerson } } as never)).toBe(false)
    expect(isAdminFieldLevel({ req: { user: null } } as never)).toBe(false)
    expect(isAdminFieldLevel({ req: {} } as never)).toBe(false)
    expect(isAdminFieldLevel({ req: { user: adminPerson } } as never)).toBe(true)
    expect(isAdminFieldLevel({ req: { user: adminRobot } } as never)).toBe(true)
  })

  it.each(EDITOR_WRITABLE_FIELDS)('negative control: leaves %s writable by editors', (name) => {
    const field = allFields().find((f) => f.name === name)
    expect(field, `expected editor-writable field "${name}"`).toBeDefined()
    expect(field?.access?.create).not.toBe(isAdminFieldLevel)
    expect(field?.access?.update).not.toBe(isAdminFieldLevel)
  })
})
