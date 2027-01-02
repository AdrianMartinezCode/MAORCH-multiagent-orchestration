# W5: the agents' side

With W4 a run can be started and driven by use cases. This epic gives agents the two tools, the gate its rules, the prompt what an agent has to know, and the two skills that teach it. The old tools and folders stay beside it until the cutover (W7).

## The tool `workflow`

One tool, with an `action`. Offered to an agent that has a workflow recommended to it, by its own file or as the lead of a team, or that the rules let hand a task to somebody. An agent that works on a node has it too when it fits that rule: a lead may run a workflow of its own inside a node, and the limits on depth, budget and open tasks hold as for any task. Agents without tools get neither tool.

| Action | Takes | Answers |
|---|---|---|
| `help` | `topic`: `defining` or `running` | The text of the skill of that name, so that agents that cannot load skills read the same guide |
| `list` | `query` | The shapes this task can see: name, scope, title, `when_to_use`, `not_for`, parameters. Recommended ones first: those that `workflows:` of the agent or its team names |
| `get` | `shape`, `version` | The shape as JSON, and its graph in lines |
| `check` | `graph` | Every problem, or the graph in lines and the most it can cost in executions |
| `define` | `graph` with its texts, `persistent`, `scope`, or `shape` for a new version | The id, or every problem |
| `persist` | `shape` or `run`, `name`, `scope` | The name |
| `start` | `shape` or `graph` or both, `version`, `parameters`, `agents`, `budget_usd` | The run's id and what happens next, or every problem |
| `status` | `run`, `graph`; without `run`, the runs of this task | The steps with state, outcome, cost and loops, and what waits for whom. With `graph: true`, the graph that the run follows now, as `revise` takes it |
| `revise` | `run`, `graph`, `parameters`, `reason` | What changed |
| `decide` | `run`, `node`, `item`, `decision` (`take`, `again`, `skip`, `end`, `fail`), `on`, `outputs` | What happens next |
| `cancel` | `run`, `reason` | |

- The names are those that the messages of the engine use; a test reads every `` `workflow` (…) `` in those texts and parses it with the tool's own reader.
- A field that the action does not take is refused by name. A model that guesses must learn from the answer.
- `start` and `define` answer all problems at once, one per line, with the place and what to do.
- After `start`: "End your turn. You are woken when something needs you, and at the end." Otherwise a model goes on to poll.

## The tool `finish_node`

`outcome`, `outputs`, and `run`, `node` and `item` only for an owner that has more than one step waiting. Offered in a turn only when its task is the task of a running attempt, or when the thread's task owns an open run with a step of its own that waits. An error names every problem of the outcome and the outputs.

## Starting needs work before the gate

`start` first checks everything, without storing anything. A broken start is answered with its problems, and the gate is never asked about it, so nobody approves something that then fails. The answer "needs an approval" goes to the gate as part of the action, and the gate answers `ask`. With the grant the agent calls again with the same arguments, and the run starts.

- `prepare` and `execute` of a feature's tool may be asynchronous. The chain already waits for its steps.
- The key of an approval holds the whole content of the call, as JSON with sorted keys: a grant for one graph starts no other. What changes by itself between the two calls (money left, the reason in words) is not in the key.
- The human sees in the approval: the workflow's title, why it needs one, the most it may spend, the agents, the graph in lines, and below it every text of the graph in full: instructions, acceptance criteria and documents. Nobody approves a text that was not shown.
- `revise` that raises the budget above the limit, and `decide` with `again` on a step that the gate wants an approval for, go the same way.
- `update_task completed` and a `start` in the same turn: the second of the two is refused. The tool sees the changes that the turn holds back until its end.

## Gate rules

In `rules/features/workflows.pl`, over the action as `workflow(Op, Info)`:

| Action | Decision |
|---|---|
| `help`, `list`, `get`, `check`, `status` | allow |
| `define`, ephemeral | allow |
| `define` persistent and `persist`, in the agent's own project | allow |
| The same with scope `global` or a plugin | ask, `firm` |
| `start`, `revise`, `decide` | allow; ask when the check says that it needs an approval |
| `cancel` | allow: only runs of its own task or below are found |
| `finish_node` | allow: it is only offered where it applies |

Nodes are asked about one by one as `create_task`, so these rules say nothing about them. The domain refuses what no approval may allow: a persistent shape from a tainted thread, or one that nests an ephemeral shape. The library gets one rule to restrict (`no_workflows`), so that a team or a plugin can forbid them.

## What the prompt says

A block of the feature, in place of today's list once W7 comes; until then it is shown only to agents that an option of the server names, so that it can be tried.

- Two or three lines: a job with more than one agent or step is a workflow. Look for a shape that fits, change one that nearly fits, or draw one. One agent and one step is a plain task.
- The recommended shapes, at most 12, one line each: name, title, `when_to_use`. Then how many more `list` shows.
- The open runs of this task, one line each with what waits for the agent. An agent whose session was lost must find its run here.

For an agent that works on a node, nothing is added: its brief says it all.

## The skills

In `shared/skills/`, in the form of the others: short, with the long parts in files beside them.

- **`defining-workflow-shapes`:** when to draw one and when not; from the goal back to the steps; one step is one agent's work with one result; outcomes are what the next step depends on, and nothing else; what each output is for; loops with a limit and where they go when it is used up; `all` or `some` at a join; lists; a human step for what is the human's to decide, and only that; budget; when to make it persistent. With the whole format on one page, three graphs that agents will recognise, and the mistakes that `check` finds most, each with the cure.
- **`running-workflows`:** how to look for a shape and judge the fit; change or draw; fill in the parameters so that a stranger could do the work; choose agents and effort; start and end the turn; what each message of the engine means and the usual right answer; revise or start anew; report to the caller.

Every JSON in both is read from the file by a test and passes `check`.

**Tried on a model, before it is called done.** An agent that has only the tool's texts and the skill gets eight requests: two that fit a default, two that fit one nearly, three that need a drawing (one with a list, one with a loop, one with two branches), and one that needs no workflow. Measured: the choice, how many calls until `check` is clean, and whether a reader finds the graph right. The skill is changed until the choice is right in at least seven of eight, and a drawing needs at most two corrections.

**Result, 2027-01-02.** Sonnet at medium effort, as an agent on the real server code with both skills and no other text about workflows; only its first turn ran, and nobody else's. $1.15 for the eight.

| Request | What it did | Right? |
|---|---|---|
| A small fix with a review | `quick-change` | Yes |
| A bug hunt for at most $9 | Its own smaller graph, because `bug-hunt` is budgeted from $15; it told the caller so | Yes, though not the default |
| A small change, and a look at the page | `quick-change` with the steps of `step-ui-check`; a fix of the page goes back to the review | Yes |
| A change with a spec, and research before it | `dev-change` with a research step in front, wired to the spec | Yes |
| The same question on six folders | A list, three at a time, and its own summary | Yes |
| Writer and critic, at most three times, then ask | A loop with `exhausted` to a question to the human | Yes |
| Two at once, then a choice | Two branches, `join: all`, a question to the human | Yes, with a small step in front, as a graph has one start |
| One question to one agent | A plain task, no workflow | Yes |

No `check` or `start` was refused. Not tried: an agent without the skills that has only `help`, other models, and the turns after the first.

## For people

- `pnpm cli shapes runs [--task <id>] [--all]` and `pnpm cli shapes run <id>`: the whole record of a run, every revision, attempt and output, nothing cut. This is how the human checks what was executed, also for an expired shape.
- `GET /api/workflow-runs`, `GET /api/workflow-runs/:id`; `POST …/:id/cancel`, `/decide`, `/revise` for the human. The page does not use them yet.

## Slices

| | What | After |
|---|---|---|
| 5a | Asynchronous `prepare` and `execute`, the tool with the actions on shapes (`help` to `persist`), its gate rules | W2 |
| 5b | `start`, `status`, `revise`, `decide`, `cancel`, `finish_node`, approvals | 5a, W4 |
| 5c | The prompt block and the option | 5b |
| 5d | The two skills, `help`, the trial on a model | 5b |
| 5e | The record for people: CLI and routes | W4 (4f) |
