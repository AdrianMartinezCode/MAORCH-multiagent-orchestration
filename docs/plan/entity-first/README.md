# Plan: entity-first `src/`

Decision: [ADR 0206](../../decisions/0206-entity-first-code-standards.md). Rules: [docs/standards](../../standards/README.md). Where every file goes: [file-map.md](file-map.md).

## Requirements

1. **The standards win.** Every migrated file follows `docs/standards` fully: folder, file name, class name, component kind, imports. If one does not fit, the agent stops and asks; the orchestrator changes the standard (and says so in [Changes to the standards](#changes-to-the-standards)) or the design.
2. **No behaviour change.** Same API responses and statuses, tool names, schemas and texts, prompts, rules, CLI output, database schema. The goldens and the existing tests prove it. One exception: the wording of a 400 for a body of the wrong shape may change where zod replaces a hand-written check.
3. **No test is weakened, skipped or deleted** to get green. A test may change its imports and how it builds the thing under test; what it asserts stays. A test of a function that became a use case calls the use case.
4. **No half-moved entity.** An entity's epic ends with nothing of it left in the old folders, no re-export left behind for old import paths, and its paths removed from the legacy list of the layer test.
5. **Out of scope:** new features, rule changes, renaming database tables or API fields, `web/src` beyond the types it imports, fixing unrelated bugs (note them in [Found on the way](#found-on-the-way)).

## How an epic runs

The orchestrator is the outside Claude session that wrote this plan. It works on one integration branch per epic, `claude/entity-first-e<N>`, and does not write the code itself.

1. **Slice** the epic into tasks one agent can finish in a few short turns, with no file shared between tasks that run at the same time.
2. **Moves first**, alone in a commit, with `pnpm move-files`. Reshaping comes in later commits, so a review can read it.
3. **Build:** `builder` tasks. The brief names the test files to run, never a pattern: wide runs used up two agents' 15-minute turns in E0 and E1. The orchestrator runs the wide sets. The workspace is the integration checkout, so branches start from the epic's current state.
4. **Check that nothing was missed, by the orchestrator, before each merge.** From the code, never from the agent's report: every export that disappeared has the new home the spec gives it; every line of the slice's brief is done; no old folder still holds files; no mention of a path or name that is gone; no test, assertion or golden removed, skipped or loosened; nothing left uncommitted. What is missing goes back to the builder.
5. **Merge** the slices into the integration branch.
6. **Check, by agents that did not build it:** `reviewer` for correctness and lost behaviour, `verifier` for the standards and requirements above. Findings go back to a builder.
7. **Gate, by the orchestrator:** the full `pnpm check`, the goldens unchanged, and `pnpm test:e2e` when an adapter or the page's types changed.
8. **PR and merge** to `main`, then the next epic starts from it.

The live server runs from the main checkout. We update it on purpose only after the last epic, but a batch of eval cases that lands by itself also pulls all of main and restarts the server (ADR 0201). So every merge must leave main fit to run: before it, besides the full check and the browser tests, `serve` is started from the merged code on a copy of the live database.

## Epics

| # | Epic | Contents | State |
| --- | --- | --- | --- |
| E0 | Ground | Standards land; `core/shared` base types; zod as a dependency; the layer test learns the new layout, names and kinds, with a list of legacy paths that only shrinks; a golden of the HTTP API and the MCP tool lists | on `main` (PR 273) |
| E1 | Adapters in and out | `adapters/in/{http,mcp,cli}`, `adapters/out/*`. Moves only | on `main` (PR 273) |
| E2 | Task (pilot) | `core/task`, the `tasks` feature merged in, its routes and MCP tools as entry points, `main/task.module.ts`. Then an audit of the result against the standards, before anything copies it | on `main` (PR 274, [plan](e2-task.md)) |
| E3 | Approval and question | Spec: [e3-approval-question.md](e3-approval-question.md). `core/approval`, `core/question`, both features merged in | on `main` (PR 275) |
| E4 | Agent, team, plugin ids | Spec: [e4-agent-plugin.md](e4-agent-plugin.md). `core/agent`, `core/plugin`, `Definitions` split | on `main` (PR 276) |
| E5 | Message, schedule, subscription | Spec: [e5-message-schedule-subscription.md](e5-message-schedule-subscription.md). `core/message`, `core/schedule`, `core/subscription`, `core/external-caller` | on `main` (PR 278) |
| E6 | Gate | Spec: [e6-gate.md](e6-gate.md). `core/gate`, `ActionPolicy` | on `main` (PR 280) |
| E7 | Turn and engine | Spec: [e7-turn-engine.md](e7-turn-engine.md). `core/turn`, `core/engine`, `core/model`, the runners and the tool-call chain | on `main` (PR 289) |
| E8 | Small features | Design: [e8-features.md](e8-features.md). `features/{memory,feedback,plans,plugins}`, `core/workflow` | on `main` (PR 295) |
| E9 | Evals | Design: [e9-evals.md](e9-evals.md). `features/evals`; no tool, route, timer or command of a feature takes the store any more | on `main` (PR 298) |
| E10 | Close | Design: [e10-close.md](e10-close.md). `core/metrics`, `core/worktree`, `main` split by what it starts; `src/ports` and the list of exceptions gone; docs; an audit of the whole tree | on `main` (PR @PR@) |

The small differences in behaviour that were accepted on the way: [differences.md](differences.md).

## Changes to the standards

- E0: a feature's `index.ts` is its module and may build its own use cases; `contract` and `sdk` may not import `ports/out`, so shared row types live in `domain/model/`; domain services keep a suffix.
- E1: an out port may not name a technology, checked against the folders of `adapters/out/`; `memory` is excepted, since the feature has that name. The port that reads the human's Claude Code notes is named after the notes, not after Claude (E8).

- E2, from the pilot's review: commands inside a larger transaction; what is a step and what is a rule; changes of state in the domain (`Task.move`), not in the repository; queries return entities and a `Response` shapes them; entry points know in ports only; the tools of a turn; narrow dependencies; fakes of in ports.

- E3, from its review: a factory may build a value; two entities that need each other; a route's own wording for a refusal lives in the error mapper.
- E4: an out port may return another out port of its entity (a repository of readers). From its review: the layer test refuses a repository, reader or gateway of `adapters/out` anywhere but in `main` and `adapters/out`.
- E5: a command that waits may carry a `signal`, as a query does. A repository, queue or reader of another entity may wait on the layer test's list while its owner has no use case for it, never in a domain.
- E6: an entity may keep its own shape of an error answer in `<entity>-error.response.ts`, which the one error mapper (or the CLI's one `catch`) asks. A caller outside a turn asks `authorize-action`, not the tool-call chain.
- E7: two component kinds, Subscriber (a port that listens to a publisher) and Registry (what is alive in this process, in memory, only in `engine/`). The engine has no command and query folders: each of its use cases is a folder with its command, port and use case. What several adapters of one kind share, such as the headless runners, is plain functions in a folder of `adapters/out/`. The last reviews added one kind, Tracker, and wrote down the exceptions the turn needs: two commands that carry the live turn, two runners that are core, and the entry points that look up a turn's token.

## Found on the way

- The contract golden can only show a change where time passes the same way: each generated id moves its clock by one second, so generating one id more or fewer shifts times. If only times shift, count the ids before re-recording.
- `accepts_tasks_from` is decided twice: by `list-agents` for the listing and by `rules/features/tasks.pl` for the decision. Since E6 one test holds both to one table (`test/core/gate/accepts-tasks.test.ts`); they differ on purpose for `evals:*` callers and the human.
- Since E6, `PUT /api/settings/gate-traces` answers 500 to an unexpected failure. It answered 400 to any error.
- Creating a task from an outside session also subscribes the session, in the tool. It moves to the core with `subscription` (E5).
- Since E3, deciding or answering something that another process decided at the same moment is a 409, no longer a 500: the check and the write are in one transaction.
- Since E4, `pnpm cli memory` and `memory import` print the warning about an unreadable `data/plugins.json` on stderr, as the other commands do: they list agents with the same query. Their output and exit code are the same.
- Since E5, `POST /api/messages` answers 500 to an unexpected failure, such as a database error. It answered 400 to any error.
- `report_behaviour` tells an outside session that the verdict "reaches you as a notice", but `human` asks for the investigation, and a session is only told about its own task trees: the notice never comes. Not changed; the tool still subscribes the session (`SubscribeCommand.unchecked`).
- A feature's files and the feature registry import each other, so a test that loads one feature file first gets a registry with holes. Every entry point of the program loads them in a good order. E8 should make the features not reach the registry.
- `rulesVersion` hashes the text of `rules/*.pl`, so editing a comment there changes `test/features/store-golden.json`. Re-record it only after checking that the hash is the only difference.
