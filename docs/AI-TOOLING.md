# AI tooling

**In plain words:** The helper tools set up for AI coding assistants, and how to use them.

What is wired up for AI coding agents working on this repository, and how to use
it. Nothing here is required to build, test or deploy the project — CI does not
depend on any of it.

---

## Which memory wins

An audit on 2026-08-06 found **three** systems each behaving as though it were the
project's memory, with no stated order between them. That is not a tidiness
complaint: when two of them disagree, an agent picks one, and which one it picks is
arbitrary. The order below is now the rule.

| Rank | Store | What it is for | Who writes it |
|---|---|---|---|
| **1** | **`CLAUDE.md`** | **The authority.** Traps that have cost a session, and the reasoning behind them. If anything here conflicts with anything below, this wins. | Humans, deliberately |
| 2 | `docs/` (`HARDENING-LOG`, `RUNBOOK`, `SESSION-*`, `DESIGN`, this file) | The long form behind `CLAUDE.md`'s one-liners. Never contradicts it. | Humans |
| 3 | codebase-memory ADR store | A machine-readable **mirror of `CLAUDE.md`**, so graph queries return the same rules. Not a separate opinion — `scripts/index-ai.mjs` re-seeds it verbatim and re-reads to prove it landed. | `pnpm index:ai` |
| 4 | The agent's own per-project memory dir, and any session-memory plugin | **Search over past sessions. Nothing more.** Useful for "did we try this already?" Never a source of truth about how the system behaves. | Agents, automatically |

**There is currently no session-memory plugin installed, and that is deliberate.**
`claude-mem` was tried and removed on 2026-08-06. It had produced **zero
observations and zero session summaries** in its entire database — not just for this
project — because it shells out to a `claude` CLI that is not installed on the
owner's machine (Claude Code runs from the desktop app). Meanwhile it held a queue
of 354 jobs it could never process, retried every ~35 s, and occupied 444 MB.

It was fixable: a `claude` binary exists inside the app bundle at
`~/Library/Application Support/Claude-Work/claude-code/<version>/claude.app/Contents/MacOS/claude`,
and `CLAUDE_CODE_PATH` in `~/.claude-mem/settings.json` would have pointed at it.
Recorded so the option is known. It was removed anyway because rank 4 is the least
load-bearing row in this table, and `docs/SESSION-*.md` already do that job by hand
at rank 2. Full detail and the undo path:
`~/.claude/backups/RESTORE-2026-08-06-tooling-plan.md`.

**The rule for ranks 3 and 4: they are indexes, not authorities.** Anything an agent
reads there and intends to act on must be confirmed against `CLAUDE.md` or the code.
A recalled note describes what was true when it was written; several things in this
repo have been diagnosed wrongly and corrected later (the CSP cause on 2026-08-05,
the `no-transform` claim), and the correction only ever lands in ranks 1–2.

This is the same principle the repo already applies to derived documents: one
maintained file, no second copy that gets to define anything. See the note in
`scripts/index-ai.mjs`, and the header of `packages/ui/src/tokens.css`.

---

## 1. codebase-memory-mcp (code intelligence)

An MCP server that parses the repository with tree-sitter into a queryable graph
of modules, functions and their call/usage edges. An agent can ask "where is
variant validation done?" and get the answer without reading every file.

**Registered in `.mcp.json` at the repo root**, so any agent that reads
project-scoped MCP config (Claude Code, and others it auto-detects) picks it up
on open.

```jsonc
// .mcp.json
{
  "mcpServers": {
    "codebase-memory": {
      "command": "codebase-memory-mcp",
      "args": []
    }
  }
}
```

### One-time install (required)

`.mcp.json` invokes the binary by name, so it must be on your `PATH`. Install it
once per machine, at the pinned version:

```bash
npm install -g codebase-memory-mcp@0.12.1 --allow-scripts=codebase-memory-mcp
codebase-memory-mcp --version   # expect: codebase-memory-mcp 0.12.1
codebase-memory-mcp daemon start   # optional, recommended: see "Verified behaviour"
```

Upstream also ships a one-line installer that fetches the same pinned binary
straight from GitHub Releases into `~/.local/bin` (SHA-256 verified), skipping
the npm wrapper — equivalent for our purposes, since `.mcp.json` only needs the
binary on `PATH`:

```bash
curl -fsSL https://raw.githubusercontent.com/DeusData/codebase-memory-mcp/main/install.sh | bash
```

**This is a ~335 MB download** (0.12.1, darwin-arm64: 334,786,400 bytes). The npm
package is a thin wrapper whose `postinstall` pulls a platform-specific static binary
from GitHub Releases, and on a cold cache that takes minutes, not seconds. npm 12
blocks install scripts, with only a warning, unless the package is named in
`--allow-scripts` (npm's `npm-install.md`, read 2026-11-20), and without the
`postinstall` there is no binary.

That size is exactly why the config does **not** use `npx -y codebase-memory-mcp`,
which would otherwise be the zero-setup option: `npx` re-materializes the package
when its cache is cold, so the download would run *during MCP server startup* and
blow past the agent's init timeout. The server would look broken rather than slow.
A one-time explicit install is the honest trade — the failure mode becomes a clear
`command not found` instead of a silent hang.

If the server fails to start, check `codebase-memory-mcp --version` first; a
missing global install is the likeliest cause.

Restart your agent after installing — project MCP config is read at startup, so
editing `.mcp.json` in a running session does not register the server.

### Indexing

The index is **not** built automatically and is **not** committed — it lives in
`~/.cache/codebase-memory-mcp` on each machine. Build it once per clone:

```bash
pnpm index:ai
```

That wraps `index_repository` **and** re-seeds the ADR store from `CLAUDE.md`,
which is the only combination that leaves the index in a correct state — see the
two traps below. After editing `.cbmignore`, use the cold path instead:

```bash
pnpm index:ai --cold
```

This repository indexes in ~0.4 s. Node/edge counts, each measured on the tree of
the day: **1,810 / 3,141 (2026-08-06)**, 1,446 / ~2,550 (2026-08-01, after PRs
#14/#15), 1,536 / 2,306 (2026-07-27, a smaller tree). The graph tracks the repo, so
treat these as a growth curve rather than a target — what matters is that a re-index
does not *shrink* it unexpectedly. The project name derives from the path —
`Users-hateemjamshaid-Sites-Model-Viewer-main` on the owner's laptop, something else
elsewhere; `pnpm index:ai` resolves it automatically, and `cli list_projects` prints
it. Every query tool needs it as `--project`.

Re-run after large refactors. `cli detect_changes` reports drift, and a stale
index is the main failure mode worth knowing about: it answers confidently from
the old structure. When in doubt, re-index — it costs a second.

If you index by hand, know the two traps `pnpm index:ai` exists to absorb:

⚠️ **Re-indexing an existing project is incremental**, and does *not* re-apply
ignore rules to files that haven't changed. Edit `.cbmignore` and a plain re-index
will report success and change nothing. You must `delete_project` first — that is
what `--cold` does.

⚠️ **The ADR store is scoped to the indexed commit.** Measured 2026-08-01 in an
isolated throwaway repo, three trials each:

| What you do | ADR |
|---|---|
| Re-index with HEAD unchanged | **survives** |
| Commit (HEAD moves), then re-index | **wiped** |
| `delete_project`, then re-index | **wiped** |

Since you normally re-index *because* the code changed, in practice it is gone
almost every time you would care. `CLAUDE.md` is the durable copy; `pnpm index:ai`
re-seeds from it and fails loudly if the read-back comes up empty.

Use the installed binary, **not** `npx` — for the same reason `.mcp.json` doesn't
(see above): `npx` re-materializes ~335 MB on a cold cache.

### Useful calls

| Tool | What it answers |
|---|---|
| `search_graph --project P --query "..."` | Ranked symbols matching a concept |
| `search_code --project P --pattern "..."` | Literal pattern, with file + line hits |
| `get_architecture --project P` | High-level module/dependency overview |
| `trace_path --project P` | Call path between two symbols |
| `detect_changes --project P` | What drifted since the last index |
| `index_status --project P` | Freshness and node/edge counts |
| `manage_adr --project P --mode get` | The recorded architecture decisions |

Note the arguments are `repo_path` / `pattern` / `project` — passing `path` or
omitting `project` fails with a validation error, not a useful message.

Two caveats about what the graph will and won't answer:

- **`search_graph` can't see config files.** Its BM25 mode filters out
  File/Folder/Module/Variable labels, and config keys are Variables — so the
  `wrangler.jsonc` bindings are indexed but not *searchable*. Reach them
  structurally instead:
  `query_graph --query "MATCH (v:Variable) WHERE v.file_path CONTAINS 'wrangler' RETURN v.file_path, v.name"`
- **The `Route` list is not an API inventory — it contains none of our endpoints.**
  Traced file-by-file, re-checked 2026-08-01 after PRs #14/#15. All 17:

  | Origin | Count | Examples |
  |---|---|---|
  | Test-file string literals | 8 | `/a/b/c`, `/N001/Navy` (`slugs.test.ts`); `/media/x.webp`, `/media/n001.glb` (`projectViewer.test.ts`) |
  | A literal in normal source | 1 | `/n001/navy` in `packages/shared/src/slugs.ts` |
  | **Outbound** calls to the CMS API | 6 | `/api/media`, `/api/products/:id`, `/api/raw-uploads` — made *by* `apps/shrink`, not served here |
  | Infra URLs in CI YAML | 2 | `.github/workflows/{ci,uptime}.yml` |

  **Zero** of the five endpoints this app actually defines
  (`apps/cms/src/endpoints/{events,health,pipelinePlan,projectViewer,publicViewer}.ts`)
  appear. Most Route nodes carry an empty `file_path`, so they cannot even be
  attributed from the graph. Upstream extraction behaviour; no config fixes it.
  Read `apps/cms/src/endpoints/` for the real list.

### Index tuning

Two committed config files shape what gets indexed. Both were added 2026-08-01
after measuring what the default index actually contained.

**`.cbmignore`** (gitignore syntax) excludes `apps/cms/src/migrations/*.json`. Those
six `payload migrate:create` schema snapshots generate **1,252 nodes** of pure
generated-schema noise. Re-measured 2026-08-01 on the post-merge tree by indexing it
twice: **2,698 nodes without it, 1,446 with — a 46% reduction**, and 1,255 of the
1,633 Variable nodes were migration JSON. (The 1,252-node saving has held constant
across every measurement; the percentage only moves as the rest of the repo grows.)

Excluding them costs nothing. Verified repo-wide: **no file references any of the six
`.json` snapshots** (`migrations/index.ts` imports only the `.ts` modules), so not a
single edge is lost. The migration *logic* lives in those `.ts` files and stays fully
indexed. Removing the snapshots also fixed a bookkeeping quirk where the `.ts`
migrations had no File node of their own.

Note `.cbmignore` can only **narrow**, never re-include: a `!negation` for a file
that `.gitignore` already excludes does **not** bring it back (tested 2026-08-01).

**Do not delete `.cbmignore` to "index more".** It halves the graph without losing
a single edge of value. If you do change it, re-index with `pnpm index:ai --cold` —
an incremental run will not re-apply the rules and the edit will appear to do nothing.

**`.codebase-memory.json`** maps `.jsonc` → `json`, which is the only reason the
three `wrangler.jsonc` files and `wrangler.migrate.jsonc` — the D1/R2 bindings,
routes, custom domains and the `workers_dev` cutover state — are visible at all.

What remains deliberately unindexed: `package.json`, `tsconfig.json`,
`package-lock.json` and `yarn.lock` are skipped **by name**, so no config can pull
them in. Proven 2026-08-01 by indexing a throwaway repo containing six
byte-identical JSON files differing only in filename: `aacontrol.json` and
`zzcontrol.json` were indexed, the four above were not. `.gitignore`/`.dockerignore`
and the binary `studio-soft.hdr` are also absent. None of this is worth working around.

### Architecture decisions (ADR)

The server stores a per-project ADR document, readable with `manage_adr --mode get`.
`pnpm index:ai` seeds it from **`CLAUDE.md`**, so an agent whose client surfaces
`manage_adr` starts with the same brief a human is told to read first.

**`CLAUDE.md` is the source of truth.** Edit there. The copy inside the index is
disposable — it is scoped to the indexed commit and is lost as soon as HEAD moves
(see the table above), which is why `scripts/index-ai.mjs` re-seeds it as part of the
same command and verifies the read-back rather than trusting the write.

It seeds from `CLAUDE.md` rather than a purpose-written summary because that was
tried and failed. A hand-written `docs/ADR.md` digest of `docs/HARDENING-LOG.md` and
`docs/RAW-UPLOAD-PIPELINE.md` was added on 2026-08-01 and contradicted `CLAUDE.md`
the same day: it still described the artwork issue as undiagnosed and recommended
`--keep-transparency`, which `CLAUDE.md` warns against. A derived summary drifts from
the moment it is written. It was deleted; one maintained file, no second copy.

### Scope note

This is a **small** repository (~14.6k lines across 122 TypeScript files), and an
agent can read it directly without help. The graph earns its keep mainly on
impact analysis ("what touches `buildVariantId`?") rather than on context saving.
Keep an eye on whether it actually gets used. To remove it: delete `.mcp.json`,
`.cbmignore`, `.codebase-memory.json`, `scripts/index-ai.mjs` and the `index:ai`
script from `package.json`, then `npm uninstall -g codebase-memory-mcp` and
`rm -rf ~/.cache/codebase-memory-mcp` to reclaim the ~335 MB binary (0.12.1: 334,786,400 bytes) and the index. Run
`codebase-memory-mcp daemon stop` first if the helper is running.
Nothing else in the repo depends on any of it.

### Verified behaviour

**Re-measured on 0.12.1, 2026-11-20** (owner-approved upgrade from 0.11.0), on the
`cbm-0-12-1` worktree at `eef393e0`, same tree for both builds, Apple-silicon Mac:

| | 0.11.0 | 0.12.1 | 0.12.1 + `daemon start` |
| --- | --- | --- | --- |
| tools at startup (stdio handshake) | 17 | **17** (same names) | — |
| full index (`pnpm index:ai --cold`) | 11.0 s, 16,586 nodes / 61,919 edges | 11.3 s, 16,687 / 65,062 | — |
| incremental index (`pnpm index:ai`) | — | 6.5 s | 2.5 s |
| one `cli search_graph` | — | 2.0 s | 0.5 s |

- The tree has roughly doubled since September, which is why the 0.11.0 column no longer
  matches the table below: compare builds only within one table.
- The +3,143 edges are 0.12's documentation layer and new edge classes. On this tree:
  `MENTIONS` 1,272 (doc section → the code it names), `SPAWNS` 66 (program launches,
  which 0.11 guessed as `CALLS`), `DIAGRAM_ARROW` 41 (Mermaid and other diagrams in
  Markdown). The 27 edge types, counted with one `query_graph`, add up to 65,062.
- **The raw-JSON `cli` argument is deprecated in 0.12.** Passing raw JSON positionally
  prints "passing raw JSON to 'cli <tool>' is deprecated and will be removed in a future
  release" to stderr. `scripts/index-ai.mjs` now passes each tool's JSON payload through
  `--args-file` (with a temporary directory cleaned up after every call), so it no longer
  sends deprecated raw JSON arguments or blocks future `PINNED_VERSION` bumps.
- 0.12 replaces the graph UI on port 9749 with "CBM Lens" (loopback only). The daemon
  measured ~9 MB of memory and 0.7% CPU just after indexing, listening on
  `127.0.0.1:9749` only.
- **One install at a time.** A daemon of another build refuses the new binary outright
  ("a conflicting CBM process is active"), and `daemon stop` refuses while any open
  agent session still uses it. Close every session in this repo before upgrading.

**Measured on 0.11.0, 2026-09-26** (owner-approved upgrade from 0.9.0), on the
`upgrades` worktree, same tree for both builds:

| | 0.9.0 | 0.11.0 | 0.11.0 + `daemon start` |
| --- | --- | --- | --- |
| tools at startup (stdio handshake) | 8 | **17** | 17 |
| full index (`pnpm index:ai --cold`) | 1.5 s, 7,975 nodes / 18,088 edges | 28.4 s, 8,004 / 22,840 | — |
| incremental index (`pnpm index:ai`) | — | 19.2 s | 8.6 s |
| one `cli search_graph` | — | 4.2 s | 1.7 s |

- Protocol `2025-06-18`, `capabilities.tools.listChanged: false`. The 17: the 8 below
  plus `get_file_outline`, `compare_graphs`, `list_projects`, `delete_project`,
  `index_status`, `check_index_coverage`, `detect_changes`, `manage_adr`, `ingest_traces`.
- The extra edges are 0.10.0's new `CALL_REFERENCE` class. Upstream says warm re-index
  is "still slower than v0.9.0-era"; the table agrees.
- ⚠️ **The `cli` contract changed**: one JSON argument object instead of `--key value`
  flags, and text output unless `--json` plus `format: 'json'` — see `cli()` in
  `scripts/index-ai.mjs`, which the 0.9 version of would have failed on every call.
- **The daemon** (`codebase-memory-mcp daemon start|stop|status`) is optional and
  **permanent** once started — it survives session ends until stopped or the Mac
  restarts. Measured: ~12 MB of memory, 0.4% CPU; it also serves a local graph UI on
  port 9749. It sends nothing anywhere and spends no model tokens: it only cuts each
  command's startup cost. Owner chose to run it (2026-09-26).

The 0.9.0 measurements below are kept as the history of how the index was tuned.
Checked against this repo on 2026-07-27 and re-verified 2026-08-01, so the claims
here are measured rather than quoted from upstream:

- MCP handshake over stdio succeeds; server reports `codebase-memory-mcp 0.9.0`,
  protocol `2024-11-05`
- **8 tools are exposed at startup** — `index_repository`, `search_graph`,
  `search_code`, `query_graph`, `trace_path`, `get_code_snippet`,
  `get_architecture`, `get_graph_schema`. Upstream advertises 14–15; the rest
  (`list_projects`, `index_status`, `detect_changes`, `manage_adr`, …) are
  available through the `cli` subcommand but are not in the startup tool list.
  Re-verified 2026-07-27: the server reports `capabilities.tools.listChanged:
  false` and the list is still 8 on a second `tools/list` after settling, so it
  never expands. Some agent clients wrap the `cli` subcommand and *surface* the
  extra tools anyway — if your client shows ~14, that is the client, not this
  registration, and the 8 above is still what `.mcp.json` yields.
  **Re-confirmed 2026-08-01 by a direct stdio handshake: still exactly 8**, while
  Claude Code's tool list showed 14 — the wrapping described above, as predicted
- Full index of this repo: **~0.4s**, 1,446 nodes / ~2,550 edges (2026-08-01, after
  the index tuning above and PRs #14/#15; it was 2,698 / 3,943 without `.cbmignore`,
  and 1,536 / 2,306 when first measured on 2026-07-27 on a smaller tree)
- Warm query: **~0.07s**

### Full-suite verification, 2026-08-01

The whole CI `verify` chain was run locally, last on the post-merge tree (PRs
#14/#15) under Node 24.18.1 — the same major CI pins. **pnpm is not on this machine's
`PATH`**, but every dependency and Playwright's browsers are, so
`npx --yes pnpm@12.15.0 <script>` runs the real commands without installing anything
globally.

| Gate | Result |
|---|---|
| `typecheck` | ✅ 5/5 packages clean |
| `test` | ✅ 255/255 (27 shared · 94 pipeline · 26 viewer · 11 shrink · 97 cms) |
| `seed:assets` | ✅ variants match expected CMS variantIds |
| `build` | ✅ viewer + cms (Next 16 / Turbopack) + shrink |
| `test:e2e` | ✅ 10/10 including the WebGL KHR-variant check |
| `audit-ci` | ✅ passed (2 high advisories, allowlisted in `audit-ci.jsonc`) |
| `lhci autorun` | ✅ all assertions passed |
| gitleaks | ✅ no leaks, 81 commits (run via the official Docker image) |
| `index:ai` / `--cold` | ✅ both, through pnpm |

Run `pnpm install --frozen-lockfile` after any merge that moves `pnpm-lock.yaml` —
otherwise new deps are missing and the failure looks like a code error. It is exempt
from the `minimumReleaseAge` cooldown, so it is always safe.

**Node version note.** CI pins **Node 26** since 2026-10-23 (it pinned 24 before; 24 left
Active LTS on 2026-10-20 and 26 takes over on 2026-10-28, per the Node.js release
schedule). Local development should match: Homebrew's plain `node` formula is 26. The
shrink robot's production image moved to `node:26-trixie-slim` on 2026-10-24 (owner's
decision, four days before 26 became LTS), after a print check recorded in
`apps/shrink/Dockerfile`. From Node 25 the
experimental Web Storage API is on by default, defining a global `localStorage` that
evaluates to `undefined` without `--localstorage-file` and suppressing the one jsdom
would install. That used to fail 6 tests in `apps/viewer/src/lib/theme.test.ts` while
CI stayed green, because `engines` allows `>=24`.

Fixed by `apps/viewer/vitest.setup.ts`, which installs jsdom's real Storage onto
`globalThis` unconditionally — so Node 24 and Node 26 run the identical
implementation and a local pass means what CI's pass means. Verified on both
v24.18.1 (CI's exact version, via Docker) and v26.5.1. Two neater-looking fixes do
not work and are documented in that file: Vitest 4.1.10 silently ignores
`poolOptions.forks.execArgv`, and a `NODE_OPTIONS` in the `test` script would leave a
bare `vitest run` (and IDE Vitest integrations) still broken.

Still worth doing: **use Node 26 locally**, matching CI (and the Active LTS from
2026-10-28).

### Hardening — where `CBM_ALLOWED_ROOT` lives

`CBM_ALLOWED_ROOT=<absolute path>` restricts what the indexer is allowed to read.
It is not in `.mcp.json` because the value is machine-specific.

Since 2026-08-06 it belongs in **`.claude/settings.local.json`**, which is
gitignored, so each machine sets its own. It cannot go in the shared
`.claude/settings.json`: an absolute path is not portable, and settings files do
**not** expand `${CLAUDE_PROJECT_DIR}` — or any variable — inside the `env` block
(checked against the Claude Code settings reference on 2026-08-06; the expansion
exists for *hook commands*, which is why the guard hook below can be shared and
this cannot).

```jsonc
// .claude/settings.local.json — per machine, not committed
{ "env": { "CBM_ALLOWED_ROOT": "/absolute/path/to/this/repo" } }
```

### Upgrading

**Pinned at `0.12.1`** (published 2026-10-16; upgraded 2026-11-20 from 0.11.0). Before
bumping again, read every release's notes between the two. 0.12.0 (2026-10-15) moved
the index format from 1 to 2 (one full rebuild, ADRs carried over), listed breaking
changes that are all outside this TypeScript repo (C macro and field names, Java/C#/Rust
fields, Windows `search_code`, stricter Cypher `SKIP`/`LIMIT`) apart from the edge-set
changes counted above, and deprecated the raw-JSON `cli` argument. Its npm package
could not install on any platform; 0.12.1 fixed that and changed image identities (one
more rebuild). Earlier: 0.11.0 (2026-09-15; upgraded 2026-09-26 from 0.9.0, the stable
release since 2026-07-08). 0.10.0 added the daemon and a 43-client installer (the npm
`postinstall` only downloads and checksum-verifies the binary; the installer is the
separate `codebase-memory-mcp install` command, not run here), and 0.11.0 rebuilt the
index format once (ADRs preserved) and changed the `cli` output contract.

**`.mcp.json` cannot pin the version.** That file invokes the binary by bare name
(`"args": []`), so whatever is on your `PATH` is what runs — for the MCP server and
for `pnpm index:ai` alike. A later `npm install -g codebase-memory-mcp` would
silently move the whole project to a new build, and the first symptom is a graph
that answers differently. Dependabot does not watch any of this.

**Since 2026-08-06 the pin is enforced in `scripts/index-ai.mjs`** instead, by a
`PINNED_VERSION` constant asserted against `codebase-memory-mcp --version` before
anything is indexed. A mismatch refuses to run and names both directions of the
fix. It is checked first, and deliberately: the failure it guards against is
silent, so it has to present as a message rather than as a subtly different answer
three questions later.

That is a *local* guard, not a global one — it cannot stop the MCP server itself
from starting on a different build, because nothing in the MCP protocol lets a
project demand a version. It does mean the mismatch is caught the next time anyone
re-indexes, which in practice is the same session.

To bump: change `PINNED_VERSION`, run `pnpm index:ai --cold`, and re-measure the
node/edge counts above in the same commit — they are claims about a specific build.

**Since 2026-10-03 the owner's Mac reminds instead of updating** (owner decision, when
everything else was set to update itself — §6). Its weekly script prints a reminder and
shows a notification when a newer release is out, and a session bumps it on purpose, as
above. Install with `npm install -g codebase-memory-mcp@<version>
--allow-scripts=codebase-memory-mcp`: npm now blocks install scripts by default, and this
package's `postinstall` is what downloads and checksum-verifies the binary, so without the
flag the update leaves the server with no program to run.

---

## 2. @google/model-viewer (already a dependency)

The `<model-viewer>` web component is what renders the garment. It was already
installed and is on the latest release:

- **Version:** `4.3.1` in `apps/viewer/package.json` (latest on npm at the time
  of writing — nothing to upgrade)
- **Loaded from:** `apps/viewer/src/components/Stage.tsx`, dynamically imported
  so the ~300 KB component stays out of the initial bundle and a load failure
  degrades to the poster instead of breaking the page
- **Typed by:** the package's own types, with the attributes we set declared in
  `apps/viewer/src/vite-env.d.ts`
- **Lighting:** a custom baked `studio-soft.hdr` in `apps/viewer/public/env`
  paired with `tone-mapping="neutral"`, because the built-in neutral scene
  renders technical fabric flat

Colourway switching goes through the `KHR_materials_variants` extension baked
into the merged GLB by `tools/asset-pipeline` — that coupling is what
`pnpm pipeline validate --strict` protects, and what `apps/viewer/e2e/webgl.spec.ts`
asserts at runtime.

Upstream docs: <https://modelviewer.dev> · repo: <https://github.com/google/model-viewer>

---

## 3. claude-cookbooks (reference, not vendored)

<https://github.com/anthropics/claude-cookbooks> — Anthropic's collection of
Jupyter notebooks showing Claude API patterns (tool use, RAG, classification,
sub-agents, prompt caching, vision, evals).

**It is deliberately not checked into this repository.** It is a Python notebook
collection with no npm package and nothing to install, and this project makes no
LLM calls at runtime — there is no `openai`, `@anthropic-ai/*` or `ai` dependency
anywhere in the workspace. Vendoring it would add a Python toolchain and a large
notebook tree to a TypeScript/Cloudflare monorepo, and put files in front of
`gitleaks`, `audit-ci` and the asset pipeline that have nothing to do with the
product.

Read it where it lives. If the project ever grows a real LLM feature — auto
alt-text for poster images, buyer-facing search over the catalogue, garment
description drafting — the relevant starting points are:

| Cookbook area | Would apply to |
|---|---|
| Vision / multimodal | Generating alt text from poster renders |
| Tool use | Letting an assistant query the public viewer API |
| Classification | Auto-tagging products by category or fabric |
| Prompt caching | Keeping per-request cost down on the catalogue prompt |

At that point the dependency to add is `@anthropic-ai/sdk` in the CMS worker, and
the cookbook is the reference for how to call it — not a thing to copy wholesale.

---

## 4. Project agent config (`.claude/`)

| File | Committed | What it does |
|---|---|---|
| `launch.json` | yes | Dev-server definitions for viewer (5173) and cms (3000). Invokes pnpm via `npx --yes pnpm@12.15.0`, because pnpm is not necessarily on `PATH` — see the note under "Full-suite verification". |
| `settings.json` | yes | Permission allowlist for read-only commands, the guard hooks below (each with `"onFailure": "block"`, see "The guards fail closed"), the Impeccable design plugin (`enabledPlugins` and `extraKnownMarketplaces`) — see "The Impeccable design plugin" below — and two of Anthropic's own plugins, see "Two Anthropic plugins". Its `env` block caps helper agents at the owner's rule (2026-12-03): `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` `2` (at most two running at once) and `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` `1` (a helper cannot start its own), both from Anthropic's environment-variables page (Claude Code 2.1.217+), and holds `ENABLE_CODE_SECURITY_REVIEW` at `0`. |
| `settings.local.json` | **no** (gitignored) | `CBM_ALLOWED_ROOT`. Machine-specific; see above. |
| `hooks/guard-pipeline-input.mjs` | yes | The guard below. |
| `skills/` | yes | Our own skills plus vendored third-party ones, each pinned to a commit. Provenance, licences, the reason for each, what was dropped and why, and a review date are in `.claude/skills/README.md`. |

### The pipeline guard hook

A `PreToolUse` hook that refuses to run `pipeline optimize` or `pipeline merge`
on a file under `output/` — trap #1 in `CLAUDE.md`, mechanically enforced:

> Meshopt quantizes vertex attributes; `simplify-textured.ts` bails to a
> position-only fallback when it sees them, so a second pass *silently* loses
> artwork protection and blames the wrong stage.

It exists because that failure is **silent and self-concealing**: the run
succeeds, the file shrinks, and `artworkAtRisk` cannot report the fallback,
because taking the fallback is the thing that happened. Nothing downstream
notices. Remembering is not a control; this is.

**What it deliberately does not block.** `render`, `compare`, `textures`,
`validate` and `placeholders` are always allowed, wherever they read from —
because `CLAUDE.md`'s own diagnosis workflow reads out of `output/` on purpose:

```bash
pnpm pipeline compare output/before output/after --out sheet.png
```

Only the two commands that re-encode geometry are gated, and only on their
*inputs*; `--out output/…` is the normal case and is never what is complained
about. A guard that blocked the documented workflow would be switched off within
a day, and a gate the owner learns to override is worse than no gate — the same
reasoning that keeps `findCrushedArtwork` a warning rather than a blocker.

Verified 2026-08-06 against 17 commands — 5 that must block (including a
`&&`-chained one and an `npx --yes pnpm@…` form) and 12 that must not (including
every documented workflow line and `git commit -m "optimize output/foo"`, to
prove it does not fire on the word alone). The `VALUE_FLAGS` set in the script is
enumerated from the real parsers so that `--out`'s value is never mistaken for an
input; if a new value-taking flag is added to the CLI, add it there too.

### `deny` and `ask` (added 2026-08-07)

`permissions` held only an `allow` list until 2026-08-07 — it said what may
happen without a prompt and never what must not happen at all. `deny` now covers
`rm -rf /`, `sudo rm`, **`rm -rf raw`** and force-pushes; `ask` covers the
`wrangler` delete forms and `git reset --hard` / `git clean`.

Two limits, stated because they are easy to over-trust:

- **These are prefix matches on the command string.** `Bash(wrangler d1 delete:*)`
  does not catch `pnpm exec wrangler d1 delete …`, so both spellings are listed —
  and a third wrapper would need a third entry. A `PreToolUse` hook that inspects
  the whole command (like the pipeline guard above) is the robust form; the rules
  are a cheap first layer, not a boundary.
- **`wrangler d1 delete` is `ask`, not `deny`, on purpose.** `docs/BACKUP-RESTORE.md`
  ends its restore rehearsal with
  `pnpm exec wrangler d1 delete run-apparel-viewer-db-restore-test`. Prefix
  matching cannot separate that scratch database from the production one — the
  production name is a prefix of it — so denying the production name would block
  the only documented restore drill. Same reasoning as `findCrushedArtwork`: a
  gate that blocks the documented fix gets switched off.

**Secret files (added 30 Nov 2026, audit finding CMS-10).** `deny` also holds one
`Read(//**/<name>)` rule per secret file name: `.env`, `.env.local`,
`.env.development(.local)`, `.env.production(.local)`, `.env.test(.local)`,
`.env.staging`, `.dev.vars` and `.dev.vars.production`. Until then only the owner's
personal settings on his Mac blocked them, so any other machine or account read them
freely. A `Read` deny also blocks Edit and Write on the same path. The shape is
deliberate:

- **`//` plus a full name, one rule per name.** A relative pattern and a `!`
  exception were both ignored when the owner tested them on 27 Nov 2026, and
  Anthropic's permissions page (read 30 Nov 2026) says a `!` rule cannot carve
  anything out of a `//` rule. So there is no `.env.*` wildcard: it would also hide
  `.env.example`, which must stay readable. A new secret file name needs its own rule.
- **It covers Claude's own file tools, not every program.** A Node script that
  opens the file itself is not stopped; the sandbox is the boundary for that.
- `scripts/claude-settings.test.mjs` fails if a rule goes missing or a wildcard
  creeps in.

---

### The Impeccable design plugin (added 2026-10-03)

**In plain words:** a design coach for Claude, switched on for this project only. It
checks page code for common design mistakes after each edit, and adds 24 design
commands such as `/impeccable audit`, `/impeccable critique` and `/impeccable polish`.

On 2026-10-03 the owner chose the **full plugin** (its engine and hooks, not just its
instructions), at **project scope** (no other project on the machine runs it), with
**auto-update on** — for a third-party marketplace, Claude Code's default is off. Both
choices live in `.claude/settings.json`: `enabledPlugins` turns it on, and
`extraKnownMarketplaces` names its source, `pbakaus/impeccable`, with `"autoUpdate": true`.
Another machine needs `claude plugin install impeccable@impeccable --scope project` once.

What it runs, from `claude plugin details impeccable` and its own source:

| Part | What it does |
|---|---|
| 3 hooks | `SessionStart`, `PostToolUse` on `Edit\|Write`, and `Stop` (its "Design deep pass", up to 30 s). Each runs the engine. Plugin hooks run outside the sandbox. |
| The engine | A native program its launcher downloads on first use, from the project's GitHub releases into `~/.impeccable/bin/<version>/`. Version 0.1.11 was 14,845,040 bytes, and its SHA-256 matched the digest GitHub recorded. **No build attestation is published (GitHub answered 404) and the program is ad-hoc signed**, so trust rests on GitHub's release record and that checksum. |
| 1 skill | 24 commands, loaded when used. About 389 tokens sit in every session. |
| 4 helper agents | Some commands start them as subagents. |

**The checker is on by default.** With no Impeccable config file in the project, its
edit hook runs after every edit to `.ts`, `.tsx`, `.js`, `.jsx`, `.css` and `.html`
files, among others — most of this repository, Worker code included. In Claude Code it
never blocks an edit; it adds a reminder. **Its findings are advice: `docs/DESIGN.md`
and the owner's approval win**, the same ruling `.claude/skills/README.md` makes for
the other design skills.

It writes caches into the project folder (`.impeccable/hook.cache.json`,
`.impeccable/hook.pending.json`, `.impeccable/build/state.json`), and `.gitignore`
keeps them all out of git except `.impeccable/config.json`, which Impeccable means to be
shared. Its hook code has no network library; some design commands do fetch ideas from
`impeccable.style`.

- **Switch the checker off for this project:** run `/impeccable hooks off`, or set
  `IMPECCABLE_HOOK_DISABLED=1` for one shell.
- **Remove the plugin:** `claude plugin uninstall impeccable@impeccable --scope project`,
  then delete both entries from `.claude/settings.json`.
- **Ask the owner before `/impeccable init` or `/impeccable document` writes a root
  `PRODUCT.md` or `DESIGN.md`.** This repository is public, its design authority is
  `docs/DESIGN.md`, and every new document must pass the docs gates.

### The guards fail closed (added 2026-12-04)

**In plain words:** if a guard cannot run, the command it guards does not run either.

On 4 Dec 2026 a guard script that could not be found exited 1, and Anthropic's hooks page
(read that day, "Block the action when a hook fails") says a failed hook lets the action
through. So the five guards (`guard-pipeline-input`, `guard-bare-pnpm`, `guard-main-branch`,
`guard-live-form`, `guard-coverage-floor`) carry `"onFailure": "block"` (Claude Code
2.1.295+). With it, a guard that cannot start, times out, or exits with anything but 0 or 2
blocks the call. Each guard allows by exiting 0 and refuses with a JSON `deny` on exit 0, so
a guard must never exit 1 to warn: that would now block. The other hooks only advise and stay
fail-open. `scripts/claude-settings.test.mjs` fails if a guard loses the setting.

### Two Anthropic plugins (added 2026-12-04)

Both come from Anthropic's `claude-plugins-official` marketplace, which Claude Code
registers by itself, and are switched on for this project in `.claude/settings.json`.

**`typescript-lsp`: code intelligence.** Claude sees type errors right after an edit and
can jump to a definition. It starts `typescript-language-server --stdio`, a program
installed Mac-wide, not in this repository. That program drives TypeScript's `tsserver`,
and **TypeScript 7 has none**: 7.0.2's package holds only `tsc` (checked 4 Dec 2026; its
`lib/tsserver.js` answers 404 on unpkg, 6.0.3's answers 200). So the plugin's README line,
`npm install -g typescript-language-server typescript`, would install a server with nothing
to drive. This Mac has `typescript-language-server@6.1.0` and `typescript@6.0.3` instead,
and the Monday update script (§6) skips `typescript`, so it is not moved to 7. The project
itself still type-checks with its own TypeScript 7 (`pnpm typecheck`); the plugin is an aid,
never the gate. When the plugin supports TypeScript 7 (whose own `tsc --lsp` speaks LSP
directly), revisit this.

**`security-guidance`: pattern warnings only.** After each edit it warns about some 25
known-dangerous code patterns (raw `innerHTML`, hardcoded secrets, unsafe deserialisation).
Its other two layers send the diff to the newest Opus after every turn and on every commit
and push, counted against the subscription's limits (its README's example: about $0.19 at
list price per turn-end review), and the commit review starts a second Claude Code run.
The owner chose warnings only (4 Dec 2026), so `env` sets `ENABLE_CODE_SECURITY_REVIEW` to
`0`; its `_base.py` then also skips building its Agent SDK install of a few hundred MB.
`scripts/claude-settings.test.mjs` fails if the switch goes while the plugin is on.

Its hooks were checked against ours on 4 Dec 2026: `SessionStart` and `Stop` (we have
none), `UserPromptSubmit` (beside `recall-nested-instructions`), and `PostToolUse` on
`Edit|Write` (beside `format-edited-file` and `check-doc-citations`) and on `Bash` for
`git commit`/`git push`. It has no `PreToolUse` hook, so it cannot refuse or rewrite a tool
call, and our guards still decide every command. Its hooks that send Claude back to work
(an exit 2 on `Stop` and after a commit or push) serve the AI reviews, which are off here.

- **Another machine** needs `claude plugin install <name>@claude-plugins-official --scope
  project` once, and for `typescript-lsp` the two npm packages above.
- **Remove either:** `claude plugin uninstall <name>@claude-plugins-official --scope
  project`, then delete its `enabledPlugins` entry (and, for the security plugin, the `env`
  switch and its test).

## 5. Cloudflare — the API server in `.mcp.json`, read-only by its sign-in

**Since 2026-12-16** `.mcp.json` names `cloudflare` as Cloudflare's own API server,
`https://mcp.cloudflare.com/mcp`. It replaced the Workers Bindings server
(`bindings.mcp.cloudflare.com`, in `.mcp.json` since 2026-08-12), which Cloudflare
lists as deprecated in favour of it (`cloudflare/mcp-server-cloudflare` README, read
2026-12-16). It has four tools: `search` and `execute` run code against the whole
Cloudflare API, plus `docs` and `whoami`. What `execute` may do is decided only by
the permissions ticked at its OAuth sign-in, so the owner ticks **read permissions
only** (analytics, zones, Workers): no DNS, no writes. The rest of this section is
the reasoning from 2026-08-07, kept for its points on OAuth and headless runs.

Claude Code sessions on the owner's account carry a **Cloudflare MCP connector**
(D1 query, R2 list, Workers read, docs search — and `d1_database_delete`,
`r2_bucket_delete`, `kv_namespace_delete`, `hyperdrive_config_delete`). It is
useful and it is already authorised. It is **not** declared here, and that was
checked rather than assumed on 2026-08-07:

- **Cloudflare's own remote servers connect over OAuth**
  (`https://bindings.mcp.cloudflare.com/mcp` and siblings — see
  [Servers for Cloudflare](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/)).
  OAuth cannot be completed in a headless or non-interactive session.
- **Declaring one would duplicate the connector**, not replace it: two servers,
  the same D1/R2/Workers tool surface, no rule for which one an agent picks.
- **No stable permission rule can name it.** The connector's server id is a
  per-session UUID that appears only in transcript files, never in any config —
  so `mcp__<server>__d1_database_delete` has nothing durable to match on. The
  destructive surface is bounded at the `wrangler`/Bash layer above instead.

The gap this leaves is real and small: an agent in **CI or a headless run** has no
Cloudflare access. That is acceptable because CI deliberately runs no AI tooling
at all (see the top of this file). If that ever changes, the answer is a scoped
API token in the workflow, not an OAuth server in `.mcp.json`.

⚠️ **Correction.** This was first written up as "the most important MCP server is
missing from the repo." That framing was wrong: the connector follows the
**account**, not the machine, so a fresh session anywhere the owner is signed in
already has it. Only headless runs are affected.

---

## 6. Keeping the tooling current (the owner's Mac, 2026-10-03)

**In plain words:** what updates itself, how often, and the traps found while setting it up.

On 2026-10-03 the owner asked for every skill, tool, plugin and connector to stay at its
latest version. Only the last two rows live in this repository; the rest is the Mac's own
setup, written down so a session can tell why something changed overnight.

| What | How it updates | Where it is set |
|---|---|---|
| Claude plugins | In the background after a session starts, for a marketplace with auto-update on: Anthropic's official one by default, a third-party one only where `autoUpdate` is set (Anthropic's discover-plugins page, read 2026-12-03) | Recorded per marketplace in `~/.claude/plugins/known_marketplaces.json`. The desktop app sets `DISABLE_AUTOUPDATER=1` in every session, which also stops plugin updates, so `~/.claude/settings.json` sets `FORCE_AUTOUPDATE_PLUGINS=1` in its `env` (found missing and put back 2026-12-03). The hallmark and claude-seo plugins (this project's `.claude/settings.local.json`) have no `autoUpdate`, so they do not update themselves |
| The Impeccable plugin | The same, for this project only | `.claude/settings.json` (§4) |
| MCP connectors started by npx, pipx or uvx | The newest release at each start (`@latest`; pipx reuses a download for up to 14 days) | `~/.claude.json` and the desktop app's `claude_desktop_config.json` |
| Homebrew tools and apps | Daily at 11:00 | `brew autoupdate` (tap `domt4/autoupdate`) |
| npm global tools, pipx apps, `uv` | Mondays at 11:30 | `~/Library/LaunchAgents/help.wear-run.weekly-tool-updates.plist`, which runs `~/.local/bin/weekly-tool-updates.sh` (log in `~/Library/Logs/`) |
| codebase-memory-mcp | **A reminder only**; a session updates it (§1, "Upgrading") | the same weekly script |
| Vendored agent skills | A pull request every Monday | `.github/workflows/refresh-skills.yml` |
| Website, CMS, pipeline and shrink-container libraries, the shrink base image, GitHub Actions | Pull requests every Monday | `.github/dependabot.yml` |

Traps found while setting it up:

- **The desktop app starts Claude Code with `DISABLE_AUTOUPDATER=1`** (it updates its own
  copy), and that also switches off every PLUGIN update, official ones included.
  `FORCE_AUTOUPDATE_PLUGINS=1` turns plugin updates back on (code.claude.com, "Plugin
  loading reference", read 2026-10-03).
- **`claude plugin marketplace add` declares the marketplace in the USER settings** unless
  it is given `--scope`. For a project-only plugin, declare it in the project's settings.
- **`npm update -g` stops at its first error, and then nothing updates.** A leftover
  `corepack` entry (Node 25 no longer ships it) tried to re-create `/opt/homebrew/bin/pnpm`
  and failed with EEXIST. The weekly script updates each outdated package by name instead.
- **`/opt/homebrew/bin/uv` points at the standalone `~/.local/bin/uv`**, the copy the
  Search Console connector runs. Homebrew's own `uv` could not link over it, so it is
  pinned (`brew pin uv`) and the standalone copy updates itself (`uv self update`) weekly.
