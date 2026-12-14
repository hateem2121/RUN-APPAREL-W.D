import { type Access, executeAccess, type PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'
import { isAdmin } from '../access/roles'
import { ApplicationFiles } from './ApplicationFiles'
import { Authors } from './Authors'
import { CaseStudies } from './CaseStudies'
import { DocumentVisits } from './DocumentVisits'
import { Events } from './Events'
import { Inquiries } from './Inquiries'
import { InquiryFiles } from './InquiryFiles'
import { JobApplications } from './JobApplications'
import { JournalPosts } from './JournalPosts'
import { Products } from './Products'
import { RawUploads } from './RawUploads'
import { TemplateDownloads } from './TemplateDownloads'

/**
 * Customer, applicant, visitor, editorial, product and raw-upload records are deleted by a person,
 * never by an API key (first six collections: health check 2026-12-03; `TemplateDownloads`: added
 * after the security finding of 12 Dec 2026; `CaseStudies`, `JournalPosts`, `Authors`, `Products`
 * and `RawUploads`: added 13 Dec 2026).
 *
 * WHAT WOULD HAVE TO BREAK FOR THIS TO FAIL. The robot in production is an ADMIN that signs in
 * with `users API-Key` (D1 `users`, read 2026-10-26), and Payload marks it `_strategy: 'api-key'`
 * (`auth/strategies/apiKey.js`). These twelve used `delete: isAdmin`, which admits that key, so a
 * leaked robot key could erase a buyer's inquiry, a CV, a template request / suppression record,
 * editorial pages, a live garment page, or a raw CLO upload record. Nothing deletes them by key:
 * the Inquiries and JobApplications hooks use the Local API, the events prune is
 * `wrangler d1 execute` (nightly-backup.yml), old visit lines go in raw D1
 * (infra/apex-404/weekly.js), expired template downloads are pruned in raw D1
 * (apps/cms/templateDownloadRetention.mjs), and the shrink robot only reads or patches `products`
 * and `raw-uploads` (it deletes only `media`). Switch one back to `isAdmin` and its row here fails.
 */

type Principal = { id?: string; role?: string; _strategy?: string } | null
const ask = (rule: unknown, user: Principal) =>
  (rule as Access)({ req: { user } as unknown as PayloadRequest })

const makeReq = (user: Principal): PayloadRequest =>
  ({
    context: {},
    payload: {
      config: { localization: false },
      logger: { warn: () => {}, error: () => {} },
    },
    user,
  }) as unknown as PayloadRequest

const adminPerson = { id: '1', role: 'admin', _strategy: 'local-jwt' }
const adminRobot = { id: '3', role: 'admin', _strategy: 'api-key' }
const editorPerson = { id: '2', role: 'editor', _strategy: 'local-jwt' }

describe.each([
  ['Inquiries', Inquiries],
  ['JobApplications', JobApplications],
  ['InquiryFiles', InquiryFiles],
  ['ApplicationFiles', ApplicationFiles],
  ['Events', Events],
  ['DocumentVisits', DocumentVisits],
  ['TemplateDownloads', TemplateDownloads],
  ['CaseStudies', CaseStudies],
  ['JournalPosts', JournalPosts],
  ['Authors', Authors],
  ['Products', Products],
  ['RawUploads', RawUploads],
])('%s delete access', (_name, collection) => {
  it('refuses the admin robot key, an editor and a visitor', () => {
    expect(ask(collection.access?.delete, adminRobot)).toBe(false)
    expect(ask(collection.access?.delete, editorPerson)).toBe(false)
    expect(ask(collection.access?.delete, null)).toBe(false)
  })

  it('still lets an admin signed in as a person delete', () => {
    expect(ask(collection.access?.delete, adminPerson)).toBe(true)
  })
})

describe.each([
  ['Products', Products],
  ['RawUploads', RawUploads],
])('%s delete access via Payload executeAccess', (_name, collection) => {
  it('denies the admin robot API key and allows a signed-in human admin', async () => {
    const deleteAccess = collection.access?.delete
    expect(deleteAccess).toBeTypeOf('function')
    await expect(
      executeAccess({ disableErrors: true, req: makeReq(adminRobot) }, deleteAccess as Access),
    ).resolves.toBe(false)
    await expect(
      executeAccess({ disableErrors: true, req: makeReq(adminPerson) }, deleteAccess as Access),
    ).resolves.toBe(true)
  })
})

it('negative control: the rule these replaced admits the admin robot key', () => {
  expect(ask(isAdmin, adminRobot)).toBe(true)
})
