import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { type MigrationArgs, makeMigrationArgs } from './harness'
import { migratedDatabase } from './migrated'

/**
 * `events.duration_ms` and `events.bytes`, where `model_loaded` rows keep 3D garment load
 * duration and downloaded byte size. `replay.test.ts` already replays every migration up and down
 * and fails on an emptied table; this test pins the exact column names, types, nullability, lack
 * of defaults, pure ALTER TABLE SQL (zero table rebuilds), and lossless `down()`.
 */

type Runner = (args: MigrationArgs) => Promise<void>

const NAME = '20261212_120000_add_model_load_metrics'

describe('events.duration_ms and events.bytes', () => {
  it('adds nullable numeric columns with no default, named the way Payload names durationMs and bytes', async () => {
    const database = await migratedDatabase()
    const columns = database
      .prepare('PRAGMA table_info(events)')
      .all()
      .map((row) => row as { name: string; type: string; notnull: number; dflt_value: unknown })

    for (const columnName of ['duration_ms', 'bytes']) {
      const column = columns.find((candidate) => candidate.name === columnName)
      expect(column, `Payload expects ${columnName} on events`).toBeDefined()
      expect(column?.type, 'a `type: number` field is numeric here').toBe('numeric')
      expect(column?.notnull, 'every old row and non-model_loaded event leaves it empty').toBe(0)
      expect(column?.dflt_value, 'a default would make old rows look like 0ms/0B loads').toBeNull()
    }
    database.close()
  })

  it('stores model_loaded rows with duration_ms and bytes (or null bytes) and leaves other events empty', async () => {
    const database = await migratedDatabase()
    const insert = database.prepare(
      'INSERT INTO events (id, type, event, product, duration_ms, bytes) VALUES (?, ?, ?, ?, ?, ?)',
    )
    insert.run(9301, 'analytics', 'model_loaded', 'R-XPS', 4210, 3_145_728)
    // Response omitted content-length: duration_ms recorded, bytes stays NULL rather than 0.
    insert.run(9302, 'analytics', 'model_loaded', 'R-XPS', 1850, null)
    insert.run(9303, 'analytics', 'colourway_selected', 'R-XPS', null, null)

    const rows = database
      .prepare(
        'SELECT id, product, duration_ms, bytes FROM events WHERE id IN (9301, 9302, 9303) ORDER BY id',
      )
      .all()
      .map((row) => ({ ...row }))
    expect(rows).toEqual([
      { id: 9301, product: 'R-XPS', duration_ms: 4210, bytes: 3_145_728 },
      { id: 9302, product: 'R-XPS', duration_ms: 1850, bytes: null },
      { id: 9303, product: 'R-XPS', duration_ms: null, bytes: null },
    ])
    database.close()
  })

  it('is registered once, after the previous events column migration', () => {
    const names = migrations.map((migration) => migration.name)
    expect(names.filter((name) => name === NAME)).toHaveLength(1)
    expect(names.indexOf(NAME)).toBeGreaterThan(names.indexOf('20261002_120000_add_web_vitals_inp'))
  })

  it('uses only ALTER TABLE statements and never rebuilds the events table', async () => {
    const source = await readFile(
      join(import.meta.dirname, '..', 'migrations', `${NAME}.ts`),
      'utf8',
    )
    const statements = [...source.matchAll(/sql`((?:[^`\\]|\\.)*)`/g)].map((match) =>
      (match[1] ?? '').replaceAll('\\`', '`'),
    )
    expect(statements).toEqual([
      'ALTER TABLE `events` ADD `duration_ms` numeric;',
      'ALTER TABLE `events` ADD `bytes` numeric;',
      'ALTER TABLE `events` DROP COLUMN `bytes`;',
      'ALTER TABLE `events` DROP COLUMN `duration_ms`;',
    ])
  })

  it('down() drops only duration_ms and bytes while keeping every row and every other column', async () => {
    const database = await migratedDatabase()
    const insert = database.prepare(
      'INSERT INTO events (id, type, event, product, duration_ms, bytes) VALUES (?, ?, ?, ?, ?, ?)',
    )
    insert.run(9311, 'analytics', 'model_loaded', 'R-XPS', 4210, 3_145_728)
    insert.run(9312, 'analytics', 'model_loaded', 'R-MM', 1850, null)
    const columnsBefore = database
      .prepare('PRAGMA table_info(events)')
      .all()
      .map((row) => (row as { name: string }).name)

    const migration = migrations.find((candidate) => candidate.name === NAME)
    if (!migration) throw new Error(`${NAME} is not registered in migrations/index.ts`)
    const { args } = makeMigrationArgs(database)
    await (migration.down as unknown as Runner)(args)

    const columnsAfter = database
      .prepare('PRAGMA table_info(events)')
      .all()
      .map((row) => (row as { name: string }).name)
    expect(columnsAfter).toEqual(
      columnsBefore.filter((name) => name !== 'duration_ms' && name !== 'bytes'),
    )
    const kept = database
      .prepare('SELECT id, event, product FROM events WHERE id IN (9311, 9312) ORDER BY id')
      .all()
      .map((row) => ({ ...row }))
    expect(kept).toEqual([
      { id: 9311, event: 'model_loaded', product: 'R-XPS' },
      { id: 9312, event: 'model_loaded', product: 'R-MM' },
    ])
    database.close()
  })
})
