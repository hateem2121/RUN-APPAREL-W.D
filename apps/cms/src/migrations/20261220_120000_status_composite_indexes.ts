import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Composite status + sort/range indexes on `products`, `raw_uploads`, and `inquiries`.
 *
 * Eliminates full table scans (`SCAN`) and temporary B-tree sorts on:
 * - Public catalog reads (`products`: `status = 'published' ORDER BY sort_order`)
 * - Admin dashboard draft reads (`products`: `status = 'draft'`)
 * - Admin dashboard processing queue (`raw_uploads`: `status IN ('queued', 'processing')`)
 * - Admin held-spam list (`inquiries`: `status = 'spam' ORDER BY created_at DESC`)
 * - Daily held-inquiry cron (`inquiries`: `status = 'spam' AND created_at > ?1`)
 *
 * HAND-WRITTEN, NOT GENERATED — for the reason `20260927_120000_colourway_render_image.ts`
 * records: `payload migrate:create` diffs against a stale snapshot and risks rebuilding tables.
 *
 * PURELY ADDITIVE (`CREATE INDEX` in `up`, `DROP INDEX IF EXISTS` in `down`) — no table
 * rebuilds, so none of the implicit-DELETE cascade hazard in `.claude/rules/d1-migrations.md`
 * applies. Every index name is table-prefixed because SQLite index names are global across
 * the database.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`CREATE INDEX \`products_status_sort_order_idx\` ON \`products\` (\`status\`, \`sort_order\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`raw_uploads_status_created_at_idx\` ON \`raw_uploads\` (\`status\`, \`created_at\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`inquiries_status_created_at_idx\` ON \`inquiries\` (\`status\`, \`created_at\`);`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX IF EXISTS \`products_status_sort_order_idx\`;`)
  await db.run(sql`DROP INDEX IF EXISTS \`raw_uploads_status_created_at_idx\`;`)
  await db.run(sql`DROP INDEX IF EXISTS \`inquiries_status_created_at_idx\`;`)
}
