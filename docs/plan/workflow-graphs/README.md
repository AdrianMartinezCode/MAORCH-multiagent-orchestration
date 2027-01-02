# Plan: workflow graphs

Decision: [ADR 0221](../../decisions/0221-workflow-graphs.md). What it is: [design.md](design.md). Exact rules: [semantics.md](semantics.md). When they differ, semantics wins.

## Requirements for every epic

1. **Nothing is lost.** What the eight workflows and stored plans do today still works after the cutover.
2. **The code standards win** ([docs/standards](../../standards/README.md)). If one does not fit, stop and ask.
3. **No test is weakened, skipped or deleted** to get green. A test of something the cutover removes goes with it, and its replacement is named.
4. **The old workflows keep working on `main`** until W7, so any epic can be merged alone.
5. **Out of scope:** new page views, `command` and `wait` nodes, `join: any`, `model` per node.

## How an epic runs

The orchestrator is the outside Claude session that wrote this plan. It works on `claude/workflow-graphs-w<N>`, writes the brief of each slice, and does not write the code.

1. Slice the epic into tasks of a few short turns, with no file shared between slices that run together.
2. `builder` tasks with exact test files to run, never the whole suite.
3. The orchestrator checks each slice from the code, not from the report, then merges it.
4. `reviewer` and `verifier`, which did not build it, check the epic. Findings go back to a builder.
5. The orchestrator runs the full `pnpm check`, and `pnpm test:e2e` when the page or a route changed.
6. PR, merge to `main`, next epic.

The live server is not updated before W7 is merged and a run in a sandbox has worked.

## Epics

| # | Epic | Contents | Needs | State |
|---|---|---|---|---|
| W1 | Domain | Spec: [w1-domain.md](w1-domain.md). Shape, checks, run state, joins, loops, `for_each`, nesting, revisions; property tests | | Built, reviewed |
| W2 | Store | Spec: [w2-store.md](w2-store.md). Tables, repositories, scopes, lifetimes, versions; define, persist, archive, list, get; defaults source and switches; CLI and routes | W1 | Built |
| W3 | Core seams | Per task: `effort`, no notice to the caller; `budget_usd` on `create_task`; a tool offered by turn | | Built, reviewed |
| W4 | Engine | Spec: [w4-engine.md](w4-engine.md). `start-run`, `advance-run`, `finish-node`, owner and human nodes, `decide`, `revise`, `cancel`, limits, approval, recovery | W1, W2, W3 | Built |
| W5 | Agents' side | Spec: [w5-agents.md](w5-agents.md). The `workflow` tool, gate rules, the prompt block, the two skills | W4 | Built |
| W6 | Defaults | Spec: [w6-defaults.md](w6-defaults.md). The eight workflows as shapes, and the node presets; each compared with its folder | W2 | Built |
| W7 | Cutover | Spec: [w7-cutover.md](w7-cutover.md). Run data behind the page, CLI and sweep; plugins' shapes; prompts, charters and planner; old code, tools and folders removed, old plans still readable | W5, W6 | Built |
| [W8](w8-proof.md) | Proof | The reads that the new page needs, real runs, eval cases, use counted by kind, guides; `same_as` for other agents built or dropped | W7 | Built; the eval cases have not run |

W1 and W3 share no files and run side by side. So do W5 and W6 once W4 stands.

## Found on the way
