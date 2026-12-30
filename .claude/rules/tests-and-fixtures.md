---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.test.mjs"
  - "**/*.spec.ts"
  - "**/e2e/**"
  - "**/playwright.config.ts"
  - "**/vitest.config.ts"
  - "vitest.coverage.mjs"
  - "scripts/check-coverage.mjs"
---

# Tests, fixtures and coverage

Moved from the root `CLAUDE.md` on 2026-09-26, word for word. The root keeps a two-line
summary of the first section, because it applies to every change.

## The one pattern that keeps causing incidents

**Three production bugs in three consecutive sessions were invisible for the same
reason: the test fixtures could not exhibit the failure.**

- Seeded placeholders had no geometry compression → *no production model could
  render at all*, and 177 tests were green.
- Same gap → *every* production garment tripped a CSP violation on load.
- Seeded placeholders had no textures and no UVs → the entire artwork path was
  untested.

**If production compresses, seed compressed. If production prints, seed a
print.**

🟡 **A negative control must run both ways.** 2026-08-29: three GPU harnesses each
reported clean while measuring nothing — a WebGL buffer read after compositing (needs
`preserveDrawingBuffer`), a sample box on the wrong part of the garment, and
`drawImage` on model-viewer's non-preserved canvas returning a stale frame (tell:
identical counts across five colourways). Prove the harness sees a defect you
introduce, not just that it passes a good case. Before adding a test, ask what would have to break for it to fail. If
the answer is "nothing that happens in production", it is not a test.

## Coverage floors are measured, not chosen

(`vitest.coverage.mjs`, a `thresholds:` block per package, `scripts/check-coverage.mjs`
for the repo.)
🟡 **Never lower one to go green.** Since 2026-10-09
`.claude/hooks/guard-coverage-floor.mjs` refuses an Edit or Write that does; raising
one is allowed. `apps/viewer` is deliberately the lowest (58% of lines, against 84% and up
elsewhere; `apps/viewer/vitest.config.ts` has the four numbers)
— do not "fix" it by excluding `App.tsx`/`Stage.tsx`; most of its uncovered
lines are in those two, so dropping them reports a far higher number while
testing identically. (`RenderPage.tsx` was the third until it was deleted on
2026-08-17 with the poster-capture job; the floor was deliberately not raised
to match — a threshold is a measurement, and a number a deletion happened to
produce is one nobody measured.) They are covered by `apps/viewer/e2e/` in a
real browser, because
`<model-viewer>` under jsdom asserts against a stub. Every `include` is explicit
on purpose: v8 without one omits untested files entirely, so coverage *rises*
when you add untested code.

## Browser tests

🟢 **`e2e` gates the deploy (`deploy.needs`).** Slowest gate in CI (21.5 min on one
machine, run 36285360710; split across `e2e-shard` machines since 2026-09-29, eleven on trial since 2026-11-28), and run
there only since 30 Dec 2026 (owner: the Mac stays free). Before a push run the one spec you
wrote or changed, on one engine; GitHub runs the other engines and the rest.

🟡 **Playwright's browsers are not installed here, and a missing one fails at 0ms.**
Found 2026-08-27: `test:e2e` reported four engines failing with `(0ms)`, which reads
as broken code and is a browser that never launched. Install once —
`npx --yes pnpm@12.15.0 --filter @run-apparel/viewer exec playwright install chromium webkit firefox`.
`tools/asset-pipeline`'s render harness needs chromium too. With all four present:
**355 passed, 6 skipped, 41.8s** (measured 2026-08-27).

🟡 **Known CI flake: `apps/cms/e2e/fontSwap.spec.ts:312`** ("/contact at 768px … fonts arrive
late") failed on PRs #111 and #114 (2026-10-01) and passed on a re-run of the failed job.
Re-run it before debugging it.

🟡 **Every loader hides under automation, so a test of one must act like a person** (12 Nov 2026): the
website curtain and the garment opening screen both skip themselves when `navigator.webdriver` is true,
and an Awwwards motion recording's first frame at 0.6 s showed the finished page. Lift the flag with
`addInitScript` and set `reducedMotion: 'no-preference'`, as `apps/cms/e2e/firstArrival.spec.ts` does.
🟡 **The Awwwards motion recorder clicks the page by itself**: never point it at `/contact` or any page with a
form (every live send emails the team).

🟡 **Known local flake: `apps/viewer/e2e/consent.spec.ts:221`** (viewer-firefox, "the footer
link reopens the question without leaving the garment") missed its 5 s wait for the cookie
panel once in a full uninterrupted run on 2026-10-24 (1,935 passed), then passed 10/10 with
`--repeat-each=10` and in the run before. Load, not code. Re-run it alone before debugging it.

🟡 **A full e2e run that took hours means the Mac slept.** 2026-10-24: 7 viewer-firefox tests
died (`JSWindowActorChild cannot send`, juggler "Cannot find object") in a 4.0-hour run;
`pmset -g log` showed "Low Power Sleep" at 1% battery from 06:29 to 10:13. All 7 passed alone.
Read the power log before reading the failures.
