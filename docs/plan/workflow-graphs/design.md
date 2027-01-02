# Workflow graphs: design proposal

Status: **decisions accepted by the human on 2027-01-01**; nothing is built. The ADR and the epics follow once the entity-first migration is on `main`.

## Words

| Word | Meaning |
|---|---|
| **Shape** | The template: a graph with free parameters. Stored, versioned, reusable |
| **Ephemeral shape** | The default for a shape that an agent makes: agents can use it as long as the task it was made in; its record is kept |
| **Persistent shape** | A shape kept in the store for later tasks, because its maker asked for it |
| **Run** | One execution of a shape: its own copy of the graph, every parameter filled in, and the state of each node |
| **Node** | One step of the graph, normally one task for one agent |
| **Edge** | What may happen after a node, and when |
| **Owner** | The agent whose task started the run |

## Why plans are rare today

Measured on the live database on 2027-01-01, over the 185 tasks the `lead` agent has had:

- 28 used `adaptive-change`; about 125 used the fixed `dev-change`. Since 2026-12-26 no `lead` task used `adaptive-change`.
- 26 plans are stored in total, and only one was ever revised.
- No other agent can make a plan: only team `dev` has an adaptive workflow. `ui-lead` (29 tasks with subtasks), `ops` (13) and `ml-planner` (10) delegate with no workflow at all.
- The largest `dev-change` runs have 12 to 16 subtasks with that header. Leads already improvise beyond the five steps, but nothing records it.

From the files, three causes:

1. The lead must choose between a fixed and an adaptive workflow, and the adaptive one is described as the exception ("when the size is unclear").
2. A plan can only use steps from one workflow's library, so there is little to design.
3. The lead runs the plan by hand. Each step costs it a turn (median 7 turns per task, maximum 27, and a thread may have 30), so a richer plan costs more and risks the limit.

Better storage alone fixes none of these. The design has to.

## The proposal in short

1. A workflow is always a graph, stored as data in the database.
2. **The server runs the graph.** It starts ready nodes, counts loops, waits at joins and survives a restart. The owner is woken only when judgement is needed.
3. Any agent that may create tasks can start a run in three ways: use a shape, adapt a shape, or draw a graph from scratch.
4. A shape that an agent makes is **ephemeral** unless it asks for a **persistent** one. One that turned out well can be made persistent later.
5. Today's eight workflows ship as MAORCH defaults that a toggle adds to the store.

## Candidate elements

**v1** is in the first delivery. **Later** is left out until something needs it.

### Shape

| Element | What it is | |
|---|---|---|
| `name`, `title`, `description` | Identity and one line | v1 |
| `when_to_use`, `not_for` | How an agent picks it from a list | v1 |
| `scope` | `global`, `plugin:<id>` or `project:<key>` | v1 |
| `origin` | `maorch`, `plugin`, `agent` or `human`, and which one | v1 |
| `version` | Each version is immutable; a run records the one it used | v1 |
| `parameters` | Free values: name, type, description, required, default, allowed values | v1 |
| `nodes`, `edges`, `start` | The graph; exactly one start | v1 |
| `limits` | For the whole run: node executions, budget, hours | v1 |
| `documents` | Named markdown that nodes attach: briefs, criteria, protocols | v1 |
| `recommended_for` | Agents and teams that see it first. A hint, not a permission | v1 |
| `lifetime` | `ephemeral` (default when an agent makes it) or `persistent` | v1 |
| `status` | `draft`, `active`, `archived` (persistent) or `expired` (ephemeral) | v1 |
| `made_by` | The agent, its task and the time | v1 |
| `policies` | Graph rules, such as "a node that writes needs a later node that checks" | v1 |
| Statistics | Runs, success, cost, loops used; computed from runs, not stored | Later |

### Node kinds

| Kind | What it does | |
|---|---|---|
| `agent` | A task for an agent or team | v1 |
| `human` | A question with options; each option is an outcome | v1 |
| `workflow` | Runs another shape inside this one, at most 3 deep | v1 |
| `end` | Ends the run as `success`, `failed` or `stopped`; there may be several | v1 |
| `command` | The server runs a command and reads its exit code. Needs its own gate rules | Later |
| `wait` | Waits for a time or an event, such as a merge | Later |

There is no separate decision node: outcomes on edges do that.

### Node fields

| Field | What it is | |
|---|---|---|
| `agent` | A fixed agent, a parameter, a list to choose from, or `$owner` | v1 |
| `instructions` | The brief, with `{{parameter}}` | v1 |
| `inputs` | Which earlier outputs it receives | v1 |
| `outcomes` | The named results it may end with: `pass`, `fail`, `findings`… | v1 |
| `outputs` | Named, typed values it returns: `branch`, `findings`, `areas`… | v1 |
| `acceptance` | What done looks like | v1 |
| `context` | `fresh`, or `same_as: <node>` to continue that agent's conversation and worktree | v1 |
| `for_each` | Runs once per item of a list, with a maximum and how many at once | v1 |
| `join` | `all` (every branch must come) or `some` (whatever came), when branches meet | v1 |
| `join: any` | A race: the first branch wins | Later |
| `max_runs` | How often it may run in one run | v1 |
| `retry` | Retries after an error, default 1 | v1 |
| `budget_usd`, `timeout` | Its share of the run's limits | v1 |
| `tags` | `writes`, `checks`; read by policies | v1 |
| `effort` | How hard the agent thinks on this node: `low`, `medium`, `high`, `xhigh` or `max`, or a parameter. Without it, the agent's own `effort:` | v1 |
| `model` | Overrides the agent's own | Later |

### Edge fields

| Field | What it is | |
|---|---|---|
| `from`, `to` | | v1 |
| `on` | The outcome that takes it. Two edges on the same outcome run in parallel | v1 |
| `when` | An extra condition on outputs or parameters, as data and never code | v1 |
| `max_times` | How often it may be taken; required on a loop | v1 |
| `on: exhausted` | Where to go when a loop has no turns left | v1 |
| `on: unchanged` | Where to go when the same output comes back twice, such as the same findings | v1 |
| `on: error` | Where to go when the node failed after its retries | v1 |

### Example: `dev-change` as a shape

```mermaid
flowchart LR
  S((start)) --> spec[spec: architect]
  spec --> ok{{approve: human}}
  ok -- change, max 3 --> spec
  ok -- approve --> build[build: builder]
  build --> review[review: reviewer]
  review -- pass --> done((success))
  review -- findings, max 1 --> fix[fix: builder, same context as build]
  fix --> review
  review -- exhausted --> left((success, findings left))
```

## Holes and how each is solved

### The graph

| # | Hole | Solution |
|---|---|---|
| 1 | "Never infinite" must be provable, not promised | When a shape is made: without its loop edges, which all have a limit, the graph must have no cycle. Every limited loop also needs an `exhausted` exit. The run's own limits are a second stop |
| 2 | A graph can get stuck | When a shape is made: every node is reachable from the start and can reach an end, and every outcome has an edge. All problems are returned at once |
| 3 | A join inside a loop is ambiguous: which round does it wait for? | A join waits only for branches that were started. What is left from earlier rounds is removed when a new round starts |
| 4 | Some work has no fixed number of steps (one task per area in `bug-hunt`) | `for_each` over a list that an earlier node returned |
| 5 | An agent answers in prose, but an edge needs an outcome | A node's task gets a `finish_node(outcome, outputs)` tool, checked against the node. If the agent ends without it, it is asked once; then the owner decides |
| 6 | Conditions could become code | A closed list of comparisons on named values |

### Running it

| # | Hole | Solution |
|---|---|---|
| 7 | If the owner runs the graph by hand, loops and joins are only a request | The server runs it. A node's start is stored in the same transaction as its task, so a restart never starts it twice |
| 8 | The server lacks the lead's judgement between steps | The owner is woken on an unexpected failure, an unclear outcome, an exhausted loop without an exit, and the end. A node may also be given to `$owner`. A node can also lead to `$owner` on any outcome |
| 9 | Plans must change while running | A run has its own graph. The owner revises it with a reason; finished and running nodes stay, loop counts are kept, and the result is validated again. The shape does not change |
| 10 | Open-task (4), depth (3) and concurrency limits would refuse nodes | Ready nodes queue instead of failing. Node tasks sit directly under the owner's task, and a nested workflow adds no depth |
| 11 | One task per step is wasteful when one agent does all of them (`eval-investigate`, $3 in total) | `same_as` continues the same conversation |
| 12 | `effort` belongs to the agent today, and not every runner reads it | The node's effort travels with its task and wins over the agent's for that task only. `check` warns when the chosen agent's runner ignores effort (`native`, `code`), and refuses one that the agent's model cannot take, such as an Antigravity model with another effort in its name |
| 13 | Two nodes could write to one branch at once | Refused when a shape is made, if two parallel `writes` nodes share a context |

### Safety

| # | Hole | Solution |
|---|---|---|
| 14 | A workflow could do what its owner may not | The gate checks every node as if the owner created the task, at the start and again when the node runs. A shape grants nothing |
| 15 | A shape is a prompt that other agents will follow, so one bad text could spread | An agent's shape is ephemeral by default and never leaves its task tree. A persistent one stays in its project; global or plugin scope needs the human. A thread tainted by outside content cannot make one persistent |
| 16 | More freedom can mean more cost | Each run has a budget within its task's, split over its nodes. Approval depends on that budget ([decision 3](#decisions)) |

### Storage and scope

| # | Hole | Solution |
|---|---|---|
| 17 | What is a project when agents work in worktrees? | The same key that agent memory uses ([ADR 0125](../../decisions/0125-scoped-agent-memory.md)) |
| 18 | The same name in two scopes | Project, then plugin, then global. `global:dev-change` names one exactly. The list shows the scope |
| 19 | Moving to the database loses git history and review | Immutable versions, plus export and import as JSON. Defaults stay reviewed in the repo |
| 20 | Defaults improve after the human changed one | A default is never edited in place: changing it makes a copy. New versions of defaults arrive on their own |
| 21 | Defaults off would break what depends on them: the server itself starts `eval-investigate` | Shapes that the server starts are marked `system` and stay available. For the others, agents fall back to drawing their own. A running run is never affected, since it has its own copy |
| 22 | Today workflows are attached to an agent or team; the new scopes have no such level | `workflows:` in `agent.md` and `team.md` stays and means "recommended" |

### Not losing what exists

| # | Hole | Solution |
|---|---|---|
| 23 | `adaptive-change` is not a graph but a box of steps | The box becomes **node presets**: stored, ready-made nodes (`build`, `review`, `scout`…) usable in any graph. Its most common plans become shapes: `quick-change` is `build` then `review` |
| 24 | `server-health` has no order | A graph: `ops` picks the checks, runs them, reports, asks before acting. One conversation throughout |
| 25 | Long briefs (`bug-hunt` has one of 241 lines) do not fit in a node | They become `documents` of the shape, word for word |
| 26 | The code reads the text `Workflow: <name>` to recognise runs: the page's runs and step chip, and the worktree sweep's check for bug hunts | They read the run tables. The line stays in the brief, and a reader for old runs stays until the UI rework |
| 27 | 26 stored plans and about a thousand old step tasks | Both stay as they are; plans can still be read ([w7-cutover.md](w7-cutover.md)) |
| 28 | Plugins may bring workflows as markdown folders | The loader turns a plugin's folder into shapes in that plugin's scope. None of the three plugins registered today has one |
| 29 | Native agents cannot load skills | They get the tool, whose `help` action returns the same guide |

### Being used at all

| # | Hole | Solution |
|---|---|---|
| 30 | Agents may keep choosing the fixed path | One way in, with no fixed-or-adaptive choice: look for a shape that fits, adapt it, or draw one. Prompts of every lead change to that |
| 31 | Or they may draw a graph for a one-line fix | The skill says when not to: one agent and one step is a plain task |
| 32 | We would not know if it worked | Count runs by kind (used, adapted, drawn, and drawn then made persistent) per agent, and add eval cases that need a plan of their own. Compare with the numbers above |

## The agent's side

**One tool, `workflow`**, with an `action`; the gate sees the action and the scope.

| Action | Does |
|---|---|
| `help` | The format, with an example |
| `list`, `get` | Shapes and presets this task can see |
| `check` | Validates a graph and returns every problem, plus a drawing in text |
| `define` | Makes a shape from a graph: ephemeral, or persistent with `persistent: true` |
| `persist` | Makes an ephemeral shape persistent, also from a finished run |
| `start` | Starts a run from a shape with parameters, a shape with changes, or a graph |
| `status` | Where a run is |
| `revise`, `decide`, `cancel` | Changes the run, answers what it woke the owner for, or stops it |

**`finish_node`** is separate: the agent doing a node gets only that. The owner has both, since some nodes are its own.

**Two shared skills:** `defining-workflow-shapes` (find the steps, choose nodes, outcomes and loops, set limits, decide whether to make it persistent) and `running-workflows` (pick or adapt a shape, fill parameters, revise, handle a wake-up).

`planner` stays, and can draw a graph for the lead to start.

## Ephemeral and persistent shapes

| | Ephemeral | Persistent |
|---|---|---|
| How it is made | By default: a graph an agent draws, or a shape it adapts | `persistent: true`, or `persist` later. MAORCH defaults, plugin shapes and the human's are always persistent |
| Who sees it | The task it was made in and the tasks above and below it | Everyone in its scope |
| How long agents can use it | Until the top task of that tree ends; then it is `expired` | Until it is archived |
| Its record | Kept for good | Kept for good |
| Can be started again | Yes, in the same tree | Yes, anywhere in its scope |
| Checks | All of them | All of them |
| Name | Free; needs no unique name | Unique in its scope, and not one that a wider scope has |
| Approval to make it | None | None in the agent's own project; the human for global and plugin scope |
| In a tainted thread | Allowed | Refused |

**Nothing is deleted.** An expired shape leaves the lists that agents see, and its record stays: every version of the graph, who made it, in which task and when, also if it was never started. Each run keeps its own copy of the graph with its parameters, every revision and its reason, each node's task, outcome, outputs, cost and times, and each edge taken. So the human can always check what was executed, with `pnpm cli workflows --expired`, `pnpm cli workflows run <id>` and the API, and make a good one persistent later. The skill `defining-workflow-shapes` says when to ask for a persistent shape: the work will come back, and the graph has run well at least once.

## Where the code goes

One feature, `src/features/workflows/`, in the layout of [the code standards](../../standards/README.md), replaces today's `workflows` and `plans` features.

- **Domain:** the shape, its validation, the run and the rule that says what happens next. All pure, so loops, joins and limits are tested without a model or a database.
- **Engine:** reacts to a finished task, asks the domain what is next and creates the tasks.
- **Ports:** repositories for shapes and runs, and a source of default shapes.
- **Gate:** `rules/features/workflows.pl`.

## Decisions

The human accepted all six on 2027-01-01, and moved `effort` into v1. An independent review the same day corrected the run rules without changing a decision; the exact rules, and what changed, are in [semantics.md](semantics.md).

| # | Question | Decision | Rejected |
|---|---|---|---|
| 1 | Who runs the graph? | The server; the owner handles judgement | The owner, as today: less to build, but limits are not enforced and each step costs a turn |
| 2 | Which elements are in v1? | Those marked v1 above | Leave out `workflow` nodes and `on: unchanged`. Smaller, but both exist in some form today |
| 3 | When does a run need approval? | Only when its budget is above a limit you set, $10 to begin with; `human` nodes ask for the real decisions | Always, or never |
| 4 | Who may make a persistent shape? | Agents, in their own project, without asking; the human approves global and plugin ones. Ephemeral ones need nobody (added by the human the same day) | You approve every one |
| 5 | Are the defaults on at first? | On, so nothing is lost on the update; one switch for all, and one per shape | Off until you add them |
| 6 | What happens to the markdown workflow folders? | Removed once each is a default and its runs match. Plugins keep a folder format, converted on load | Keep both formats for good |
