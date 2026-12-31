# E3: the `approval` and `question` entities, and the end of a thread

Same method as the [pilot](e2-task.md): domain and repository, use cases beside the old code, switch the callers, entry points. No behaviour change. The code standards decide; this file only says what goes where.

## The decision that shapes it

When a thread ends, its messages stop and what waits on the human in it is dismissed (`core/app/dismiss.ts`). Tasks, `cancelThread` and the engine all need that. An entity may not import the engine, so it belongs to the owner of threads: **`core/message`**, which starts here with only this and gets the rest in E5. The five `LEGACY_APP_IMPORTS` pairs from `core/task` to `dismiss.ts` go away in this epic.

Dismissing an approval is still the approval's business and dismissing a question the question's. So `core/message` never touches their repositories: it calls `approval/commands/dismiss-approvals` and `question/commands/dismiss-questions`, and `decide-approval` and `answer-question` in turn call `core/message` for a thread that ended.

## What the pilot's review taught

- **The domain decides, the repository stores.** `ApprovalStore.request`, `decide`, `use` and `dismissThread`, and `QuestionStore.answer`, `propose` and `dismissThread` give ids and times and refuse moves. All of that becomes rules of the entity; the repositories get `add`, `get`, `save` and the reads.
- **`save` checks nothing, where the old SQL had `WHERE status = 'pending'`.** So deciding, answering, proposing and using a grant read the entity again, apply the rule and save inside one unit of work, with no `await` between them. Today `answerQuestion` checks the status before its transaction: the check inside is the one that counts.
- Entry points know in ports only. Queries return entities; what an API shows is a `Response`. Refusals are thrown.
- Tests and demo seeds make approvals and questions through `test/support/seed-{approval,question}.ts`, which use the domain, like `seed-task.ts`. The builder leaves the old store methods for that; the orchestrator replaces the calls by script and removes the methods before the epic ends.

## `core/message` (only the end of a thread)

| New | From `dismiss.ts` |
| --- | --- |
| `domain/model/ended-thread.ts`: `DismissedWaits`, `EndedThread` (today `Dismissed`, `CancelledThread`), `EndedThread.changed` | types, `changed` |
| `commands/end-thread` (`thread`, `reason`): `EndedThread` | `endThread` |
| `commands/dismiss-thread-waits` (`thread`, `reason`): `DismissedWaits` | `dismissThread` |
| `commands/dismiss-stale-waits` (`thread`) and `commands/dismiss-all-stale-waits` (every thread, at server start) | `dismissIfStale`, `dismissStale` |
| `commands/announce-ended-threads` (`ended`): emits, for each thread `thread_cancelled` when messages stopped, then its approvals, then its questions | `emitCancelled`, `emitDismissed` |

The first three run inside the caller's transaction and emit nothing, except `dismiss-all-stale-waits`, which opens its own. `announce-ended-threads` is called after the commit. It stops no turn itself: `CancelRegistry.follow` aborts the turns of every `thread_cancelled` on the same synchronous bus (`main/stack.ts`), so passing `cancels` along was a second way to do the same. `cancelThread` and the watchdog keep the aborts they make themselves, which return a count or carry a reason.

`staleThread` asks about a task: query `core/task/queries/check-thread-ended` (`thread`): the reason, or null.

## `core/approval`

- `domain/model/approval.ts`: `Approval` (readonly), `ApprovalStatus`, `NewApproval` (today `ApprovalRequest`), and the companion's `Approval.summarize`.
- `domain/errors/`: `ApprovalNotFoundError`, `ApprovalNotPendingError`, `ApprovalStaleError`, `ApprovalsNotGrantedError`, `InvalidApprovalError` where needed. **Texts word for word.** The store and the HTTP route word the first two differently today; both texts stay, each where it is shown.
- `Approval.create` (id and time passed in), `Approval.decide`, `Approval.dismiss`, `Approval.use`: the changed approval, or null when its status does not allow it.
- `ports/out/approval.repository.ts`: `add`, `get`, `save`, `pending`, `open`, `openOfThread`, `rejectedByPerson`, `pendingFor(agent, thread, key)`, `grantFor(agent, key)`. `SqliteApprovalRepository`.
- `commands/request-approval`: the thread's pending request for the same agent and key, or a new one (ADR 0191). `commands/dismiss-approvals` (`thread`, `reason`). Both run inside the caller's transaction. Using a grant stays one read and one write with no `await` between them, inside a transaction.
- `commands/settle-approval`: `settle`. Synchronous, since no other call may use the same grant in between. `ActionKey` becomes an out port, `ActionKeyFactory { keyOf(input: GateInput): string }`, implemented in `adapters/out/swipl`.
- `commands/decide-approval` (`caller`, `id`, `approve`, `reason?`): `decideApproval`. A stale approval is dismissed, **that commits**, and only then the error is thrown.
- `queries/list-pending-approvals`: all of them, from the repository alone, like `list-pending-questions`, so tasks can ask it too. `queries/list-approvals` (`caller`): the pending ones in the caller's live task trees (`approvalsOf`). `queries/check-approval-grant` (`caller`): `mayApprove`, read on every call.
- `queries/list-open-approvals`: pending requests and unused grants, which `dismiss-all-stale-waits` reads at server start.
- `APPROVED_RULE` is a fact of the gate's rules: `core/gate/domain/model/approved-rule.ts`.

## `core/question`

- `domain/model/question.ts`: `Question`, `NewQuestion`, `QuestionAnswer`, and the companion's `Question.answerText`, `Question.fromText`. `AnswerError` splits by status: `InvalidAnswerError` (400), `QuestionNotFoundError` (404), `QuestionClosedError` (409).
- `Question.create`, `Question.answer`, `Question.propose`, `Question.dismiss`: as for approvals.
- `ports/out/question.repository.ts`: `add`, `get`, `save`, `pending`, `pendingOfThread`. `SqliteQuestionRepository`.
- `commands/dismiss-questions` (`thread`) and `commands/ask-questions` (`questions`, what a turn asked), inside the caller's transaction.
- `commands/answer-question` (`answerQuestion`), `commands/propose-answer`, `commands/confirm-answer` (`confirmProposal`), `commands/relay-answer`. **`answer-question` must stay out of reach of outside sessions**: their tool gets `RelayAnswerPort` only, and the comment that says so stays.
- `queries/list-pending-questions`, `queries/check-answer-trust` (`trustsAnswers`).
- `ask_human` is a tool of a turn: it stays a `FeatureTool` and moves to `core/engine` with the others of its kind.

## Entry points and wiring

- `adapters/in/http/{approval,question}/`, `adapters/in/mcp/{approval,question}/`, `adapters/in/cli/{approval,question}/`, in the shape of `adapters/in/{http,mcp}/task/`. The order of listed tools and commands does not change: `features/approvals/index.ts` and `features/questions/index.ts` remain as registry entries, like `features/tasks`.
- `main/approval.module.ts`, `main/question.module.ts`, `main/message.module.ts`. Consumers get in ports by name.
- `core/task` takes `EndThreadPort`, `DismissThreadWaitsPort` and `AnnounceEndedThreadsPort` in place of the approval and question stores. `settle-task-run`, `check-task-action` and `list-tasks-waiting-on-human` ask `list-pending-approvals` and `list-pending-questions`.
- The sqlite table names, columns and migrations do not change.

## Slices

| # | Slice | After | Proof |
| --- | --- | --- | --- |
| 1 | Entities with their rules, repositories, contract tests of both repositories, typed fakes, `request-approval`, `dismiss-approvals`, `dismiss-questions` | E2 | `approvals`, `questions`, `layers` |
| 2 | `core/message` and `check-thread-ended`; `core/task`, `cancelThread`, the engine and `main` use them; `dismiss.ts` gone | 1 | `dismiss*`, `task-tree`, `watchdog`, `cancel`, `features/tasks-golden` |
| 3 | `core/approval` use cases; callers switched; `core/app/approvals.ts` gone | 2 | `approvals`, `external-approvals`, `chain/*`, `features/approvals-golden` |
| 4 | `core/question` use cases; callers switched; `features/questions/app/{answer,relay}.ts` gone | 2 | `questions`, `stdio-bridge`, contract golden |
| 5 | Entry points of both; the three task use cases, `app.ts` and `agent-route.ts` ask the lists (`notices.ts` moves in E5); outside callers are checked by `decide-approval` | 3, 4 | contract golden |

3 and 4 run in parallel: 3 owns everything about approvals, 4 everything about questions, and neither touches the three task use cases that read both.

The feedback review approves its own request without waking the agent, so it does not go through `decide-approval`: `commands/grant-approval` (the pending request of the same agent, key and thread, or a new one, approved at once by a caller with a reason; it announces nothing) runs inside its transaction.

## What a reviewer compares by hand

- A lost grant turns back into `ask`, with a new request.
- Deciding or answering in an ended task: dismissed, committed, announced, then refused.
- A question asked and dismissed by the same commit is announced as asked first.
- A proposal swapped since the page loaded is a 409; a trusted relay passes every check the page's confirm does.
- An outside session reads grants and trust on every call, never cached.
