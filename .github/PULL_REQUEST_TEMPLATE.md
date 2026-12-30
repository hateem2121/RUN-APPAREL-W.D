<!-- Title: plain English, "Area — what changed" — e.g. "Viewer — retry a model download
     that stops". The owner is not a developer and reads these. -->

## ✏️ What changed (plain words)

<!-- One or two short sentences a non-developer can follow. -->

## 🤔 Why

<!-- The problem or incident that motivated it. If a number changed, say what
     measurement justifies the new value — "it passed" is not a justification
     for a threshold. -->

## ✅ Checks I ran

- [ ] `node .claude/skills/gates/run-gates.mjs --quick`, and the browser test I wrote or changed
- [ ] A font, a headline style or a garment name changed: the Mac-only test it names, too

GitHub runs the rest on this pull request (owner, 30 Dec 2026). Tick one below only if you ran it
yourself. `pnpm` means `npx --yes pnpm@12.15.0` — bare `pnpm` exits 127 here.

- [ ] `pnpm install --frozen-lockfile`
- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test:coverage` ← NOT `pnpm test`: vitest only evaluates the coverage
      floors when coverage is on, so the bare runner enforces none of them
- [ ] `bash scripts/test-alert-shell.sh`
- [ ] `node scripts/check-docs-index.mjs` and `node apps/cms/scripts/check-doc-visuals.mjs`
      ← every doc reachable, every picture described, every diagram draws
- [ ] `pnpm --filter @run-apparel/viewer test:e2e` ← its OWN required check since
      2026-08-20, and the slowest gate in CI (split across machines there since
      2026-09-29, eleven on trial since 2026-11-28; ~6 min locally, measured 2026-10-24; 2,470
      viewer tests listed 2026-11-30)
- [ ] `pnpm seed:assets && pnpm build` ← the one that catches dependency breaks
- [ ] `node scripts/check-bundle-budget.mjs`
- [ ] `pnpm eval:artwork`
- [ ] `cd apps/shrink/container && npm ci --no-audit --no-fund && npx tsc --noEmit`
      ← not a workspace member; `pnpm -r` skips it

## 🧪 Planted fault

<!-- Needed when this changes scripts/, .github/workflows/, apps/cms/*.mjs, apps/cms/src/app/
     or apps/cms/src/components/ (the "Planted fault" check, SC-5, owner's choice of 30 Nov 2026;
     scripts/check-planted-fault.mjs). Say what you broke on purpose, which check FAILED on it,
     and that it passed again once you undid the break. Delete this section otherwise. -->

## ⚠️ Risk checklist

Tick only what applies. Each line is here because it has already gone wrong.

- [ ] **Touches a migration** — I ran `apps/cms/src/migrationReplay/replay.test.ts`,
      and I added nothing but migrations to `apps/cms/src/migrations/`.
- [ ] **Touches the asset pipeline** — I started from the raw CLO export, not from
      pipeline output, and I looked at a rendered crop rather than the file size.
- [ ] **Changes a decimation or artwork threshold** — I attached the rendered
      before/after that justifies the new number.
- [ ] **Touches `_headers`, CSP or the viewer Worker** — I checked both halves:
      asset-served *and* Worker-built responses.
- [ ] **Changes a dependency** — I ran `pnpm build`, not just typecheck and tests,
      and I checked whether `tools/asset-pipeline/package-lock.json` (npm's second
      lockfile, read only by the Docker build) needs regenerating.
- [ ] **Adds a Media relationship** — I updated *both* `isMediaReferenced` and
      `REFERENCE_PATHS` in `scripts/find-orphan-media.mjs`. One of them deletes files.
- [ ] **Changes a workflow** — permissions are still least-privilege and every
      `uses:` is locked in `actions.lock` (`gh actions-lock --verify`; `workflowHardening.test.ts` will tell me).

## 🚀 Deploy impact

- [ ] This merges to `main` and therefore **deploys to production**. I have taken
      a D1 backup and captured `GET /api/public/viewer/rxps/wine`.
      See `.claude/skills/deploy-preflight/`.
- [ ] No deploy impact. CI decides by each file's **path**, not by what changed inside it,
      so I ran `touchesSite` from `scripts/ci-changed-paths.mjs` over this branch's files
      and it named none. A comment-only edit in `scripts/` or an app's `src/` still deploys:
      #498 said "no deploy" and four such files made it one (2026-11-27).

<!-- The check, run from the branch. No output means the merge will not deploy:
git diff --name-only origin/main...HEAD | node --input-type=module -e "import {touchesSite} from './scripts/ci-changed-paths.mjs'; import {readFileSync} from 'node:fs'; for (const f of readFileSync(0,'utf8').trim().split('\n')) if (touchesSite(f)) console.log('deploys:', f)"
-->

## 🔍 Evidence

<!-- Paste the output that proves it works: the failing-then-passing test, the
     measured numbers, the screenshot. "Should be fine" is not evidence. -->
