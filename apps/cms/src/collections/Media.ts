import { checkModelTextures } from '@run-apparel/shared'
import { APIError, type CollectionConfig } from 'payload'
import {
  isAdmin,
  isAdminFieldLevel,
  isAdminOrEditor,
  isAuthenticated,
  isAuthenticatedFieldLevel,
} from '../access/roles'
import { keptPagesAfterChange, keptPagesAfterDelete } from '../lib/contentVersion'
import {
  IMAGE_MIME_TYPES,
  MODEL_MIME_TYPES,
  SIZE_WARNING_BYTES,
  checkMediaUpload,
} from './mediaRules'

// Built from the same two lists the media pickers filter on (mediaRules.ts), so
// a type that can be uploaded is always a type that can then be selected. They
// were separate literals until 2026-08-09 and nothing would have caught a drift.
// `MODEL_MIME_TYPES` already carries 'application/octet-stream' — browsers
// frequently upload .glb as a generic binary stream, and the hook below verifies
// the extension for those.
const ALLOWED_MIME_TYPES = [
  ...MODEL_MIME_TYPES,
  ...IMAGE_MIME_TYPES,
  // Extension, not a MIME type — deliberate. @payloadcms/ui builds the file
  // input's `accept` attribute by joining this array verbatim, and macOS has no
  // UTI for model/gltf-binary, so without a literal '.glb' the picker greys out
  // GLB files and they cannot be selected at all. Payload's `validateMimeType`
  // compares with `startsWith`, so this entry can never match a real MIME type —
  // it is inert for validation and only fixes the picker.
  '.glb',
]

function matchesMediaId(value: unknown, mediaId: number | string): boolean {
  const id = value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
  return id != null && String(id) === String(mediaId)
}

function hasRichTextMediaReference(node: unknown, mediaId: number | string): boolean {
  if (!node || typeof node !== 'object') return false
  const record = node as Record<string, unknown>
  if (
    record.type === 'upload' &&
    record.relationTo === 'media' &&
    matchesMediaId(record.value, mediaId)
  ) {
    return true
  }
  if ('root' in record && hasRichTextMediaReference(record.root, mediaId)) {
    return true
  }
  if (Array.isArray(record.children)) {
    for (const child of record.children) {
      if (hasRichTextMediaReference(child, mediaId)) return true
    }
  }
  return false
}

export const Media: CollectionConfig = {
  slug: 'media',
  // See Products.ts — pinned against Payload v4 flipping the default to ON.
  versions: false,
  // BETA, accepted deliberately on 2026-08-10 against installed Payload 3.86.0:
  // the type's own doc comment on `Config.folders` reads "This feature may
  // change in minor versions until it is fully stable." At 100+ garments the
  // media library is ~1,000 files in one flat list — unusable — so the owner
  // took the beta risk. NOTE the property is top-level `folders`, not
  // `admin.folders`: verified against payload@3.86.0's own
  // `CollectionConfig`/`SanitizedCollectionConfig` types
  // (dist/collections/config/types.d.ts), which declare `folders` as a
  // sibling of `admin`, and against `sanitize.js`, which reads
  // `config.collections[i].folders` (not `.admin.folders`) to decide whether
  // to attach the hidden folder-relationship field.
  folders: true,
  labels: { singular: 'Photo or 3D file', plural: 'Photos & 3D files' },
  admin: {
    group: 'Content',
    description:
      'Every picture and finished 3D file used on the website. Shrunk 3D files arrive here on their own once your CLO upload has been processed — you rarely need to add anything by hand.',
  },
  access: {
    // ⚠️ THIS WAS `() => true` UNTIL 2026-09-05, AND THE REASONING WAS WRONG TWICE.
    //
    // It said: "poster and model files are public by nature (they render on the
    // public viewer), so the COLLECTION stays readable without auth." The files are
    // public — they are served straight from R2 at media.wear-run.help, which this
    // setting does not govern at all. What was public was the *index*: measured
    // 2026-09-05, an unauthenticated `GET /api/media?limit=200` returned **all 68
    // documents in one request** — 11 GLB URLs totalling 51.2 MB, 55 posters, every
    // filename, size and dimension, plus `alt` strings carrying the pipeline's own
    // preset labels ("shrunk 2026-09-04, 1.8 MB, Highest quality — bigger file").
    // Two of the 13 models were orphans no product references, including the
    // superseded 28.3 MB flagship.
    //
    // The bucket itself correctly refuses to list its contents (`GET
    // media.wear-run.help/` → 404). This endpoint made that protection pointless: a
    // competitor no longer had to guess a filename, they could ask for the manifest.
    //
    // The 2026-08-30 fix put THREE reviewer fields behind `isAuthenticatedFieldLevel`
    // and left the collection open, because the comment above framed the problem as
    // "a public collection is not the same as public fields". True, but it treated
    // the enumeration itself as harmless, and it is not.
    //
    // ⚠️ NARROWING THIS DOES NOT AFFECT THE VIEWER, and the proof already exists in
    // production rather than in an argument: `Products.read` has been
    // `isAuthenticated` all along, and `GET /api/public/viewer/:product/:colourway`
    // serves all 55 states to anonymous visitors regardless. That endpoint reaches
    // the data through the LOCAL API (`req.payload.find`, publicViewer.ts), whose
    // `overrideAccess` defaults to true, and it populates media at `depth: 1`. If
    // access control reached it, Products would already have broken it.
    //
    // Every other HTTP caller authenticates: the shrink robot sends
    // `Authorization: users API-Key` via `cmsFetch` (apps/shrink/src/cms.ts), and so
    // does scripts/find-orphan-media.mjs.
    read: isAuthenticated,
    create: isAdminOrEditor,
    update: isAdminOrEditor,
    delete: isAdmin,
  },
  upload: {
    mimeTypes: ALLOWED_MIME_TYPES,
    // No imageSizes: sharp-based processing is unavailable on Workers; posters
    // are pre-rendered/optimised before upload (see asset pipeline README).
  },
  hooks: {
    beforeValidate: [
      ({ data, req, operation }) => {
        const filename = (data?.filename ?? '') as string
        const { sizeWarning } = checkMediaUpload({
          filename,
          mimeType: (data?.mimeType ?? '') as string,
          filesize: (data?.filesize ?? 0) as number,
        })
        // Verify the uploaded bytes, not a caller's verdict. Existing metadata-only updates
        // stay usable; every new/replacement model must pass the same raster gate as processing.
        const file = req.file
        const isModel =
          (file?.name ?? filename).toLowerCase().endsWith('.glb') ||
          (file?.mimetype ?? data?.mimeType) === 'model/gltf-binary'
        if (isModel && (file || operation === 'create')) {
          if (!file?.data)
            throw new APIError(
              'The 3D file bytes are missing, so its images could not be verified. Upload the complete processed GLB.',
              400,
            )
          const check = checkModelTextures(new Uint8Array(file.data))
          if (!check.ok)
            throw new APIError(`This 3D file was not saved. ${check.problems.join(' ')}`, 400)
        }
        if (sizeWarning) {
          req.payload.logger.warn(
            `Media upload "${filename}" is ${(((data?.filesize ?? 0) as number) / 1024 / 1024).toFixed(1)} MB — heavier than the ${SIZE_WARNING_BYTES / 1024 / 1024} MB mobile guideline.`,
          )
        }
        return data
      },
    ],
    beforeDelete: [
      /**
       * Refuse to delete a file a published product is still using.
       *
       * This is the hole that left N001 live with an empty 3D stage: the publish
       * gate only runs when the PRODUCT is saved, and the database sets the
       * reference to NULL on delete. So deleting the model from the media library
       * walked straight past every check — the product stayed "published" and
       * "colours checked" while pointing at nothing, and the only symptom was a
       * blank box for anyone scanning the QR code.
       *
       * Blocking the delete is the right end to fix it. Silently un-publishing
       * the product would take a live page down without anyone being told.
       */
      async ({ id, req }) => {
        // Run all five reference checks in one parallel wave with pagination and joins
        // disabled and minimal field projections: removes COUNT(*) queries, the
        // products.rawUploads join, and the serial journal-posts pagination loop
        // (11+ serial D1 round trips -> 1 parallel wave of 5 single-trip queries).
        const [inUse, journalRefs, journalPosts, caseStudyRefs, authorRefs] = await Promise.all([
          req.payload.find({
            collection: 'products',
            where: {
              and: [
                { status: { equals: 'published' } },
                {
                  or: [
                    { glbAsset: { equals: id } },
                    { posterFallback: { equals: id } },
                    { 'colourways.posterPreview': { equals: id } },
                    { 'colourways.glbAsset': { equals: id } },
                    { 'colourways.renderImage': { equals: id } },
                    { 'colourways.renderScreen': { equals: id } },
                  ],
                },
              ],
            },
            limit: 5,
            depth: 0,
            pagination: false,
            joins: false,
            select: { productName: true },
            req,
          }),
          // Payload types `joins` as `never` on collections without current join fields;
          // passing `joins: false` at runtime keeps all five queries join-free even if
          // a join field is added later.
          req.payload.find({
            collection: 'journal-posts',
            where: {
              or: [{ heroImage: { equals: id } }, { shareImage: { equals: id } }],
            },
            limit: 5,
            depth: 0,
            pagination: false,
            joins: false as never,
            select: { title: true },
            req,
          }),
          req.payload.find({
            collection: 'journal-posts',
            depth: 0,
            pagination: false,
            joins: false as never,
            select: { title: true, body: true },
            req,
          }),
          req.payload.find({
            collection: 'case-studies',
            where: {
              or: [{ images: { in: [id] } }, { shareImage: { equals: id } }],
            },
            limit: 5,
            depth: 0,
            pagination: false,
            joins: false as never,
            select: { title: true },
            req,
          }),
          req.payload.find({
            collection: 'authors',
            where: { photo: { equals: id } },
            limit: 5,
            depth: 0,
            pagination: false,
            joins: false as never,
            select: { name: true },
            req,
          }),
        ])

        if (inUse.docs.length > 0) {
          const names = inUse.docs.map((doc) => `“${String(doc.productName)}”`).join(', ')
          throw new APIError(
            `This file is still being used by ${names}, which ${inUse.docs.length === 1 ? 'is' : 'are'} published. ` +
              'Deleting it would leave an empty space where the garment should be. ' +
              `Open ${inUse.docs.length === 1 ? 'that product' : 'those products'} first and either swap in a replacement file or set ${inUse.docs.length === 1 ? 'it' : 'them'} back to Draft.`,
            400,
          )
        }

        if (journalRefs.docs.length > 0) {
          const titles = journalRefs.docs
            .map((doc) => `“${String((doc as { title?: unknown }).title ?? doc.id)}”`)
            .join(', ')
          throw new APIError(
            `This file is still being used by Journal ${journalRefs.docs.length === 1 ? 'post' : 'posts'} ${titles}. ` +
              'Replace or remove the image there before deleting this file.',
            400,
          )
        }

        const bodyMatches = journalPosts.docs.filter((doc) =>
          hasRichTextMediaReference((doc as { body?: unknown }).body, id),
        )
        if (bodyMatches.length > 0) {
          const titles = bodyMatches
            .slice(0, 5)
            .map((doc) => `“${String((doc as { title?: unknown }).title ?? doc.id)}”`)
            .join(', ')
          throw new APIError(
            `This file is still embedded in the body of Journal ${bodyMatches.length === 1 ? 'post' : 'posts'} ${titles}. ` +
              'Remove it from the post body before deleting this file.',
            400,
          )
        }

        if (caseStudyRefs.docs.length > 0) {
          const titles = caseStudyRefs.docs
            .map((doc) => `“${String((doc as { title?: unknown }).title ?? doc.id)}”`)
            .join(', ')
          throw new APIError(
            `This file is still being used by case ${caseStudyRefs.docs.length === 1 ? 'study' : 'studies'} ${titles}. ` +
              'Replace or remove the image there before deleting this file.',
            400,
          )
        }

        if (authorRefs.docs.length > 0) {
          const names = authorRefs.docs
            .map((doc) => `“${String((doc as { name?: unknown }).name ?? doc.id)}”`)
            .join(', ')
          throw new APIError(
            `This file is still being used as the photo for ${authorRefs.docs.length === 1 ? 'author' : 'authors'} ${names}. ` +
              'Replace or clear the author photo before deleting this file.',
            400,
          )
        }
      },
    ],
    // A picture's change reaches the website's kept pages (pageCache.mjs, polish X15).
    afterChange: [keptPagesAfterChange],
    afterDelete: [keptPagesAfterDelete],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
      admin: {
        description:
          'Descriptive alternative text, e.g. "Velocity Performance Tee in Navy, front three-quarter view".',
      },
    },
    {
      name: 'sourceReference',
      type: 'text',
      access: {
        read: isAdminFieldLevel,
        create: isAdminFieldLevel,
        update: isAdminFieldLevel,
      },
      admin: {
        description:
          'ADMIN ONLY — internal pointer to the CLO source (.zprj) location. Never exposed publicly and never uploaded here.',
      },
    },
    {
      name: 'sizeWarning',
      access: { read: isAuthenticatedFieldLevel },
      type: 'checkbox',
      admin: {
        readOnly: true,
        description: 'Automatically ticked when the file exceeds the 8 MB mobile guideline.',
      },
      hooks: {
        beforeChange: [
          ({ siblingData }) => ((siblingData?.filesize ?? 0) as number) > SIZE_WARNING_BYTES,
        ],
      },
    },
    {
      name: 'artworkVerdict',
      access: {
        read: isAuthenticatedFieldLevel,
        create: isAdminFieldLevel,
        update: isAdminFieldLevel,
      },
      type: 'select',
      label: 'Printed artwork',
      options: [
        { label: 'Not checked', value: 'unknown' },
        { label: 'Looks fine', value: 'ok' },
        { label: 'Damaged — will not publish', value: 'damaged' },
      ],
      admin: {
        readOnly: true,
        description:
          'Written by the shrink robot. “Damaged” means printed logos or lettering were torn while the file was made smaller, and the product will refuse to publish until the file is replaced.',
      },
    },
    {
      name: 'artworkOverrideReason',
      access: { read: isAuthenticatedFieldLevel },
      type: 'textarea',
      label: 'Publish anyway — reason',
      admin: {
        // Only meaningful on a damaged file; hidden otherwise so the normal path
        // shows one fewer thing to wonder about.
        condition: (_, siblingData) => siblingData?.artworkVerdict === 'damaged',
        description:
          'Write why this file is acceptable despite the warning — e.g. “this garment has no printed artwork”. Any text here lets it publish, and it stays on the record.',
      },
    },
  ],
}
