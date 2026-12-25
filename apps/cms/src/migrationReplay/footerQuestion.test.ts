import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { type MigrationArgs, makeMigrationArgs, openDatabase, seedEveryTable } from './harness'

/**
 * The question at the foot of every page says "a product" since 25 Dec 2026 (owner). The code default moved;
 * the STORED one is moved by 20261225_090000_footer_question_product, guarded on the exact old words, as the
 * buyers' address was (`siteEmailInquiry.test.ts`): Site Settings takes no API key, so no script can do it.
 *
 * What would have to break for these to fail: the guard dropped (a question the team typed replaced), the
 * old words spelled differently from the stored ones (nothing changes), or a down() that writes over
 * another question.
 */

type Runner = (args: MigrationArgs) => Promise<void>

const NAME = '20261225_090000_footer_question_product'

const migration = migrations.find((candidate) => candidate.name === NAME)

/** Every migration before this one applied, and rows seeded in every table, as the replay does. */
async function databaseBefore(): Promise<DatabaseSync> {
  const database = openDatabase()
  const { args } = makeMigrationArgs(database)
  for (const earlier of migrations) {
    if (earlier.name === NAME) break
    await (earlier.up as unknown as Runner)(args)
  }
  seedEveryTable(database, { rowsPerTable: 2 })
  return database
}

const questions = (database: DatabaseSync) =>
  database
    .prepare('SELECT cta_question AS question FROM site_settings ORDER BY id')
    .all()
    .map((row) => (row as { question: string }).question)

/** The first row holds the old default, the second a question the team typed. */
function storeQuestions(database: DatabaseSync) {
  const ids = database
    .prepare('SELECT id FROM site_settings ORDER BY id')
    .all()
    .map((row) => (row as { id: number }).id)
  expect(ids.length, 'the replay seeds two settings rows to tell the cases apart').toBe(2)
  const set = database.prepare('UPDATE site_settings SET cta_question = ? WHERE id = ?')
  set.run('Have a garment that needs making properly?', ids[0] ?? 0)
  set.run('Something of the team’s own?', ids[1] ?? 0)
}

async function run(database: DatabaseSync, step: 'up' | 'down') {
  if (!migration) throw new Error(`${NAME} is not registered in migrations/index.ts`)
  const { args } = makeMigrationArgs(database)
  await (migration[step] as unknown as Runner)(args)
}

describe('the footer asks about a product (25 Dec 2026)', () => {
  it('moves the old default, leaves a question the team typed alone, and runs twice harmlessly', async () => {
    const database = await databaseBefore()
    storeQuestions(database)

    await run(database, 'up')
    expect(questions(database)).toEqual([
      'Have a product that needs making properly?',
      'Something of the team’s own?',
    ])
    await run(database, 'up')
    expect(questions(database), 'a second run changed something').toEqual([
      'Have a product that needs making properly?',
      'Something of the team’s own?',
    ])
    database.close()
  })

  it('down() gives back the old question, and only where this migration wrote the new one', async () => {
    const database = await databaseBefore()
    storeQuestions(database)

    await run(database, 'up')
    await run(database, 'down')
    expect(questions(database)).toEqual([
      'Have a garment that needs making properly?',
      'Something of the team’s own?',
    ])
    database.close()
  })

  it('is registered once, after the column it writes, and is one guarded UPDATE each way', async () => {
    const names = migrations.map((entry) => entry.name)
    expect(names.filter((name) => name === NAME)).toHaveLength(1)
    expect(names.indexOf(NAME)).toBeGreaterThan(names.indexOf('20260905_150000_footer_facts'))
    // Only the SQL is read, never the comments.
    const source = await readFile(
      join(import.meta.dirname, '..', 'migrations', `${NAME}.ts`),
      'utf8',
    )
    const statements = [...source.matchAll(/sql`((?:[^`\\]|\\.)*)`/g)].map((match) =>
      (match[1] ?? '').replaceAll('\\`', '`'),
    )
    expect(statements).toEqual([
      "UPDATE `site_settings` SET `cta_question` = 'Have a product that needs making properly?' WHERE `cta_question` = 'Have a garment that needs making properly?';",
      "UPDATE `site_settings` SET `cta_question` = 'Have a garment that needs making properly?' WHERE `cta_question` = 'Have a product that needs making properly?';",
    ])
  })
})
