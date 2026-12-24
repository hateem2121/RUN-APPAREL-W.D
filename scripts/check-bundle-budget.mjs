#!/usr/bin/env node
/**
 * Deterministic weight budget for the viewer's application shell.
 *
 * WHY THIS EXISTS ALONGSIDE LIGHTHOUSE. `lighthouserc.json` already carries byte
 * budgets, and they are good ones — but the job that enforces them is deliberately
 * NOT in ci.yml's `needs:` list, because it needs Chrome and "a Chrome flake must
 * never block a live release". The result is that the only automated statement about
 * how heavy this site is cannot fail a deploy. A regression lands, the check goes
 * amber on the PR, and nothing stops it.
 *
 * This closes that gap from the other side: no browser, no network, no rasteriser,
 * no scoring model. It reads the built files off disk and adds up bytes. There is
 * nothing in it that can flake, so it CAN gate the deploy, and it does.
 *
 * WHAT IT DOES NOT COVER — read this before trusting a green run. It measures the
 * SHELL: scripts, styles, fonts, wasm. A real garment is 8-40 MB of GLB that is
 * fetched from R2 at runtime and never appears in `dist/`. Nothing here says
 * anything about the weight of a production page. The budget that applies to real
 * models is enforced where they actually pass through — SIZE_WARNING_BYTES in the
 * shrink report and GLB_HARD_MAX_BYTES in the CMS upload guard, both in
 * packages/shared/src/media.ts. Do not let a green badge here be read as "the page
 * is light".
 *
 * WHY GZIP AND NOT RAW BYTES. Cloudflare compresses text on the wire, so raw bytes
 * overstate every text category by roughly 3-4x and a budget set against them would
 * be measuring something no visitor experiences. gzip at a fixed level is
 * deterministic — the same input gives the same number on every machine, which is
 * the property that makes this safe to gate on. Brotli would be closer to what the
 * edge actually serves, but its output has shifted between zlib versions; gzip has
 * not. This tracks regressions, it is not a promise about transfer size.
 *
 * Usage:
 *   node scripts/check-bundle-budget.mjs              # enforce (exit 1 over budget)
 *   node scripts/check-bundle-budget.mjs --report     # print measurements, exit 0
 */

import { gzipSync } from 'node:zlib'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, extname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(REPO_ROOT, 'apps', 'viewer', 'dist')
const REPORT_ONLY = process.argv.includes('--report')

/**
 * BUDGETS — gzipped bytes.
 *
 * Headroom is deliberately small, for the reason lighthouserc.json records: a first
 * draft of those budgets used 3.5x and 6x the real figures, which would have passed
 * through any regression short of a catastrophe and told nobody anything.
 *
 * MEASURED 2026-08-12 on the committed build (`--report`), gzip level 9:
 *
 *     script       542,205 B     budget 624,000   (+15%)
 *     wasm         307,717 B     budget 339,000   (+10%)
 *     font         275,187 B     budget 317,000   (+15%)
 *     stylesheet     5,018 B     budget   7,000   (+40%)
 *
 * The ratios are not uniform, and each one is an argument:
 *
 *   - CSS gets the loosest, same call lighthouserc.json makes — a genuine design
 *     change moves it most, and 40% of 5 KB is 2 KB, which cannot hide anything.
 *   - decoder took the +10% that `wasm` used to have, and then gave it back. The
 *     old argument was sound — vendored binaries change only on a deliberate bump,
 *     so drift is the signal — but at +10% a CLEAN build sits at 91% and prints the
 *     "at or above 90%" warning on every single run. A warning that always fires is
 *     one people learn to scroll past, which costs more than the tightness buys.
 *     The tightness is less needed now anyway: the decoders have their own line in
 *     `--report`, so any change to them is visible without a threshold at all.
 *   - script carries the two biggest single items in the build —
 *     model-viewer (279 KB gz) and draco_decoder.js (104 KB gz). 15% is ~81 KB,
 *     which is smaller than any dependency anyone would add by accident and larger
 *     than ordinary churn.
 *
 * ⚠️ RE-CUT 2026-09-04, BECAUSE ONE SENTENCE HERE WAS FALSE AND IT WAS LOAD-BEARING.
 * It read: "`script` deliberately includes the vendored decoders in `public/`... They
 * are shipped to the visitor, so they count."
 *
 * That is true of `meshopt_decoder.js` and false of draco and basis. Production is
 * 100% meshopt (`packages/shared/src/shrink.ts`), the meshopt decoder is preloaded
 * from index.html, and index.html says of the other two in its own words: "draco and
 * ktx2 are not preloaded because nothing served uses them." No visitor has ever
 * fetched a byte of them.
 *
 * The consequence was not academic. Measured on the committed build:
 *
 *     app shell (incl. meshopt)     412,409 B gz   11 files
 *     draco + basis, never fetched  441,238 B gz    5 files
 *
 * More than half of what this gate measured was files nobody downloads — and it was
 * masking the shell twice over. The `wasm` category was 100% decoders and sat at 91%
 * of budget, reporting a headroom warning about a number no visitor experiences;
 * and 119 KB of decoder JS inside `script` left the real shell looking closer to its
 * ceiling than it is.
 *
 * ⚠️ THIS IS NOT THE "RAISE A BUDGET TO GO GREEN" MOVE CLAUDE.md FORBIDS, and the
 * difference matters. Nothing is exempted and nothing is loosened: the decoders keep
 * a gate of their own, cut tight to what they measure today, so a decoder bump still
 * has to be a deliberate act. What changed is that they stopped being counted as
 * part of the shell, because they are not part of it. Both budgets went DOWN.
 *
 * ⚠️ DO NOT DELETE THE DECODERS TO "FIX" THIS. The draco decoder-location fix is
 * verified live since 2026-09-24 (.claude/rules/viewer-model-viewer.md), and the path
 * stays open for a future draco garment; KTX2/basis was refused for quality, not removed. Deleting them
 * turns a re-enable into a debugging session.
 *
 * MEASURED 2026-09-04 on the committed build (`--report`), gzip level 9:
 *
 *     script       412,409 B     budget 474,000   (+15%)
 *     decoder      441,238 B     budget 507,000   (+15%)
 *     wasm               0 B     budget  20,000   (tripwire — see below)
 *     font         275,187 B     budget 317,000   (+15%)
 *     stylesheet     6,047 B     budget   7,000   (+16%)
 *
 * `wasm` now matches ZERO files, and the budget is a deliberate tripwire rather than
 * a measurement: every .wasm in dist today is a decoder and is gated as one, so the
 * next real WebAssembly in the shell should fail this and force a decision. A
 * category that matches nothing with a 339,000 B ceiling would have waved through
 * a third of a megabyte in silence — the "gate measuring nothing" failure this repo
 * keeps paying for.
 *
 * ⚠️ CHANGED 2026-09-24 BY THE OWNER'S DECISION, FOR ONE COMPONENT. The website's menu bar
 * went onto the 3D viewer (owner decision 2026-09-17, "Same menu bars everywhere"); its
 * shared stylesheet, packages/ui/src/notch.css, is 1,759 B gzip on its own. Measured
 * (`--report`, three identical builds):
 *
 *     stylesheet     6,681 B  ->  7,578 B     budget 7,000 -> 7,897
 *
 * The limit rose by exactly the measured growth (+897 B), so the 319 B of headroom it had
 * before is unchanged. The old header's rules left page.css in the same change. Script
 * went 407.4 -> 407.7 KB gzip (the new header's own code, inside its budget); decoder,
 * wasm and font did not move.
 *
 * ⚠️ CHANGED 2026-09-27 FOR THE HD IMAGE BUTTON, the same way and for the same kind of
 * reason: an owner-approved feature (the garment-rollout plan) with its own styles — the
 * button, the full-screen dialog, its zoom surface. Measured by building the same tree
 * with and without those rules (gzip level 9, the one CSS file Vite emits):
 *     stylesheet     7,632 B  ->  8,059 B     budget 7,897 -> 8,324
 * +427 B, so the 265 B of headroom is unchanged.
 *   ⚠️ RE-CUT THE SAME DAY: lighthouse (which measures what the PAGE loads) failed on it, so
 *   the dialog's rules moved into their own file that loads with the lazy dialog. Now:
 *       page CSS       7,632 -> 7,703 B   (+71, the button itself — what every visit pays)
 *       dialog CSS          0 ->   807 B   (only when a visitor opens the picture)
 *       stylesheet     7,632 -> 8,510 B   budget 7,897 -> 8,775 (headroom 265, unchanged)
 *   This category adds every .css in dist, so a split file costs its own gzip overhead here
 *   even though no single visit downloads more than before plus the button.
 *   ⚠️ 2026-09-28, TY-02: the product name's stand-in faces (page.css, two `local()` @font-face
 *   rules and one scoped stack) — measured by building with and without them:
 *       page CSS       7,722 -> 7,898 B gzip   (+176)   budget 8,775 -> 8,951 (headroom 265)
 *   ⚠️ 2026-10-01, the visual audit fixes (owner-approved roadmap): the cookie card keeps
 *   focus clear of itself and goes to one row on short screens (packages/ui/src/base.css),
 *   and page.css gains 12px colour names, 44px footer links and corner-bound spec notes; notch.css
 *   rests the bar at 52px on short screens and tokens.css derives --header-h from it.
 *   Measured by building with main's two files and then this branch's:
 *       stylesheet     8,839 -> 9,037 B gzip   (+198)   budget 8,951 -> 9,149 (headroom 112)
 *   The headroom was already 112 on main, not 265: the cookie card's own styles
 *   (2026-09-30) spent 153 B of it without a raise here. Left as found, not restored.
 *   ⚠️ 2026-10-02, the second visual audit (owner-approved, one PR; the owner chose on 2026-10-01
 *   to raise this ONCE at the end by the measured growth, and approved the figure on 2026-10-02).
 *   Measured by building main (origin/main d6f446f8) and this branch in turn, gzip level 9, both
 *   .css files:
 *       stylesheet     9,037 -> 12,286 B gzip  (+3,249)   budget 9,149 -> 12,398 (headroom 112)
 *   Main's 9,037 matches the 2026-10-01 figure above to the byte. Where it went, each sheet
 *   minified with the build's own minifier and gzipped alone: the website's footer, now on the
 *   garment pages too (packages/ui/src/footer.css, VA-31) +2,799; the bar and its phone menu
 *   (notch.css: one shape with the menu, the status strip, the hairline, the bar that leaves)
 *   +620; page.css +397 net of the old footer it lost; base.css and tokens.css +319.
 *   ⚠️ 2026-10-05, the polish build (audit of 3 Oct 2026, one PR). The owner chose at the end-of-build
 *   sign-off "Raise the budget to 13.7 KB" (14,000 bytes: the measured size plus a little room) over
 *   trimming 1.3 KB of the new look. Measured on the branch build (216cb6ec), gzip level 9, all three
 *   .css files:
 *       stylesheet    12,286 -> 13,687 B gzip  (+1,401)   budget 12,398 -> 14,000 (headroom 313)
 *   Where it went: the main sheet (index-*.css) 11,479 -> 12,239 (+760, the new garment-page layout
 *   and the growing card picture, MO3, about 0.1 KB of it); the related-garment cards now load
 *   their own sheet with their lazy chunk (RelatedCards-*.css, 641 B, new); the picture dialog's
 *   807 B is unchanged.
 *   ⚠️ 2026-10-17, the home page audit (one PR). The owner asked for the website's whole footer on the
 *   garment pages too (Q11) and approved raising this by the measured growth. The tab, the question and
 *   the clock load LAZILY with their own sheet (FooterPrompt-*.css), so the sheet that holds a garment
 *   page's first paint got smaller. Measured on this branch with and without the change, gzip level 9,
 *   every .css file:
 *       stylesheet    13,941 -> 15,407 B gzip  (+1,466)   budget 14,000 -> 15,466 (headroom 59)
 *   Where it went: FooterPrompt-*.css 0 -> 1,540 (new, lazy); the main sheet 12,493 -> 12,419 (-74, the
 *   garment pages' short-footer rules it no longer needs); the dialog's 807 and the cards' 641 unchanged.
 *   Then the footer's one-screen fit moved from the website's own sheet into footer.css and
 *   footer-prompt.css, so both hosts draw the identical footer (the owner approved the second raise):
 *       stylesheet    15,407 -> 15,647 B gzip  (+240)    budget 15,466 -> 15,706 (headroom 59)
 *   The main sheet 12,419 -> 12,605 (+186); FooterPrompt-*.css 1,540 -> 1,594 (+54). A garment
 *   page's slow-3G first paint read 2,332 ms (median of 5) with and without the move.
 *   ⚠️ 2026-10-19, the home page's motion (D47). The footer's RUN APPAREL is cut by a quarter on an
 *   iPhone too (the wordmark clips itself: iOS 26.5 Safari grew the footer around any spill), and on
 *   a phone the footer fades into Safari's bar under its pill (the owner chose it from four edges).
 *   Measured by building with main's footer.css and then this branch's, gzip level 9, every .css:
 *       stylesheet    15,678 -> 15,750 B gzip  (+72)    budget 15,706 -> 15,806 (headroom 56)
 *   Main had 28 B left; the owner chose to raise by 100 B rather than the bare 72. A garment page's
 *   slow-3G first paint: 2,304 ms on main, 2,300 ms on this branch (median of 5). The fade in a media
 *   block of its own read 2,452 ms, a whole round trip for 181 bytes, so it shares the phone block.
 *   ⚠️ 2026-10-21, the focus ring and High Contrast (#216, #218; owner chose the raise over square
 *   link rings). #218 gives every link and FAQ toggle its rounded ring back (`:where(a, summary)`)
 *   and draws the footer's status dot in High Contrast; it also trims three per-link radii and the
 *   footer tab's corners to one shorthand. Built from main (86e60dda) and from this branch, gzip
 *   level 9, every .css, on this Mac:
 *       stylesheet    15,768 -> 15,781 B gzip  (+13)    budget 15,806 -> 16,006
 *   ⚠️ CI READS 25 B MORE THAN THIS MAC for the same commit (main: 15,768 here, 15,793 in run
 *   39589018065), so main had 13 B left in CI and this branch about 0 (it failed `verify`). Measure
 *   headroom on CI's figure, never a local one. First paint was not re-measured for 13 bytes.
 *   ⚠️ 2026-10-26, one dye colour change everywhere (D50; owner chose the raise over loading the
 *   dye after the page shows). Built from main (64e90741) and from this branch, both with
 *   VITE_API_BASE_URL as CI sets it, gzip level 9, every .js, on this Mac:
 *       script     index-*.js  30,044 -> 33,455 B  (+3,411: the dye player, its noise field and
 *                  OKLab edge, less the 200 ms cross-fade it replaced)
 *                  HdImageDialog-*.js  21,386 -> 21,985 B  (+599: the full-screen view's dye)
 *                  every other chunk  +6 B in all
 *       script total  +4,016 B gzip                       budget 474,000 -> 478,016
 *   CI read the branch 1.4 KB over the old budget (464.3 KB, run 40383159564), so main's CI
 *   headroom carries over unchanged. Nothing else rode in: the report-only CIEDE2000 code is
 *   absent from the app files and OKLab's conversion appears once. First paint not re-measured.
 *   ⚠️ 2026-11-04, visitor counting starts when the page is quiet (#312; the owner chose a 300 B
 *   raise over dropping the timer fallback or the taps made while waiting). The three trackers
 *   now start at the browser's first idle moment after Accept (2 s at most), which removed 152 ms
 *   (home) and 401 ms (/products) of busy time measured live on 3 Nov after the tap. Built from
 *   main (b1f77fcf) and from this branch, gzip level 9, on this Mac:
 *       script     index-*.js  38,020 -> 38,165 B  (+145, after trimming the first draft's +209:
 *                  no cancel handles, the event queue is the wait's identity)
 *       script total  +145 B gzip                         budget 480,200 -> 480,500
 *   CI read the first draft 103 B over (469.0 KB, run 41786277471), so main had about 100 B left
 *   in CI; 300 B covers this growth and CI measuring larger than this Mac.
 *   ⚠️ 2026-11-15, the SEO pass (#389; the owner chose a 400 B raise over moving the ball link's rule
 *   into the CMS data or dropping the Kaizen link). The Kaizen pages link the soccer-ball page
 *   (`PRODUCT_LINE_PAGES`), a person's copy carrying its data is told from a robot's, and a main
 *   colour's long title drops its colour. Built from main (9a2d6f5e) and from this branch, gzip
 *   level 9, on this Mac, each part put back to main's in turn:
 *       script     index-*.js  38,724 -> 38,953 B  (+229: the ball link +133, the person marker
 *                  +51, the title rule +46); every other chunk +4 B in all
 *       script total  +233 B gzip                         budget 480,500 -> 480,900
 *   CI read the branch 153 B over (469.4 KB, run 43652403848; main 469.1 KB, 94 B left). The person
 *   copy it pays for saves the garment-data request, measured 0.10-2.81 s from Sialkot that day.
 *   ⚠️ 2026-11-16, the Russian garment pages (/ru/products/…, owner's choice that day). Built from
 *   main (54c5ad40) and from this branch, gzip level 9, on this Mac:
 *       script     ru-*.js       0 -> 20,369 B  (the page's words, chrome, spec notes and garment
 *                  types in Russian: a chunk only a /ru page fetches, before it draws, lib/locale.ts)
 *       script     English first load (entry + its shared chunk)  39,020 -> 41,599 B  (+2,579: the
 *                  English word list and chrome moved out of the components, the language helpers)
 *       script total  +22.4 KB gzip (467.6 -> 490.0 KB)          budget 480,900 -> 504,200
 *       stylesheet index-*.css  13,363 -> 13,455 B (+92: the two Cyrillic @font-face rules, which
 *                  fetch nothing on a page without a Cyrillic letter)   budget 16,500 -> 16,600
 *   The 20 KB is not on an English visitor's wire: `e2e/russian.spec.ts` holds that an English
 *   garment page downloads no script or font holding Cyrillic.
 *   ⚠️ 2026-11-16, the language note under the bar (owner's design and his yes to this figure that
 *   day). Built with and without its rules in packages/ui/src/notch.css, on this Mac:
 *       stylesheet    16,552 -> 16,787 B gzip  (+235)   budget 16,600 -> 16,835 (headroom 48, unchanged)
 *   The script (the note's component, its rule and its words, four of them Russian, named one by
 *   one in `e2e/russian.spec.ts`), on CI's figures, as the headroom is always judged:
 *       script        503,988 -> 505,206 B gzip  (+1,218)   budget 504,200 -> 505,418 (headroom 212, unchanged)
 *   CI read the branch 1,006 B over (run 43886533907; main 212 B left, run 43883062387). This Mac's
 *   build of the same commit read 986 B UNDER: a local figure says nothing about this gate.
 *   ⚠️ 2026-11-18, the combined dependency update (#421; the owner chose a raise of about 2 KB over
 *   keeping `motion` on 14.9.x). `motion` 14.9.0 -> 14.11.1 adds gesture code this site does not use
 *   (press counts and holds, pinch and rotate, drag props, Reorder keys; its changelog, read that day).
 *   Built from main (880366b7) and from this branch, gzip level 9, on this Mac, chunk by chunk:
 *       script     motion-*.js  44,184 -> 45,702 B  (+1,518); every other chunk -25 B in all
 *       script total  +1,493 B gzip
 *   On CI's figures, as the headroom is always judged: main read 493.3 KB with 241 B left (505,177 B,
 *   run 44264802288), the branch 494.8 KB, OVER by 1.3 KB (about 506,700 B, run 44286558815).
 *       script        505,177 -> about 506,700 B gzip       budget 505,418 -> 506,970 (headroom 241 or more)
 *   The owner's "about 2 KB" is the ceiling of the raise; the measured growth needed 1,552 B of it, so
 *   that is all this takes, and the headroom main already had carries over. Decoder, font and
 *   stylesheet read the same in CI as on main. Not measured: whether any later `motion` release drops
 *   the extra code; check its changelog before the next raise.
 *   ⚠️ 2026-11-20, the soccer balls' 360° films (#435; the owner chose "Raise the limit by 1 KB" over
 *   dropping the film's Pause button, which WCAG 2.2 SC 2.2.2 requires, or its load-when-on-screen
 *   rule). On CI's figures: the first push read script 495.8 KB, OVER by 704 B (507,674 B, run
 *   44762180563, verify job 136377464654), and stylesheet OVER by 1 B. Before asking, the film was
 *   trimmed: its encode measurements moved to a test-only file (productFilms.measured.ts) and three
 *   CSS declarations the browser already infers went. This Mac, gzip level 9, before/after the trim:
 *       script      main 492.9 KB -> branch 493.8 KB -> trimmed 493.6 KB   (the film: about +0.7 KB)
 *       stylesheet  main 90 B left -> branch 13 B left -> trimmed 29 B left (no raise: CI ~15 B left)
 *   CI builds this shell about 2.0 KB heavier than this Mac (704 B over against 1.3 KB under, same
 *   commit), so the trimmed branch is expected about 0.5 KB over in CI; NOT MEASURED until the next run.
 *       script        budget 506,970 -> 507,994 (+1,024; expected CI headroom about 0.5 KB)
 *   MEASURED in CI afterwards: 501 B left on main 2cbb5300 (run 44781104367), 489 B on f8db7a77
 *   (run 44897144961), so the estimate held.
 *   ⚠️ 2026-11-21, stylesheet headroom with no feature attached (the owner chose "Raise the limit by
 *   1 KB" over trimming unused CSS or waiting). CI read 14 B left on main f8db7a77 (run 44897144961:
 *   16.4 of 16.4 KB), so any next styling change would fail `verify` before its review. The trim was
 *   offered first and declined; this raise ships no CSS, so the page weight does not change today.
 *       stylesheet    budget 16,835 -> 17,859 (+1,024; CI headroom about 1.0 KB)
 *   ⚠️ 2026-11-30, the 3D kept on a bad lighting file and brought back after a GPU reset (audit
 *   VWR-01 and VWR-05, PR #529; the owner chose "Raise the limit by 637 B" over cutting code
 *   elsewhere in the viewer). CI read the branch 526 B OVER (496.6 of 496.1 KB, run 46400819779).
 *   Built from main (64efcc7e) and from this branch with a placeholder Sentry address, as production
 *   builds carry one, gzip level 9, on this Mac, chunk by chunk:
 *       script     index-*.js         32,612 -> 33,225 B  (+613: lib/environmentImage.ts,
 *                  lib/contextRestore.ts and the restore step in stagePhase.ts)
 *       script     model-viewer-*.js  285,631 -> 285,657 B  (+26); every other chunk -2 B in all
 *       script total  +637 B gzip                     budget 507,994 -> 508,631
 *   Moving the two helpers into a lazy chunk would not help: this gate counts every script chunk.
 *   Expected CI headroom about 111 B, which is what main had (637 - 526); NOT MEASURED until the
 *   next run.
 *   ⚠️ 2026-12-02, the HD picture's first tap (#570; the owner chose "Raise by the 129 B" over a
 *   1 KB raise or holding the PR). A first tap on HD IMAGE left the 3D window empty while the
 *   picture downloaded (live, phone-sized: about 0.5 s on Wi-Fi, 1.7 s on Slow 4G), so the window's
 *   picture is now fetched once the garment is in, and the garment stays until the picture can be
 *   drawn. On CI's figures: main a2ce4ce5 had 41 B left (run 46839509767), the branch read 88 B
 *   OVER (496.8 of 496.7 KB, run 46842744035). Built from main and from this branch, gzip level 9,
 *   every .js in dist, on this Mac:
 *       script     both halves  +127 B (HdImageButton.tsx's early fetch +71 alone, Stage.tsx's
 *                  wait for the picture +71 alone)
 *       script        budget 508,631 -> 508,760 (+129, CI's figure; headroom 41 B, unchanged)
 *   ⚠️ 2026-12-06, the garment's shaders compile in the background (#582; the owner chose "Raise by
 *   the 47 B" over trimming the patch's safety check or holding the PR). model-viewer's patch now
 *   calls three.js's compileAsync once the scene is set up: a cold load had spent 978 ms of
 *   main-thread time waiting on shaders, and with the call the wait read 68 -> 14 ms (live rxps/wine,
 *   CPU slowed 4x, shader cache warm, 7 runs each; the commit message). On CI's figures:
 *   main d9ad4e86 had 34 B left (run 47397315063, job 145266187164), the branch merged onto it read
 *   13 B OVER (496.8 of 496.8 KB, run 47483369727, job 145559243837), so the call costs 47 B gzip.
 *       script        budget 508,760 -> 508,807 (+47, CI's figure; headroom 34 B, unchanged)
 *   ⚠️ 2026-12-06, the football kit link on the soccer tops' 3D pages (the football kit page PR; the
 *   owner chose "Raise by 69 B", keeping the 34 B spare, over raising by 35 B or dropping the link).
 *   `PRODUCT_LINE_PAGES` gained the football kit line and `PRODUCT_LINE_LABELS_RU` its Russian label
 *   (packages/shared), so each soccer top links the page beside "See all teamwear in 3D". On CI's
 *   figures: main 62b0ca9b had 34 B left (run 47630745460, job 146022499538), the branch read 35 B OVER (496.9 of
 *   496.9 KB, run 47631192579, job 146023890394), so the link costs 69 B gzip.
 *       script        budget 508,807 -> 508,876 (+69, CI's figure; headroom 34 B, unchanged)
 *   ⚠️ 2026-12-08, lenis 1.3.27 -> 1.3.29 in the branch consolidation PR (#597; the owner chose
 *   "Raise budget by CI's figure", keeping the 34 B spare, over holding lenis at 1.3.27 as motion is
 *   held). 1.3.28 and 1.3.29 fix scroll state (`isScrolling` and the `lenis-scrolling` class always
 *   return to false, `destroy()` drops its `transitionend` listener) and add nested smooth scroll.
 *   Built from main 67d5dbe1 and from this branch, gzip level 9, every .js in dist, on this Mac:
 *       script     lenis-*.js  5,349 -> 6,007 B  (+658); vite 8.4.0 in the same PR took 337 B off
 *                  model-viewer-*.js, 111 B off react-*.js and 74 B off the runtime; total +153 B
 *   On CI's figures: main ef1e619a had 34 B left (run 48002743394, job 147261569597), the branch
 *   read 152 B OVER (497.1 of 496.9 KB, run 48006435570, job 147273682720), so it costs 186 B gzip.
 *       script        budget 508,876 -> 509,062 (+186, CI's figure; headroom 34 B, unchanged)
 *   ⚠️ 2026-12-09, the Meta Pixel (#603; the owner chose "Raise by 299 B", keeping the 31 B spare,
 *   over trimming the code first or holding the PR). consent.ts gained Meta's queue, its three
 *   set-up calls, the Lead/Contact mapping, revoke on Decline and the forgetting of `_fbp`; it runs
 *   only after Accept and only on wear-run.com, but it is bundled with the rest. Built on this Mac
 *   with main's two shipped files and with the branch's: script 495.1 -> 495.4 KB. On CI's figures:
 *   main 16a77cf0 had 31 B left (run 48116714574, job 147655989900), the branch read 268 B OVER
 *   (497.4 of 497.1 KB, run 48232951386, job 148061023765), so the Pixel costs 299 B gzip.
 *       script        budget 509,062 -> 509,361 (+299, CI's figure; headroom 31 B, unchanged)
 *   ⚠️ 2026-12-09, Global Privacy Control read as Decline (#616; the owner chose "Raise the budget
 *   by 54 B" over trimming the code). consent.ts reads `navigator.globalPrivacyControl` and skips the
 *   question for a browser that sends it. On CI's figures: main 16816151 had 31 B left (run
 *   48239851031, job 148083946704), the branch read 54 B OVER (497.5 of 497.4 KB, run 48265290994,
 *   job 148169029295), so GPC costs 85 B gzip. Raised by the 54 B chosen, which spends the 31 B
 *   spare: the next script byte added fails this check until the budget is raised again.
 *       script        budget 509,361 -> 509,415 (+54, as chosen; headroom 0 B, was 31)
 *   ⚠️ 2026-12-10, PostHog counts leads (#642; the owner chose "Raise by 49 B, keep 16 B spare" over
 *   raising by 33 B or leaving the garment pages out). consent.ts sends `inquiry_sent`,
 *   `contact_click` and `template_downloaded` to PostHog after Accept, by the path Google's events
 *   take, so a tap on email, WhatsApp or phone under "Ask about this garment" counts as a lead too.
 *   Trimmed once before measuring (the start-up queue now hands each event to `trackerEvent`: CI read
 *   49 B OVER, run 48572795213, then 33 B OVER). On CI's figures: main b7f85f37 had 16 B left (run
 *   48555277281, job 149213715207), the branch read 33 B OVER (497.5 of 497.5 KB, run 48574484361,
 *   job 149251290830), so the lead events cost 49 B gzip.
 *       script        budget 509,415 -> 509,464 (+49, CI's figure; headroom 16 B, unchanged)
 *   ⚠️ 2026-12-11, four garments go live (#652). The two new Russian garment-type names
 *   (packages/shared/src/garmentTypes.ru.ts) put the ru chunk up 42 B and `script` up 49 B
 *   gzip, measured by building main 585cfcd4 and the branch in turn on one Mac (507,449 ->
 *   507,498 B); CI read the branch 35 B OVER (run 48710233035, job 149731387075). The owner
 *   chose the new figure himself ("Rise to 600,000 B", 2026-12-11) over +49 B or 510,000 B:
 *       script        budget 509,464 -> 600,000 (headroom ~90 KB on CI)
 *   With that much room this line no longer catches a small regression; the per-file list it
 *   prints still shows where the weight is.
 *   ⚠️ 2026-12-12, global reduced-motion toggle in the shared header (`notch.css`) and
 *   `:root[data-motion="reduced"]` rules (`base.css`, WCAG 2.2 SC 2.2.2). Built on main and on
 *   this branch, gzip level 9, every .css in apps/viewer/dist:
 *       stylesheet    17,815 -> 17,975 B gzip  (+160)   budget 17,859 -> 18,019 (headroom 44 B, unchanged)
 *   After merging main 51e115d3 (#711, which added above-the-fold contact-bar styles in
 *   `apps/viewer/src/styles/page.css`), the combined dist stylesheet total measured 18,023 B gzip
 *   (+48 B over 17,975 B; 4 B over 18,019 B). Raised by the exact 4 B overage (headroom 0 B):
 *       stylesheet    budget 18,019 -> 18,023 (+4; headroom 0 B)
 *   ⚠️ 2026-12-12, single-pointer 3D viewer controls (WCAG 2.2 2.5.1 & 2.5.7). Added the shared
 *   `packages/ui/src/viewer-controls.css` (inspection pill, 44px controls, expanded ROTATE/PAN
 *   tray, forced-colors rules) and Stage plinth container-query rules in `apps/viewer/src/styles/page.css`.
 *   Measured on this branch after merging main 2c28d1c1 (`--report`, gzip level 9):
 *   stylesheet 18,570 B vs 18,023 B (+547 B over).
 *       stylesheet    budget 18,023 -> 18,800 (+777 B; headroom 230 B)
 *   ⚠️ 2026-12-14, lazy-loading `Footer` + `footer.css` + `footer-prompt.css` into one cached
 *   `assets/Footer-*.css` chunk (3,414 B gz) after merging main 7276a0c0 (`#760`, `#767`, `#777`).
 *   Moving `footer.css` out of `index-*.css` removes ~9,000 B raw (-1.62 KB gz) from every
 *   uncached `dist/index.html` navigation (74,182 B raw / 16,555 B gz), but splitting `footer.css`
 *   into a separate gzip stream adds 54 B to the summed `.css` total across `dist/assets/*.css`
 *   (18,854 B gz vs 18,800 B). Raised by the exact 54 B overage (headroom 0 B):
 *       stylesheet    budget 18,800 -> 18,854 (+54 B; headroom 0 B)
 * The dialog's SCRIPT is a lazy chunk
 * (HdImageDialog-*.js, 20.5 KB gzip, fetched only on intent) and fits inside `script`'s
 * existing budget: 439.6 of 462.9 KB.
 *   ⚠️ 2026-12-16, the second combined Stitch batch (37 pull requests on top of the 38 in #896;
 *   the owner chose "Raise by 93 B" over trimming the new rules). Measured with `--report` on
 *   #896's build and then this branch's, and cross-checked by gzipping each .css at level 9:
 *       stylesheet    18,779 -> 18,872 B gz  (+93)   budget 18,854 -> 18,947 (headroom 75, unchanged)
 *   Where it went (each sheet gzipped alone): the main sheet (index-*.css) +89, the footer +4,
 *   the other three 0. The main sheet's growth is the disabled-button states with their
 *   forced-colors rule (packages/ui/src/base.css), the press-and-hold 3D controls
 *   (viewer-controls.css) and the semantic control border tokens (notch.css, page.css).
 *   ⚠️ 2026-12-24, the footer fits one screen again (D7). The owner chose "Raise it by 500 bytes",
 *   knowingly more than the growth, over +82 B or trimming other sheets; rules the change had made dead,
 *   or that never won, were removed first. Built with main's footer.css (#1088) and then this
 *   branch's, gzip level 9, every .css, on this Mac:
 *       stylesheet    18,920 -> 19,002 B gz  (+82)   budget 18,947 -> 19,447 (headroom 445; about 430
 *                     in CI, which read main at 18,934)
 *   All of it is in the lazy Footer-*.css (3,412 -> 3,494); the main sheet did not change.
 */
const BUDGETS = {
  script: { bytes: 600_000, note: 'app chunks + the meshopt decoder every model needs' },
  decoder: { bytes: 507_000, note: 'draco + basis — vendored, in dist, never fetched' },
  wasm: {
    bytes: 20_000,
    note: 'tripwire: no shell wasm today; decoders are gated separately',
    /*
     * ⚠️ THE ONLY CATEGORY EXEMPT FROM THE COLLAPSE FLOOR, and it needs saying why.
     *
     * The floor exists to catch a category that STOPPED being emitted — "check it is
     * still being emitted", as its own error says. This one is empty BY DESIGN as of
     * 2026-09-04: every .wasm in dist is a vendored decoder and is gated under
     * `decoder`, so zero here is the correct reading, not a build that broke.
     *
     * The CEILING still applies, and that is the whole point of keeping the category
     * rather than deleting it: the next real WebAssembly added to the shell trips
     * this at 20 KB and forces a deliberate measurement. Deleting the category would
     * let it through in silence.
     */
    expectEmpty: true,
  },
  font: { bytes: 317_000, note: 'self-hosted Archivo + Instrument Serif subsets' },
  stylesheet: { bytes: 19_447, note: 'CSS' },
}

/**
 * Files under these dist paths are vendored decoders that ship but are never
 * fetched. Path-based, not extension-based, because the split runs through both
 * `.js` and `.wasm`. `meshopt_decoder.js` is deliberately NOT here — it sits at the
 * dist root, it is preloaded, and every production model needs it.
 */
const DECODER_DIRS = ['draco/', 'basis/']

const CATEGORY_BY_EXT = {
  '.js': 'script',
  '.mjs': 'script',
  '.css': 'stylesheet',
  '.woff2': 'font',
  '.woff': 'font',
  '.ttf': 'font',
  '.otf': 'font',
  '.wasm': 'wasm',
}

/** Everything else in dist, reported but never gated. */
const UNGATED = 'other'

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

function fmt(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

if (!existsSync(DIST)) {
  console.error(
    `✗ ${relative(REPO_ROOT, DIST)} does not exist.\n` +
      `  Run the build first:  npx --yes pnpm@12.15.0 --filter @run-apparel/viewer build`,
  )
  process.exit(1)
}

const totals = {}
const files = {}

for (const file of walk(DIST)) {
  const ext = extname(file).toLowerCase()
  const rel = relative(DIST, file)
  const category = DECODER_DIRS.some((dir) => rel.startsWith(dir))
    ? 'decoder'
    : (CATEGORY_BY_EXT[ext] ?? UNGATED)
  const raw = readFileSync(file)
  // Text compresses; wasm and images barely do. gzip everything anyway so the
  // number means the same thing in every row.
  const gz = gzipSync(raw, { level: 9 }).length

  totals[category] ??= { raw: 0, gz: 0, count: 0 }
  totals[category].raw += raw.length
  totals[category].gz += gz
  totals[category].count += 1

  files[category] ??= []
  files[category].push({ path: relative(DIST, file), raw: raw.length, gz })
}

console.log(`\nBundle weight — ${relative(REPO_ROOT, DIST)}\n`)
console.log(
  `  ${'category'.padEnd(12)} ${'files'.padStart(5)} ${'raw'.padStart(11)} ${'gzip'.padStart(11)}   budget (gzip)`,
)
console.log(
  `  ${'-'.repeat(12)} ${'-'.repeat(5)} ${'-'.repeat(11)} ${'-'.repeat(11)}   ${'-'.repeat(20)}`,
)

/**
 * N4, 2026-08-18. wasm measured 300.5 KB against a 331.1 KB budget — 91%, with
 * 30.6 KB of gzip headroom, the Meshopt and DRACO decoders dominating. This script
 * failed at 100% and was silent at 99%, so the first signal of a weight problem
 * was a red deploy.
 *
 * A slope, not a second cliff: it NEVER changes the exit code. The failure path
 * was re-verified by temporarily lowering a budget below the measured size and
 * confirming exit 1 before restoring it.
 */
const WARN_AT = 0.9

/**
 * FLOOR — L10-05, 2026-08-31. A gated category below this fraction of its budget
 * FAILS, exactly as one over budget does.
 *
 * WHY A CEILING ALONE IS HALF A GATE. Every budget here answers "did the shell get
 * heavier". None of them noticed a category getting LIGHTER, and the way a category
 * gets lighter without anyone deciding to is by DISAPPEARING — a decoder that stops
 * being copied, a font subset that stops being emitted, a chunk that fails to build.
 * Each of those ships a viewer that is smaller and broken, and each would have read
 * as a comfortable pass here. The repo has already paid for exactly this shape:
 * `apps/viewer/scripts/copy-decoders.mjs` writes `public/draco/` at build time, and
 * a missing decoder is what stopped every production model rendering in July.
 *
 * ⚠️ THIS IS NOT A RULE AGAINST GETTING SMALLER. If you genuinely halve a category —
 * a better font subset, a decoder dropped on purpose — LOWER THE BUDGET in the same
 * change. The floor is measured against the budget, so re-baselining is the
 * intended way past it, and it keeps the number meaning something either way.
 *
 * 0.5 is chosen against the live figures, not picked round: the four categories sit
 * at 72–91% of budget today, so the nearest is 22 points clear of tripping it.
 */
const FLOOR_AT = 0.5

const failures = []
const warnings = []
const collapses = []

for (const category of [...Object.keys(BUDGETS), UNGATED]) {
  const t = totals[category] ?? { raw: 0, gz: 0, count: 0 }
  const budget = BUDGETS[category]?.bytes ?? 0

  let verdict = 'not gated'
  if (budget > 0) {
    const pct = ((t.gz / budget) * 100).toFixed(0)
    verdict = `${fmt(budget)}  (${pct}% used)`
    if (t.gz > budget) {
      verdict = `${fmt(budget)}  OVER by ${fmt(t.gz - budget)}`
      failures.push({ category, actual: t.gz, budget })
    } else if (BUDGETS[category]?.expectEmpty && t.count === 0) {
      // Empty on purpose — see the note on this budget. The ceiling above still
      // applies, so anything landing here still has to be argued for.
      verdict = `${fmt(budget)}  (empty by design — tripwire only)`
    } else if (t.gz < budget * FLOOR_AT) {
      verdict = `${fmt(budget)}  COLLAPSED to ${pct}% — under the ${FLOOR_AT * 100}% floor`
      collapses.push({ category, actual: t.gz, budget, count: t.count })
    } else if (t.gz >= budget * WARN_AT) {
      verdict = `${fmt(budget)}  (${pct}% used — ${fmt(budget - t.gz)} left)`
      warnings.push({ category, actual: t.gz, budget })
    }
  }

  console.log(
    `  ${category.padEnd(12)} ${String(t.count).padStart(5)} ${fmt(t.raw).padStart(11)} ${fmt(t.gz).padStart(11)}   ${verdict}`,
  )
}

if (REPORT_ONLY) {
  console.log('\nLargest files per gated category:\n')
  for (const category of Object.keys(BUDGETS)) {
    const list = (files[category] ?? []).sort((a, b) => b.gz - a.gz).slice(0, 5)
    if (!list.length) continue
    console.log(`  ${category}`)
    for (const f of list) console.log(`    ${fmt(f.gz).padStart(10)}  ${f.path}`)
  }
  console.log('\n--report: measurements only, no budget enforced.')
  process.exit(0)
}

const unset = Object.entries(BUDGETS).filter(([, b]) => b.bytes <= 0)
if (unset.length) {
  console.error(
    `\n✗ ${unset.length} budget(s) are still 0: ${unset.map(([k]) => k).join(', ')}.\n` +
      `  A budget of 0 is not "no budget", it is an unfinished one. Run with --report\n` +
      `  and set them from the measurement.`,
  )
  process.exit(1)
}

if (collapses.length) {
  console.error(
    `\n\u2717 ${collapses.length} gated category collapsed below ${FLOOR_AT * 100}% of budget.\n`,
  )
  for (const c of collapses) {
    console.error(
      `::error::${c.category} is ${fmt(c.actual)} gzip against a ${fmt(c.budget)} budget ` +
        `(${((c.actual / c.budget) * 100).toFixed(0)}%, ${c.count} file(s)). A category does not ` +
        `halve by accident — check it is still being emitted. If the drop is deliberate, lower the budget.`,
    )
  }
  process.exit(1)
}

if (failures.length) {
  console.error(`\n✗ ${failures.length} category over budget.\n`)
  console.error(
    `  This is a real regression in what every visitor downloads, not a flake —\n` +
      `  nothing in this check varies between machines.\n\n` +
      `  Find it:  node scripts/check-bundle-budget.mjs --report\n\n` +
      `  Raise the budget ONLY with the measurement that justifies the new weight.\n` +
      `  "It went over" is not a justification; neither is "it is only a bit more".`,
  )
  process.exit(1)
}

if (warnings.length) {
  console.warn(
    `\n⚠ ${warnings.length} category at or above ${Math.round(WARN_AT * 100)}% of budget:\n` +
      warnings.map((w) => `    ${w.category}: ${fmt(w.actual)} of ${fmt(w.budget)}`).join('\n') +
      `\n\n  Not a failure, and not a licence to raise the budget. Raise one ONLY with\n` +
      `  the measurement that justifies the new weight.\n`,
  )
}

console.log('\n✓ every gated category within budget.\n')
