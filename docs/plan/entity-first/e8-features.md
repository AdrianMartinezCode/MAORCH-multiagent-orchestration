# E8: the small features

Same method as [E2](e2-task.md) to [E7](e7-turn-engine.md). No behaviour change. The code standards decide; this file only says what goes where. Evals wait for E9.

## The decisions that shape it

- **A feature brings use cases, not functions that take the server.** Its `index.ts` builds them once, from the repositories it owns and the use cases of the core it asks. `FeatureDeps` goes: a route, a tool or a command is given the use cases it asks for.
- **A tool of a turn reaches its feature through the call's context.** `ctx.features.<id>` holds the feature's use cases, typed by declaration merging as `FeatureRepositories` is today. `ctx.store` goes with the last feature that reads it (evals, E9).
- **The registry is filled by `main`.** `registry.ts` no longer imports `list.ts`: the program installs the list once at start, the tests in their setup file. A registry read before that throws. This ends the import cycle, and the order in which files load stops mattering.
- **What is not optional is not a feature.** Workflows are read by the core's own views, so they become the entity `core/workflow`, as approvals and questions did. The entries of `tasks`, `approvals`, `questions` and `workflows` in the feature list become one core entry each in `main`, in today's order: the order of the tools depends on it.
- **No module-level state that is set from outside.** `bindMemoryFiles`, `bindClaudeNotes`, `setReactionReader`, `setNoteReviewer` become constructor arguments.
- **The human's Claude Code notes** are read through a port named after the notes, `PersonalNotesReader`; the adapter is named after Claude Code.

## Where the files go

| Now | New |
| --- | --- |
| `core/domain/workflows/*`, `kinds/*` | `core/workflow/domain/model/` |
| `RunReader`, `app/queries/{workflow-runs,verification-loop-runs}`, `app/workflows/*` | `core/workflow/queries/{list-workflow-runs,annotate-tasks,get-loop-runs}` and the rules of a loop (`parseVerdict`, `findingKey`, `isStuck`, `loopOutcome`, `loopPhase`) in `domain/model/loop-run.ts` |
| `features/workflows/app/tool.ts`, its routes and commands | `core/workflow/queries/read-workflow`, `core/engine/workflow-tools/`, `adapters/in/{http,cli}/workflow/` |
| `features/plans/app/{check,plan-view}`, types of `ports/store.ts` | `domain/model/`: `plan`, `plan-draft`, `plan-check`, `plan-progress` |
| `features/plans/app/tool.ts` | `commands/{set-plan,mark-plan-step,answer-plan}`, `queries/get-plan`, `adapters/in/turn/plan.tools.ts` |
| `features/plugins/app/*` | one command or query per operation: `register`, `unregister`, `enable`, `disable`, `trust`, `untrust`, `scaffold`; `list`, `validate`, `get-format`, `list-loadable-roots`; `core/app/plugins-env.ts` goes |
| `features/memory/app/{act,changes,notes,import,overview}` | `commands/{remember-note,forget-note,propose-change,confirm-change,reject-change,import-notes}`, `queries/{recall-topic,list-notes,get-note,get-memory-overview,get-agent-memory}`; topics, names, limits and rendering in `domain/model/` |
| `features/feedback/app/*` | `commands/{give-feedback,rate-subtask,amend-memory,resolve-feedback,read-reactions,record-reaction,review-note}`, `queries/{get-feedback,list-feedback}`; the prompts and parsers in `domain/model/` |
| `ports/*.ts` of a feature | `ports/out/<name>.<kind>.ts`: `PlanRepository`, `FeedbackRepository`, `NoteChangeRepository`, `TopicRepository`, `PluginRegistry…` named by kind (`PluginRepository`, `PluginSourceReader`), `ReactionReaderGateway`, `NoteReviewerGateway` |

A tool that an agent calls in a turn sits in the feature's `adapters/in/turn/<feature>.tools.ts`. It keeps its hand-written schema, texts and order, reads its arguments, asks one use case and answers with text. The rules a tool declares for the gate (`term`, `facts`, `prepare`) stay beside it.

## Slices

| # | Slice | After |
| --- | --- | --- |
| 0 | By script: the registry is installed, `ctx.features`, file moves and names | E7 |
| 1 | `core/workflow` | 0 |
| 2 | Memory | 0 |
| 3 | Plans | 1 |
| 4 | Plugins, `plugins-env.ts` | 0 |
| 5 | Feedback, which writes notes through memory's use cases | 2 |

Two builders at a time: 1 with 2, 3 with 4, then 5. Feedback is tried with `team:dev` and `verify-change`, to compare its cost and findings with a single builder.

## What a reviewer compares by hand

- The order of tools, external tools, routes, commands and migrations, and every text an agent or a person reads (the goldens hold most).
- A memory write stays synchronous between its read and its write, and keeps the lock and the rename of the file.
- An outside change to a note does nothing until the human confirms it, and only if the note is still what the proposal saw.
- The project of a turn: the task's workspace, the closest one up the tree, never the server's own folder by accident.
- `amend_memory`: who is asked, in which order (gate, rated agent, human), how a rejection is counted, what a failed or late review does.
- Feedback: its triage task is created outside the transaction that stores it, and a refusal leaves it `new`.
- A plan: the same draft twice stores nothing, an approval holds for one version, statuses taken from subtasks and marks.
- Plugins: trust only from the CLI, the hash of every code file, one plugin per repo, removal cancelling its tasks in one transaction, and a server without a registry file.
