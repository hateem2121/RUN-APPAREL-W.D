import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Somewhere to keep a 3D model load's two numbers: `events.duration_ms` and `events.bytes`
 * (the `durationMs` and `bytes` fields in collections/Events.ts).
 *
 * WHY. Stage.tsx has measured 3D garment load duration and downloaded byte length on every
 * visit, dispatching both on `run:analytics` for `model_loaded`, but `telemetry.ts` discarded
 * them and `events` had no columns to hold them. Storing both in first-party D1 telemetry lets
 * us measure real-user load speed by garment size across all visits (honouring Do-Not-Track,
 * with no IP or personal data).
 *
 * HAND-WRITTEN, NOT GENERATED — for the reason 20260811_163415_catalogue_defaults gives at
 * length: `payload migrate:create` diffs against a snapshot many generations stale and risks
 * rebuilding `events`. Two plain nullable columns, added the way 20260917_120000_add_web_vitals_values
 * adds `lcp_ms` and `cls`, so there is no table rebuild and nothing can cascade. The names are
 * Payload's snake_case of `durationMs` and `bytes`, and `numeric` is what a `type: 'number'`
 * field gets.
 *
 * NULL is right for every existing row, every non-`model_loaded` event, and any load whose
 * response omitted `content-length` (`bytes` stays NULL rather than 0).
 *
 * ⚠️ ORDER ON DEPLOY. A Worker that knows these fields names both columns in every events
 * insert, so it must not serve before this has run. `ci.yml` migrates before it deploys, which
 * is what makes that safe. The reverse — an older Worker over the new columns — never names
 * them and is harmless.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`events\` ADD \`duration_ms\` numeric;`)
  await db.run(sql`ALTER TABLE \`events\` ADD \`bytes\` numeric;`)
}

/**
 * ⚠️ Drops the load duration and byte size stored on `model_loaded` rows since this migration;
 * the rows themselves stay. Take a D1 backup first — docs/BACKUP-RESTORE.md.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`bytes\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`duration_ms\`;`)
}
