# W8: proof

After the cutover (W7). Real runs, eval cases, use counted by kind, guides, and `same_as` built or dropped.

## Reads for the new page

The page's workflow part is rebuilt after W8, in work of its own. It needs these from the server. They add fields, filters and one event to what is there, and change nothing that the present page reads.

All seven are built.

| # | What | How |
|---|---|---|
| 1 | The runs of a shape | `GET /api/workflow-runs?shape=<id>`: runs of every version, and those adapted from it, which 2 tells apart. It takes an id, not a name; an unknown one gives an empty list |
| 2 | The shape of a run in the list | `RunEntry` has `shape` (`id`, `version`), `made` and `madeFrom` |
| 3 | The use of a shape | `ShapeListing.use`: `runs`, `open`, `adapted` (runs of shapes adapted from it, counted apart) and `lastStartedAt`, which is left out when it never ran. One query for the whole list |
| 4 | A live event when a run or a step changes | `workflow_run_changed` on `GET /api/events`, with `run`, `counter`, `status`, `task` and, for a nested run, `parent`. See below |
| 5 | The versions of a shape | `GET /api/workflow-shapes/<ref>/versions`: `ref`, `id`, `latest`, and `versions`, newest first, each with `version`, `origin` and `madeBy` (`agent`, `task`, `at`). 404 for an unknown shape. No reason is stored for a version |
| 6 | The nodes of a shape | `ShapeListing.nodes`: how many of each kind its latest version has |
| 7 | Paging of the run list | `before=<run id>`: what comes after that run in the list, so that a new run does not shift the pages. 400 for a run that does not exist; `more` says how many are left |

`use` and `nodes` are only in what the human reads, not in the `list` of the agents' tool.

**The event is a hint to read the run again.** Every write of a run and of its attempts passes through `PublishingRunRepository`, which speaks in a microtask: a transaction is synchronous, so that is always after its commit. Several writes of one commit give one event for each run. An event may also come for a write that was undone. `counter` grows only when the run's own state is saved, so an event with the same counter still means that a step changed: a step that was given its task, or that reported. Only the server's own process speaks, so a run that is changed from the terminal shows at the page's next read.

## Use counted by kind

`pnpm cli shapes use` counts, for each agent, the runs it owned by how it came by their shape: `used` (a stored one as it is), `adapted`, `drawn`; and the persistent shapes it `kept`. Nested runs are not counted. Before this, over the whole life of the old system, agents made no workflow at all: a folder could only come from a person.

## `same_as` for other agents: dropped

It would continue the conversation and the worktree of a finished task in a new one. No default needs it, and none of the runs with real models did: a step says which branch to go on with, and the next builder did so. It stays in the format with the meaning it has now: the brief names the earlier task and its outputs, and the step starts a new conversation. Steps of the owner do share one conversation.

## Real runs

On 2027-01-02, on a server of their own with a repo made for it, on real models (the agents' usual ones). Nine runs, 30 tasks, $6.35 in all.

| Request | What the agent did | Result |
|---|---|---|
| A small fix, to `lead` | Started `quick-change`; its step worked in the wrong repo and said so; `lead` canceled the run, did the work with plain tasks and filed a report | Found fault 1 |
| That report | The server started `eval-investigate` as a run of `eval-lead`, which named the faulty line | Success, $0.38 |
| "Is this server healthy?", to `ops` in a conversation | `start` opened a task, ran `server-health`, and its answer came back to the conversation. Before fault 2 was fixed it asked for an approval first | Success, $0.20 |
| A small feature | `quick-change`: build, review | Success, $0.60 |
| Three features of unknown size | `planner` sized it as small and named `quick-change` with its parameters, and drew nothing | Success, $0.90 |
| A change with a spec to approve | `dev-change`: the spec was sent back once with a remark, changed, approved, built and reviewed | Success |
| Three documents with a comparison and at most two rounds of correction, "keep the workflow" | No shape fitted: `lead` drew one of six steps with a bounded loop, kept it for the project, and ran it | Success |
| "As last time", in a new task | `lead` found the kept shape and started it with other parameters | Success |

The server was stopped while two of these runs were open and `lead`, `builder` and `scout` were in the middle of a turn. After the start all three turns ran again and both runs ended in success.

Faults it found, both fixed:

1. A step did not work in the repo of the task that runs the workflow, but in its agent's own default one.
2. A shape without a budget lets a run spend all its task has, which asks for an approval even for a health check. `quick-change`, `dev-change` and `server-health` now have budgets of $5, $10 and $3.

Not seen in a real run: a loop that goes round after findings (no reviewer found any), `for_each`, a nested run, a revision, and a budget that runs out. Tests on the real stack with scripted agents cover them.

## Eval cases

`agents/lead/evals/capability/draws-its-own-workflow.md` (a request that no stored shape fits), `uses-a-stored-workflow.md` (one that `quick-change` fits) and `agents/planner/evals/capability/small-stays-stored.md`. They have not been run yet: a run costs about $4.
