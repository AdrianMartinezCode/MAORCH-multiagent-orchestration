# 0221. Workflows are graphs in the database, run by the server

- Status: accepted
- Date: 2027-01-01
- Supersedes: [0108](0108-workflows.md), [0110](0110-workflow-lookup-and-live-sub-paths.md), [0119](0119-verification-loop-workflows.md), [0120](0120-adaptive-workflows.md), [0122](0122-workflow-kinds.md), [0123](0123-kind-run-steps.md)

## Context

Workflows are folders of markdown that a lead reads and follows by hand. Agents hardly ever make a plan of their own: of the 185 tasks of `lead`, 28 used `adaptive-change` and none since 2026-12-26; only team `dev` can plan at all, and one of 26 stored plans was ever revised. Each step costs the lead a turn, loops and limits are requests in a prompt, and a run is recognised only by the text `Workflow: <name>` in a task.

## Decision

A workflow is a graph. A **shape** is the template and a **run** is one execution, both stored in the database. The [design](../plan/workflow-graphs/design.md) has the elements and the [run rules](../plan/workflow-graphs/semantics.md) are exact. The human decided:

1. The server runs the graph and wakes the agent that started it only for judgement.
2. The first version has the elements marked v1 in the design, `effort` per node included.
3. A run needs the human's approval only above a budget, $10 to begin with.
4. Agents make persistent shapes in their own project; global and plugin shapes need the human.
5. The MAORCH defaults, today's eight workflows, are on at first, with one switch for all and one per shape.
6. The markdown folders go once their defaults match them. Plugins keep a folder format, converted on load.
7. A shape an agent makes is ephemeral unless it asks for a persistent one. An ephemeral one expires with its task tree, and its record and runs are kept.

How it is built, from a scout of the code:

- **One feature**, `src/features/workflows/`, replaces `features/plans` and `core/workflow`. The rules that say what happens next are pure domain code.
- **The engine is one idempotent use case, `advance-run`,** called by a timer every 2 seconds for each open run, and when the server starts. It reads the state of the run's tasks, applies what ended and starts what is due, in one transaction. Nothing tells a feature that a task ended, and there are many ways for one to end (commit, timeout, cancel, watchdog). Reading the state covers all of them and a restart with one path. Two seconds are nothing beside turns that take minutes.
- **Node tasks are subtasks of the owner's task**, made through the same facts and gate decision as the owner's own `create_task`. They tell their caller nothing when they end: a task gets a flag for that, which knows nothing of workflows.
- **The owner's task stays open** through `holdsTask`.
- **A question of a human node is asked in the owner's thread**, as today, and the owner ends the node with the answer. When the answer is exactly one of the options, any other outcome is refused.
- **Defaults ship as files beside the code** and are copied into the store; only the store is read to run anything.
- **A project is the path of its main repository**, since the memory feature's key differs per agent.

Rejected: the owner running the graph by hand (limits are not enforced and each step costs a turn); an event or hook for ended tasks (several paths to cover, and lost on a crash without the timer anyway); a workflow engine library (our nodes are agent tasks with our gate, budget and worktrees, and the rules are a few hundred lines).

## Consequences

- Every loop has a limit that is checked before a graph is stored.
- A run survives a restart and can be looked up in full later.
- The page keeps its views, fed from the run tables, until the human's own rework of them.
- Old runs stay readable as tasks, and stored plans stay readable where they are.
