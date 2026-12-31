# E2: the `task` entity (pilot)

How `task` moves to the [code standards](../../standards/README.md). Paths are under `src/`. No behaviour changes, except where "Accepted differences" says so.

## The decision that shapes it

`core/app/tasks.ts` mixes a task's own rules with the turn that triggers them. **A task owns its whole lifecycle; the engine only tells it what happened** (a run started, ended, failed). So everything that changes a task is a use case of `task`, and the engine calls its in ports.

Two kinds of command:

- **Inside a transaction.** Synchronous; does not open a transaction, authorize or announce. It returns what it queued and cancelled, and the caller announces that after its commit. The engine calls these from a turn's commit.
- **Whole operations.** Authorize, then commit, then announce. Outside callers use these.

Both go through `ApplyTaskChangesUseCase`, the only code that creates a task, replies to it, updates it or cancels it. That is what keeps a turn's commit and an outside call from drifting apart.

## Files

### Domain, `core/task/domain/model/`

| Today | Goes to |
| --- | --- |
| `domain/task`: states, moves, `taskThread`, `taskIdOf` | `task-state.ts`; `task.ts` as `Task.threadOf(id)`, `Task.idOf(thread)`, `Task.canMove`, `Task.isFinal` |
| `ports/store/task`: `Task`, `NewTask` | `task.ts` |
| `ports/store/task`: `TaskEvent`, `TaskEventType`; `MILESTONES` | `task-event.ts` |
| `tasks`: `TaskOp` | `task-change.ts`, type `TaskChange`; `TaskChangeResult` is `{ queued, cancelled }` |
| `tasks`: `TaskRelation`, `taskRelation`, `replyVia` | `task-relation.ts`: pure, over the chain `tasks.chain(id)` returns |
| `tasks`: `taskBody`, `callerBody`, `hasInbox` | `task-notice.ts` |
| `task-guards`: `budgetLeft`, `newTaskBudget`, `overBudget` | `task-budget.ts`: pure, over tasks already read |
| `task-guards`: `actingWorkspace`; `task-workspace`: `workspaceOf` | `task-workspace.ts`: pure, over `Task \| null` and the agent |
| `task-guards`: `pluginMarks` | `task-event.ts`, over events already read |
| `task-feed`: `milestoneLine` | `task-milestone.ts` |
| `task-views`: `shownTask`, `taskLine` | `task-view.ts` |
| `task-limits`: `MAX_WAIT_SECONDS` | `task-wait.ts`, with `clampWait` |

### Errors, `core/task/domain/errors/`

`TaskNotFoundError` (`not_found`), `InvalidTaskError` (`invalid`), `TaskQuestionClosedError` (`conflict`). `core/gate/domain/errors/action-denied.error.ts` (`denied`). `core/agent/domain/errors/agent-not-found.error.ts` (`not_found`). Messages stay word for word.

**A missing task on reply or cancel is a 400 today, not a 404**, so `check-task-action`'s reason becomes `InvalidTaskError`, never `TaskNotFoundError`.

Other features throw `TaskError` for their own refusals. They get `core/shared/refused.error.ts`: `RefusedError(message, kind)`, a `DomainError`, with `bad_request` becoming `invalid`. Every `instanceof TaskError` becomes `instanceof DomainError`. Each feature replaces `RefusedError` with its own errors in its epic; E10 deletes it.

### Ports

- `ports/out/task.repository.ts`: `TaskRepository`, today's `TaskStore` plus `ofThread(thread): Task | null` (replaces the pair `taskIdOf` and `get`) and `move(id, state, opts): Task | null`, null when the task is gone or the move is not allowed (replaces the helper `move`). `SqliteTaskRepository` in `adapters/out/sqlite/sqlite-task.repository.ts`.
- `core/shared/unit-of-work.ts`: `UnitOfWork { run<T>(work: () => T): T }`; `SqliteUnitOfWork` over the store's transaction, which nests today and must keep doing so. `Transactional` stays for code not migrated yet.
- `ports/out/task-hold.reader.ts`: `TaskHoldReader { isHeld(task): boolean }`, whether a feature says the task still waits on something of its own (`heldByFeature`, ADR 0198: a lead's task must not complete while its eval run goes on). The implementation asks the registry's `holdsTask` hooks and is wired in `main`.
- `MessageQueue`, `EventPublisher`, `Clock`, `Ids`, `Definitions`, `Workspace` and the approval and question stores are used from `src/ports` until their epic.

### Commands inside a transaction, `core/task/commands/`

| Use case | From `tasks` | Called by |
| --- | --- | --- |
| `apply-task-changes` | `applyTaskOps` | commit, `change-tasks`, plugins (`unregister`), evals (`labelling` twice, `reports`, `run-tool` twice), each in its own transaction |
| `cancel-subtasks` | `cancelSubtasks` | the use cases below |
| `notify-task-caller` | `notifyCaller`, `notifyResumed` | the use cases below, watchdog |
| `fail-task` | `endFailedTask`, `dismissFailed` | watchdog, `fail-task-run`, `settle-task-run` |
| `start-task-run` | `taskRunStarted` | dispatcher |
| `settle-task-run` | `settleAfterCommit` | commit |
| `charge-task` | `chargeTask` (opens its own unit of work, which nests) | native runner, Claude turn stream, `settle-task-run` |
| `record-task-tool-call` | `recordTaskToolCalls`; the subscription itself goes to `main/stack.ts` | `main` |

`dismissFailed` differs from `endFailedTask` in one thing: it dismisses the thread's waits but leaves its messages. That is a flag of `fail-task`, not a copy.

### Whole operations, `core/task/commands/`

| Use case | From | Notes |
| --- | --- | --- |
| `change-tasks` | `apply` in `task-service` | unit of work, `apply-task-changes`, then announces |
| `create-task` | `createTask` | command: `caller`, `agent`, `input`, `origin`, `workspace?`, `budgetUsd?` |
| `reply-task` | `replyTask`, `checkAsked` | command: `caller`, `taskId`, `message`, `origin`, `asked?` |
| `cancel-task` | `cancelTask` | command: `caller`, `taskId`, `origin` |
| `cancel-thread-task` | `taskThreadCancelled` | called by `cancelThread` |
| `fail-task-run` | `settleAfterFailure` | called by the dispatcher |

`origin` is `"external" \| "http"`, today's `deps.path`.

### Queries, `core/task/queries/`

`get-task` (`readableTask`, `getTask`), `list-tasks` (`listTasks`, `subtasksOf`), `watch-task`, `wait-for-task` (`waitForFinal`), `read-task-feed` (`feedSince`, `concerns`), `find-delegation-facts` (`taskFacts`), `check-task-action` (`taskActionError`, `whyHumanOnly`: returns the reason or null, since the tool chain needs it as text).

`featureTaskView` stays at the edge, in the MCP adapter.

`get-task` is synchronous and has two users with less than the whole bag: feedback (`reaction-rating`, `reactions`, `service`), questions (`relay`) and approvals (`mcp`) only ask "is this task the caller's to read?". They receive `GetTaskPort`.

### Other entities, only what tasks need

- `core/gate`: `AuthorizeActionPort`, `AuthorizeActionCommand(caller, action, origin, facts?, team?)`. **Until E6 the implementation runs today's chain** (`taskSteps` and the registry's interceptors) with an execute step that records the effect kind and does nothing else, then throws `ActionDeniedError` unless allowed. So the decision, the audit row, its order before the effect, and the trace stay the same. E6 replaces the chain with `ActionPolicy` and `AuditLog`.
- `core/agent`: `list-agents` query (`listAgents`, `AgentEntry`, `acceptsFrom`), and `resolve-task-target`: `team:<id>` to its lead, `hasAgent`, and `withTaskWorkspace`.

### Exports with no other home

| Today | Becomes |
| --- | --- |
| `siblingSpec` | gone: callers use `definitions.spec(id)`, which is all it does |
| `TaskOpsStore` | gone: each consumer names the repositories and ports it uses. Until E7, `ActStore` and the plugin environment list them themselves |
| `ServiceStore` | `FeatureStore`, beside `FeatureDeps` |
| `TASKS_EXTERNAL`, `EXTERNAL_TASK_SPECS`, `ExternalTaskName` | the tools in `adapters/in/mcp/task/`, exported as one list in today's order |

## Order of steps to keep

`create-task`: empty input (`invalid`); resolve the target; unknown agent; `check-task-action`; workspace; delegation facts; authorize; then the id, the budget (smallest of the agent's cap, what the parent has left, the request's) and `change-tasks`.

`reply-task`: `asked`; `check-task-action`; relation; authorize; **`asked` again**, `via`, `change-tasks`. The second check exists because the authorization awaits.

`cancel-task`: `check-task-action`; relation; authorize; `change-tasks`.

`apply-task-changes`: ops in order; failed tasks end after every op, their notice last; a completed task cancels its own queued messages before its notice. Keep the comments that say why.

## Entry points

- **HTTP**, `adapters/in/http/task/`: one route file per use case. `list` and the task page keep reading through `RunReader` (moves in E8); the stream keeps its loop. Cancelling from the page is `cancelThread`, as today.
- **`adapters/in/http/error.mapper.ts`**: `mapErrors(app)`, as in `patterns.md`. Routes not migrated keep their own `try`. Check what an unexpected error answers today and keep it.
- **MCP**, `adapters/in/mcp/task/`: one tool file per tool, each a factory that takes its ports. A zod schema gives both the parsing and the listed schema, through one function, `toolSchema()`, that drops `$schema` and `additionalProperties`. Use `refine` for "not empty" and "at least 0", since `min()` would add keys to the listed schema. **The contract golden decides: the lists and the error texts must not change.** Report the first issue only.
- **Tools of a turn**, `core/engine/task-tools/`: `features/tasks/{app,domain}` for the bus (parse, term, prepare, facts, execute, specs). They stay `FeatureTool`s on the chain and queue `TaskChange`s; their checks and rules come from `core/task`. No zod here: this is core.
- `features/tasks/index.ts` remains alone as the entry that plugs these into the registry, first in the list, because the order of the tools depends on it. It goes away with the registry's static list (E10).

## Wiring

- `main/task-lifecycle.module.ts`: `taskLifecycleModule({ store, events })`, the commands inside a transaction, `cancel-thread-task` and `fail-task-run`. The server needs them before the gate and the definitions exist.
- `main/task.module.ts`: `taskModule(deps)` takes the lifecycle ports, the gate, the definitions and the rest, and returns every in port by name.
- `TaskServiceDeps` becomes `FeatureDeps` in `features/types.ts`, without `path`, and with `tasks`: the ports the features need. This bag is how features get anything today; E10 removes it.
- `commitTurn`, `Dispatcher`, the runners, the watchdog, `cancelThread` and `createApp` receive the ports they use as named dependencies.
- Tests: `test/support/tasks.ts` builds the module over a store, and `test/support/app.ts` exports a `createApp` with the same signature as today's that adds it, so about 70 test files change only an import. No assertion changes, with one exception: `test/chain/pep-coverage.test.ts` checks that nothing applies task changes outside the gate, by file path and by the text `applyTaskOps(`. It must learn the new paths **and the new call** (`applyTaskChanges.execute(`), or it would pass while checking nothing. Prove it by planting a forbidden call.

## Accepted differences

1. None in HTTP: the texts of a 400 stay, since the contract golden records them.
2. `create_task` on `/mcp/external` with a wrong `wait_seconds` now refuses before creating the task. Today it creates the task and then answers with an error. `tasks-external-golden.json` was recorded again for this call.
3. In the listed schemas of the MCP task tools, `description` comes before `type` inside a property. The schemas mean the same.

## Slices

| # | Slice | After | Proof |
| --- | --- | --- | --- |
| 1 | Domain, repository, unit of work; moves in their own commit | E1 | `tasks-store`, `task-guards`, `task-feed`, `layers` |
| 2 | Errors: `RefusedError`, `TaskError` gone, `mapErrors` | 1 | contract golden, `tasks-route`, `feedback`, `external-approvals` |
| 3 | Commands inside a transaction, `cancel-thread-task`, `fail-task-run`; the module; engine callers | 1 | `tasks-flow`, `task-tree`, `task-timeout`, `task-last-attempt`, `watchdog`, `dismiss*`, `features/tasks-golden` |
| 4 | Whole operations, queries, `AuthorizeActionPort`, agents; `task-service` gone | 2, 3 | `chain/*`, `features/tasks-golden`, `task-workspace`, `plugin-agents-context`, `features/evals/*` |
| 5 | HTTP routes and MCP tools | 4 | contract golden, `tasks-route` |
| 6 | Tools of a turn; `features/tasks` reduced to its entry | 4 | `features/tasks-golden`, `features/tasks-effect-reach`, `chain/*`, `rules-golden` |

2 and 3 can run in parallel, and so can 5 and 6. Every use case also gets a small test of its own, with fakes, named after it.

## What a reviewer compares by hand

- `apply-task-changes` against `applyTaskOps`: order of ops, of notices, and what is cancelled.
- What is announced after each commit, and in which order. It is **not** the same everywhere, and stays as it is:

| Where | Announces | Running turns |
| --- | --- | --- |
| a turn's commit | `question_asked`, cancelled threads, then messages | not aborted here |
| `change-tasks` | cancelled threads, then messages | aborted |
| `cancelThread` | the task's notice first, then the cancelled threads | aborted |
| `fail-task-run` | cancelled threads, then the notice | not aborted here |
| watchdog | aborts the message, cancelled threads, then the notice | aborted |
| plugins `unregister` | cancelled threads, then messages | as today |
| evals `labelling` (first), `reports`, `run-tool` | messages only | no |
| evals `labelling` (second) | cancelled threads only | as today |

- The same transaction boundaries: a failing write still rolls back everything it did before.
- `rules/`, `test/**/golden*` and the assertions of existing tests have no diff.
