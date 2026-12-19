import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Structured first-party acquisition attribution columns on `inquiries`:
 * `acquisition_channel`, `landing_page`, `source_page`, `referrer_domain`,
 * `utm_source`, `utm_medium`, `utm_campaign`, and `locale`.
 *
 * HAND-WRITTEN, NOT GENERATED — for the reason 20260907_120000_add_inquiries records:
 * `payload migrate:create` diffs against a stale snapshot and risks rebuilding tables.
 * Eight plain nullable text columns plus one index on `acquisition_channel` for admin
 * list filtering; nothing is rebuilt in `up`, so nothing can cascade.
 *
 * ⚠️ ORDER ON DEPLOY. A Worker that knows these fields names all eight columns on every
 * inquiry insert, so it must not serve before this migration has run. `ci.yml` applies
 * migrations before deploying Workers, which makes that safe.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`acquisition_channel\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`landing_page\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`source_page\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`referrer_domain\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`utm_source\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`utm_medium\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`utm_campaign\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`locale\` text;`)
  await db.run(
    sql`CREATE INDEX \`inquiries_acquisition_channel_idx\` ON \`inquiries\` (\`acquisition_channel\`);`,
  )
}

/**
 * ⚠️ Drops the eight attribution columns and channel index from `inquiries`; existing
 * inquiry messages and contact details stay. Take a D1 backup first — docs/BACKUP-RESTORE.md.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`inquiries_acquisition_channel_idx\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`locale\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`utm_campaign\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`utm_medium\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`utm_source\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`referrer_domain\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`source_page\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`landing_page\`;`)
  await db.run(sql`ALTER TABLE \`inquiries\` DROP COLUMN \`acquisition_channel\`;`)
}
