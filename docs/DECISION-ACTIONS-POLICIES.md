# DECISION — GitHub's workflow execution protections for the deploy path

**In plain words:** GitHub can now keep a list of who and what may start each workflow file.
This note says whether we turn it on for `ci.yml` (the file that deploys), how to try it
without risking a deploy, and how to switch it off again.

> **STATUS, 2026-12-09: step 1 (the canary) is DONE and ACTIVE; step 2 (`ci.yml`) is NOT done.**
> The owner said yes in chat to the canary only (risk group 3). Policy `canary B — planted-fault`
> (id 27643) is active on `.github/workflows/planted-fault.yml` and nothing else. `ci.yml` has no
> policy; putting one there needs a new yes, after Dependabot's and the robot's next pull requests
> (Mondays) have passed under the canary.

## Recommendation

**Adopt in two steps; do not touch `ci.yml` first.** Put the policy on the harmless
`planted-fault.yml` and prove it there, then move it to `ci.yml`. The honest case for it:

- **Today it adds little.** There is one collaborator, the owner (below), and the deploy is already limited to
  `main` by `ci.yml`, by the `production` environment, and by ruleset `22763709`.
- **What it adds is a lock that a pull request cannot edit.** A policy lives in settings, so a
  workflow change cannot widen who or what starts it (the lockfile and the workflow files are repository
  files a pull request can edit; the policy is not). The useful parts are the **event list**, the
  **actor list keeping strangers' fork runs off our runners** on a public repository, and **Require
  lockfile**, whose extra value is unproven and spelled out below.
- **The main risk is ours:** a wrong actor or event on `ci.yml` blocks the deploy path, and there is
  no shadow mode to catch it first (below). That is why the canary comes first.

## Sources read (2026-12-09)

- The changelog post, 2026-09-17:
  <https://blog.github.com/changelog/2026-09-17-workflow-execution-protections-in-github-actions-generally-available/>
- <https://docs.github.com/en/actions/concepts/about-actions-policies> (the example refusal
  message; actor and event rules),
  <https://docs.github.com/en/actions/how-tos/administer/control-workflow-execution> (the form, "Non-allowed
  actors will not be able to run the specified workflows at all", Dependabot must be listed),
  <https://docs.github.com/en/actions/how-tos/administer/enforce-workflow-lockfiles> (header names
  "GitHub Enterprise Cloud"; "Evaluate mode … is only available on GitHub Enterprise Cloud"; a targeted
  workflow not in the lockfile is blocked) and the REST reference
  <https://docs.github.com/en/rest/actions/policies> (API version `2026-03-10`; "evaluate is only
  available with GitHub Enterprise"; the body shape used below).
- None of those pages says a plan other than Enterprise is excluded from the feature, and none says Free
  is included. A search summary that claimed "public repositories on Free are covered" was **not** found
  on them and is not relied on.

## Measured on this repository (2026-12-09, read-only)

| Question | Answer | How |
|---|---|---|
| Does the page and the read API exist here? | Yes: Settings → Actions → Policies shows **New policy** (no upgrade prompt), the form lists Active, Evaluate and Disabled, and `GET …/actions/policies` answers 200 with `total_count: 0` | the page; one GET |
| Can a policy be **created** on Free? | **Yes.** Three were created and two deleted on 2026-12-09 (ids 27641, 27642, 27643; the body below was accepted as written; `DELETE` answered 204 both times) | `POST` / `DELETE …/actions/policies`, with the owner's yes |
| What did the canary show? | Variant A (event `push` only): the next `planted-fault` run, started by the owner, ended `startup_failure` with 0 jobs and 0 check runs, error *Event 'pull_request' is not allowed to trigger Actions workflows. Workflow file: '.github/workflows/planted-fault.yml'.* (run 48261217796). Variant A2 (owner left out): same outcome, error *Actor is not allowed to trigger Actions workflows. Workflow file: '.github/workflows/planted-fault.yml'.* (run 48261456384). Variant B (right body): the owner's run started and passed (run 48261626910). A run already queued before a policy existed was not stopped by it | the three runs; each run page |
| Which pieces does that prove? | The event list refuses, the actor list refuses, the owner as `User` id `206670534` is accepted, and `require_lockfile` did not block a file that is in the lockfile. **Not proven:** the two `Bot` entries (a Dependabot or robot pull request), and any push to `main` | — |
| Is shadow mode (`evaluate`) usable? | **Treat as no.** The form lists it, but the REST page and the lockfile guide both say Enterprise. Whether it saves on Free is **not checked** | docs; the form |
| Is **Require lockfile** usable on Free? | **Not checked.** Its guide is headed "GitHub Enterprise Cloud" | docs |
| Who can start a workflow today? | One person: `hateem2121` is the only collaborator, 0 invitations | `GET …/collaborators`, `…/invitations` |
| Fork pull requests? | **0 of 300** pull requests (all states) came from a fork; fork-run approval is set to `all_external_contributors` | `gh pr list`; Settings → Actions |
| Who started the last 1,000 runs (2026-11-26 to 2026-12-09)? | `hateem2121` for every `push`, `schedule`, `workflow_dispatch` and `workflow_run`. `ci.yml` pull-request runs: 147 by `hateem2121`, 11 by `dependabot[bot]`, 2 by `github-actions[bot]`. (264 of the 1,000 are GitHub's own "dynamic" runs, CodeQL and Dependabot updates, which the docs exempt; they are not counted here.) | `GET …/actions/runs`, 10 pages of 100 |
| The weekly skills PR | Two PRs, three shapes: 2026-12-07 `actor` and `triggering_actor` both `github-actions[bot]`; 2026-11-30 `actor` `github-actions[bot]`, `triggering_actor` `hateem2121`, and on 2026-12-01 a run on that same branch with both `hateem2121` | same |
| Who is the `push` actor when a Dependabot or robot PR merges? | `hateem2121`, **7 of 7** merged bot pull requests (six Dependabot: #482, 483, 538, 539, 540, 583; one robot: #536), merged 2026-11-25 to 2026-12-05 | each merge commit's `ci.yml` push run, by `GET …/actions/runs?head_sha=<merge commit>&event=push` (the first two merged before the 1,000-run window above, so this is a separate query) |
| Do all 23 workflow files sit in `.github/workflows/actions.lock`? | Yes, 23 of 23, none extra | file comparison |
| What already guards a deploy? | `deploy` and `deploy-shrink` run only on `refs/heads/main`; the `production` environment accepts only `main`; ruleset `22763709` refuses a direct push; the lockfile and SHA pinning are on; `pull_request_target` is forbidden by `apps/cms/src/workflowHardening.test.ts` | `.github/CLAUDE.md`, `ci.yml`, API |

## What each rule would and would not do

- **Actor list.** Nothing against the owner. It turns away anyone else, including a **fork
  contributor's pull-request run of `ci.yml`**: today that run waits for approval, with the list it
  would not start at all (the docs: non-allowed actors "will not be able to run the specified workflows
  at all"). No fork pull request has been opened (0 of 300), so nothing is lost today. What a blocked
  fork run does to the required checks is **not checked**.
- **Event list.** A second lock on what can start `ci.yml`.
- **Require lockfile.** All 23 are onboarded, so it changes nothing today. It does **not** stop a
  pull request that adds a workflow and its `actions.lock` entry together (`.github/CODEOWNERS` names the
  owner for `.github/workflows/`, and a pull request needs 0 approvals). What it adds: a **targeted**
  workflow with **no** entry will not run. A policy names files (`ci.yml`, `planted-fault.yml`), both
  already in the lockfile, so it cannot stop a new, unlisted workflow unless a policy also names that
  path; whether a path pattern could cover future files is **not checked**. `.github/CLAUDE.md` records that GitHub already refuses a run whose
  lock is stale (HTTP 422 at dispatch, "repository identity has changed"); whether a workflow with no
  entry at all runs today is **not checked**, so the extra value is unproven. `verify` already catches
  a stale lockfile in CI.
- **The deploy jobs specifically.** A policy targets a **file**, not a job, so it cannot tell `deploy`
  from `verify` inside `ci.yml`: it guards who and what may start the whole file. Deploy-only
  protection is the existing `if:` on `refs/heads/main`. The push to `main` must stay allowed for the
  owner, and the table above is the evidence that merging a Dependabot or robot PR still shows the
  owner as the actor (7 of 7); the canary cannot test a push to `main`.

## Proposal

1. **Canary on `.github/workflows/planted-fault.yml`. DONE 2026-12-09 for the owner; the two bots wait
   for Monday.** It runs on every pull request, so it meets all three kinds of starter (owner,
   Dependabot, the weekly robot PR), it deploys nothing, and it is not one of the six required checks.
   Variant A (wrong event) was refused, variant A2 (owner left out) was refused, and variant B passed
   the owner's run (results in the table above). Variant B stays active. Dependabot's and the robot's
   identities are proved by their next pull requests; read them with
   `gh api "repos/hateem2121/RUN-APPAREL-W.D/actions/workflows/planted-fault.yml/runs?per_page=20" --jq '.workflow_runs[]|[.id,.event,.conclusion,.head_branch,.actor.login,.triggering_actor.login]|@tsv'`
   and expect `success`, not `startup_failure`, for the `dependabot[bot]` and `github-actions[bot]` rows.
2. **Only after step 1 passed for all three, variant C on `ci.yml`, with a new yes from the owner.**

The four other workflows that declare `environment: production` (`nightly-backup`, `r2-budget`,
`diagnostics-digest`, `private-links`) can follow later with events `schedule` and `workflow_dispatch`
and the owner as the only actor. They are left out on purpose: every scheduled, dispatched and
`workflow_run` run in the 1,000 shows the owner, but how GitHub chooses a scheduled run's actor was
**not checked**, so that needs its own proof first. The other 17 workflows hold no production secrets and
stay unrestricted.

### The body, and the three variants

The body below is copied from the REST page's create example and field list; the rule type names
(`restrict_actions_actors` but `restrict_action_events`) are spelled that way there. **It was accepted
as written by a `POST` on 2026-12-09** (and the three variants behaved as listed above). The ids are `hateem2121`, `dependabot[bot]` and `github-actions[bot]` (read
2026-12-09 with `gh api users/<login>`). Whether a bot is a `Bot` or an `App` (Dependabot's app id
is 29110, GitHub Actions' is 15368) is **not checked**; the first Dependabot or robot pull request under the canary proves it. The docs do not say whether
the actor rule reads `actor` or `triggering_actor`, so both identities are listed.

```json
{
  "name": "NAME",
  "enforcement": "active",
  "conditions": { "workflow_path": { "include": ["WORKFLOW_FILE"], "exclude": [] } },
  "rules": [
    { "type": "restrict_actions_actors", "parameters": { "allowed_actors": [
      { "id": 206670534, "type": "User" },
      { "id": 49699333, "type": "Bot" },
      { "id": 41898282, "type": "Bot" } ] } },
    { "type": "restrict_action_events", "parameters": { "allowed_events": ["EVENTS"] } },
    { "type": "require_lockfile" }
  ]
}
```

| Variant | `NAME` | `WORKFLOW_FILE` | `EVENTS` |
|---|---|---|---|
| A, wrong event on purpose | `canary A — planted-fault, wrong event` | `.github/workflows/planted-fault.yml` | `"push"` |
| A2, wrong actors on purpose | `canary A2 — planted-fault, owner left out` | `.github/workflows/planted-fault.yml` | `"pull_request"`, and **delete the `206670534` line** from the actors |
| B, canary right | `canary B — planted-fault` | `.github/workflows/planted-fault.yml` | `"pull_request"` |
| C, the deploy path | `ci.yml — owner, Dependabot, robot` | `.github/workflows/ci.yml` | `"push", "pull_request", "workflow_dispatch"` |

Save the body for one variant in a file, then create it (the body goes in a file, as for the Cloudflare
writes):

```text
gh api -X POST repos/hateem2121/RUN-APPAREL-W.D/actions/policies -H "X-GitHub-Api-Version: 2026-03-10" --input policy.json
```

To change a variant, delete the old policy and create the new one; the update call's handling of
`rules` was not read closely enough to rely on.

## Undo

Take `POLICY_ID` from:

```text
gh api -H "X-GitHub-Api-Version: 2026-03-10" repos/hateem2121/RUN-APPAREL-W.D/actions/policies --jq '.policies[]|[.id,.name]'
```

Delete it (answered 204 twice on 2026-12-09):

```text
gh api -X DELETE -H "X-GitHub-Api-Version: 2026-03-10" repos/hateem2121/RUN-APPAREL-W.D/actions/policies/POLICY_ID
```

Or, in the page: Settings → Actions → Policies → the policy → Enforcement status → Disabled. A `PUT` with
`enforcement=disabled` is a third way, but the REST page's only example sends `name` and `enforcement`
together, and whether `name` is required is **not checked**, so do not rely on the bare form.

## What a blocked run looks like

Measured on the canary (2026-12-09): the run's conclusion is **`startup_failure`**, it has **0 jobs**,
and its check suite holds **0 check runs**, so a blocked run shows no red or green check of its own;
`gh run view` says only "likely failed because of a workflow file issue", and the real reason is the
one annotation on the run page (the two messages in the table above). Anything that reads run
conclusions must treat `startup_failure` as "refused", not as a test failure.

Still **not checked**: what the merge box shows for a blocked `ci.yml` pull-request run (the six
required checks should stay missing and wait, since the run makes none, but that was not seen: on the
canary the pull request still had an older check on the same commit), and what a blocked **push to
`main`** does (no deploy, and does anything alert?). The second can only be seen on `ci.yml` itself,
so the owner must be ready to run the undo before the first merge after step 2.
