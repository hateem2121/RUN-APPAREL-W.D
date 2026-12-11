import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Template downloads become requests the owner decides (owner, 11 Dec 2026: "you are not meant to send
 * them directly. Treat it as a request that comes to me and I decide"). Five columns on
 * `template_downloads` (`TemplateDownloads.ts`):
 * - `request_status` (`requestStatus`): `requested`, `sending`, `unsure`, `sent` or `declined`
 *   (`templateRequest.ts` says what each means; a plain `text` column, so a new value needs no migration);
 * - `decided_at` and `decided_by`: when, and by whose account, it was approved or declined;
 * - `language` (`language`): the page the request came from, `en` or `ru`, so an approved template's
 *   email goes out in the visitor's language;
 * - `send_error` (`sendError`): why the template's email could not be sent, if it could not.
 *
 * HAND-WRITTEN, for the reason 20261106_190000_template_downloads records (`migrate:create` diffs
 * against the 20260729 snapshot and stops on an interactive question). A Payload select or date field
 * is a `text` column (that migration's `template` and `updates_at`).
 *
 * ⚠️ NO DEFAULTS. Every row already stored was a direct download, handed out at once: a default of
 * `requested` would put each of them in front of the owner as a request still waiting, and his
 * approve button would email a template a second time. Empty means "downloaded before requests",
 * and the admin says so. `templateDownloads.test.ts` pins it.
 *
 * ADD COLUMN only: no table is rebuilt or dropped, so the implicit-DELETE cascade hazard in
 * .claude/rules/d1-migrations.md does not apply.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`template_downloads\` ADD COLUMN \`request_status\` text;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` ADD COLUMN \`decided_at\` text;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` ADD COLUMN \`decided_by\` text;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` ADD COLUMN \`language\` text;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` ADD COLUMN \`send_error\` text;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Plain columns with no index and no reference: SQLite drops each in place, without a rebuild.
  await db.run(sql`ALTER TABLE \`template_downloads\` DROP COLUMN \`send_error\`;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` DROP COLUMN \`language\`;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` DROP COLUMN \`decided_by\`;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` DROP COLUMN \`decided_at\`;`)
  await db.run(sql`ALTER TABLE \`template_downloads\` DROP COLUMN \`request_status\`;`)
}
