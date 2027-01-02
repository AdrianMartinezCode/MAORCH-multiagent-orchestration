# E5: The other ports

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Needs [E3](e3-turn-steps.md) done, and the ports that [E4](e4-thin-slice.md) found not to fit already changed. Decision 3 of the ADR accepted.

From the brief: whole steps as ports (proposed 4), and the synchronous `UnitOfWork` (obstacle).

## Goal

Every write that is not part of the turn cycle is one asynchronous call that names a whole business step. `UnitOfWork` is gone, and every port of the database answers with a `Promise`. SQLite is the only adapter, and behaviour does not change, except that ending a task tree goes in steps (decision 3).

## What is out

- Postgres and DynamoDB adapters ([E6](e6-open-stack.md), E9).
- Several processes (E7).
- New rules or features. Ports of definitions on disk and of git stay as they are.

## How a step is written

- One entity with its own rows: `save(entity, expected)` on that entity's repository. `expected` is the version or the status it was decided on. A save that finds another answers `stale`, and the use case loads and decides again.
- Across entities: one named method on a port (`postMessage`, `endWork`, `settleWait`, `advanceRun` and the ones below). The commands run over the draft of E3, and the method writes its result with the versions.
- **No generic "run these writes" port.**
- A transaction that only reads becomes plain loads. The write that follows checks the versions.

## The places

Read at `a8338397`: 56, as [counted in E3](e3-turn-steps.md#how-the-66-were-counted). W7 removes group I and changes group J, so **count again first.** Paths are under `src/core/` unless they say `features/` (`src/features/`).

### B. Ending work from outside (4), step `endWork`

| Place | What it writes |
|---|---|
| `engine/cancel-thread/cancel-thread.use-case.ts:39` | The thread's messages and waits, its task and those below |
| `task/commands/change-tasks/change-tasks.use-case.ts:20` | A batch of task changes |
| `features/plugins/commands/unregister-plugin/unregister-plugin.use-case.ts:46` | The open tasks of the plugin |
| `message/commands/dismiss-all-stale-waits/dismiss-all-stale-waits.use-case.ts:23` | Approvals and questions of ended threads |

New port `core/task/ports/out/task-work.repository.ts` (new, proposed name). `endWork` ends **one task per write**, as E3 ends a tree: it marks the task `ending`, raises `claim_no` on the leases serving its thread, and fails its messages and waits in the same write. Then one child per write. `changeTasks` writes a batch that does not end a tree.

### C. Posting (4), step `postMessage`

| Place | Extra condition |
|---|---|
| `message/commands/post-human-message/post-human-message.use-case.ts:39` | |
| `message/commands/post-server-message/post-server-message.use-case.ts:42` | The hops are those of the thread as read |
| `message/commands/post-webhook-message/post-webhook-message.use-case.ts:27` | |
| `schedule/commands/fire-due-schedule/fire-due-schedule.use-case.ts:43` | The schedule has not fired since it was read, so it fires once |

New port `core/message/ports/out/message-post.repository.ts` (new, proposed name). A post raises the version of the thread's task (E3, "Versions").

### D. Waits (4), step `settleWait`

| Place | Condition |
|---|---|
| `approval/commands/decide-approval/decide-approval.use-case.ts:46` | The approval is pending |
| `approval/commands/settle-approval/settle-approval.use-case.ts:33` | The grant it spends is unused. This one spends a grant or asks for an approval |
| `question/commands/answer-question/answer-question.use-case.ts:44` | The question is pending |
| `question/commands/propose-answer/propose-answer.use-case.ts:30` | The question is pending |

On `approval.repository.ts` and `question.repository.ts` (`core/*/ports/out/`). Deciding and answering also send a message, in the same write.

### E. Callers and followers (6), `save(entity, expected)`

| Place | Port |
|---|---|
| `external-caller/commands/authenticate-external-caller/authenticate-external-caller.use-case.ts:22` | `external-caller.repository.ts` |
| `external-caller/commands/grant-approvals/grant-approvals.use-case.ts:15` | same |
| `external-caller/commands/trust-answers/trust-answers.use-case.ts:15` | same |
| `subscription/commands/claim-subscriptions/claim-subscriptions.use-case.ts:41` | `subscription.repository.ts` |
| `subscription/commands/deliver-notices/deliver-notices.use-case.ts:28` | same: the cursor moves only from where it was read |
| `subscription/commands/subscribe/subscribe.use-case.ts:28` | same |

The authenticate call runs on every request of a caller. A `stale` there is tried again, never refused.

### F. Evals (9)

All under `features/evals/commands/`.

| Place | Step |
|---|---|
| `close-report/close-report.use-case.ts:44` | `closeReport`: the reports and the messages that say so |
| `conclude-eval-run/conclude-eval-run.use-case.ts:38` | `concludeRun`: conclusions and the proposal's outcome |
| `dispatch-labelling/dispatch-labelling.use-case.ts:181` | `endWork` (group B) |
| `open-report/open-report.use-case.ts:76` | `openReport`: report, investigation task, messages |
| `propose-changes/propose-changes.use-case.ts:42` | `proposeChanges`: proposals and their tasks |
| `start-eval-run/start-eval-run.use-case.ts:87` | `create` on `eval-run.repository.ts` |
| `start-labelling-task/start-labelling-task.use-case.ts:51` | `startLabelling`: the job and its task |
| `submit-label/submit-label.use-case.ts:33` | `submitLabel`: label and job, once per job |
| `tell-run-end/tell-run-end.use-case.ts:26` | `tellRunEnd`: take the wait and send, once |

### G. Feedback (8)

All under `features/feedback/commands/`, on `features/feedback/ports/out/feedback.repository.ts`.

| Place | Step |
|---|---|
| `give-feedback/give-feedback.use-case.ts:82` | `record`: the row and a task event |
| `give-feedback/give-feedback.use-case.ts:134` | `claimTriage`: only while it awaits triage |
| `rate-subtask/rate-subtask.use-case.ts:53` | `record` |
| `record-reaction/record-reaction.use-case.ts:33` | `record`, only if nothing forbids it as read |
| `resolve-feedback/resolve-feedback.use-case.ts:48` | `resolve`, with its actions |
| `review-note/review-note.use-case.ts:163` and `:189` | `recordReview` |
| `review-note/review-note.use-case.ts:196` | `recordReview` with a grant, across entities |

### H. Memory (2)

`features/memory/commands/confirm-note-change/confirm-note-change.use-case.ts:31` and `reject-note-change/reject-note-change.use-case.ts:23`: `decide(change)` on `note-change.repository.ts`, only while pending. Read how confirm orders its note file and its row, and keep that order: a file is not part of any database write.

### I. Plans (3)

`features/plans/commands/{answer-plan,mark-plan-step,set-plan}/`. W7 removes them. Not converted.

### J. Workflows (16)

All under `features/workflows/`.

| Places | Step |
|---|---|
| `commands/archive-shape/archive-shape.use-case.ts:35`, `change-shape/change-shape.use-case.ts:29`, `define-shape/define-shape.use-case.ts:38`, `persist-shape/persist-shape.use-case.ts:33` | `save(shape, expected)` on `shape.repository.ts` |
| `commands/switch-default-shapes/switch-default-shapes.use-case.ts:22` | `switchDefault` |
| `commands/expire-shapes/expire-shapes.use-case.ts:25`, `sync-default-shapes/sync-default-shapes.use-case.ts:76` | One save per shape, safe to repeat: together they may pass a DynamoDB transaction |
| `commands/cancel-run/cancel-run.use-case.ts:35`, `start-run/start-run.use-case.ts:136`, `advance-run/advance-run.use-case.ts:67`, `decide-node/decide-node.use-case.ts:27`, `finish-node/finish-node.use-case.ts:64`, `revise-run/revise-run.use-case.ts:144` | `advanceRun` on `run.repository.ts`: the run, its attempts and the core changes, with the run's version |
| `commands/start-run/start-run.use-case.ts:150`, `advance-run/advance-run.use-case.ts:46`, `revise-run/revise-run.use-case.ts:141` | Read and prepare: loads only, to check |

Six of these, in four commands, go through `adapters/out/core/core-run-step.gateway.ts` (`transact`, line 91). It becomes load, decide, write, and it announces after the write.

## Features and the core in one write

Evals, feedback and workflows write their own rows together with core tasks and messages. The core must not name a feature. Proposed: the feature's port takes its rows and the core changes together, and its adapter writes both in one database transaction with the same code that writes a turn's changes. On DynamoDB the feature's items count toward the 100.

## What E3 and E4 must answer

1. **Where the plain change types live.** `test/layers/imports.ts` lets a port import only the domain, so the ports above cannot import `src/core/engine/turn-changes.ts`. Proposed: a shared file that imports only domain types.
2. **Two shapes of one repository.** The commands of the draft stay synchronous, and the stored side must be asynchronous. E3 has to show how the two interfaces are named and kept apart.
3. Whether the SQLite code that writes a turn's changes can be called inside a feature's transaction (slice 3b).
4. What loading a draft cost, and how often `stale` came up (E3), and the round trips on Postgres and DynamoDB (E4). A load with many round trips needs batch reads in the port.

## Slices

No two slices that run together share a file. Each group brings its contract cases, in `test/support/`, and changes its own module in `src/main/` or in the feature.

| | What | Files | After |
|---|---|---|---|
| 5a | Count again; version columns; the shared write of core changes | `src/adapters/out/sqlite/schema.ts`, the change types (question 1), the writer of `sqlite-work.queue.ts` moved to its own new file | E3, E4 |
| 5b | E: callers and followers | Their use cases, ports, SQLite repositories, `src/main/external-caller.module.ts`, `subscription.module.ts` | 5a |
| 5c | H: memory | `src/features/memory/` | 5a, beside 5b and 5d |
| 5d | G: feedback | `src/features/feedback/` | 5a, beside 5b and 5c |
| 5e | D: waits | `src/core/approval/`, `src/core/question/`, their SQLite repositories, `src/main/approval.module.ts`, `question.module.ts` | 5d (`review-note` grants an approval) |
| 5f | C: posting | The four use cases, the new port and its adapter, `src/main/message.module.ts`, `schedule.module.ts` | 5a, beside 5e |
| 5g | B: ending work | The four use cases, the new port and its adapter, `cancel-subtasks`, `src/main/task-lifecycle.module.ts`, `task.module.ts` | 5e, 5f. Alone |
| 5h | F: evals | `src/features/evals/` | 5f, 5g |
| 5i | J: shapes | The shape commands, repository and `shape.module.ts` | 5a, beside 5h |
| 5j | J: runs | The run commands, gateway, repository and `run.module.ts` | 5g, 5i |
| 5k | `UnitOfWork` goes | `src/core/shared/unit-of-work.ts`, `sqlite-unit-of-work.ts`, `claude-cli.runner.ts`, `claude-sdk.runner.ts`, `src/main/`, `test/core/fakes/immediate-unit-of-work.ts`, the standards | All above. Alone |
| 5l+ | Reads answer with a `Promise`, one port per slice | The port, its adapter and every caller. `ThreadReader` and `TaskRepository` are the widest | 5k. One at a time |

`src/main/features.ts` builds the unit of work for the features: only 5k changes it. Each feature adds its own migration, numbered at merge.

## Tests

Contract cases on SQLite and on an in-memory fake, for each new method:

- A save with an old version or status answers `stale` and changes nothing.
- A schedule fired by two calls at once sends one message.
- A wait settled twice is settled once; a grant is spent once.
- A run advanced twice from one version is advanced once.
- Feedback awaiting triage is claimed once.
- `endWork` on three levels; stopped between two steps and run again, it finishes; a final child with an open one below is passed through and the open one ends.
- A task cannot be created below one that ended badly, by any of these steps.

The existing use case tests keep their expectations. A test that only proved atomicity with a failing fake moves to the adapter's contract cases.

## Done

- `git grep -n -w -e UnitOfWork -- src` gives nothing.
- Every port of the database answers with a `Promise`.
- [patterns.md](../../standards/patterns.md), [components.md](../../standards/components.md) and [layout.md](../../standards/layout.md) say how a write is made now.
- `pnpm check` and `pnpm test:e2e` pass.

## Risks

- This is the widest change of the plan: most use cases and their tests. Slices 5l and later touch many files each.
- A write that used to be atomic by accident (a read outside it) shows as `stale` or, worse, as a lost update. Each step must name its versions.
- Ending a tree in steps is visible: a subtask may run for some seconds after its parent is cancelled.
- The channels work may add transactions: agree the order first (see the README).

## Open questions

- The four questions for E3 and E4 above.
- Whether E5 should be split: the writes (5a to 5k) and the reads (5l and later).
- The names of the two new ports, against `test/layers.test.ts` and components.md.
