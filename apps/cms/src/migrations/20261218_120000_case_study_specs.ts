import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Optional production specification fields on `case_studies` and `_case_studies_v`
 * (`fabricWeight`, `stitchClass`, `decorationMethod`, `aqlLevel`, `leadTime` in
 * `apps/cms/src/collections/CaseStudies.ts`).
 *
 * Hand-written and additive only (`ALTER TABLE ... ADD COLUMN`): no table rebuild, so no
 * implicit-DELETE cascade risk on D1. Existing rows read NULL and render unchanged.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`case_studies\` ADD COLUMN \`fabric_weight\` text;`)
  await db.run(sql`ALTER TABLE \`case_studies\` ADD COLUMN \`stitch_class\` text;`)
  await db.run(sql`ALTER TABLE \`case_studies\` ADD COLUMN \`decoration_method\` text;`)
  await db.run(sql`ALTER TABLE \`case_studies\` ADD COLUMN \`aql_level\` text;`)
  await db.run(sql`ALTER TABLE \`case_studies\` ADD COLUMN \`lead_time\` text;`)

  await db.run(sql`ALTER TABLE \`_case_studies_v\` ADD COLUMN \`version_fabric_weight\` text;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` ADD COLUMN \`version_stitch_class\` text;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` ADD COLUMN \`version_decoration_method\` text;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` ADD COLUMN \`version_aql_level\` text;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` ADD COLUMN \`version_lead_time\` text;`)
}

/**
 * ⚠️ Drops the ten specification columns from `case_studies` and `_case_studies_v`; every case
 * study and version row stays. Without it, `up()` after a rollback failed on a duplicate column.
 * `DROP COLUMN` alters in place (no table rebuild). Take a D1 backup first — docs/BACKUP-RESTORE.md.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`_case_studies_v\` DROP COLUMN \`version_lead_time\`;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` DROP COLUMN \`version_aql_level\`;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` DROP COLUMN \`version_decoration_method\`;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` DROP COLUMN \`version_stitch_class\`;`)
  await db.run(sql`ALTER TABLE \`_case_studies_v\` DROP COLUMN \`version_fabric_weight\`;`)

  await db.run(sql`ALTER TABLE \`case_studies\` DROP COLUMN \`lead_time\`;`)
  await db.run(sql`ALTER TABLE \`case_studies\` DROP COLUMN \`aql_level\`;`)
  await db.run(sql`ALTER TABLE \`case_studies\` DROP COLUMN \`decoration_method\`;`)
  await db.run(sql`ALTER TABLE \`case_studies\` DROP COLUMN \`stitch_class\`;`)
  await db.run(sql`ALTER TABLE \`case_studies\` DROP COLUMN \`fabric_weight\`;`)
}
