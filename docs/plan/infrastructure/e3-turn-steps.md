# E3: Turn steps as ports

Part of [one core, two stacks](README.md) ([ADR 0223](../../decisions/0223-one-core-two-stacks.md)). Starts after W7, the cutover of the [workflow graphs](../workflow-graphs/README.md); slice 3d also needs the numbers of [E2](e2-containers-baseline.md). Needs decisions 1 to 5 of the ADR accepted.

From the brief: task data and the queue, claims with a `claim_no` (proposed 2), whole steps as ports (proposed 4), the synchronous `UnitOfWork` and the transaction limits (obstacles), the second step of the proposed order, and the contract tests.

## Goal

The engine claims, renews, finishes and releases through one asynchronous port, `WorkQueue`, and never holds a transaction while doing it. SQLite is its first adapter. Behaviour is the same, except the proposed decisions 2 to 4.

## What is out

- The other 56 transactions (E5).
- Several workers or processes (E7). SQLite stays one process.
- Postgres and DynamoDB ([E4](e4-thin-slice.md)).
- Channels. The order between this epic and that work must be agreed first (see the README).

## How the 66 were counted

Code read at `a8338397`.

1. `git grep -n -e 'unitOfWork\.run(' -- src` gives 61 lines.
2. One is a wrapper, `src/features/workflows/adapters/out/core/core-run-step.gateway.ts:93`.
3. `git grep -n -e '\.transact(' -- src` gives its 6 callers: `advance-run.use-case.ts:46` and `:67`, `decide-node.use-case.ts:27`, `finish-node.use-case.ts:64`, `revise-run.use-case.ts:141` and `:144` (all under `src/features/workflows/commands/`).
4. 61 - 1 + 6 = **66**.

Not in it: transactions that adapters open themselves (among them the claim, `src/adapters/out/sqlite/sqlite-database.ts:174`) and maintenance. **Count again when E3 starts:** W7 removes the three of `plans` and changes the workflows feature.

| Group | Places | Epic |
|---|---|---|
| A Turn cycle | 10 | E3 |
| B Ending work from outside | 4 | E5 |
| C Posting | 4 | E5 |
| D Waits | 4 | E5 |
| E Callers and followers | 6 | E5 |
| F Evals | 9 | E5 |
| G Feedback | 8 | E5 |
| H Memory | 2 | E5 |
| I Plans (W7 removes them) | 3 | |
| J Workflows | 16 | E5 |

## The 10 places of this epic

| # | Place | Goes through |
|---|---|---|
| 1 | `src/core/engine/start-turn/start-turn.use-case.ts:21` | `startTurn` |
| 2 | `src/core/engine/commit-turn/commit-turn.use-case.ts:41` | `finishTurn` |
| 3 | `src/core/engine/release-turn/release-turn.use-case.ts:19` | `releaseTask` as `retry` |
| 4 | `src/core/engine/fail-turn/fail-turn.use-case.ts:19` | `releaseTask` as `fail` |
| 5 | `src/core/engine/unclaim-turn/unclaim-turn.use-case.ts:17` | `releaseTask` as `undo` |
| 6 | `src/core/engine/deny-turn/deny-turn.use-case.ts:17` | `releaseTask` as `fail`, with the audit row |
| 7 | `src/core/engine/settle-stalled-turn/settle-stalled-turn.use-case.ts:45` | `endRun` |
| 8 | `src/core/task/commands/fail-task-run/fail-task-run.use-case.ts:58` | `endRun` |
| 9 | `src/core/task/commands/charge-task/charge-task.use-case.ts:20` | in a turn's draft; alone, `chargeRun` |
| 10 | `src/adapters/out/claude/turn-stream.ts:177` | `chargeRun` |

And the claim itself: `MessageQueue.claimNext` becomes `claimTask`.

Two more places are not among the 66, or not only a turn's:

- `dispatcher.process.ts:332` (`refuse`: unknown agent, or no runner) fails a claimed message directly with `queue.fail`, which would leave the lease held until it expires. Slice 3f makes it `releaseTask` as `fail`, with the error and no changes.
- `src/features/feedback/commands/review-note/review-note.use-case.ts:159` charges a task inside its own transaction, with no claim and no draft. It stays so until E5 (group G): `src/main/` hands it `charge-task` over the real repositories. It only adds cost, which needs no claim and no version. Row 9 is about the turn's use of `charge-task`.

## The approach: load, draft, write

A turn's end is not a plain write. `commit-turn.use-case.ts` runs task rules inside the transaction (is the thread quiet, are subtasks open, whom to tell), and they read and write in turn. So:

1. **Load**, waiting: the task with the tasks above it, the tasks its changes name, the open messages and waits of those threads, what holds the task open, each with its version.
2. **Draft**, synchronous: today's commands (`ApplyTaskChanges`, `SettleTaskRun`, `SendMessage`, `AskQuestions`, ...) run as they are over an in-memory draft that implements the ports they take. It records the last state of each thing they wrote. **Reading what was not loaded throws.**
3. **Write**, waiting: the changes go to the port in one call, with the versions they were decided on. If one moved, the answer is `stale`: load and draft again, at most 5 times, then release the turn with the error.

The rules stay in the core, once, with nearly all their tests.

Two facts of the code shape this:

- **`src/core/task/commands/` may not import `src/core/engine/`** (`test/layers/imports.ts`). So `fail-task-run` and `charge-task` stay synchronous commands that run over the draft, and an engine use case loads, runs them and writes.
- **Engine may not import use case classes either.** `src/main/` hands the engine a plain function that builds these commands over a draft (new `src/main/turn-draft.module.ts`).

The draft is a function that returns an object, like `newEffects()` in `src/core/engine/run-tool-call/turn-effects.ts`: the layer test refuses a class in an engine file that has no kind suffix.

## The port

`src/core/engine/work.queue.ts` (new). It is a queue in the sense of [components.md](../../standards/components.md): someone must do the work once. The implementations are `SqliteWorkQueue` (`sqlite-work.queue.ts`) and `InMemoryWorkQueue`.

```ts
export type Claim = {
  readonly message: Message;
  readonly workerId: string;
  /** Grows with every claim of this agent and thread. An old one is refused. */
  readonly claimNo: number;
  readonly leaseUntil: string;
  /** It had used every attempt: fail it, do not run it. */
  readonly exhausted: boolean;
};
export type Written = { status: "written" } | { status: "lost" } | { status: "stale" };
export type Release = { as: "retry" | "undo" | "fail"; error?: string };

export interface WorkQueue {
  claimTask(request: {
    workerId: string;
    leaseMs: number;
    instantiated: readonly AgentId[];
    taskLimits: Readonly<Record<AgentId, number>>;
    except: readonly AgentId[];
  }): Promise<Claim | null>;
  /** null: the claim is lost. */
  renewLease(claim: Claim, leaseMs: number): Promise<Claim | null>;
  /** The task starts working. The claim is kept. */
  startTurn(claim: Claim, changes: TurnChanges): Promise<Written>;
  /** Audit rows and steps, before the end. Read only once the turn is stored. */
  addTurnRecords(claim: Claim, records: TurnRecords): Promise<void>;
  finishTurn(claim: Claim, changes: TurnChanges): Promise<Written>;
  /** `retry` keeps the attempt, `undo` gives it back, `fail` ends it. */
  releaseTask(claim: Claim, how: Release, changes?: TurnChanges): Promise<Written>;
  /** A run that did not finish. Written even when the claim is lost, once per claim. */
  chargeRun(claim: Claim, charge: RunCharge): Promise<void>;
  /** Task changes after a run, with no claim of their own; may end a claim whose owner is gone. */
  endRun(changes: TurnChanges, orphan?: { messageId: string; how: Release }): Promise<Written>;
}
```

`src/core/engine/turn-changes.ts` (new), plain data, each thing once, in its last state:

```ts
export type TurnChanges = {
  readonly turn?: TurnRecord; // src/core/turn/domain/model/turn.ts
  readonly audit: readonly AuditEntry[]; // only a row that must land with the change, as in deny
  readonly messages: readonly Message[];
  readonly endedMessages: readonly { id: string; reason: string }[];
  readonly tasks: readonly { task: Task; expectedVersion: number | "new" }[];
  readonly costs: readonly { taskId: string; usd: number }[];
  readonly events: readonly { taskId: string; type: TaskEventType; data: Record<string, unknown> }[];
  readonly questions: readonly Question[];
  /** Approvals and questions dismissed because their thread ended. */
  readonly endedWaits: readonly { kind: "approval" | "question"; id: string }[];
  /** Read and decided on, not written. */
  readonly unchanged: readonly { taskId: string; version: number }[];
  /** The tasks above the turn's task. Always filled. */
  readonly above: readonly string[];
};
export type TurnRecords = { readonly audit: readonly AuditEntry[]; readonly steps: readonly TurnStep[] };
export type RunCharge = {
  readonly thread: string;
  readonly usd: number;
  /** As `turn-stream.ts` saves them today, so the next run does not charge the same money again. */
  readonly sessionTotals?: SessionTotals;
};
```

Use the type names that exist when E3 starts.

**`startTurn`, `chargeRun` and `endRun` are more than the five steps of a turn** (the ADR lists them, as proposed). Places 1, 7, 8, 9 and 10 write outside `finishTurn` and `releaseTask`: a task starts working before the turn, a run that failed is charged with no turn, and the watchdog and the failed-run rules write after the claim is gone.

## Rules of the port

**Lease.** It is on an agent and a thread, or on the agent alone when the agent is `static` (proposed decision 1). It records the message and the thread it serves: a `static` agent has one lease for all its threads. A cancel raises `claim_no` on a lease only while it serves a message of the cancelled thread; the cancel's write also checks that no other lease of that thread's agents has started to serve it, else `stale`. Claim order and limits are as in `claimNext` today: messages of one instance in order, never two at once, a task's first message waits while its agent is at `max_concurrent_tasks`.

**Expiry** is used only to take a lease over, never to refuse its owner. If nobody took it, late work is kept.

**Versions.** Each task has a `version`. Every task write raises it. So does every write that adds a message to the task's thread, or a subtask or a wait (approval, question, hold) to the task. That is how "the thread is quiet" stays true until the write. **Adding cost does not raise it**, so:

**A task save never writes `cost_usd`.** Today `save` does (`src/adapters/out/sqlite/sqlite-task.repository.ts:136`). A cost added between load and write would be lost without a trace. Only `addCost` writes it.

**Records saved early** (proposed decision 2, a change to [ADR 0014](../../decisions/0014-atomic-turn-commit.md)). The audit rows and steps held in a turn's effects (`native` and `code` runners) are written by `addTurnRecords` before the end, and count only once the turn is stored. Rows that today are written at once stay as they are: the gate's hook and MCP decisions (`run-tool-call.use-case.ts`, path `agentbus`), refusals and denials.

**Tasks above that ended badly** (proposed decision 3). A claim or a finish is refused when **any** task above, not only the parent, is `canceled` or `failed`. `completed` does not count: open subtasks of a completed task run on. The task itself needs no such check, since its cancel raises `claim_no` on every lease serving its thread in the same write. The answer is `lost`, and it wins over `stale`. The worker stops the run, charges its cost and stores nothing else. The message stays claimed or queued until its own cancellation arrives.

**The tree ends in steps.** The finish ends the named task only and marks it `ending`. The rest follows: until E5, SQLite runs today's `CancelSubtasks` in one transaction right after the finish, and again at each poll for what a crash left. `ending` is cleared when nothing below is open.

**Data a task needs,** written when it is created or a message is added: `above` (ids of the tasks above, never changes), `children` (ids), `agents` (who has had a message in the thread, so a cancel can find every lease), `ending`.

**Accepted:** until its cancellation arrives, a running turn below a cancelled task may go on spending and acting outside the store.

**Limit per turn** (proposed decision 4). A turn makes at most 20 messages, task changes and questions together. The tool call above the limit is refused, so the agent reads why. The number is checked in [E2](e2-containers-baseline.md).

**Budget and container** belong to the task, found from the thread (`Task.idOf`). Two turns at once on one task may pass its budget. This is so today and is accepted.

## What changes in the standards

In [patterns.md](../../standards/patterns.md), "Transactions and events":

| Rule | Change |
|---|---|
| 2, all writes in one synchronous `unitOfWork.run()` | Add: a write of a turn goes through one call of `WorkQueue`. All others keep `unitOfWork.run()` until E5 |
| 3, read again inside the unit of work | A decision carries the versions it read; a stale write is decided again |
| "A command that is part of a larger write" | It stays synchronous and runs over the draft |
| 4, events after the commit | Stays |
| The use case sample at the top | E5 |

In [components.md](../../standards/components.md): add "draft" as an engine part, with this one meaning.

## Slices

No two slices that run together share a file.

| | What | Files | After |
|---|---|---|---|
| 3a | Port, types, contract cases, in-memory fake, the bad end states | New: `src/core/engine/work.queue.ts`, `src/core/engine/turn-changes.ts`, `test/work-queue.contract.test.ts`, `test/support/work-queue-cases.ts`, `test/core/fakes/in-memory-work.queue.ts`. Changed: `src/core/task/domain/model/task-state.ts`, `task.ts` (`endedBadly`), `test/core/task/task-ended-badly.test.ts` | W7 |
| 3b | SQLite adapter: lease table, `version`, the four task fields, `claim_no` on messages, migration | `src/adapters/out/sqlite/schema.ts`, new `sqlite-work.queue.ts`, `sqlite-database.ts` (versions on enqueue; `cancelThread` raises `claim_no` on the leases serving the thread; `recover` frees leases), `sqlite-task.repository.ts`, `sqlite-question.repository.ts`, `sqlite-approval.repository.ts`, `test/work-queue.contract.test.ts` | 3a |
| 3c | The draft, its loader, the rules factory | New: `src/core/engine/turn-draft.ts`, `src/core/engine/load-turn-draft.ts`, `src/main/turn-draft.module.ts`, `test/core/engine/turn-draft.test.ts` | 3a, beside 3b |
| 3d | Limit per turn | New `src/core/engine/turn-limit.ts`; `src/core/engine/tool-call/steps/send-message.ts`, `src/core/engine/question-tools/execute-question.ts`, `src/core/engine/task-tools/execute-task.ts`, new `test/core/engine/turn-limit.test.ts` | E2's numbers, beside 3b, 3c, 3e |
| 3e | The six turn ports answer with a `Promise`, still on `UnitOfWork`; callers await. No change in behaviour | `src/core/engine/{start,commit,release,fail,unclaim,deny}-turn/`, `dispatcher.process.ts`, `when-free.ts`, `runners/native.runner.ts`, `runners/code.runner.ts`, `src/adapters/out/headless/turn-end.ts`, `src/adapters/out/claude/claude-cli.runner.ts`, `claude-sdk.runner.ts`, `src/adapters/out/antigravity/antigravity.runner.ts`, `src/main/engine.module.ts`, `src/main/headless-runners.module.ts`, their tests | W7, beside 3b, 3c, 3d |
| 3f | The switch: claim, renew and the six steps on `WorkQueue` | The six folders, `dispatcher.process.ts`, `src/main/engine.module.ts`, `src/main/headless-runners.module.ts`, `src/main/run.ts`, their tests | 3b, 3c, 3e |
| 3g | The other places: stalled turns, failed runs, lost-run charges, the rest of the tree | `src/core/engine/settle-stalled-turn/`, new `src/core/engine/charge-run/` and `src/core/engine/end-task-run/`, `watchdog.process.ts`, `dispatcher.process.ts`, `src/core/task/commands/{fail-task-run,charge-task,cancel-subtasks}/`, `src/adapters/out/claude/turn-stream.ts`, `src/adapters/out/claude/claude-cli.runner.ts`, `claude-sdk.runner.ts`, `runners/native.runner.ts`, `src/main/task-lifecycle.module.ts`, `src/main/engine.module.ts`, their tests | 3f |
| 3h | Standards and architecture text | `docs/standards/patterns.md`, `docs/standards/components.md`, `docs/architecture.md`, the status lines of ADRs 0014 and 0036 | 3g |

Each new engine use case needs its folder (command, port, use case) and its test in `test/core/engine/`.

**3f cannot be half done.** A claim by lease and an end without it would leave leases held. Keep the old use case tests as they are and make them pass.

## Tests

Prior art: `test/task-repository.contract.test.ts` (a list of implementations under one set of cases), `test/core/engine/commit-turn.test.ts`, `test/dispatcher-locked.test.ts`, `test/task-last-attempt.test.ts`.

The contract cases live in `test/support/work-queue-cases.ts` and run on every adapter. The port has no way to create messages or tasks, so each adapter's test gives the cases a harness: seed a message, seed a task, read what is stored, close.

1. Two workers claim at once: one gets the message.
2. Messages of one instance come in order, never two at once.
3. An expired lease is taken over with a higher `claim_no`.
4. The old owner's renew, finish and release then answer `lost` and change nothing.
5. An expired lease that nobody took can still finish.
6. A finish sent twice stores one turn.
7. A task changed after the load makes the finish `stale`, and nothing of it is stored.
8. A message added to the thread after the load does the same.
9. Records of a lost attempt are not in the turn that is read.
10. `retry` keeps the attempt, `undo` gives it back, and the last attempt comes back as `exhausted`.
11. Cost reaches every task above.
12. Given A above B above C, and A cancelled while B is not, when a worker claims, then C's message is not given, and other work is.
13. Given C's turn running, when A is cancelled and C finishes, then `lost`: no turn, message, task change or event is stored.
14. Given the same with A `failed`, then `lost`. With A `completed`, then `written`.
15. Given C's turn creates a task, when A was cancelled first, then that task does not exist.
16. Given A's cancel and C's finish at once, repeated, then C's finish is whole and came first, or nothing of it is stored.
17. Given a cost added to a task after another turn loaded it, when that turn finishes, then both costs are there.
18. Given a lost run charged twice under one claim, then the cost is added once.
19. `startTurn` and `endRun` answer `stale` when a version moved; `startTurn` answers `lost` for a cancelled message.
20. Given a `static` agent that had a message in task T1 and runs a turn on task T2, when T1 is cancelled, then the T2 turn finishes with `written`. Given it runs T1's message when T1 is cancelled, then `lost`.

In cases 12 to 16 the task above is cancelled through `finishTurn` of another turn, so no other call is needed.

Also:

- Given a draft, when a command reads something not loaded, then it throws and nothing is written.
- Given a task cancelled while its turn ran, when the turn finishes, then `lost` and nothing is stored.
- Given a turn with 20 changes, when it makes one more, then the tool call answers with the limit and the turn still commits the 20.

## Done

- `pnpm check` passes and the rules golden is unchanged.
- A `pnpm sandbox:live` run with parallel turns ends as before.
- No use case of the turn cycle takes a `UnitOfWork`.

## Risks

- This is the heart of the server.
- The dispatcher's `poll`, `fill` and `claim` are synchronous today. With an awaited claim, two passes can claim for one slot: count the slot before the wait (`room()` already counts `waiting`).
- `stale` can repeat while a busy thread gets messages. After 5 times the turn is released with the error.
- A write that adds a wait or a hold and forgets to raise the version goes unseen. Holds come from features (`src/adapters/out/registry/registry-task-hold.reader.ts`): check each that exists after W7.
- SQLite's migration number is taken at merge.
- [E4](e4-thin-slice.md) may show that the port does not fit Postgres or DynamoDB. The port is then changed, here or in E4, before E5 starts.

## Open questions

- The number of changes per turn (from E2).
- Lease time and renewal interval. Start with 60 s renewed every 20 s; E4 and E7 revisit them.
- The order with the channels work.
- [E5](e5-other-ports.md#what-e3-and-e4-must-answer) needs three answers from here, best settled in slices 3a and 3b: where the plain change types live so that a port outside the engine can import them, how the synchronous and asynchronous shapes of a repository are kept apart, and whether the SQLite write of the changes can run inside another transaction.
