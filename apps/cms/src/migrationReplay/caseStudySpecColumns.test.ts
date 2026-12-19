import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { countRows, type MigrationArgs, makeMigrationArgs, seedEveryTable } from './harness'
import { migratedDatabase } from './migrated'

/**
 * The case-study specification columns (#975). Payload snake_cases `fabricWeight` and the rest in
 * `collections/CaseStudies.ts`, and the migration spells each one by hand twice (the table and its
 * `version_` twin), so a misspelling would fail every case-study save. `replay.test.ts` checks
 * for emptied tables; this pins the names, and that `down()` undoes `up()` so it can run again
 * (until 19 Dec 2026 `down()` was empty, and `up()` after a rollback failed on a duplicate column).
 */

type Runner = (args: MigrationArgs) => Promise<void>

const NAME = '20261218_120000_case_study_specs'
const COLUMNS = ['fabric_weight', 'stitch_class', 'decoration_method', 'aql_level', 'lead_time']
const TABLES = [
  { table: 'case_studies', columns: COLUMNS },
  { table: '_case_studies_v', columns: COLUMNS.map((column) => `version_${column}`) },
]

function columnsOf(database: Awaited<ReturnType<typeof migratedDatabase>>, table: string) {
  return database
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => row as { name: string; type: string; notnull: number; dflt_value: unknown })
}

function migration() {
  const found = migrations.find((candidate) => candidate.name === NAME)
  if (!found) throw new Error(`${NAME} is not registered in migrations/index.ts`)
  return found
}

describe('case-study specification columns', () => {
  it('adds the five nullable text columns to case_studies and _case_studies_v', async () => {
    const database = await migratedDatabase()
    for (const { table, columns } of TABLES) {
      const present = columnsOf(database, table)
      for (const name of columns) {
        const column = present.find((candidate) => candidate.name === name)
        expect(column, `Payload expects ${name} on ${table}`).toBeDefined()
        expect(column?.type.toLowerCase()).toBe('text')
        expect(column?.notnull, 'existing case studies leave it empty').toBe(0)
        expect(column?.dflt_value).toBeNull()
      }
    }
    database.close()
  })

  it('down() drops only those ten columns, keeps every row, and up() runs again after it', async () => {
    const database = await migratedDatabase()
    seedEveryTable(database, { rowsPerTable: 2 })
    const rowsBefore = countRows(database)
    const before = new Map(TABLES.map(({ table }) => [table, columnsOf(database, table)]))
    const { args } = makeMigrationArgs(database)

    await (migration().down as unknown as Runner)(args)

    for (const { table, columns } of TABLES) {
      expect(columnsOf(database, table).map((column) => column.name)).toEqual(
        (before.get(table) ?? []).map((column) => column.name).filter((n) => !columns.includes(n)),
      )
    }
    const rowsAfter = countRows(database)
    for (const { table } of TABLES) {
      expect(rowsBefore.get(table), `${table} was seeded`).toBeGreaterThan(0)
      expect(rowsAfter.get(table)).toBe(rowsBefore.get(table))
    }

    await (migration().up as unknown as Runner)(args)
    for (const { table } of TABLES) {
      expect(
        columnsOf(database, table)
          .map((column) => column.name)
          .sort(),
      ).toEqual((before.get(table) ?? []).map((column) => column.name).sort())
    }
    database.close()
  })
})
