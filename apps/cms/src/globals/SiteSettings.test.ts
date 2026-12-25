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

  // 25 Dec 2026: no page reads it, so an edit did nothing. Its columns stay: a D1 rebuild is a hazard.
  it('hides the retired inquiry template, and keeps its three fields for the stored row', () => {
    const field = (
      SiteSettings.fields as {
        name?: string
        admin?: { hidden?: boolean }
        fields?: { name: string }[]
      }[]
    ).find((f) => f.name === 'inquiryTemplate')
    expect(field?.admin?.hidden).toBe(true)
    expect(field?.fields?.map((f) => f.name)).toEqual(['subject', 'bodyIntro', 'microcopy'])
  })
})

describe('SiteSettings access control', () => {
  const emailField = SiteSettings.fields.find(
    (field) => 'name' in field && field.name === 'email',
  ) as { access?: { update?: FieldAccess } } | undefined

  it('keeps global read open to authenticated callers (including the robot for logo reads) and refuses anonymous', () => {
    expect(runRule(SiteSettings.access?.read, ROBOT_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.read, HUMAN_ADMIN_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.read, EDITOR_USER)).toBe(true)
    expect(runRule(SiteSettings.access?.read, ANONYMOUS)).toBe(false)
  })

  it('restricts global updates to a signed-in human admin and refuses API keys and editors', () => {
    const rule = SiteSettings.access?.update
    expect(
      rule,
      'SiteSettings.access.update must be defined so API keys cannot change whatsappNumber, socialLinks, or email',
    ).toBeTypeOf('function')
    expect(runRule(rule, ROBOT_USER)).toBe(false)
    expect(runRule(rule, HUMAN_ADMIN_USER)).toBe(true)
    expect(runRule(rule, EDITOR_USER)).toBe(false)
    expect(runRule(rule, ANONYMOUS)).toBe(false)
  })

  it('keeps the email field-level guard as a second layer for signed-in human admins only', () => {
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

  it('blocks an admin API-key global update in Payload executeAccess and preserves the email field-level second layer', async () => {
    const sanitizedFields = await sanitizeFields({
      config: { localization: false } as never,
      fields: SiteSettings.fields,
      parentIsLocalized: false,
      validRelationships: ['media'],
    })

    const updateAccess = SiteSettings.access?.update
    expect(updateAccess).toBeTypeOf('function')

    // Global gate refuses the robot's admin API key and editors (protecting whatsappNumber,
    // socialLinks, email, and all other SiteSettings fields).
    await expect(
      executeAccess(
        {
          data: {
            whatsappNumber: '+15550199999',
            socialLinks: [{ label: 'Fake', url: 'https://attacker.example' }],
          },
          disableErrors: true,
          req: makeReq(ROBOT_USER),
        },
        updateAccess as Access,
      ),
    ).resolves.toBe(false)

    await expect(
      executeAccess(
        {
          data: { whatsappNumber: '+15550199999' },
          disableErrors: true,
          req: makeReq(EDITOR_USER),
        },
        updateAccess as Access,
      ),
    ).resolves.toBe(false)

    const runFieldTraversal = async (
      user: Principal,
      incoming: Record<string, unknown>,
      overrideAccess = false,
    ) => {
      const req = makeReq(user)
      const doc: Record<string, unknown> = {
        email: 'inquiry@wear-run.com',
        whatsappNumber: '+923361777313',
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

    // Second layer: even in field traversal alone, an admin API key cannot change `email`.
    const robotFieldMerged = await runFieldTraversal(ROBOT_USER, {
      email: 'diverted-canary@example.invalid',
    })
    expect(inquiryRecipient(robotFieldMerged)).toBe('inquiry@wear-run.com')

    // Signed-in human admin passes both the global gate and field traversal.
    await expect(
      executeAccess(
        {
          data: { email: 'new-inquiry@wear-run.com', whatsappNumber: '+15550100123' },
          disableErrors: true,
          req: makeReq(HUMAN_ADMIN_USER),
        },
        updateAccess as Access,
      ),
    ).resolves.toBe(true)

    const humanMerged = await runFieldTraversal(HUMAN_ADMIN_USER, {
      email: 'new-inquiry@wear-run.com',
      whatsappNumber: '+15550100123',
    })
    expect(inquiryRecipient(humanMerged)).toBe('new-inquiry@wear-run.com')
    expect(humanMerged.whatsappNumber).toBe('+15550100123')

    // Local API (`overrideAccess: true`, e.g. seed.ts) continues to work.
    const localApiMerged = await runFieldTraversal(
      ANONYMOUS,
      { email: 'seeded@wear-run.com' },
      true,
    )
    expect(inquiryRecipient(localApiMerged)).toBe('seeded@wear-run.com')
  })
})
