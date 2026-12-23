import type { CollectionConfig } from 'payload'
import {
  isAdminOrEditor,
  isAdminOrEditorPerson,
  isAdminPerson,
  isSignedInPerson,
} from '../access/roles'
import { keptPagesAfterChange, keptPagesAfterDelete } from '../lib/contentVersion'
import {
  clientPermissionRequired,
  lockPublishedSlug,
  markFirstPublished,
  requireShareImageSize,
  validSlug,
} from '../lib/journalHooks'
import { firstPublishedAtField, publishedOrSignedIn } from './JournalPosts'
import { IMAGE_MIME_TYPES } from './mediaRules'

/**
 * A case study (PLAN.md D9, E7, Phase 5): what was made, for whom, how many, how long, the
 * challenge, what we did and the result, with the client's name and words only with their
 * permission. Drafts, access and hooks as `JournalPosts`.
 *
 * `/case-studies` is indexable and listed from day one, even empty (owner, 2026-10-07: "Show them
 * right away", replacing T5's `noindex` until the first one is published).
 */
export const CaseStudies: CollectionConfig = {
  slug: 'case-studies',
  labels: { singular: 'Case study', plural: 'Case studies' },
  admin: {
    group: 'Website',
    useAsTitle: 'title',
    defaultColumns: ['title', '_status', 'updatedAt'],
    description:
      'Stories of real orders for the website. Name the client or quote them only with their permission. Only a published case study is shown.',
  },
  versions: { drafts: true, maxPerDoc: 25 },
  access: {
    read: publishedOrSignedIn,
    // Every draft lives in the version history; Payload sets no default here (any caller signed in).
    readVersions: isSignedInPerson,
    // `create` keeps `isAdminOrEditor` so `scripts/publish-case-study.mjs` can POST published
    // case studies with `CMS_API_KEY`; that script never PATCHes or DELETEs.
    create: isAdminOrEditor,
    update: isAdminOrEditorPerson,
    delete: isAdminPerson,
  },
  hooks: {
    beforeChange: [lockPublishedSlug, markFirstPublished, requireShareImageSize],
    afterChange: [keptPagesAfterChange],
    afterDelete: [keptPagesAfterDelete],
  },
  fields: [
    { name: 'title', type: 'text', required: true, maxLength: 70 },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      validate: (value: unknown) => validSlug(value),
      admin: {
        description:
          'The end of the address: wear-run.com/case-studies/<this>. It cannot change once published.',
      },
    },
    { name: 'description', type: 'textarea', required: true, maxLength: 160 },
    firstPublishedAtField,
    {
      name: 'clientDescription',
      label: 'For whom',
      type: 'text',
      required: true,
      admin: { description: 'Without a name, for example "a cycling club in the UK".' },
    },
    { name: 'clientNamed', label: 'Show the client’s name', type: 'checkbox', defaultValue: false },
    {
      name: 'clientName',
      type: 'text',
      admin: { condition: (data) => Boolean(data?.clientNamed) },
    },
    { name: 'whatWasMade', label: 'What was made', type: 'text', required: true },
    { name: 'quantity', label: 'How many', type: 'text', required: true },
    {
      name: 'timeline',
      // "When", not "How long" (owner, 2026-11-28): the hub promises dates as a month and year.
      label: 'When',
      type: 'text',
      required: true,
      admin: { description: 'A month and year, for example "August 2026".' },
    },
    {
      name: 'fabricWeight',
      label: 'Fabric weight (GSM)',
      type: 'text',
      admin: { description: 'Optional. For example "165 GSM polyester interlock".' },
    },
    {
      name: 'stitchClass',
      label: 'Stitch class',
      type: 'text',
      admin: { description: 'Optional. For example "4-thread overlock, 3-needle flatlock".' },
    },
    {
      name: 'decorationMethod',
      label: 'Decoration method',
      type: 'text',
      admin: { description: 'Optional. For example "All-over sublimation, silicon transfer".' },
    },
    {
      name: 'aqlLevel',
      label: 'AQL level',
      type: 'text',
      admin: { description: 'Optional. For example "AQL 2.5 major / 4.0 minor".' },
    },
    {
      name: 'leadTime',
      label: 'Lead time',
      type: 'text',
      admin: { description: 'Optional. For example "5 weeks from sample approval".' },
    },
    { name: 'challenge', label: 'The challenge', type: 'textarea', required: true },
    { name: 'whatWeDid', label: 'What we did', type: 'textarea', required: true },
    { name: 'result', label: 'The result', type: 'textarea', required: true },
    { name: 'clientQuote', label: 'The client’s words', type: 'textarea' },
    { name: 'quoteAttribution', type: 'text' },
    {
      name: 'clientPermission',
      label: 'The client agreed to be named or quoted',
      type: 'checkbox',
      defaultValue: false,
      validate: (value: unknown, { siblingData }: { siblingData: Record<string, unknown> }) =>
        clientPermissionRequired(value, siblingData),
    },
    {
      name: 'images',
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      filterOptions: { mimeType: { in: [...IMAGE_MIME_TYPES] } },
    },
    {
      name: 'relatedProducts',
      label: 'Garments',
      type: 'relationship',
      relationTo: 'products',
      hasMany: true,
    },
    {
      name: 'shareImage',
      type: 'upload',
      relationTo: 'media',
      required: true,
      filterOptions: { mimeType: { in: [...IMAGE_MIME_TYPES] } },
      admin: {
        description: 'The picture shown when the case study is shared. At least 1200 × 630.',
      },
    },
  ],
}
