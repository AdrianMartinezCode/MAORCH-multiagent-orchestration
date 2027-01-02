# W6: today's workflows as shapes

Each of today's eight workflows becomes a default shape, or more than one. The folders stay in use until the cutover (W7), so nothing here changes what runs today.

## Rules for all

- **Nothing is lost.** Each file of a folder is in the shape: as the instructions of a node, as a document, or as an edge, a limit or an option that says the same. The table at the end of this page names where each one went. What the server now does by itself (create tasks, pass the workspace, count rounds, retry) is left out of the texts, and only that.
- **The owner keeps what needs its judgement.** A step it does itself today is a node of `$owner`, in its own conversation. Each costs one of its 30 turns, so steps that follow one another with nothing in between are one node.
- **Work over a list** is a `for_each` with the limits of today.
- **A risky change gets two reviews**: a review is a `for_each` over the parameter `reviews`, one focus per review, with one by default.
- Every shape says `when_to_use` and `not_for` in the words an agent would look for.

## Texts as files

A default's JSON may hold `{ "$file": "<path>" }` in place of any text. The reader puts the text of that file there. The path is inside `defaults/`, of a markdown file, and never leaves the folder. So long briefs stay markdown that people can review. Only files of defaults may do this: not what agents or `import` give.

## The shapes

| Shape | Graph |
|---|---|
| `quick-change` | `build` (builder) → `review` (reviewer); findings once to `fix`, then `review` again; ends `reviewed`, `findings_left` |
| `dev-change` | `spec` (architect) → `approve` (human: approve, change; change back to `spec`, at most 3 times, then the end `not_approved`) → `build` → `review` → `fix` as above. A big or unfamiliar area: the owner starts it with a `scout` node in front |
| `verify-change` | `make` (builder) → `run_checks` (verifier) → `review` (reviewer); either one's `fail` goes back to `make`, which runs at most 3 times; then a human decides: accept with findings, or stop. A check that could not run (`not_checked`) goes to `unchecked` (owner): accept, fail or stop |
| `bug-hunt`, with `bug-hunt-package` inside | Below |
| `onboard-repo` | `prepare` (owner, returns the questions) → `explore` (scout, each question, at most 4) → `research` → `draft` (owner) → `challenge` (advocate) → `propose` (owner) → `approval` (the human, never the caller; `deny` ends it, and after 3 changes the owner decides) → `build` (owner) → `check_files` (the human) → `land` (owner; evaluates if chosen) |
| `eval-review` | `pick` (owner) → `error_analysis` (designer, each target, at most 2) → `findings` (owner) → `cases` (designer) → `propose` (owner: runs, conclusions, the batch) → `confirm` (owner, only with proposals) |
| `eval-investigate`, `system` | The owner's nodes: `measure` (intake, classify, measure), whose outcomes are the four verdicts → `act` only for `confirmed`. The others close the report in `measure` |
| `server-health` | `check` (owner) with the outcomes `healthy`, `reported` (only the human has something to do), `act`, `hand_off` → `confirm` (human) → `act` (owner) |
| `step-scout`, `step-research`, `step-spec`, `step-build`, `step-review`, `step-debug`, `step-ui-check` | One node each. They are the box of steps of `adaptive-change`: to nest in a graph, or to copy the node from |

`adaptive-change` itself is not a shape: choosing steps is what drawing a graph is. Its rules for choosing and for changing a plan go into the two skills (W5).

`verify-change` checks one after the other, where today both run at once: a review of a branch whose tests fail is money for nothing.

### `bug-hunt`

1. `scope` (owner): settles scope, size, budget and fixing, asks the human only for what is missing.
2. `map` (scout) and `rig_check` (verifier) at the same time → `plan_crawl` (owner): writes `map.md`, returns the areas and the pages.
3. `crawl` (bug-crawler, each area, at most 8, 2 at once) and `crawl_pages` (ux-evaluator, each page task) → `second_round` (owner): returns what is left to try, or `enough` → `crawl_again` (bug-crawler, at most 3) and `pages_again` (ux-evaluator, at most 1).
4. `sort` (owner): merges duplicates, returns the tasks to prove and to judge → `prove` (debugger), `judge` (verifier) and `judge_pages` (ux-evaluator).
5. `rank` (owner): writes `bugs.md`, asks for the pick when the task does not give it. Outcomes `fix`, `find_only`, `nothing_found`.
6. `merge` (owner): merges what passed, returns the next packages (none to merge the first time) → `packages` (`bug-hunt-package`, at most 2 a round, both at once) → `merge`; at most 4 rounds. A `for_each` reads one list, so `merge` also makes the first packages.
7. `final_check` (verifier), once `final_repair` (builder) and `merge_repair` (owner) → `look_at_fixes` (ux-evaluator, only with fixes of the UI) → `report` (owner).

`bug-hunt-package`: `fix` (builder) → `review` (reviewer); `repair` once → `repair_check` (verifier); a check that could not run goes to `unchecked` (owner): accept or park; ends `passed`, `parked`, `returned`. `step-debug` also ends `not_fixed`.

The money is the run's `budget_usd` of 45. The run counts executions, which hold the owner's steps too, so the limit of 20 subtasks is kept by the owner's nodes (`bug-hunt/limits.md`). A hunt that is continued from an earlier folder starts in `scope`, which can lead to `crawl`, `sort`, `rank` or `packages`.

## How we know a default is right

- It passes every check, with the agents and teams of this repo.
- Random walks over every outcome reach each of its ends, and every loop stops.
- A test compares the table below with the folders: a file without a place fails it. Files that are kept word for word are compared with the folder until W7 removes it.
- An agent that reads only the brief of a node knows what to do: a reviewer reads the briefs of one run of each shape.

## Where each file went

A file "kept word for word" is the body of the old file without its front matter. Paths in the second column are inside `defaults/`.

| File | Place |
|---|---|
| `workflows/dev-change/WORKFLOW.md` | `dev-change`: title, `when_to_use`, the graph. The retry line is `retry` on its agent nodes; risky changes are the parameter `reviews` |
| `workflows/dev-change/spec.md` | nodes `spec` and `approve`; at most 3 changes, then the end `not_approved`. The `scout` in front is in the description |
| `workflows/dev-change/build.md` | node `build` |
| `workflows/dev-change/review.md` | node `review` |
| `workflows/dev-change/fix.md` | node `fix` and the one loop edge from `review` |
| `workflows/dev-change/finish.md` | the outputs of the ends `reviewed` and `findings_left`; "do not merge or push" is in each writing node. Cost is the server's report of a run |
| `workflows/dev-change/protocols/retry.md` | `retry: 1`; a second failure goes to the owner |
| `workflows/dev-change/templates/task-input.md` | the parameters and the inputs of the nodes; the server writes the brief |
| `workflows/verify-change/WORKFLOW.md` | `verify-change`: `when_to_use`, `not_for`, `budget_usd` 8, `max_runs` 3 on `make`, the human node `decide` |
| `workflows/verify-change/criteria.md` | the parameter `criteria` and the document `standing-criteria` |
| `workflows/verify-change/make.md` | node `make` |
| `workflows/verify-change/run-checks.md` | node `run_checks` |
| `workflows/verify-change/review.md` | node `review` |
| `workflows/verify-change/finish.md` | the outputs of the ends `passed`, `accepted` and `stopped`. Cost is the server's report of a run. Not kept: one line per round with the findings that are new, fixed and still there |
| `workflows/adaptive-change/WORKFLOW.md` | not a shape: choosing steps is drawing a graph (the skills of W5). Its steps are the seven `step-…` shapes |
| `workflows/adaptive-change/plan.md` | not a shape: drawing and approving a graph (W5) |
| `workflows/adaptive-change/scout.md` | `step-scout` |
| `workflows/adaptive-change/research.md` | `step-research` |
| `workflows/adaptive-change/spec.md` | `step-spec`; its approval is the human node that a graph puts after it |
| `workflows/adaptive-change/build.md` | `step-build` |
| `workflows/adaptive-change/debug.md` | `step-debug` |
| `workflows/adaptive-change/review.md` | `step-review`; the fix and the second review are the edges of `quick-change` |
| `workflows/adaptive-change/ui-check.md` | `step-ui-check` |
| `workflows/adaptive-change/protocols/replan.md` | not a shape: when to revise a run (the skills of W5) |
| `workflows/adaptive-change/protocols/retry.md` | `retry: 1` on the step shapes |
| `workflows/adaptive-change/templates/task-input.md` | the parameters of the step shapes (`earlier`, `acceptance`); the server writes the brief |
| `agents/ops/workflows/server-health/WORKFLOW.md` | `server-health`: `when_to_use` and node `check` with its table of symptoms |
| `agents/ops/workflows/server-health/checks/server.md` | `server-health/server.md`, kept word for word |
| `agents/ops/workflows/server-health/checks/stuck-tasks.md` | `server-health/stuck-tasks.md`, without the name of the old file |
| `agents/ops/workflows/server-health/checks/pending-human.md` | `server-health/pending-human.md`, without the name of the old file |
| `agents/ops/workflows/server-health/checks/restarts-and-rules.md` | `server-health/restarts-and-rules.md`, without the name of the old file |
| `agents/ops/workflows/server-health/checks/worktrees.md` | `server-health/worktrees.md`, kept word for word |
| `agents/ops/workflows/server-health/protocols/report.md` | `server-health/report.md`, kept word for word |
| `agents/ops/workflows/server-health/protocols/confirm-before-acting.md` | `server-health/confirm-before-acting.md` and the node `confirm`, which takes the place of asking by hand |
| `agents/ops/workflows/server-health/protocols/hand-off.md` | `server-health/hand-off.md`, kept word for word |
| `workflows/bug-hunt/WORKFLOW.md` | `bug-hunt`: title, `when_to_use`, the graph, `budget_usd` 45; its table of limits is `bug-hunt/limits.md` and the `max` and `at_once` of each `for_each`; its table of sizes is `bug-hunt/sizes.md`. Not kept: rewriting `run.md` before each task and `list_tasks` after a restart, since the server keeps the run |
| `workflows/bug-hunt/scope.md` | node `scope`; `Continue` is its outcomes `crawl`, `sort`, `rank` and `packages` |
| `workflows/bug-hunt/map.md` | nodes `map`, `rig_check` and `plan_crawl` |
| `workflows/bug-hunt/crawl.md` | nodes `crawl`, `crawl_pages`, `second_round`, `crawl_again`, `pages_again` |
| `workflows/bug-hunt/validate.md` | nodes `sort`, `prove`, `judge`, `judge_pages` |
| `workflows/bug-hunt/rank.md` | node `rank` |
| `workflows/bug-hunt/fix.md` | node `merge` (the packages) and node `fix` of `bug-hunt-package` |
| `workflows/bug-hunt/review.md` | nodes `review`, `repair` and `repair_check` of `bug-hunt-package`; merging is node `merge` |
| `workflows/bug-hunt/finish.md` | nodes `final_check`, `final_repair`, `merge_repair`, `look_at_fixes` and `report` |
| `workflows/bug-hunt/protocols/trouble.md` | `retry: 1`, the error edges, `allow_failed_items`, node `merge` (parked, returned, a hook that refuses) and node `report` (the follow-up task) |
| `workflows/bug-hunt/templates/task-input.md` | the instructions of each node, and `bug-hunt/map-file.md` (commands per agent), `bug-hunt/safety.md`, `bug-hunt-package/fix-rules.md` and `bug-hunt-package/refusal-check.md`. Not kept: the `Workflow:` and `Target:` header lines, since the server writes the brief and passes the workspace |
| `workflows/bug-hunt/templates/run-files.md` | the documents `finding`, `verdict`, `severity`, `map-file` and `bugs-file`, and `report.md` in node `report`. Not kept: the `Phase:` line and the row per subtask of `run.md`, which the server keeps |
| `workflows/onboard-repo/WORKFLOW.md` | `onboard-repo`: title, `when_to_use`, the graph, `budget_usd` 25; the three questions are the human nodes `approval` and `check_files` and the gate at the land. The advocate pushes back once: one node `challenge`, and `propose` applies it. Not kept: the header lines of each input, since the server writes the brief and passes the workspace |
| `workflows/onboard-repo/explore.md` | nodes `prepare` and `explore`, a `for_each` of at most 4 questions |
| `workflows/onboard-repo/research.md` | node `research` |
| `workflows/onboard-repo/advocate.md` | nodes `draft` and `challenge` |
| `workflows/onboard-repo/propose.md` | nodes `propose` and `approval`, and the document `tool-access`. A change goes back to `propose` at most 3 times |
| `workflows/onboard-repo/build.md` | node `build` and the document `tool-access` |
| `workflows/onboard-repo/review.md` | node `check_files`. A change goes back to `build` at most 2 times |
| `workflows/onboard-repo/land.md` | node `land` |
| `workflows/onboard-repo/evaluate.md` | node `land`, which evaluates only when the human picked `evaluate_now`, and its report |
| `workflows/onboard-repo/protocols/refusals.md` | the document `refusals`: `onboard-repo/refusals.md`, kept word for word |
| `workflows/onboard-repo/templates/task-input.md` | the instructions and inputs of the nodes; the server writes the brief |
| `workflows/eval-review/WORKFLOW.md` | `eval-review`: title, `when_to_use`, the graph, `budget_usd` 10; the one question is the gate's, at `propose_change`. `retry: 1`, and a second failure goes to the owner. The held-out rule is the document `held-out`. Not kept: the header lines of each input, since the server writes the brief and passes the workspace |
| `workflows/eval-review/scorecards.md` | node `pick` |
| `workflows/eval-review/weakest.md` | node `pick`; with no target the end `no_target` |
| `workflows/eval-review/error-analysis.md` | nodes `pick` (the sample) and `error_analysis`, a `for_each` of at most 2 targets |
| `workflows/eval-review/findings.md` | node `findings`, which may ask `eval-auditor` |
| `workflows/eval-review/cases.md` | node `cases` |
| `workflows/eval-review/runs.md` | node `propose` and the document `runs` |
| `workflows/eval-review/conclusions.md` | node `propose` |
| `workflows/eval-review/propose.md` | node `propose`, with the outcomes `proposed`, `cases_only`, `nothing` and `rejected` |
| `workflows/eval-review/confirm.md` | node `confirm` |
| `workflows/eval-review/templates/task-input.md` | the parameters and the inputs of the nodes; the server writes the brief |
| `workflows/eval-investigate/WORKFLOW.md` | `eval-investigate`: `system`, title, the graph, `budget_usd` 3, `retry: 1`; the data rule is the document `reported-data`. Not kept: the `Workflow:` line and the header lines of each input, since the server writes the brief |
| `workflows/eval-investigate/intake.md` | node `measure` |
| `workflows/eval-investigate/classify.md` | node `measure` |
| `workflows/eval-investigate/measure.md` | node `measure` |
| `workflows/eval-investigate/verdict.md` | the outcomes of node `measure` |
| `workflows/eval-investigate/act.md` | node `act` |
| `workflows/eval-investigate/close.md` | the document `closing`, used by `measure` and `act` |
| `workflows/eval-investigate/templates/task-input.md` | the parameters `report`, `target` and `tasks`; the server writes the brief |

## After the review

A `reviewer` that did not write the shapes read every brief as its agent gets it (2027-01-02) and found four important and twelve minor faults. What is done about each:

| # | Where | Change |
|---|---|---|
| 1 | `bug-hunt-package` | `review`, `repair` and `repair_check` get `fix.bugs`. A bug that it lists as `returned` is not part of the branch, and its trigger is not checked |
| 2 | `bug-hunt` | When the repo has moved since the rig check, `scope` has `verifier` repeat it and updates `map.md` before it ends with `packages` or `rank` |
| 3 | `onboard-repo` | A `human` node gets the field `asks`: `caller` (the default, as today) or `human`, which always asks the human. `approval` and `check_files` use `human` |
| 4 | `verify-change`, `bug-hunt-package` | A third outcome `not_checked` of a verifier's step, for a check that could not run. It goes to the owner's decision, never on as passed and never to the builder as a failure |
| 5 | `dev-change` | `review` and `fix` get `approve.text`, with the sentence that `build` has |
| 6 | `quick-change`, `dev-change` | The ends return `fix.done` and `fix.evidence` beside those of `build` |
| 7 | `step-debug` | Outcome and end `not_fixed`, with what was tried |
| 8 | Every `reviews` parameter | A list parameter may have `min_items`; here 1, checked when the run starts |
| 9 | `step-ui-check` | A page that could not be opened is a finding, and `passed` returns what was looked at |
| 10 | `bug-hunt-package`, `bug-hunt` | The ends return `evidence`, and `packages` declares it |
| 11 | `bug-hunt` | `not_for` names `step-review` |
| 12 | `server-health` | Outcome and end `reported` when only the human has something to do: nothing is confirmed |
| 13 | `eval-investigate` | `measure` closes `not_an_agent_problem` too, and says who should look. Only `confirmed` goes on to `act` |
| 14 | `bug-hunt` | An item may name a file in the hunt's folder when the list would pass 16 KB |
| 15 | `step-research` | The absolute path of the report, and its summary |
| 16 | `verify-change` | `passed` returns the minor findings of the checks |
| | `onboard-repo` | After the last round of changes the owner decides; it does not end as denied |
| | `dev-change` | `not_approved` returns the caller's last words |
