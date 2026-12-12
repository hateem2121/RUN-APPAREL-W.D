import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import {
  type Access,
  beforeValidateTraverseFields,
  executeAccess,
  type FieldAccess,
  type PayloadRequest,
  sanitizeFields,
} from 'payload'
import { describe, expect, it } from 'vitest'
import { inquiryRecipient } from '../lib/inquiry'
import { SiteSettings } from './SiteSettings'

type Principal = { role?: string; id?: string; _strategy?: string } | null

const asUser = (user: Principal) => ({ req: { user } }) as unknown as Parameters<Access>[0]

const HUMAN_ADMIN_USER: Principal = { role: 'admin', id: '1', _strategy: 'local-jwt' }
const EDITOR_USER: Principal = { role: 'editor', id: '2', _strategy: 'local-jwt' }
const ROBOT_USER: Principal = { role: 'admin', id: '3', _strategy: 'api-key' }
const ANONYMOUS: Principal = null

const runRule = (rule: Access | FieldAccess | undefined, user: Principal) => {
  if (!rule) return undefined
  return (rule as Access)(asUser(user))
}

const makeReq = (user: Principal): PayloadRequest =>
  ({
    context: {},
    payload: {
      config: { localization: false },
      logger: { warn: () => {}, error: () => {} },
    },
    user,
  }) as unknown as PayloadRequest

/**
 * The global's field defaults and `DEFAULT_SITE_SETTINGS` (`packages/shared/src/defaults.ts`) say
 * the same thing twice: what a new CMS starts with, and what the website, the garment pages, the
 * error page and the 404 show when the CMS cannot be read. That file asked for the two to be kept
 * in sync by hand. On 2026-10-11 the contact address changed in both (partner@ → inquiry@, owner),
 * and this is what makes a change to one copy without the other fail.
 */
describe('SiteSettings global', () => {
  const defaults = new Map(
    (SiteSettings.fields as { name?: string; defaultValue?: unknown }[]).map((field) => [
      field.name,
      field.defaultValue,
    ]),
  )

  it.each([
    'companyName',
    'email',
    'whatsappNumber',
    'temporaryWordmark',
    'footerLine',
    'legalLine',
  ] as const)('starts %s where the site falls back to when the CMS is unreachable', (key) => {
    expect(defaults.get(key)).toBe(DEFAULT_SITE_SETTINGS[key])
  })

  // Retired in place (owner, 2026-10-24): the column is NOT NULL, so the field and its default
  // stay, hidden; it is no longer published, so it has no fallback to agree with.
  it('keeps the retired catalogue link, hidden, with its old default', () => {
    const field = (
      SiteSettings.fields as {
        name?: string
        defaultValue?: unknown
        admin?: { hidden?: boolean }
      }[]
    ).find((f) => f.name === 'catalogueUrl')
    expect(field?.defaultValue).toBe('https://wear-run.help/catalogue')
    expect(field?.admin?.hidden).toBe(true)
    expect(DEFAULT_SITE_SETTINGS).not.toHaveProperty('catalogueUrl')
  })
})

describe('SiteSettings email access control', () => {
  const emailField = SiteSettings.fields.find(
    (field) => 'name' in field && field.name === 'email',
  ) as { access?: { update?: FieldAccess } } | undefined

  it('keeps global read/update open to the admin API key for logo reads and footer scripts', () => {
    expect(runRule(SiteSettings.access?.read, ROBOT_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.read, EDITOR_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.read, ANONYMOUS)).toBe(false)

    expect(runRule(SiteSettings.access?.update, ROBOT_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.update, HUMAN_ADMIN_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.update, EDITOR_USER)).toBe(false)
    expect(runRule(SiteSettings.access?.update, ANONYMOUS)).toBe(false)
  })

  it('restricts email field updates to a signed-in human admin only', () => {
    const rule = emailField?.access?.update
    expect(
      rule,
      'email field has no access.update rule: any admin API key could divert customer inquiries',
    ).toBeTypeOf('function')
    expect(runRule(rule, ROBOT_USER)).toBe(false)
    expect(runRule(rule, EDITOR_USER)).toBe(false)
    expect(runRule(rule, ANONYMOUS)).toBe(false)
    expect(runRule(rule, HUMAN_ADMIN_USER)).toBe(true)
  })

  it('leaves stored email unchanged on an admin API-key update through Payload field traversal while allowing footer fields', async () => {
    const sanitizedFields = await sanitizeFields({
      config: { localization: false } as never,
      fields: SiteSettings.fields,
      parentIsLocalized: false,
      validRelationships: ['media'],
    })

    const runGlobalUpdate = async (
      user: Principal,
      incoming: Record<string, unknown>,
      overrideAccess = false,
    ) => {
      const req = makeReq(user)
      if (!overrideAccess) {
        const updateAccess = SiteSettings.access?.update
        expect(updateAccess).toBeTypeOf('function')
        const allowed = await executeAccess({ data: incoming, req }, updateAccess as Access)
        expect(allowed).toBe(true)
      }
      const doc: Record<string, unknown> = {
        email: 'inquiry@wear-run.com',
        worksCoordinates: '32.49° N · 74.52° E',
      }
      const data: Record<string, unknown> = { ...incoming }
      await beforeValidateTraverseFields({
        collection: null,
        context: req.context,
        data,
        doc,
        fields: sanitizedFields,
        global: null,
        operation: 'update',
        overrideAccess,
        parentIndexPath: '',
        parentIsLocalized: false,
        parentPath: '',
        parentSchemaPath: '',
        req,
        siblingData: data,
        siblingDoc: doc,
      })
      return { ...doc, ...data }
    }

    const robotMerged = await runGlobalUpdate(ROBOT_USER, {
      email: 'diverted-canary@example.invalid',
      worksCoordinates: '32.50° N · 74.53° E',
    })
    expect(inquiryRecipient(robotMerged)).toBe('inquiry@wear-run.com')
    expect(robotMerged.worksCoordinates).toBe('32.50° N · 74.53° E')

    const humanMerged = await runGlobalUpdate(HUMAN_ADMIN_USER, {
      email: 'new-inquiry@wear-run.com',
    })
    expect(inquiryRecipient(humanMerged)).toBe('new-inquiry@wear-run.com')

    const localApiMerged = await runGlobalUpdate(ANONYMOUS, { email: 'seeded@wear-run.com' }, true)
    expect(inquiryRecipient(localApiMerged)).toBe('seeded@wear-run.com')
  })
})
