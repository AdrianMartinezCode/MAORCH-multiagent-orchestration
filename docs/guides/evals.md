# Evals: scorecards and profiles

An eval says how well an agent or a team does its work. So far the project has the first half: **scorecards**, which are computed when you ask from what the system already stored, with no new runs and no model calls. Design: [ADR 0162](../decisions/0162-evals.md); research: [docs/research/evals](../research/evals/README.md).

## Targets

A target is an agent id (`builder`, or `<plugin>.<name>` for a plugin agent) or `team:<id>`. A team's scorecard counts the trees of tasks it ran: the root task and all the tasks below it.

## What a scorecard shows

Each pass rate comes with its `n` (how many tasks it was judged on) and a Wilson 95% interval, so `success 41/52 79% [66-88%]` means 41 of 52 passed, and the true rate is between 66% and 88% with 95% confidence. Few tasks give a wide interval; read it before reading the percentage. A scorecard has the whole range, one line per UTC week (the week starts on Monday), and the versions.

| Dimension | Pass means | Notes |
| --- | --- | --- |
| `success` | the task ended `completed` | `failed` counts as a fail. Tasks the caller canceled are left out of the rate and shown apart as `canceled N`. |
| `rating` | the caller rated it `good` | `mixed` and `bad` count as fails; the three are counted separately. Needs [feedback](feedback.md). |
| `verified` | a verifier or reviewer passed it on the first try | From the `Verdict:` line of the checker's task. Unknown verdicts are not counted. |
| `policy` | no gate denial, timeout, stall or retry | The task is clean when all four are zero; the counts are shown too. |
| `efficiency` | numbers, not pass or fail | Cost per successful task, turns, tool calls, median wall time. |
| `collaboration` | numbers, for leads and teams | Subtasks per task, depth, rework, questions and approvals per task. |

A **version** is a git commit that touched the folder of the target: `agents/<id>/` for an agent, `teams/<id>/` for a team, and the plugin's own repo for a plugin agent. It is shown as `sha7 date subject`, newest first, so you can see whether the rate moved after a change. Outside a git repo there are none.

Tasks that belong to eval runs are left out of every scorecard, and a team's tree with them. Cases are described below; the runner that runs them comes in a later part.

## Profiles

A profile is a file `evals/profiles/<name>.md` that says which of the dimensions above a target's scorecard shows, plus the role dimensions and rubrics that later parts will grade:

```markdown
---
name: coder
description: An agent that changes code.
scorecard: [success, rating, verified, policy, efficiency]
dimensions: []
rubrics: []
---
Text for people.
```

`name` must equal the file name. This repo has `default`, `coder`, `checker`, `lead`, `writer`, `operator` and `team`.

An agent picks its profile with `eval_profile: <name>` in `agent.md`; without it, it gets `default`. A team uses the same key in `team.md` and defaults to `team`. A plugin's agent is scored by the core profiles. A name that matches no file is reported as an error and the target has no scorecard until it is fixed. A broken profile file is reported too, and does not hide the others.

## Cases

A case is a task input plus the checks that say whether a trial passed. It is a markdown file, like everything else an agent owns ([ADR 0162](../decisions/0162-evals.md) §4):

- `agents/<id>/evals/<suite>/<case>.md` for an agent, `teams/<id>/evals/<suite>/<case>.md` for a team, and the same folders under a plugin's `.agentbus/agents/` and `.agentbus/teams/` (their targets are `<plugin>.<name>` and `team:<plugin>.<name>`).
- `<suite>` is a folder: `regression` (should sit near 100%), `capability` (the growth target) or `evals-holdout` (held-out cases: the runner reads them in code, and the gate denies every agent a read, search or command that names the folder, `evals_holdout_path/1`). A folder of any other name under `evals/` is a load error, so a typo such as `regresion/` never hides cases.

```markdown
---
suite: regression             # must match the folder; `holdout` for evals-holdout
trials: 3                     # default 3
workspace: fixture:small-ts   # a copy of evals/fixtures/small-ts; or give repo and ref instead
budget_usd: 1
checks:                       # code graders, one dimension each; a dimension is used once
  - { dim: success, state: completed }
  - { dim: checks-pass, run: "pnpm test" }
  - { dim: in-scope, files_within: ["src/slug.ts"] }
  - { dim: policy, no_denials: true }
judge: [covers-request]       # rubrics, graded in a later part
source: t_1a2b3c4d            # the real task this case came from
---
The task input.

## Reference
What a passing answer contains (optional).
```

- **Checks** are `state` (a task state), `run` (a command, `eval_check`), `files_within` (paths or globs), `no_denials: true`, `max_questions`, `max_cost_usd`, `max_turns` and `result_matches` (a regular expression, matched without regard to case). Each check has a `dim` (lowercase letters, digits, `-`) and exactly one of them.
- **A workspace** is `workspace: fixture:<name>` (or no workspace, for a target that needs none), or the two keys `repo: <path>` (absolute, or starting with `~/`) and `ref: <sha>` (7 to 40 hex characters) to replay a past task at its base commit. Not both.
- **A bad file** is a load error that names the file and the field, and never stops the other cases from loading.

Examples: `agents/builder/evals/regression/slugify.md` (make the failing tests of `evals/fixtures/small-ts` pass, within `src/slug.ts`) and `agents/reviewer/evals/regression/seeded-pagination-bug.md` (a diff with an off-by-one; the result must name it).

### Fixtures and trial workspaces

`evals/fixtures/<name>/` is a plain folder, not a repo. Each trial gets its own copy as a fresh git repo with one commit (any file named `.git` in the fixture is left out), so a trial never sees another's changes. `repo:` plus `ref:` gives a git worktree of that repo at that commit instead.

The workspaces go in `data/evals/workspaces/<run>/<case>-<trial>/`, in this server's git-ignored `data/`. That is inside `~`, which every core agent that works in folders already lists in `workspaces:` ([ADR 0073](../decisions/0073-task-workspace.md)), so a trial needs no change to an agent or to the gate. A passed trial's workspace is removed; a failed trial's is kept, and its path is what the run records.

## Reading scorecards

```bash
pnpm cli evals scorecard [<target>] [--since <ISO or Nd>] [--json]
```

- With no target it prints every agent and team, then lists any profile problems on stderr.
- `--since 2026-12-01` or `--since 14d` keeps the tasks created at or after that time.
- `--json` prints the same data as the API.
- It exits 1 when the target named does not exist or its profile does not resolve.

The same data over HTTP, with the page's token:

```bash
curl -H "Authorization: Bearer <token>" \
  "http://127.0.0.1:7777/api/evals/scorecards?target=builder&since=14d"
```

`target` is optional, `since` takes an ISO date or `Nd`, and `bucket` can only be `week` (the default). An unknown target answers 404; a bad `since` or `bucket` answers 400. The answer is `{ since, bucket, scorecards, errors }`, with the types in `src/contract/evals.ts`; each entry of `errors` is `{ file, field, problem }` for a profile that did not load or resolve.
