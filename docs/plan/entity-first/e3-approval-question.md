# E3: the `approval` and `question` entities, and the end of a thread

Same method as the [pilot](e2-task.md): domain and repository, use cases beside the old code, switch the callers, entry points. No behaviour change. The code standards decide; this file only says what goes where.

## The decision that shapes it

When a thread ends, its messages stop and what waits on the human in it is dismissed (`core/app/dismiss.ts`). Tasks, `cancelThread` and the engine all need that. An entity may not import the engine, so it belongs to the owner of threads: **`core/message`**, which starts here with only this and gets the rest in E5. The five `LEGACY_APP_IMPORTS` pairs from `core/task` to `dismiss.ts` go away in this epic.

## `core/message` (only the end of a thread)

| New | From `dismiss.ts` |
| --- | --- |
| `domain/model/ended-thread.ts`: `DismissedWaits`, `EndedThread` (today `Dismissed`, `CancelledThread`), `EndedThread.changed` | types, `changed` |
| `commands/end-thread` (`thread`, `reason`): `EndedThread` | `endThread` |
| `commands/dismiss-thread-waits` (`thread`, `reason`): `DismissedWaits` | `dismissThread` |
| `commands/dismiss-stale-waits` (`thread?`): one thread, or every thread at server start | `dismissIfStale`, `dismissStale` |
| `commands/announce-ended-threads` (`ended`): aborts the running turns, then emits | `emitCancelled`, `emitDismissed` |

The first three run inside the caller's transaction and emit nothing, except `dismiss-stale-waits` without a thread, which opens its own. `announce-ended-threads` is called after the commit. Where today's caller passes no `cancels`, no turn is aborted: keep that, as the table in the pilot's spec says.

`staleThread` asks about a task: query `core/task/queries/check-thread-ended` (`thread`): the reason, or null.

## `core/approval`

- `domain/model/approval.ts`: `Approval` (readonly), `ApprovalStatus`, `NewApproval` (today `ApprovalRequest`), and the companion's `Approval.summarize`.
- `domain/errors/`: `ApprovalNotFoundError`, `ApprovalNotPendingError`, `ApprovalStaleError`, `ApprovalsNotGrantedError`, `InvalidApprovalError` where needed. **Texts word for word.** The store and the HTTP route word the first two differently today; both texts stay, each where it is shown.
- `ports/out/approval.repository.ts`: today's `ApprovalStore`. `SqliteApprovalRepository`.
- `commands/settle-approval`: `settle`. Synchronous, since no other call may use the same grant in between. `ActionKey` becomes an out port, `ActionKeyFactory { keyOf(input: GateInput): string }`, implemented in `adapters/out/swipl`.
- `commands/decide-approval` (`caller`, `id`, `approve`, `reason?`): `decideApproval`. A stale approval is dismissed, **that commits**, and only then the error is thrown.
- `queries/list-approvals` (`caller?`): all pending ones, or those of the caller's live task trees (`approvalsOf`). `queries/check-approval-grant` (`caller`): `mayApprove`, read on every call.
- `APPROVED_RULE` is a fact of the gate's rules: `core/gate/domain/model/approved-rule.ts`.

## `core/question`

- `domain/model/question.ts`: `Question`, `NewQuestion`, `QuestionAnswer`, and the companion's `Question.answerText`, `Question.fromText`. `AnswerError` splits by status: `InvalidAnswerError` (400), `QuestionNotFoundError` (404), `QuestionClosedError` (409).
- `ports/out/question.repository.ts`: today's `QuestionStore`. `SqliteQuestionRepository`.
- `commands/answer-question` (`answerQuestion`), `commands/propose-answer`, `commands/confirm-answer` (`confirmProposal`), `commands/relay-answer`. **`answer-question` must stay out of reach of outside sessions**: their tool gets `RelayAnswerPort` only, and the comment that says so stays.
- `queries/list-questions`, `queries/check-answer-trust` (`trustsAnswers`).
- `ask_human` is a tool of a turn: it stays a `FeatureTool` and moves to `core/engine` with the others of its kind.

## Entry points and wiring

- `adapters/in/http/{approval,question}/`, `adapters/in/mcp/{approval,question}/`, `adapters/in/cli/{approval,question}/`, in the shape slice 5 of the pilot leaves. The order of listed tools and commands does not change: `features/approvals/index.ts` and `features/questions/index.ts` remain as registry entries, like `features/tasks`.
- `main/approval.module.ts`, `main/question.module.ts`, `main/message.module.ts`. Consumers get in ports by name.
- `core/task` takes `EndThreadPort`, `DismissThreadWaitsPort` and `AnnounceEndedThreadsPort` in place of the approval and question stores. `settle-task-run` and `check-task-action` ask `list-approvals` and `list-questions`.
- The sqlite table names, columns and migrations do not change.

## Slices

| # | Slice | After | Proof |
| --- | --- | --- | --- |
| 1 | Types, repositories, contract tests of both repositories, typed fakes | E2 | `approvals`, `questions`, `layers` |
| 2 | `core/message` and `check-thread-ended`; `core/task`, `cancelThread`, the engine and `main` use them; `dismiss.ts` gone | 1 | `dismiss*`, `task-tree`, `watchdog`, `cancel`, `features/tasks-golden` |
| 3 | `core/approval` use cases; callers switched; `core/app/approvals.ts` gone | 2 | `approvals`, `external-approvals`, `chain/*`, `features/approvals-golden` |
| 4 | `core/question` use cases; callers switched; `features/questions/app/{answer,relay}.ts` gone | 2 | `questions`, `stdio-bridge`, contract golden |
| 5 | Entry points of both | 3, 4 | contract golden |

3 and 4 can run in parallel.

## What a reviewer compares by hand

- A lost grant turns back into `ask`, with a new request.
- Deciding or answering in an ended task: dismissed, committed, announced, then refused.
- A question asked and dismissed by the same commit is announced as asked first.
- A proposal swapped since the page loaded is a 409; a trusted relay passes every check the page's confirm does.
- An outside session reads grants and trust on every call, never cached.
