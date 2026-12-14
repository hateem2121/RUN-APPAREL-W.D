import type { Access, PayloadRequest } from 'payload'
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
import { TemplateDownloads } from './TemplateDownloads'

/**
 * Customer, applicant, visitor and editorial records are deleted by a person, never by an API key
 * (first six collections: health check 2026-12-03; `TemplateDownloads`: added after the
 * security finding of 12 Dec 2026; `CaseStudies`, `JournalPosts`, `Authors`: added 13 Dec 2026).
 *
 * WHAT WOULD HAVE TO BREAK FOR THIS TO FAIL. The robot in production is an ADMIN that signs in
 * with `users API-Key` (D1 `users`, read 2026-10-26), and Payload marks it `_strategy: 'api-key'`
 * (`auth/strategies/apiKey.js`). These seven used `delete: isAdmin`, which admits that key, so a
 * leaked robot key could erase a buyer's inquiry, a CV or a template request / suppression record.
 * Nothing deletes them by key: the Inquiries and JobApplications hooks use the Local API, the
 * events prune is `wrangler d1 execute` (nightly-backup.yml), old visit lines go in raw D1
 * (infra/apex-404/weekly.js) and expired template downloads are pruned in raw D1
 * (apps/cms/templateDownloadRetention.mjs). Switch one back to `isAdmin` and its row here fails.
 */

type Principal = { role?: string; _strategy?: string } | null
const ask = (rule: unknown, user: Principal) =>
  (rule as Access)({ req: { user } as unknown as PayloadRequest })

const adminPerson = { role: 'admin', _strategy: 'local-jwt' }
const adminRobot = { role: 'admin', _strategy: 'api-key' }
const editorPerson = { role: 'editor', _strategy: 'local-jwt' }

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

it('negative control: the rule these replaced admits the admin robot key', () => {
  expect(ask(isAdmin, adminRobot)).toBe(true)
})
