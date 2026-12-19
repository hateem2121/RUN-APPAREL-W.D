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

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Nullable text columns deliberately stay on rollback to avoid SQLite table rebuilds
  // (`.claude/rules/d1-migrations.md`).
}
