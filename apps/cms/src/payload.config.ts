import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { sqliteD1Adapter } from '@payloadcms/db-d1-sqlite'
import { resendAdapter } from '@payloadcms/email-resend'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { r2Storage } from '@payloadcms/storage-r2'
import { buildConfig } from 'payload'

import { DocumentVisitEmails } from './collections/DocumentVisitEmails'
import { DocumentVisits } from './collections/DocumentVisits'
import { DocumentVisitSalts } from './collections/DocumentVisitSalts'
import { Events } from './collections/Events'
import { Inquiries } from './collections/Inquiries'
import { InquiryFiles } from './collections/InquiryFiles'
import { ApplicationFiles } from './collections/ApplicationFiles'
import { Authors } from './collections/Authors'
import { CaseStudies } from './collections/CaseStudies'
import { JobApplications } from './collections/JobApplications'
import { TemplateDownloads } from './collections/TemplateDownloads'
import { JournalPosts } from './collections/JournalPosts'
import { Media } from './collections/Media'
import { Products } from './collections/Products'
import { RawUploads } from './collections/RawUploads'
import { Users } from './collections/Users'
import { eventsEndpoint } from './endpoints/events'
import { healthEndpoint } from './endpoints/health'
import { pipelinePlanEndpoint } from './endpoints/pipelinePlan'
import { publicViewerDefaultColourEndpoint, publicViewerEndpoint } from './endpoints/publicViewer'
import { BuildProcess } from './globals/BuildProcess'
import { CatalogueDefaults } from './globals/CatalogueDefaults'
import { SiteSettings } from './globals/SiteSettings'
import { drawingDatabase } from './lib/drawingDatabase'
import { reportServerErrors } from './lib/reportServerError'

const CMS_TRUSTED = {
  admin: 'https://cms.wear-run.help',
  // Only the fallback: wrangler.jsonc's VIEWER_ALLOWED_ORIGINS is the real list. The
  // garment pages are on the website's own origin since the domain move (2026-09-28).
  viewer: 'https://wear-run.com',
} as const

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// Live Worker: real bindings. `next dev`: bindings via the OpenNext dev
// context. `next build` / typegen / importmap: no DB access, so a missing
// context returns null. Payload CLI runs (migrate, seed via `payload run`)
// set PAYLOAD_LOCAL_D1=1 and get wrangler's local platform proxy so they use
// the same emulated D1/R2 state — that import is gated behind the flag and
// marked ignore so bundlers never trace wrangler's native deps into the app.
async function resolveCloudflareEnv(): Promise<CloudflareEnv | null> {
  const context = await getCloudflareContext({ async: true }).catch(() => null)
  if (context?.env) return context.env

  if (process.env.PAYLOAD_LOCAL_D1) {
    // Build the specifier at runtime so no bundler can statically resolve it.
    // `webpackIgnore`/`turbopackIgnore` keep `next build` from tracing wrangler,
    // but OpenNext runs a *second* esbuild pass over the server output that does
    // NOT honour those magic comments — a literal 'wrangler' string there gets
    // bundled into the Worker (dragging in wrangler's config loader + undici's
    // node:sqlite shim, which then fail to bundle). Obfuscating the specifier,
    // the way OpenNext does for its own wrangler import, keeps it a runtime-only
    // dynamic import that is never reached inside the deployed Worker.
    //
    // ⚠️ THE JOIN MUST DEPEND ON A RUNTIME VALUE (2026-10-23). Next 16.4's minifier folds
    // `['wr', 'angler'].join('')` into the literal `import("wrangler")`, which 16.3 did not,
    // and that put wrangler + Miniflare back in the Worker: 476 Miniflare mentions and a
    // failed wrangler dry run (`Could not resolve "sqlite"`), the exact failure that held
    // Next below 16.4 from 2026-10-14 (docs/DEPENDENCY-HOLDS.md). An environment variable is
    // unknown at build time, so nothing can fold it; this branch only runs when
    // PAYLOAD_LOCAL_D1 is set, so the separator is always '' and the name is 'wrangler'.
    const wranglerSpecifier = ['wr', 'angler'].join(process.env.PAYLOAD_LOCAL_D1 ? '' : '-')
    const { getPlatformProxy } = (await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ wranglerSpecifier
    )) as {
      getPlatformProxy: (options: {
        persist?: boolean
        configPath?: string
        remoteBindings?: boolean
      }) => Promise<{ env: CloudflareEnv }>
    }
    // PAYLOAD_MIGRATE_REMOTE=1 → open the *remote* production D1 (via the
    // migrate-only wrangler.migrate.jsonc whose D1 binding is remote:true) so the
    // gated CI migrate step applies pending migrations before the new Worker
    // serves traffic. Needs CLOUDFLARE_API_TOKEN. Everything else — local dev,
    // seed, local `migrate` — keeps using the emulated D1 exactly as before.
    if (process.env.PAYLOAD_MIGRATE_REMOTE === '1') {
      const proxy = await getPlatformProxy({
        configPath: path.resolve(dirname, '../wrangler.migrate.jsonc'),
        persist: false,
        remoteBindings: true,
      })
      return proxy.env
    }
    const proxy = await getPlatformProxy({ persist: true })
    return proxy.env
  }

  return null // build / typegen / importmap — no bindings needed
}

const env = await resolveCloudflareEnv()

/*
 * ⚠️ `||`, NOT `??`, AND ONLY FOR THIS ONE VAR. An EMPTY binding here is not a value, it
 * is the local convention: `.dev.vars` sets `PUBLIC_MEDIA_BASE_URL=` on purpose so
 * Payload serves media itself while the files live in the emulated R2 bucket. With `??`
 * that empty string WON over anything the process supplied, which made it impossible for
 * a harness to ask for production's URL shape — `apps/cms/e2e/serve.mjs` set it, Payload
 * ignored it, and ten browser tests failed locally while passing in CI, where there is no
 * `.dev.vars` and wrangler.jsonc's value applies. A local/CI split in the direction that
 * passes remotely is the worst of the two.
 *
 * Production is unaffected: its binding is a non-empty origin, so `||` and `??` behave
 * identically. `next dev` is unaffected: nothing sets this in the process there, so an
 * empty binding still falls through to `''`. The only new behaviour is that a DELIBERATE
 * process value is no longer masked by an empty binding.
 *
 * ⚠️ AND THE ORDER STAYS BINDING-FIRST. This repo has been bitten four times by a stray
 * environment variable (NODE_ENV, PORT) reaching something it should not; reversing these
 * two so the process wins outright would invite exactly that on the media host.
 */
const mediaBaseUrl = (
  env?.PUBLIC_MEDIA_BASE_URL ||
  process.env.PUBLIC_MEDIA_BASE_URL ||
  ''
).replace(/\/$/, '')

/*
 * Local-development origins join these lists only outside production. Until 2026-09-26 the
 * live CMS answered `http://localhost:5173` with `access-control-allow-credentials: true`
 * (audit 2026-09-26): a developer's laptop address trusted by production.
 */
const isProduction = process.env.NODE_ENV === 'production'

/*
 * The origins the garment data (`GET /api/public/viewer/*`) is shared with. Since audit CMS-02
 * (30 Nov 2026) this list is NOT Payload's `cors`: that applied to every route and granted
 * credentials with every origin (Payload 3.94.0 `headersWithCors`), so a page on wear-run.com was
 * trusted with an admin's session on `users/login` and `inquiries`. The endpoint grants these
 * origins itself, without credentials (`publicCors.mjs` says who calls and why none needs more).
 */
const viewerOrigins = [
  ...(env?.VIEWER_ALLOWED_ORIGINS ?? process.env.VIEWER_ALLOWED_ORIGINS ?? CMS_TRUSTED.viewer)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  ...(isProduction ? [] : ['http://localhost:5173']),
]

/*
 * Payload accepts its login cookie only from these origins. Empty (the default until
 * 2026-09-26) meant "any origin", leaving SameSite=Lax as the only guard against a forged
 * admin request. `next start`, `opennextjs-cloudflare preview` and CI are production builds,
 * so signing in to one of those locally needs its origin added here.
 */
const csrfOrigins = [CMS_TRUSTED.admin, ...(isProduction ? [] : ['http://localhost:3000'])]

// Transactional email (password resets, admin notifications). Configured only
// when a Resend API key is present, so local dev / builds without one fall back
// to Payload's console-logging email adapter instead of failing. Set the key
// with `wrangler secret put RESEND_API_KEY`; the from address/name are non-secret
// wrangler.jsonc vars. The sending domain must be verified in Resend.
const resendApiKey = env?.RESEND_API_KEY ?? process.env.RESEND_API_KEY ?? ''
const emailFromAddress =
  env?.EMAIL_FROM_ADDRESS ?? process.env.EMAIL_FROM_ADDRESS ?? 'noreply@wear-run.help'
const emailFromName = env?.EMAIL_FROM_NAME ?? process.env.EMAIL_FROM_NAME ?? 'RUN APPAREL'

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: ' — RUN APPAREL CMS',
    },
    components: {
      // Replaces the built-in "here are your collections" landing page with
      // "what needs doing" — see views/Dashboard.tsx for why, and for what was
      // verified against the installed Payload 3.86.0 typings/runtime before
      // relying on this key (it is read one layer deeper than it looks: by
      // @payloadcms/next's own DashboardView, not by the top-level router).
      // No `path` on this entry — see Dashboard.tsx's access-control note for
      // why that specifically matters here.
      views: {
        dashboard: {
          Component: '/views/Dashboard#Dashboard',
        },
      },
    },
  },
  collections: [
    Users,
    Media,
    RawUploads,
    Products,
    Events,
    Inquiries,
    InquiryFiles,
    // The careers form (Phase 2, 2026-10-07): applications and their CVs, as private as inquiries.
    JobApplications,
    ApplicationFiles,
    // The tech-pack template's downloads (C1, owner approved 6 Nov 2026): as private as inquiries.
    TemplateDownloads,
    Authors,
    JournalPosts,
    CaseStudies,
    DocumentVisits,
    DocumentVisitSalts,
    DocumentVisitEmails,
  ],
  globals: [SiteSettings, CatalogueDefaults, BuildProcess],
  // The two-segment route is registered first so it wins over the one-segment
  // route for /n001/navy, whatever order the router happens to try them in.
  endpoints: [
    publicViewerEndpoint,
    publicViewerDefaultColourEndpoint,
    healthEndpoint,
    eventsEndpoint,
    pipelinePlanEndpoint,
  ],
  // Payload answers its own errors, so Next's onRequestError never sees a REST 500; this is
  // the only door to Sentry for them (issue #189, lib/reportServerError.ts).
  hooks: {
    afterError: [reportServerErrors],
  },
  /*
   * ⚠️ EMPTY ON PURPOSE (audit CMS-02, 30 Nov 2026). No route of Payload's is read from another
   * origin with a cookie: the admin is same-origin, the robots call server to server, and the one
   * cross-origin reader, the viewer, reads only the garment data, which grants its own origins
   * (`viewerOrigins`, via `custom` below) without credentials. A non-empty list here would
   * answer EVERY route, login included, with `Access-Control-Allow-Credentials: true`.
   * `src/publicCors.test.ts` asks a built config what it answers, so a list put back fails.
   */
  cors: [],
  // Server-only settings Payload carries for code that reads `req.payload.config`. Never sent to
  // the admin's browser (that is `admin.custom`).
  custom: { viewerOrigins },
  csrf: csrfOrigins,
  editor: lexicalEditor(),
  ...(resendApiKey
    ? {
        email: resendAdapter({
          apiKey: resendApiKey,
          defaultFromAddress: emailFromAddress,
          defaultFromName: emailFromName,
        }),
      }
    : {}),
  secret: env?.PAYLOAD_SECRET ?? process.env.PAYLOAD_SECRET ?? '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: sqliteD1Adapter({
    // Cast: the binding is absent only in CLI contexts that never open the DB.
    // A drawing the shared store keeps reads through its own session, so the database's nearby
    // copies can answer it without ever serving content older than a save (lib/drawingDatabase.ts,
    // which says why Payload's own read-replica switch stays off).
    binding: drawingDatabase(env?.D1 as D1Database),
    // Drizzle "push" (auto-sync the dev database from the config) defaults to ON
    // outside production. It silently competes with the migrations below for the
    // role of source-of-truth, and it does not run their data backfills — on
    // 2026-07-29 `pnpm migrate` opened with "You're about to delete colourways
    // table with 3 items" instead of applying the migration that MOVES those
    // three rows onto their product. Off, so local and production apply the same
    // committed migrations. Schema changes now need `pnpm migrate:create`.
    push: false,
    // NOTE: migrations are NOT applied on the deployed Worker. They run in an
    // explicit, gated CI step (`.github/workflows/ci.yml` → the "Apply pending
    // D1 migrations" step of the `deploy` job applies pending migrations to the
    // *remote* production D1 *before* the new Worker is deployed; there is no
    // separate `migrate` job). The old cold-start `prodMigrations` path is
    // deliberately removed — running migrations lazily on first request hung in
    // production once. Committed migrations in ./migrations remain the single
    // source of truth; `pnpm --filter @run-apparel/cms migrate` applies them to
    // the local emulated D1 for development.
  }),
  // No `sharp`: image transforms are unavailable on Workers — posters are
  // optimised by the asset pipeline before upload instead.
  graphQL: {
    disable: true,
  },
  // ⚠️ PAYLOAD v4: storage adapters move OUT of `plugins` and into a new
  // top-level `storage` key — "declaring adapters inside `plugins` no longer
  // works". That key does not exist in 3.86, so the move cannot be made early.
  // Keeping both adapters in this one array is the next best thing: the upgrade
  // becomes `plugins: []` + `storage: storageAdapters`, with nothing else to
  // untangle. See docs/RAW-UPLOAD-PIPELINE.md for the storage-r2 patch, which
  // also has to be re-tested against v4's shared upload-instructions endpoint.
  plugins: [
    r2Storage({
      bucket: env?.R2 as R2Bucket,
      collections: {
        media: mediaBaseUrl
          ? {
              // Public R2 domain configured: hand the browser direct,
              // long-lived media URLs.
              disablePayloadAccessControl: true,
              generateFileURL: ({ filename: name, prefix }) =>
                [mediaBaseUrl, prefix, name].filter(Boolean).join('/'),
            }
          : true, // fallback: media streams through the CMS (fine for dev)
      },
    }),
    // Separate, PRIVATE ingest bucket for un-processed raw CLO uploads. Kept off
    // the public media domain so a raw file is never buyer-facing (RawUploads is
    // admin/editor-only and this bucket has no custom domain). `clientUploads`
    // uploads the file straight to R2 in 5 MB chunks, so ~350 MB files bypass the
    // ~100 MB Worker body limit and show real progress instead of a dead spinner.
    r2Storage({
      bucket: env?.R2_INGEST as R2Bucket,
      // Chunked direct-to-R2 upload for this instance's collections. Access to
      // the signed multipart-upload endpoint defaults to each collection's
      // `create` access (admin/editor), so only authenticated staff can start an
      // upload. No public URL generation (this bucket has no custom domain).
      clientUploads: true,
      collections: {
        'raw-uploads': true,
      },
    }),
    // Third, PRIVATE bucket for files buyers attach to the contact form (2026-09-29).
    // ⚠️ `true`, with NO generateFileURL and NO disablePayloadAccessControl: every download
    // must pass through Payload's `read` check (signed-in people only) — see InquiryFiles.ts.
    // No `clientUploads` either: the public form posts to our own route, which checks each
    // file's bytes before anything is written (25 MB in total fits a Worker request body).
    r2Storage({
      bucket: env?.R2_INQUIRY as R2Bucket,
      collections: {
        'inquiry-files': true,
        // Applicants' CVs share this PRIVATE bucket under careers/ (owner, F23, 2026-10-07): the
        // same closed posture, no new Cloudflare resource. The same two settings stay absent.
        'application-files': { prefix: 'careers' },
      },
    }),
  ],
})
