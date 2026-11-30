import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import {
  FLAG_BELOW,
  LOW_VOLUME_LOADS,
  summarizeModelLoadRate,
} from '../../../scripts/model-load-digest.mjs'

/**
 * The weekly diagnostics digest's SQL, run against real SQLite.
 *
 * WHY. That query is the only reader of the Events table, and its first public issue
 * (#5, 2026-09-11) was wrong in three ways that no workflow rule can see:
 *
 * 1. 371 of its 385 rows came from ONE scripted browser audit we ran ourselves on
 *    2026-09-10, and nothing in the table said it was one browser.
 * 2. 17 of its 19 `client_error` rows were `ResizeObserver loop…`, a notice Sentry
 *    already ignores as harmless (apps/viewer/src/lib/sentry.ts).
 * 3. `created_at` is ISO (`2026-09-10T04:01:20.203Z`) and the cutoff was
 *    `datetime('now', …)`, which prints a SPACE where ISO has a `T`. `T` sorts after a
 *    space, so every row on the cutoff DATE passed whatever its time: the growth line
 *    said "491 rows in 24h" when the true count was 1.
 *
 * The SQL is read out of the workflow file rather than copied, so this cannot drift
 * from what CI runs. Line-based for the reason workflowHardening.test.ts gives: no
 * workspace here depends on a YAML library.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')
const WORKFLOW = readFileSync(
  join(REPO_ROOT, '.github', 'workflows', 'diagnostics-digest.yml'),
  'utf8',
)

/** The `--command "…"` of the named step. Throws, rather than skipping, if it moved. */
function commandOf(stepName: string): string {
  const start = WORKFLOW.indexOf(`- name: ${stepName}`)
  if (start === -1) throw new Error(`diagnostics-digest.yml has no step "${stepName}"`)
  const match = /--command "([^"]+)"/.exec(WORKFLOW.slice(start))
  if (!match?.[1]) throw new Error(`step "${stepName}" has no --command "…"`)
  return match[1]
}

const DIGEST = commandOf('Read the last 7 days of diagnostics')
const GROWTH = commandOf('Measure events growth')
const VITALS = commandOf('Read the last 7 days of page speed')
const MODELS = commandOf('Read the last 7 days of model loads')
const REFUSALS = commandOf('Read the last 7 days of form refusals')

// Production's DDL, as read from D1's sqlite_master on 2026-09-11.
const EVENTS_DDL = `CREATE TABLE events (
  id integer PRIMARY KEY NOT NULL,
  type text NOT NULL,
  event text NOT NULL,
  product text,
  variant text,
  placement text,
  message text,
  ua text,
  updated_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  created_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  lcp_ms numeric,
  cls numeric,
  inp_ms numeric
)`
// The columns of production's `inquiries` the growth step reads (CMS-04). The full table is
// src/migrations/20260907_120000_add_inquiries.ts; heldInquiryList.test.ts runs against all of it.
const INQUIRIES_DDL = `CREATE TABLE inquiries (
  id integer PRIMARY KEY NOT NULL,
  status text DEFAULT 'new' NOT NULL,
  created_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
)`
// lcp_ms and cls arrive with migration 20260917_120000_add_web_vitals_values (audit PF-05b),
// inp_ms with 20261002_120000_add_web_vitals_inp (VA-14). ALTER TABLE ADD appends, which is
// why they sit after created_at here as they do in D1.

const HOUR = 3_600_000
const DAY = 24 * HOUR
const PHONE = 'Mozilla/5.0 (iPhone) Safari'
const OTHER_PHONE = 'Mozilla/5.0 (Linux; Android) Chrome'
const OUR_AUDIT = 'Mozilla/5.0 (compatible) run-apparel-audit/1.0'

interface Row {
  type?: string
  event: string
  product?: string
  placement?: string
  message?: string
  ua?: string
  /** The three page-speed numbers; `web_vitals` rows only in real data. */
  lcpMs?: number | null
  cls?: number | null
  inpMs?: number | null
  /** An exact ISO timestamp; otherwise `ageMs` before now, default one hour. */
  createdAt?: string
  ageMs?: number
}

function query(
  sql: string,
  rows: Row[],
  inquiries: { status: string; ageMs: number }[] = [],
): Record<string, unknown>[] {
  const db = new DatabaseSync(':memory:')
  db.exec(EVENTS_DDL)
  db.exec(INQUIRIES_DDL)
  for (const inquiry of inquiries)
    db.prepare('INSERT INTO inquiries (status, created_at) VALUES (?, ?)').run(
      inquiry.status,
      new Date(Date.now() - inquiry.ageMs).toISOString(),
    )
  const insert = db.prepare(
    'INSERT INTO events (type, event, product, placement, message, ua, lcp_ms, cls, inp_ms, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  for (const r of rows) {
    const at = r.createdAt ?? new Date(Date.now() - (r.ageMs ?? HOUR)).toISOString()
    insert.run(
      r.type ?? 'diagnostic',
      r.event,
      r.product ?? null,
      r.placement ?? null,
      r.message ?? null,
      r.ua ?? null,
      r.lcpMs ?? null,
      r.cls ?? null,
      r.inpMs ?? null,
      at,
      at,
    )
  }
  const result = db.prepare(sql).all()
  db.close()
  return result
}

describe('diagnostics digest query', () => {
  it('reports a real visitor’s failure', () => {
    // The positive control for every test below: a filter that dropped EVERYTHING
    // would pass each "is left out" assertion on an empty result.
    const rows = query(DIGEST, [{ event: 'viewer-load-failed', product: 'r-xmp', ua: PHONE }])
    expect(rows).toEqual([
      expect.objectContaining({ event: 'viewer-load-failed', product: 'r-xmp', n: 1 }),
    ])
  })

  it('leaves out checks we ran ourselves', () => {
    const rows = query(DIGEST, [
      { event: 'viewer-load-failed', product: 'r-xmp', ua: PHONE },
      ...Array.from({ length: 30 }, () => ({
        event: 'render-scale-degraded',
        product: 'R-XPS',
        message: 'GPU throttling',
        ua: OUR_AUDIT,
      })),
    ])
    expect(rows.map((r) => r.event)).toEqual(['viewer-load-failed'])
  })

  it('leaves out the ResizeObserver notice Sentry ignores, and no other error', () => {
    const rows = query(DIGEST, [
      {
        type: 'error',
        event: 'client_error',
        message: 'ResizeObserver loop completed with undelivered notifications.',
        ua: PHONE,
      },
      { type: 'error', event: 'client_error', message: 'TypeError: model is undefined', ua: PHONE },
      // No message at all. `NOT (… AND message LIKE …)` is NULL for this row, and WHERE
      // drops NULL — so without coalesce() the filter would swallow it silently.
      { type: 'error', event: 'client_error', ua: PHONE },
    ])
    expect(rows).toEqual([expect.objectContaining({ event: 'client_error', n: 2 })])
  })

  it('counts how many different browsers stand behind each row', () => {
    const rows = query(DIGEST, [
      { event: 'render-scale-degraded', product: 'R-XPS', message: 'GPU throttling', ua: PHONE },
      { event: 'render-scale-degraded', product: 'R-XPS', message: 'GPU throttling', ua: PHONE },
      { event: 'render-scale-degraded', product: 'R-XPS', ua: OTHER_PHONE },
    ])
    expect(rows).toEqual([
      expect.objectContaining({ event: 'render-scale-degraded', n: 3, browsers: 2 }),
    ])
  })

  it('looks back exactly seven days, not to midnight on the seventh', () => {
    const cutoff = new Date(Date.now() - 7 * DAY).toISOString()
    const startOfCutoffDay = `${cutoff.slice(0, 10)}T00:00:00.000Z`
    // Precondition. False only in the first millisecond of a UTC day.
    expect(startOfCutoffDay < cutoff).toBe(true)

    const rows = query(DIGEST, [
      { event: 'model-load-error', product: 'OLDER', ua: PHONE, createdAt: startOfCutoffDay },
      { event: 'model-load-error', product: 'INSIDE', ua: PHONE, ageMs: 6 * DAY },
    ])
    expect(rows.map((r) => r.product)).toEqual(['INSIDE'])
  })
})

describe('events growth query', () => {
  it('counts the last 24 hours, not everything since midnight yesterday', () => {
    const dayAgo = new Date(Date.now() - DAY).toISOString()
    const startOfYesterday = `${dayAgo.slice(0, 10)}T00:00:00.000Z`
    expect(startOfYesterday < dayAgo).toBe(true)

    const [counts] = query(GROWTH, [
      { type: 'analytics', event: 'viewer_page_loaded', createdAt: startOfYesterday },
      { type: 'analytics', event: 'viewer_page_loaded', ageMs: HOUR },
    ])
    expect(counts).toEqual({ day: 1, week: 2, total: 2, inquiries_stored: 0, inquiries_held: 0 })
  })

  it('counts the week’s inquiries, stored and held, and none older (CMS-04)', () => {
    const [counts] = query(
      GROWTH,
      [],
      [
        { status: 'new', ageMs: HOUR },
        { status: 'replied', ageMs: 6 * DAY },
        { status: 'spam', ageMs: 2 * DAY },
        { status: 'new', ageMs: 8 * DAY },
        { status: 'spam', ageMs: 8 * DAY },
      ],
    )
    expect(counts).toMatchObject({ inquiries_stored: 2, inquiries_held: 1 })
  })
})

/**
 * FORM REFUSALS (WEB-02, 30 Nov 2026). A refused contact or careers form is one `events` row,
 * `form_refused`, with the form in `placement` and the reason code in `message`.
 */
describe('form refusals query (WEB-02)', () => {
  const refused = (placement: string, message: string, extra: Partial<Row> = {}): Row => ({
    type: 'analytics',
    event: 'form_refused',
    placement,
    message,
    ...extra,
  })

  it('counts a planted refusal by form and reason', () => {
    const rows = query(REFUSALS, [
      refused('site-contact-form', 'files-type'),
      refused('site-contact-form', 'files-type'),
      refused('site-careers-form', 'invalid'),
    ])
    expect(rows).toEqual([
      { placement: 'site-contact-form', reason: 'files-type', n: 2 },
      { placement: 'site-careers-form', reason: 'invalid', n: 1 },
    ])
  })

  it('looks back seven days and reads no other event', () => {
    const rows = query(REFUSALS, [
      refused('site-contact-form', 'too-many', { ageMs: 8 * DAY }),
      { type: 'analytics', event: 'inquiry_submitted', placement: 'site-contact-form' },
      { type: 'diagnostic', event: 'form_refused', placement: 'x', message: 'y' },
    ])
    expect(rows).toEqual([])
  })

  it('reaches the weekly issue, and a failed read says so rather than hiding', () => {
    expect(WORKFLOW).toMatch(/if: [^\n]*steps\.refusals\.outcome == 'failure'/)
    expect(WORKFLOW).toContain('"$REFUSALS_SUMMARY"')
    expect(WORKFLOW).toContain('Form refusals could not be read this week.')
    expect(WORKFLOW).toContain('"$INQUIRIES_SUMMARY"')
  })
})

/**
 * PAGE SPEED FROM REAL VISITS (audit PF-05b, 2026-09-17). The viewer has measured LCP
 * and CLS on every visit since 2026-09-04; until 2026-09-17 both numbers were dropped
 * before they were stored, and nothing read them. The weekly issue now reports the 75th
 * percentile of each: the percentile the metrics are judged at. It is a nearest-rank
 * ORDER BY with an OFFSET, because SQLite has no percentile function, and an off-by-one
 * there is invisible in production — so the ranks are pinned here.
 */
const vital = (
  lcpMs: number | null,
  cls: number | null,
  ua: string = PHONE,
  extra: Partial<Row> = {},
): Row => ({ type: 'analytics', event: 'web_vitals', lcpMs, cls, ua, ...extra })

describe('page speed query (PF-05b)', () => {
  it('reports the 75th percentile of each number, by nearest rank', () => {
    const [week] = query(VITALS, [
      vital(1000, 0.01),
      vital(2000, 0.3, OTHER_PHONE),
      vital(3000, 0.02),
      vital(4000, 0.05),
      vital(null, 0.03),
    ])
    // Four LCPs: rank ceil(0.75 × 4) = 3 → 3000. Five CLS: rank ceil(0.75 × 5) = 4 → 0.05.
    expect(week).toEqual({
      visits: 5,
      browsers: 2,
      lcp_n: 4,
      lcp_p75: 3000,
      cls_n: 5,
      cls_p75: 0.05,
      inp_n: 0,
      inp_p75: null,
    })
  })

  it('leaves out checks we ran ourselves', () => {
    const [week] = query(VITALS, [
      vital(2000, 0.02),
      ...Array.from({ length: 10 }, () => vital(9000, 0.9, OUR_AUDIT)),
    ])
    expect(week).toMatchObject({ visits: 1, browsers: 1, lcp_p75: 2000, cls_p75: 0.02 })
  })

  it('looks back exactly seven days', () => {
    const cutoff = new Date(Date.now() - 7 * DAY).toISOString()
    const startOfCutoffDay = `${cutoff.slice(0, 10)}T00:00:00.000Z`
    expect(startOfCutoffDay < cutoff).toBe(true)

    const [week] = query(VITALS, [
      vital(9000, 0.9, PHONE, { createdAt: startOfCutoffDay }),
      vital(2000, 0.02, PHONE, { ageMs: 6 * DAY }),
    ])
    expect(week).toMatchObject({ visits: 1, lcp_p75: 2000 })
  })

  it('counts only visits that carry a number, and each number on its own', () => {
    const [week] = query(VITALS, [vital(null, null), vital(null, null), vital(2000, null)])
    expect(week).toEqual({
      visits: 1,
      browsers: 1,
      lcp_n: 1,
      lcp_p75: 2000,
      cls_n: 0,
      cls_p75: null,
      inp_n: 0,
      inp_p75: null,
    })
  })

  it('ignores every other event, even one carrying numbers', () => {
    const [week] = query(VITALS, [
      { type: 'analytics', event: 'model_loaded', lcpMs: 9000, cls: 0.9, ua: PHONE },
      { type: 'diagnostic', event: 'web_vitals', lcpMs: 9000, cls: 0.9, ua: PHONE },
      vital(2000, 0.02),
    ])
    expect(week).toMatchObject({ visits: 1, lcp_p75: 2000, cls_p75: 0.02 })
  })

  it('answers a quiet week with zero, not with nothing', () => {
    expect(query(VITALS, [])).toEqual([
      {
        visits: 0,
        browsers: 0,
        lcp_n: 0,
        lcp_p75: null,
        cls_n: 0,
        cls_p75: null,
        inp_n: 0,
        inp_p75: null,
      },
    ])
  })

  it('reports the 75th percentile of the tap time too, by nearest rank (VA-14)', () => {
    const tap = (inpMs: number, ua: string = PHONE) => vital(null, null, ua, { inpMs })
    const [week] = query(VITALS, [tap(80), tap(600, OTHER_PHONE), tap(200), tap(120), tap(320)])
    // Five taps, sorted 80, 120, 200, 320, 600: rank ceil(0.75 × 5) = 4 → 320.
    expect(week).toMatchObject({ visits: 5, browsers: 2, lcp_n: 0, inp_n: 5, inp_p75: 320 })
  })

  it('counts a report that carries only a tap time (VA-14)', () => {
    // The outer WHERE must name inp_ms too, or this report would be dropped.
    const [week] = query(VITALS, [vital(null, null, PHONE, { inpMs: 150 })])
    expect(week).toMatchObject({ visits: 1, inp_n: 1, inp_p75: 150 })
  })

  it('reaches the weekly issue, and a failed read says so rather than hiding', () => {
    const issueStep = WORKFLOW.slice(WORKFLOW.indexOf('- name: Open or update the digest issue'))
    expect(issueStep).toContain("steps.vitals.outcome == 'failure'")
    expect(issueStep).toContain("steps.vitals.outputs.visits != '0'")
    expect(issueStep).toContain('"$VITALS_SUMMARY"')
    expect(issueStep).toContain('Page speed could not be read this week')
  })
})

/**
 * THE WORDS THE WEEKLY ISSUE PRINTS (VA-14, 2026-10-02). The summary is a `node -e` script inside
 * the page-speed step, so it is run here the way CI runs it, against a made-up answer from D1,
 * and the "Tapping" line is held to the owner's approved wording of 2026-10-02:
 * "**Tapping:** 3 in 4 visits answered a tap within N ms (M visits; 200 ms or less counts as good)."
 * The script sits in a double-quoted shell string and uses no `$`, backslash-quote or backtick,
 * so the text between the quotes is exactly what the shell hands to node.
 */
function vitalsSummary(result: Record<string, unknown>): string {
  const start = WORKFLOW.indexOf('- name: Read the last 7 days of page speed')
  const step = WORKFLOW.slice(start, WORKFLOW.indexOf('- name:', start + 1))
  const summary = [...step.matchAll(/node -e "([\s\S]*?)"\n/g)]
    .map((match) => match[1] ?? '')
    .find((script) => script.includes('lines.push'))
  if (!summary) throw new Error('the page-speed step has no summary script')
  const dir = mkdtempSync(join(tmpdir(), 'vitals-'))
  try {
    writeFileSync(join(dir, 'vitals.json'), JSON.stringify([{ results: [result] }]))
    return execFileSync(process.execPath, ['-e', summary], { cwd: dir, encoding: 'utf8' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const WEEK = { visits: 60, browsers: 40, lcp_n: 60, lcp_p75: 2100, cls_n: 60, cls_p75: 0.02 }

describe('the words the weekly issue prints (VA-14)', () => {
  it('says the tap time in the owner’s approved words', () => {
    expect(vitalsSummary({ ...WEEK, inp_n: 55, inp_p75: 184.6 })).toContain(
      '- **Tapping:** 3 in 4 visits answered a tap within 185 ms (55 visits; 200 ms or less counts as good).',
    )
  })

  it('prints no Tapping line in a week with no tap times', () => {
    const text = vitalsSummary({ ...WEEK, inp_n: 0, inp_p75: null })
    // The control: the summary did run, so a missing line is the script's choice.
    expect(text).toContain(
      '- **Loading:** 3 in 4 visits had the main content on screen within 2.1 s',
    )
    expect(text).not.toContain('Tapping')
  })
})

/**
 * MODEL LOAD RATE, PER DAY (RO-11). `viewer_page_loaded` fires on every
 * page open; `model_loaded` only once the GLB decoded. A gap between the two is the
 * failure mode a QR scan cannot recover from unassisted, and until now nothing
 * re-checked it recurringly — a one-off read of production (2026-09-23,
 * `d1_database_query`, `rows_written: 0`) confirmed the finding but proved nothing
 * about tomorrow.
 *
 * 85% is a MEASURED threshold — see the workflow step's own comment for the full
 * derivation against that same 2026-09-23 read: three full days were 100%, the
 * lowest double-digit-traffic day was 54.8%, and nothing sat between 85% and 100%.
 */
const day = (dateStr: string, loads: number, models: number, extra: Partial<Row> = {}): Row[] =>
  [
    ...Array.from({ length: loads }, () => ({
      type: 'analytics',
      event: 'viewer_page_loaded',
      createdAt: `${dateStr}T12:00:00.000Z`,
      ...extra,
    })),
    ...Array.from({ length: models }, () => ({
      type: 'analytics',
      event: 'model_loaded',
      createdAt: `${dateStr}T12:00:01.000Z`,
      ...extra,
    })),
  ] as Row[]

describe('model load rate query (RO-11)', () => {
  it('reports each day, in order, with its raw loads/models counts', () => {
    // Both days sit safely inside the 7-day window (today minus 2 and 3 days), so
    // neither is dropped as a partial edge day by the CALLER — this query itself
    // reports every day it finds; edge-trimming is the node script's job, tested
    // separately below against the workflow's actual JS.
    const twoDaysAgo = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10)
    const threeDaysAgo = new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10)
    const rows = query(MODELS, [...day(threeDaysAgo, 10, 6), ...day(twoDaysAgo, 4, 4)])
    expect(rows).toEqual([
      { day: threeDaysAgo, loads: 10, models: 6 },
      { day: twoDaysAgo, loads: 4, models: 4 },
    ])
  })

  it('leaves out checks we ran ourselves', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10)
    const rows = query(MODELS, [
      ...day(twoDaysAgo, 5, 5),
      ...day(twoDaysAgo, 20, 1, { ua: OUR_AUDIT }),
    ])
    expect(rows).toEqual([{ day: twoDaysAgo, loads: 5, models: 5 }])
  })

  it('looks back exactly seven days', () => {
    const eightDaysAgo = new Date(Date.now() - 8 * DAY).toISOString().slice(0, 10)
    const twoDaysAgo = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10)
    const rows = query(MODELS, [...day(eightDaysAgo, 40, 1), ...day(twoDaysAgo, 4, 4)])
    expect(rows).toEqual([{ day: twoDaysAgo, loads: 4, models: 4 }])
  })

  it('ignores every other event, even one that sounds similar', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10)
    const rows = query(MODELS, [
      ...day(twoDaysAgo, 3, 3),
      { type: 'diagnostic', event: 'model-load-error', createdAt: `${twoDaysAgo}T12:00:00.000Z` },
    ])
    expect(rows).toEqual([{ day: twoDaysAgo, loads: 3, models: 3 }])
  })

  it('answers a quiet week with no rows, not with nothing', () => {
    expect(query(MODELS, [])).toEqual([])
  })

  it('reaches the weekly issue, and a failed read says so rather than hiding', () => {
    const issueStep = WORKFLOW.slice(WORKFLOW.indexOf('- name: Open or update the digest issue'))
    expect(issueStep).toContain("steps.models.outcome == 'failure'")
    expect(issueStep).toContain("steps.models.outputs.days != '0'")
    expect(issueStep).toContain('"$MODELS_SUMMARY"')
    expect(issueStep).toContain('3D model load rate could not be read this week')
  })
})

describe('model load rate — the summary and threshold logic (RO-11)', () => {
  const WINDOW = { today: '2026-09-23', cutoff: '2026-09-16' }

  it('flags a day under 85%, naming the date and the ratio', () => {
    const { flagged, summary } = summarizeModelLoadRate(
      [
        { day: '2026-09-21', loads: 10, models: 5 }, // 50% — flagged
        { day: '2026-09-22', loads: 20, models: 20 }, // 100% — clean
        { day: WINDOW.today, loads: 1, models: 0 }, // partial edge day — excluded
      ],
      WINDOW,
    )
    expect(flagged).toEqual([{ day: '2026-09-21', loads: 10, models: 5 }])
    expect(summary).toContain('2026-09-21: 5/10 (50.0%)')
    expect(summary).not.toContain('2026-09-22')
    expect(summary).not.toContain(WINDOW.today)
  })

  it('reports all-clean when every full day is at or above 85%', () => {
    const { flagged, summary } = summarizeModelLoadRate(
      [
        { day: '2026-09-21', loads: 40, models: 40 },
        { day: '2026-09-22', loads: 33, models: 33 },
      ],
      WINDOW,
    )
    expect(flagged).toEqual([])
    expect(summary).toContain('2 full day(s) measured')
    expect(summary).toContain('All full days at or above 85%')
  })

  it('drops the window’s own first and last calendar day as partial', () => {
    const { fullDays } = summarizeModelLoadRate(
      [
        { day: WINDOW.cutoff, loads: 1, models: 0 },
        { day: '2026-09-20', loads: 10, models: 10 },
        { day: WINDOW.today, loads: 1, models: 0 },
      ],
      WINDOW,
    )
    expect(fullDays).toBe(1)
  })

  it('does not divide by zero on a full day with zero page loads', () => {
    expect(() =>
      summarizeModelLoadRate([{ day: '2026-09-20', loads: 0, models: 0 }], WINDOW),
    ).not.toThrow()
    const { flagged } = summarizeModelLoadRate([{ day: '2026-09-20', loads: 0, models: 0 }], WINDOW)
    expect(flagged).toEqual([]) // excluded by loads > 0, not a false flag
  })

  /**
   * ROWS existed (unlike the empty-array case below), but NONE qualified as a full day —
   * every one was an edge day or had zero page loads. `flagged` is empty here for the
   * same reason it is in the all-clean case, so without this branch the prose would
   * print "All full days at or above 85%", which is vacuously true of zero days and
   * reads as a clean week that was never actually measured.
   */
  it('says "no full day to judge" rather than a vacuous all-clean when every row is an edge day or empty', () => {
    const { fullDays, summary } = summarizeModelLoadRate(
      [{ day: '2026-09-20', loads: 0, models: 0 }],
      WINDOW,
    )
    expect(fullDays).toBe(0)
    expect(summary).toContain('No full day to judge')
    expect(summary).not.toContain('All full days at or above')
  })

  it('names what the ratio counts, on every path', () => {
    expect(
      summarizeModelLoadRate([{ day: '2026-09-21', loads: 10, models: 10 }], WINDOW).summary,
    ).toContain('model_loaded events against viewer_page_loaded events')
  })

  it('answers a quiet week with a sentence, not an empty string', () => {
    expect(summarizeModelLoadRate([], WINDOW).summary).toContain('no page-view data')
    expect(summarizeModelLoadRate([], WINDOW).fullDays).toBe(0)
  })

  /**
   * REAL DATA: the digest posted to issue #5 on 2026-10-12 read
   * "2026-10-10: 11/13 (85%) — below 85%". 11/13 is 84.6%, rounded up to the threshold it is
   * flagged for falling under, so the line contradicted itself (owner chose one decimal,
   * 2026-10-15).
   */
  it('never prints a flagged day at the threshold: 11/13 reads 84.6%, not 85%', () => {
    const { flagged, summary } = summarizeModelLoadRate(
      [{ day: '2026-10-10', loads: 13, models: 11 }],
      { today: '2026-10-12', cutoff: '2026-10-05' },
    )
    expect(flagged).toHaveLength(1)
    expect(summary).toContain('2026-10-10: 11/13 (84.6%) — below 85%')
    expect(summary).not.toContain('(85%)')
  })

  it('the 85% threshold is exported, not a magic number duplicated in tests', () => {
    expect(FLAG_BELOW).toBe(0.85)
  })

  /**
   * REAL DATA, not invented: read live 2026-09-23 (Cloudflare MCP `d1_database_query`,
   * `rows_written: 0`) with this exact SQL. 2026-09-21 read 1/2 (50%) — one visitor's
   * model failing to load, not a pattern — which is why a flagged day under
   * `LOW_VOLUME_LOADS` gets an extra note rather than reading identically to a flagged
   * 40-load day.
   */
  it('adds a small-sample note to a flagged day under LOW_VOLUME_LOADS, matching the live 2026-09-21 read', () => {
    const { summary } = summarizeModelLoadRate([{ day: '2026-09-21', loads: 2, models: 1 }], {
      today: '2026-09-23',
      cutoff: '2026-09-16',
    })
    expect(summary).toContain('2026-09-21: 1/2 (50.0%)')
    expect(summary).toContain('small sample')
  })

  it('does NOT add the small-sample note at or above LOW_VOLUME_LOADS', () => {
    const { summary } = summarizeModelLoadRate(
      [{ day: '2026-09-21', loads: LOW_VOLUME_LOADS, models: 1 }],
      { today: '2026-09-23', cutoff: '2026-09-16' },
    )
    expect(summary).not.toContain('small sample')
  })
})
