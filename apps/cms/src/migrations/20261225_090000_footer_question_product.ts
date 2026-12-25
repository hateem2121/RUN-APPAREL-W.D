import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * The question at the foot of every page says "a product" since 25 Dec 2026 (owner's texts of 24 December):
 * it stands under the soccer balls too, and a ball is not a garment.
 *
 * The same shape as 20261011_120000_site_email_inquiry, for the same reason: the code default moves with
 * this commit (`globals/SiteSettings.ts`, `DEFAULT_SITE_SETTINGS`) and the STORED value would not. A script
 * cannot change it either: Site Settings takes a signed-in person only, never an API key (12 Dec 2026).
 *
 * ⚠️ GUARDED ON THE EXACT OLD WORDS: a question typed in the admin is left alone. A second run matches
 * nothing, no table is rebuilt and no row is added or removed. The column's own SQL default stays as it is
 * (20260905_150000_footer_facts): changing one in SQLite is a table rebuild.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`UPDATE \`site_settings\` SET \`cta_question\` = 'Have a product that needs making properly?' WHERE \`cta_question\` = 'Have a garment that needs making properly?';`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(
    sql`UPDATE \`site_settings\` SET \`cta_question\` = 'Have a garment that needs making properly?' WHERE \`cta_question\` = 'Have a product that needs making properly?';`,
  )
}
