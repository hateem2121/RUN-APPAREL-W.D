import type { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { countRows, type MigrationArgs, makeMigrationArgs, seedEveryTable } from './harness'
import { migratedDatabase } from './migrated'

/**
 * Composite status + sort/range indexes on `products`, `raw_uploads`, and `inquiries`.
 *
 * Replays every migration against real SQLite (`node:sqlite`) and asserts `EXPLAIN QUERY PLAN`
 * uses `SEARCH` on the three new composite indexes for all eight active status queries, omits
 * `USE TEMP B-TREE FOR ORDER BY` on public catalog and admin spam list reads, and cleanly rolls
 * back and re-applies without row loss.
 */

type Runner = (args: MigrationArgs) => Promise<void>

const MIGRATION_NAME = '20261220_120000_status_composite_indexes'

const EXPECTED_INDEXES = [
  {
    table: 'products',
    name: 'products_status_sort_order_idx',
    columns: ['status', 'sort_order'],
  },
  {
    table: 'raw_uploads',
    name: 'raw_uploads_status_created_at_idx',
    columns: ['status', 'created_at'],
  },
  {
    table: 'inquiries',
    name: 'inquiries_status_created_at_idx',
    columns: ['status', 'created_at'],
  },
] as const

/** Exact SQL shapes for the eight active status queries across the three collections. */
const QUERIES = {
  // content.ts (`getProductCards`) and relatedGarments.ts (`publishedCards`)
  productsCatalog:
    "SELECT id, product_name, slug, sort_order FROM products WHERE status = 'published' ORDER BY sort_order ASC LIMIT 200",
  // Dashboard.tsx (`loadDrafts`)
  productsDrafts:
    "SELECT id, product_code, status FROM products WHERE status = 'draft' ORDER BY product_code ASC",
  // Dashboard.tsx (`loadProcessing`) — Payload paginated find (ID selection + count)
  rawUploadsProcessingRows:
    "SELECT id FROM raw_uploads WHERE status IN ('queued', 'processing') ORDER BY created_at DESC LIMIT 10",
  rawUploadsProcessingCount:
    "SELECT COUNT(*) AS n FROM raw_uploads WHERE status IN ('queued', 'processing')",
  // heldInquiryList.mjs (`HELD_LIST_URL`) — Payload admin list (ID selection + count)
  inquiriesSpamRows:
    "SELECT id FROM inquiries WHERE status = 'spam' ORDER BY created_at DESC LIMIT 10",
  inquiriesSpamCount: "SELECT COUNT(*) AS n FROM inquiries WHERE status = 'spam'",
  // heldInquiryList.mjs (`HELD_SQL.held` and `HELD_SQL.count`)
  inquiriesCronHeld:
    "SELECT i.id, i.created_at, i.notify_error, (SELECT count(*) FROM inquiry_files f WHERE f.inquiry_id = i.id) AS files FROM inquiries i WHERE i.status = 'spam' AND i.created_at > ?1 ORDER BY i.id LIMIT ?2",
  inquiriesCronCount:
    "SELECT count(*) AS n FROM inquiries WHERE status = 'spam' AND created_at > ?1",
} as const

function explainPlan(database: DatabaseSync, sql: string): string[] {
  return database
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all()
    .map((row) => String((row as { detail: string }).detail))
}

function indexesOf(database: DatabaseSync, table: string): string[] {
  return database
    .prepare(`PRAGMA index_list(\`${table}\`)`)
    .all()
    .map((row) => String((row as { name: string }).name))
}

function indexColumnsOf(database: DatabaseSync, indexName: string): string[] {
  return database
    .prepare(`PRAGMA index_info(\`${indexName}\`)`)
    .all()
    .map((row) => String((row as { name: string }).name))
}

function migration() {
  const found = migrations.find((candidate) => candidate.name === MIGRATION_NAME)
  if (!found) throw new Error(`${MIGRATION_NAME} is not registered in migrations/index.ts`)
  return found
}

describe('composite status and sort indexes', () => {
  it('creates all three table-prefixed composite indexes with expected column order', async () => {
    const database = await migratedDatabase()
    try {
      for (const { table, name, columns } of EXPECTED_INDEXES) {
        expect(indexesOf(database, table)).toContain(name)
        expect(indexColumnsOf(database, name)).toEqual([...columns])
      }
    } finally {
      database.close()
    }
  })

  it('plans all eight active status queries with SEARCH and eliminates catalog/spam temp B-tree sorts', async () => {
    const database = await migratedDatabase()
    try {
      const productsCatalog = explainPlan(database, QUERIES.productsCatalog)
      expect(productsCatalog).toContain(
        'SEARCH products USING INDEX products_status_sort_order_idx (status=?)',
      )
      expect(productsCatalog.join('\n')).not.toContain('USE TEMP B-TREE FOR ORDER BY')

      const productsDrafts = explainPlan(database, QUERIES.productsDrafts)
      expect(productsDrafts).toContain(
        'SEARCH products USING INDEX products_status_sort_order_idx (status=?)',
      )

      const rawUploadsRows = explainPlan(database, QUERIES.rawUploadsProcessingRows)
      expect(rawUploadsRows).toContain(
        'SEARCH raw_uploads USING COVERING INDEX raw_uploads_status_created_at_idx (status=?)',
      )

      const rawUploadsCount = explainPlan(database, QUERIES.rawUploadsProcessingCount)
      expect(rawUploadsCount).toContain(
        'SEARCH raw_uploads USING COVERING INDEX raw_uploads_status_created_at_idx (status=?)',
      )

      const inquiriesSpamRows = explainPlan(database, QUERIES.inquiriesSpamRows)
      expect(inquiriesSpamRows).toContain(
        'SEARCH inquiries USING COVERING INDEX inquiries_status_created_at_idx (status=?)',
      )
      expect(inquiriesSpamRows.join('\n')).not.toContain('USE TEMP B-TREE FOR ORDER BY')

      const inquiriesSpamCount = explainPlan(database, QUERIES.inquiriesSpamCount)
      expect(inquiriesSpamCount).toContain(
        'SEARCH inquiries USING COVERING INDEX inquiries_status_created_at_idx (status=?)',
      )

      const inquiriesCronHeld = explainPlan(database, QUERIES.inquiriesCronHeld)
      expect(inquiriesCronHeld).toContain(
        'SEARCH i USING INDEX inquiries_status_created_at_idx (status=? AND created_at>?)',
      )

      const inquiriesCronCount = explainPlan(database, QUERIES.inquiriesCronCount)
      expect(inquiriesCronCount).toContain(
        'SEARCH inquiries USING COVERING INDEX inquiries_status_created_at_idx (status=? AND created_at>?)',
      )
    } finally {
      database.close()
    }
  })

  it('down() drops all three indexes without losing rows, reverts plans to SCAN, and up() re-applies cleanly', async () => {
    const database = await migratedDatabase()
    try {
      seedEveryTable(database, { rowsPerTable: 2 })
      const rowsBefore = countRows(database)
      const { args } = makeMigrationArgs(database)

      await (migration().down as unknown as Runner)(args)

      for (const { table, name } of EXPECTED_INDEXES) {
        expect(indexesOf(database, table)).not.toContain(name)
      }

      // Row counts on all three tables remain untouched.
      const rowsAfter = countRows(database)
      for (const { table } of EXPECTED_INDEXES) {
        expect(rowsBefore.get(table), `${table} was seeded`).toBeGreaterThan(0)
        expect(rowsAfter.get(table)).toBe(rowsBefore.get(table))
      }

      // Without the migration, status-only queries fall back to SCAN + temp B-tree sort,
      // and the cron spam count no longer uses a covering index on (status, created_at).
      const catalogPlanAfterDown = explainPlan(database, QUERIES.productsCatalog).join('\n')
      expect(catalogPlanAfterDown).toContain('SCAN products')
      expect(catalogPlanAfterDown).toContain('USE TEMP B-TREE FOR ORDER BY')
      expect(explainPlan(database, QUERIES.inquiriesSpamCount).join('\n')).toContain(
        'SCAN inquiries',
      )
      expect(explainPlan(database, QUERIES.inquiriesCronCount).join('\n')).not.toContain(
        'inquiries_status_created_at_idx',
      )

      // Re-applying up() restores all three indexes cleanly.
      await (migration().up as unknown as Runner)(args)
      for (const { table, name } of EXPECTED_INDEXES) {
        expect(indexesOf(database, table)).toContain(name)
      }
    } finally {
      database.close()
    }
  })
})
